-- Online battles with stands. Same accounts as ordinary chess, but a rating, a queue, invites and games of their own.
alter table public.profiles
  add column stand_rating int not null default 1200 check (stand_rating >= 100),
  add column stand_wins int not null default 0,
  add column stand_losses int not null default 0,
  add column stand_draws int not null default 0;
create index profiles_stand_rating on public.profiles (stand_rating desc);

create function public.valid_stand(p text) returns boolean
language sql immutable set search_path = '' as $$ select p in ('none', 'world', 'star', 'd4c', 'kc', 'tusk'); $$;

create table public.stand_games (
  id uuid primary key default gen_random_uuid(),
  white_id uuid references public.profiles (id) on delete set null,
  black_id uuid references public.profiles (id) on delete set null,
  white_stand text not null check (public.valid_stand(white_stand)),
  black_stand text not null check (public.valid_stand(black_stand)),
  cooldown boolean not null default true,
  rated boolean not null default true,
  time_control text not null,
  increment_ms int not null,
  white_ms int not null,
  black_ms int not null,
  acts jsonb not null default '[]',              -- every move and ability, in the engine's own form
  turn text not null default 'w' check (turn in ('w', 'b')),
  plies int not null default 0,                  -- finished turns
  hold boolean not null default false,           -- time is stopped or erased
  sos boolean not null default false,            -- mated, but D4C still has its ten seconds
  pause_ms int not null default 4000,            -- time after last_at that costs nothing: effects are playing
  last_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'finished')),
  result text check (result in ('1-0', '0-1', '1/2-1/2', '*')),
  reason text,
  draw_offer text check (draw_offer in ('w', 'b')),
  draw_offer_ply int,
  white_rating int not null,
  black_rating int not null,
  white_delta int,
  black_delta int,
  version int not null default 0,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  check (white_id <> black_id)
);
create index stand_games_white on public.stand_games (white_id, created_at desc);
create index stand_games_black on public.stand_games (black_id, created_at desc);
alter table public.stand_games enable row level security;
create policy "read own or finished battles" on public.stand_games for select to authenticated
  using (status = 'finished' or (select auth.uid()) in (white_id, black_id));
revoke all on public.stand_games from anon, authenticated;
grant select on public.stand_games to authenticated;  -- writes: server only
grant all on public.stand_games to service_role;
alter publication supabase_realtime add table public.stand_games;

create table public.stand_queue (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  time_control text not null,
  stand text not null check (public.valid_stand(stand)),
  rating int not null,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
-- No policies: clients only reach the queue and the invites through the functions below.
alter table public.stand_queue enable row level security;
revoke all on public.stand_queue from anon, authenticated;
grant all on public.stand_queue to service_role;

create table public.stand_invites (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles (id) on delete cascade,
  time_control text not null,
  host_color text not null check (host_color in ('w', 'b', 'random')),
  stand text not null check (public.valid_stand(stand)),
  cooldown boolean not null,
  host_seen timestamptz not null default now(),
  cancelled boolean not null default false,
  game_id uuid references public.stand_games (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index stand_invites_host on public.stand_invites (host_id);
create index stand_invites_game on public.stand_invites (game_id);
alter table public.stand_invites enable row level security;
revoke all on public.stand_invites from anon, authenticated;
grant all on public.stand_invites to service_role;

-- The battle a player is in. One whose clock has run out doesn't count: nobody has reported it yet.
create function public.stand_playing(p_user uuid) returns uuid
language sql stable set search_path = '' as $$
  select g.id from public.stand_games g
    where g.status = 'active' and p_user in (g.white_id, g.black_id)
      and g.last_at + interval '1 millisecond'
        * (g.pause_ms + case g.turn when 'w' then g.white_ms else g.black_ms end) > now()
    order by g.created_at desc limit 1;
$$;
create function public.my_stand_game() returns uuid
language sql stable security definer set search_path = '' as $$ select public.stand_playing(auth.uid()); $$;

-- Joins the queue, or pairs at once. Returns the battle's id once paired, null while waiting; repeated as a heartbeat.
create function public.join_stand_queue(p_time_control text, p_stand text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  my_rating int;
  opp record;
  tc record;
  game uuid;
  white boolean := random() < 0.5;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  select * into tc from public.time_control_ms(p_time_control);
  if tc.base_ms is null then raise exception 'invalid_time_control'; end if;
  if p_stand is null or not public.valid_stand(p_stand) then raise exception 'bad_request'; end if;
  perform pg_advisory_xact_lock(hashtext('stand_matchmaking'));

  game := public.stand_playing(me);
  if game is not null then
    delete from public.stand_queue where user_id = me;
    return game;
  end if;
  select stand_rating into my_rating from public.profiles where id = me;
  if my_rating is null then raise exception 'no_profile'; end if;

  select q.user_id, q.rating, q.stand into opp from public.stand_queue q
    where q.time_control = p_time_control and q.user_id <> me
      and q.last_seen > now() - interval '30 seconds' and public.stand_playing(q.user_id) is null
    order by abs(q.rating - my_rating), q.joined_at limit 1;
  if opp.user_id is null then
    insert into public.stand_queue (user_id, time_control, stand, rating) values (me, p_time_control, p_stand, my_rating)
      on conflict (user_id) do update
        set time_control = excluded.time_control, stand = excluded.stand, rating = excluded.rating, last_seen = now();
    return null;
  end if;

  delete from public.stand_queue where user_id in (me, opp.user_id);
  insert into public.stand_games (white_id, black_id, white_stand, black_stand, time_control, increment_ms,
      white_ms, black_ms, white_rating, black_rating)
    values (
      case when white then me else opp.user_id end, case when white then opp.user_id else me end,
      case when white then p_stand else opp.stand end, case when white then opp.stand else p_stand end,
      p_time_control, tc.inc_ms, tc.base_ms, tc.base_ms,
      case when white then my_rating else opp.rating end, case when white then opp.rating else my_rating end)
    returning id into game;
  return game;
end $$;

create function public.leave_stand_queue() returns void
language sql security definer set search_path = '' as $$
  delete from public.stand_queue where user_id = auth.uid();
$$;

create function public.create_stand_invite(p_time_control text, p_color text, p_stand text, p_cooldown boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); new_id uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if (select base_ms from public.time_control_ms(p_time_control)) is null then raise exception 'invalid_time_control'; end if;
  delete from public.stand_invites where host_id = me and game_id is null; -- one open invite per player
  insert into public.stand_invites (host_id, time_control, host_color, stand, cooldown)
    values (me, p_time_control, p_color, p_stand, p_cooldown) returning id into new_id;
  return new_id;
end $$;

-- Both sides poll this. The host's call marks them present; the friend's call starts the battle
-- once the friend has chosen a stand, and only while the host is there.
create function public.join_stand_invite(p_id uuid, p_stand text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v public.stand_invites;
  tc record;
  host public.profiles;
  guest public.profiles;
  white boolean;
  game uuid;
  info jsonb;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  perform pg_advisory_xact_lock(hashtext('stand_matchmaking'));
  select * into v from public.stand_invites where id = p_id;
  if not found or v.cancelled then return jsonb_build_object('status', 'gone'); end if;
  if v.game_id is not null then
    if exists (select 1 from public.stand_games where id = v.game_id and me in (white_id, black_id)) then
      return jsonb_build_object('status', 'started', 'game_id', v.game_id);
    end if;
    return jsonb_build_object('status', 'gone');
  end if;
  if v.created_at < now() - interval '24 hours' then return jsonb_build_object('status', 'gone'); end if;

  select * into host from public.profiles where id = v.host_id;
  info := jsonb_build_object('status', 'waiting', 'time_control', v.time_control, 'host', host.username,
    'avatar', host.avatar, 'stand', v.stand, 'cooldown', v.cooldown, 'mine', v.host_id = me);
  if v.host_id = me then
    update public.stand_invites set host_seen = now() where id = p_id;
    return info;
  end if;
  if p_stand is null then return info || jsonb_build_object('choose', true); end if;
  if not public.valid_stand(p_stand) then raise exception 'bad_request'; end if;
  if public.stand_playing(me) is not null then raise exception 'already_in_game'; end if;
  if v.host_seen < now() - interval '12 seconds' or public.stand_playing(v.host_id) is not null then return info; end if;

  select * into guest from public.profiles where id = me;
  if guest.id is null then raise exception 'no_profile'; end if;
  select * into tc from public.time_control_ms(v.time_control);
  white := case v.host_color when 'w' then true when 'b' then false else random() < 0.5 end;
  delete from public.stand_queue where user_id in (me, host.id);
  insert into public.stand_games (white_id, black_id, white_stand, black_stand, time_control, increment_ms,
      white_ms, black_ms, white_rating, black_rating, rated, cooldown)
    values (
      case when white then host.id else me end, case when white then me else host.id end,
      case when white then v.stand else p_stand end, case when white then p_stand else v.stand end,
      v.time_control, tc.inc_ms, tc.base_ms, tc.base_ms,
      case when white then host.stand_rating else guest.stand_rating end,
      case when white then guest.stand_rating else host.stand_rating end, false, v.cooldown)
    returning id into game;
  update public.stand_invites set game_id = game where id = p_id;
  return jsonb_build_object('status', 'started', 'game_id', game);
end $$;

create function public.cancel_stand_invite(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.stand_invites set cancelled = true where id = p_id and host_id = auth.uid() and game_id is null;
$$;

-- Atomic finish: result, Elo and counters change together. Ordinary ratings are never touched.
create function public.finish_stand_game(
  p_id uuid, p_version int, p_acts jsonb, p_turn text, p_plies int, p_white_ms int, p_black_ms int, p_result text, p_reason text
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  g public.stand_games;
  wr int; br int; score numeric; d int;
begin
  select * into g from public.stand_games where id = p_id and version = p_version and status = 'active' for update;
  if not found then return false; end if;
  if g.rated and p_result <> '*' and g.white_id is not null and g.black_id is not null then
    perform 1 from public.profiles where id in (g.white_id, g.black_id) order by id for update;
    select stand_rating into wr from public.profiles where id = g.white_id;
    select stand_rating into br from public.profiles where id = g.black_id;
    score := case p_result when '1-0' then 1 when '0-1' then 0 else 0.5 end;
    d := round(32 * (score - 1 / (1 + power(10::numeric, (br - wr) / 400.0))));
    update public.profiles set stand_rating = greatest(100, stand_rating + d), stand_wins = stand_wins + (score = 1)::int,
      stand_losses = stand_losses + (score = 0)::int, stand_draws = stand_draws + (score = 0.5)::int where id = g.white_id;
    update public.profiles set stand_rating = greatest(100, stand_rating - d), stand_wins = stand_wins + (score = 0)::int,
      stand_losses = stand_losses + (score = 1)::int, stand_draws = stand_draws + (score = 0.5)::int where id = g.black_id;
  end if;
  update public.stand_games set acts = p_acts, turn = p_turn, plies = p_plies, white_ms = p_white_ms, black_ms = p_black_ms,
    hold = false, sos = false, status = 'finished', result = p_result, reason = p_reason, draw_offer = null,
    white_rating = coalesce(wr, white_rating), black_rating = coalesce(br, black_rating),
    white_delta = d, black_delta = -d, version = version + 1, finished_at = now()
    where id = p_id;
  return true;
end $$;

revoke execute on function public.stand_playing(uuid), public.my_stand_game(), public.join_stand_queue(text, text),
  public.leave_stand_queue(), public.create_stand_invite(text, text, text, boolean), public.join_stand_invite(uuid, text),
  public.cancel_stand_invite(uuid), public.finish_stand_game(uuid, int, jsonb, text, int, int, int, text, text)
  from public, anon, authenticated;
grant execute on function public.my_stand_game(), public.join_stand_queue(text, text), public.leave_stand_queue(),
  public.create_stand_invite(text, text, text, boolean), public.join_stand_invite(uuid, text),
  public.cancel_stand_invite(uuid) to authenticated;
grant execute on function public.finish_stand_game(uuid, int, jsonb, text, int, int, int, text, text) to service_role;
