import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { TimeKey } from '../lib/timeControls.ts';
import { gameAction, type GameRow, restHeaders, restUrl, supabase } from './supabase.ts';

/**
 * Waits in the queue while `time` is set. The opponent who pairs with us
 * creates the game, and Realtime tells us; the periodic re-join keeps our place
 * alive and doubles as a fallback if that event is missed.
 */
export function useMatchmaking(userId: string | undefined, token: string | undefined, time: TimeKey | null, onError: (e: unknown) => void) {
  const navigate = useNavigate();
  const [since, setSince] = useState<number | null>(null);
  const latest = useRef({ onError, token });
  latest.current = { onError, token };

  useEffect(() => {
    if (!time || !userId) return;
    let state: 'waiting' | 'matched' | 'cancelled' = 'waiting';
    setSince(Date.now());
    const found = (id: string) => {
      if (state !== 'waiting') return;
      state = 'matched';
      navigate(`/online/${id}`);
    };
    let inflight: PromiseLike<unknown> = Promise.resolve();
    const join = () => {
      inflight = supabase.rpc('join_queue', { p_time_control: time }).then(({ data, error }) => {
        // Paired in the instant we cancelled: abort so the opponent isn't stuck.
        if (data && state === 'cancelled') return void gameAction(data, 'resign').catch(() => {});
        if (data) return found(data);
        if (error && state === 'waiting') latest.current.onError(error);
      });
    };

    const channel = supabase.channel(`match:${userId}`);
    for (const side of ['white_id', 'black_id']) {
      channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'games', filter: `${side}=eq.${userId}` },
        (payload) => found((payload.new as GameRow).id));
    }
    channel.subscribe();
    join();
    const timer = setInterval(join, 5000);

    const bye = () => {
      if (!latest.current.token) return;
      void fetch(`${restUrl}/rpc/leave_queue`, {
        method: 'POST', keepalive: true, body: '{}',
        headers: { ...restHeaders(latest.current.token), 'Content-Type': 'application/json' },
      });
    };
    window.addEventListener('pagehide', bye);
    return () => {
      const cancelled = state === 'waiting';
      if (cancelled) state = 'cancelled';
      setSince(null);
      clearInterval(timer);
      window.removeEventListener('pagehide', bye);
      void supabase.removeChannel(channel);
      if (cancelled) void inflight.then(() => supabase.rpc('leave_queue'));
    };
  }, [time, userId, navigate]);

  return since;
}
