-- Profiles ---------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  avatar text not null default 'wN-green',
  rating int not null default 1200 check (rating >= 100),
  wins int not null default 0,
  losses int not null default 0,
  draws int not null default 0,
  created_at timestamptz not null default now(),
  constraint username_format check (username ~ '^[[:alnum:]_-]{3,20}$'),
  constraint avatar_format check (avatar ~ '^[wb][KQRBNP]-[a-z]{3,10}$')
);
create unique index profiles_username_lower on public.profiles (lower(username));
create index profiles_rating on public.profiles (rating desc);

alter table public.profiles enable row level security;
create policy "profiles are public" on public.profiles for select using (true);
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
-- Rating and win/loss counters are deliberately not client-writable.
grant update (username, avatar) on public.profiles to authenticated;
grant all on public.profiles to service_role;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  wanted text := coalesce(new.raw_user_meta_data ->> 'username', '');
begin
  if wanted !~ '^[[:alnum:]_-]{3,20}$'
     or exists (select 1 from public.profiles where lower(username) = lower(wanted)) then
    wanted := 'player_' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;
  begin
    insert into public.profiles (id, username) values (new.id, wanted);
  exception when unique_violation then
    insert into public.profiles (id, username)
    values (new.id, 'player_' || substr(replace(new.id::text, '-', ''), 1, 12));
  end;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Games (live and finished) ----------------------------------------------
create table public.games (
  id uuid primary key default gen_random_uuid(),
  white_id uuid references public.profiles (id) on delete set null,
  black_id uuid references public.profiles (id) on delete set null,
  time_control text not null,
  increment_ms int not null,
  white_ms int not null,
  black_ms int not null,
  moves text[] not null default '{}',            -- SAN
  status text not null default 'active' check (status in ('active', 'finished')),
  result text check (result in ('1-0', '0-1', '1/2-1/2', '*')),
  reason text,
  draw_offer text check (draw_offer in ('w', 'b')),
  draw_offer_ply int,
  white_rating int not null,
  black_rating int not null,
  white_delta int,
  black_delta int,
  pgn text,
  version int not null default 0,
  last_move_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check (white_id <> black_id)
);
create index games_white on public.games (white_id, created_at desc);
create index games_black on public.games (black_id, created_at desc);

alter table public.games enable row level security;
create policy "read own or finished games" on public.games for select to authenticated
  using (status = 'finished' or (select auth.uid()) in (white_id, black_id));
revoke all on public.games from anon, authenticated;
grant select on public.games to authenticated;       -- writes: server only
grant all on public.games to service_role;
alter publication supabase_realtime add table public.games;

-- Matchmaking --------------------------------------------------------------
create table public.matchmaking_queue (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  time_control text not null,
  rating int not null,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
alter table public.matchmaking_queue enable row level security;
create policy "read own queue entry" on public.matchmaking_queue for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.matchmaking_queue from anon, authenticated;
grant select on public.matchmaking_queue to authenticated;
grant all on public.matchmaking_queue to service_role;

-- Joins the queue, or pairs immediately. Returns the game id once paired,
-- null while waiting. Clients call it repeatedly as a heartbeat.
create function public.join_queue(p_time_control text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  my_rating int;
  opp record;
  base_ms int;
  inc_ms int;
  game uuid;
  i_am_white boolean := random() < 0.5;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select b, i into base_ms, inc_ms from (values
    ('1+0', 60000, 0), ('3+2', 180000, 2000), ('5+0', 300000, 0),
    ('10+0', 600000, 0), ('15+10', 900000, 10000)) as tc(k, b, i) where k = p_time_control;
  if base_ms is null then raise exception 'invalid_time_control'; end if;

  -- One pairing at a time: no player can be matched twice.
  perform pg_advisory_xact_lock(hashtext('matchmaking'));

  select id into game from public.games
    where status = 'active' and me in (white_id, black_id)
    order by created_at desc limit 1;
  if game is not null then
    delete from public.matchmaking_queue where user_id = me;
    return game;
  end if;

  select rating into my_rating from public.profiles where id = me;
  if my_rating is null then raise exception 'no_profile'; end if;

  select q.user_id, q.rating into opp from public.matchmaking_queue q
    where q.time_control = p_time_control and q.user_id <> me
      and q.last_seen > now() - interval '30 seconds'
      and not exists (select 1 from public.games g
        where g.status = 'active' and q.user_id in (g.white_id, g.black_id))
    order by abs(q.rating - my_rating), q.joined_at limit 1;

  if opp.user_id is null then
    insert into public.matchmaking_queue (user_id, time_control, rating)
      values (me, p_time_control, my_rating)
      on conflict (user_id) do update
        set time_control = excluded.time_control, rating = excluded.rating, last_seen = now();
    return null;
  end if;

  delete from public.matchmaking_queue where user_id in (me, opp.user_id);
  insert into public.games (white_id, black_id, time_control, increment_ms, white_ms, black_ms,
      white_rating, black_rating)
    values (
      case when i_am_white then me else opp.user_id end,
      case when i_am_white then opp.user_id else me end,
      p_time_control, inc_ms, base_ms, base_ms,
      case when i_am_white then my_rating else opp.rating end,
      case when i_am_white then opp.rating else my_rating end)
    returning id into game;
  return game;
end $$;

create function public.leave_queue() returns void
language sql security definer set search_path = '' as $$
  delete from public.matchmaking_queue where user_id = auth.uid();
$$;

create function public.server_now() returns timestamptz
language sql stable set search_path = '' as $$ select now(); $$;

revoke execute on function public.join_queue(text), public.leave_queue(), public.server_now() from public, anon;
grant execute on function public.join_queue(text), public.leave_queue(), public.server_now() to authenticated;

-- Atomic finish: result, Elo and counters change together ------------------
create function public.finish_game(
  p_id uuid, p_version int, p_moves text[], p_white_ms int, p_black_ms int,
  p_result text, p_reason text, p_pgn text
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  wr int; br int; score numeric; expected numeric; d int;
begin
  select * into g from public.games
    where id = p_id and version = p_version and status = 'active' for update;
  if not found then return false; end if;

  if p_result <> '*' and g.white_id is not null and g.black_id is not null then
    -- Lock both rows in a stable order so concurrent finishes cannot deadlock.
    perform 1 from public.profiles where id in (g.white_id, g.black_id) order by id for update;
    select rating into wr from public.profiles where id = g.white_id;
    select rating into br from public.profiles where id = g.black_id;
    score := case p_result when '1-0' then 1 when '0-1' then 0 else 0.5 end;
    expected := 1 / (1 + power(10::numeric, (br - wr) / 400.0));
    d := round(32 * (score - expected));
    update public.profiles set rating = greatest(100, rating + d),
      wins = wins + (score = 1)::int, losses = losses + (score = 0)::int,
      draws = draws + (score = 0.5)::int where id = g.white_id;
    update public.profiles set rating = greatest(100, rating - d),
      wins = wins + (score = 0)::int, losses = losses + (score = 1)::int,
      draws = draws + (score = 0.5)::int where id = g.black_id;
  end if;

  update public.games set moves = p_moves, white_ms = p_white_ms, black_ms = p_black_ms,
    status = 'finished', result = p_result, reason = p_reason, pgn = p_pgn, draw_offer = null,
    white_rating = coalesce(wr, white_rating), black_rating = coalesce(br, black_rating),
    white_delta = d, black_delta = -d,
    version = version + 1, finished_at = now()
    where id = p_id;
  return true;
end $$;
revoke execute on function public.finish_game(uuid, int, text[], int, int, text, text, text)
  from public, anon, authenticated;
grant execute on function public.finish_game(uuid, int, text[], int, int, text, text, text) to service_role;
