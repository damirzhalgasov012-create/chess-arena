-- Friendly games started from an invite link. They never change ratings.
alter table public.games add column rated boolean not null default true;

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles (id) on delete cascade,
  time_control text not null,
  host_color text not null check (host_color in ('w', 'b', 'random')),
  host_seen timestamptz not null default now(),
  cancelled boolean not null default false,
  game_id uuid references public.games (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index invites_host on public.invites (host_id);
create index invites_game on public.invites (game_id);
-- No policies: clients only reach invites through the functions below.
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;
grant all on public.invites to service_role;

create function public.time_control_ms(p_key text, out base_ms int, out inc_ms int)
language sql immutable set search_path = '' as $$
  select b, i from (values
    ('1+0', 60000, 0), ('3+2', 180000, 2000), ('5+0', 300000, 0),
    ('10+0', 600000, 0), ('15+10', 900000, 10000)) as tc(k, b, i) where k = p_key;
$$;

-- An active game whose clock has run out doesn't count: nobody has reported it yet.
create function public.is_playing(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.games g
    where g.status = 'active' and p_user in (g.white_id, g.black_id)
      and g.last_move_at + interval '1 millisecond'
        * (case when cardinality(g.moves) % 2 = 0 then g.white_ms else g.black_ms end) > now());
$$;

create function public.create_invite(p_time_control text, p_color text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); new_id uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if (select base_ms from public.time_control_ms(p_time_control)) is null then
    raise exception 'invalid_time_control';
  end if;
  -- One open invite per player.
  delete from public.invites where host_id = me and game_id is null;
  insert into public.invites (host_id, time_control, host_color)
    values (me, p_time_control, p_color) returning id into new_id;
  return new_id;
end $$;

-- Both sides poll this. The host's call marks them present; the friend's call
-- starts the game, but only while the host is there to play it.
create function public.join_invite(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v public.invites;
  tc record;
  host public.profiles;
  guest public.profiles;
  host_white boolean;
  game uuid;
  info jsonb;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  perform pg_advisory_xact_lock(hashtext('matchmaking'));
  select * into v from public.invites where id = p_id;
  if not found or v.cancelled then return jsonb_build_object('status', 'gone'); end if;

  if v.game_id is not null then
    if exists (select 1 from public.games where id = v.game_id and me in (white_id, black_id)) then
      return jsonb_build_object('status', 'started', 'game_id', v.game_id);
    end if;
    return jsonb_build_object('status', 'gone');
  end if;
  if v.created_at < now() - interval '24 hours' then return jsonb_build_object('status', 'gone'); end if;

  select * into host from public.profiles where id = v.host_id;
  info := jsonb_build_object('time_control', v.time_control, 'host', host.username,
    'avatar', host.avatar, 'mine', v.host_id = me);

  if v.host_id = me then
    update public.invites set host_seen = now() where id = p_id;
    return info || jsonb_build_object('status', 'waiting');
  end if;

  if public.is_playing(me) then raise exception 'already_in_game'; end if;
  if v.host_seen < now() - interval '12 seconds' or public.is_playing(v.host_id) then
    return info || jsonb_build_object('status', 'waiting');
  end if;

  select * into guest from public.profiles where id = me;
  if guest.id is null then raise exception 'no_profile'; end if;
  select * into tc from public.time_control_ms(v.time_control);
  host_white := case v.host_color when 'w' then true when 'b' then false else random() < 0.5 end;
  delete from public.matchmaking_queue where user_id in (me, host.id);
  insert into public.games (white_id, black_id, time_control, increment_ms, white_ms, black_ms,
      white_rating, black_rating, rated)
    values (
      case when host_white then host.id else me end, case when host_white then me else host.id end,
      v.time_control, tc.inc_ms, tc.base_ms, tc.base_ms,
      case when host_white then host.rating else guest.rating end,
      case when host_white then guest.rating else host.rating end, false)
    returning id into game;
  update public.invites set game_id = game where id = p_id;
  return jsonb_build_object('status', 'started', 'game_id', game);
end $$;

create function public.cancel_invite(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.invites set cancelled = true
    where id = p_id and host_id = auth.uid() and game_id is null;
$$;

revoke execute on function public.time_control_ms(text), public.is_playing(uuid),
  public.create_invite(text, text), public.join_invite(uuid), public.cancel_invite(uuid)
  from public, anon, authenticated;
grant execute on function public.create_invite(text, text), public.join_invite(uuid),
  public.cancel_invite(uuid) to authenticated;

-- Same as before, except that only rated games touch Elo and the counters.
create or replace function public.finish_game(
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

  if g.rated and p_result <> '*' and g.white_id is not null and g.black_id is not null then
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
