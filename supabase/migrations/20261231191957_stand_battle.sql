-- Stand Battle: friend games whose moves may be ability tokens (see functions/game/stand.ts).
alter table public.games add column stand text check (stand in ('d4c'));
alter table public.invites add column stand text check (stand in ('d4c'));

-- Calls without p_stand keep working and create a classic game.
drop function public.create_invite(text, text);
create function public.create_invite(p_time_control text, p_color text, p_stand text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); new_id uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if (select base_ms from public.time_control_ms(p_time_control)) is null then
    raise exception 'invalid_time_control';
  end if;
  -- One open invite per player.
  delete from public.invites where host_id = me and game_id is null;
  insert into public.invites (host_id, time_control, host_color, stand)
    values (me, p_time_control, p_color, p_stand) returning id into new_id;
  return new_id;
end $$;
revoke execute on function public.create_invite(text, text, text) from public, anon, authenticated;
grant execute on function public.create_invite(text, text, text) to authenticated;

create or replace function public.join_invite(p_id uuid) returns jsonb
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
      case when host_white then guest.rating else host.rating end, false, v.stand)
    returning id into game;
  update public.invites set game_id = game where id = p_id;
  return jsonb_build_object('status', 'started', 'game_id', game);
end $$;
