-- Each king has its own stand. games.stand is now "white/black", e.g. 'd4c/tw'; '-' is no stand.
-- The old value 'd4c' (both kings) stays valid.
alter table public.games drop constraint games_stand_check;
alter table public.games add constraint games_stand_check check (stand ~ '^(d4c|(d4c|tw|-)/(d4c|tw|-))$');
alter table public.invites drop constraint invites_stand_check;
-- The host's stand; null means a classic game.
alter table public.invites add constraint invites_stand_check check (stand in ('d4c', 'tw', '-'));

drop function public.join_invite(uuid);
create function public.join_invite(p_id uuid, p_stand text default null) returns jsonb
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
    'avatar', host.avatar, 'stand', v.stand, 'mine', v.host_id = me);

  if v.host_id = me then
    update public.invites set host_seen = now() where id = p_id;
    return info || jsonb_build_object('status', 'waiting');
  end if;

  -- The guest first has to choose a stand of their own.
  if v.stand is not null and p_stand is null then
    return info || jsonb_build_object('status', 'waiting', 'choose', true);
  end if;
  if v.stand is not null and p_stand not in ('d4c', 'tw', '-') then raise exception 'validation_failed'; end if;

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
      white_rating, black_rating, rated, stand)
    values (
      case when host_white then host.id else me end, case when host_white then me else host.id end,
      v.time_control, tc.inc_ms, tc.base_ms, tc.base_ms,
      case when host_white then host.rating else guest.rating end,
      case when host_white then guest.rating else host.rating end, false,
      case when v.stand is null then null when host_white then v.stand || '/' || p_stand else p_stand || '/' || v.stand end)
    returning id into game;
  update public.invites set game_id = game where id = p_id;
  return jsonb_build_object('status', 'started', 'game_id', game);
end $$;
revoke execute on function public.join_invite(uuid, text) from public, anon, authenticated;
grant execute on function public.join_invite(uuid, text) to authenticated;
