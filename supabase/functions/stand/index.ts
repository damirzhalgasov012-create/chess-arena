// The only writer of online battles with stands: every action, clock and result is decided here.
import { createClient } from '@supabase/supabase-js';
import Core from 'stand-engine';
import { resolve } from './battle.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-region',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (error: string, status = 400) => json({ error }, status);

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
    const { data: auth } = await db.auth.getClaims(token).catch(() => ({ data: null }));
    const userId = auth?.claims?.sub;
    if (!userId) return fail('not_authenticated', 401);
    const body = await req.json();
    if (typeof body?.game_id !== 'string') return fail('bad_request');

    // A draw offer may land between reading and writing, so a lost race is simply run again.
    for (let i = 0; i < 4; i++) {
      const { data: g, error } = await db.from('stand_games').select('*').eq('id', body.game_id).maybeSingle();
      if (error || !g) return fail('not_found', 404);
      const me = g.white_id === userId ? 'w' : g.black_id === userId ? 'b' : null;
      if (!me) return fail('not_a_player', 403);
      if (g.status !== 'active') return fail('game_over', 409);

      const out = resolve(Core, g, me, body, Date.now());
      if ('error' in out) return fail(out.error, out.status);
      let done: boolean;
      if ('end' in out) {
        const p = out.patch;
        const { data, error } = await db.rpc('finish_stand_game', {
          p_id: g.id, p_version: g.version, p_acts: p.acts, p_turn: p.turn, p_plies: p.plies,
          p_white_ms: p.white_ms, p_black_ms: p.black_ms, p_result: out.end.result, p_reason: out.end.reason,
        });
        if (error) throw error;
        done = !!data;
      } else {
        const { data, error } = await db.from('stand_games').update({ ...out.patch, version: g.version + 1 })
          .eq('id', g.id).eq('version', g.version).eq('status', 'active').select('id');
        if (error) throw error;
        done = !!data?.length;
      }
      if (done) {
        const { data } = await db.from('stand_games').select('*').eq('id', g.id).single();
        return json({ ok: true, game: data });
      }
    }
    return fail('conflict', 409);
  } catch (e) {
    console.error(e);
    return fail('server_error', 500);
  }
});
