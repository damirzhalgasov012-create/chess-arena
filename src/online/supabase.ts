import { createClient, type FunctionRegion, FunctionsHttpError } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

// Run the function beside the database: it queries it several times per move.
const region = (import.meta.env.VITE_SUPABASE_REGION || 'any') as FunctionRegion;

export const configured = !!(url && key);
export const supabase = createClient(url || 'http://localhost', key || 'missing');
export const restHeaders = (token: string) => ({ apikey: key ?? '', Authorization: `Bearer ${token}` });
export const restUrl = `${url}/rest/v1`;

export interface Profile {
  id: string; username: string; avatar: string;
  rating: number; wins: number; losses: number; draws: number;
}
export interface GameRow {
  id: string; white_id: string | null; black_id: string | null;
  time_control: string; rated: boolean; stand: string | null; increment_ms: number; white_ms: number; black_ms: number;
  moves: string[]; status: 'active' | 'finished';
  result: '1-0' | '0-1' | '1/2-1/2' | '*' | null; reason: string | null;
  draw_offer: 'w' | 'b' | null; white_rating: number; black_rating: number;
  white_delta: number | null; black_delta: number | null;
  pgn: string | null; version: number; last_move_at: string; created_at: string;
}

const KNOWN = [
  'not_authenticated', 'illegal_move', 'not_your_turn', 'game_over', 'conflict', 'draw_too_soon',
  'already_in_game', 'no_draw_offer', 'not_found', 'clock_running',
  'invalid_credentials', 'email_not_confirmed', 'user_already_exists', 'email_exists', 'weak_password',
  'email_address_invalid', 'validation_failed', 'over_email_send_rate_limit', 'over_request_rate_limit',
];

/** Maps any backend error to a translation key. */
export function errorKey(e: unknown): string {
  const err = (e ?? {}) as { code?: string; message?: string };
  const code = KNOWN.find((k) => err.code === k || err.message === k);
  if (code) return `errors.${code}`;
  if (err.code === '23505') return 'errors.username_taken';
  if (err.code === '23514') return 'errors.username_invalid';
  if (/fetch|network|Failed to send/i.test(err.message ?? '')) return 'errors.network';
  return 'errors.unknown';
}

export type GameAction = 'move' | 'resign' | 'offer_draw' | 'accept_draw' | 'decline_draw' | 'claim_timeout' | 'accept_mate';

export async function gameAction(id: string, action: GameAction, extra: object = {}): Promise<void> {
  const { error } = await supabase.functions.invoke('game', { region, body: { game_id: id, action, ...extra } });
  if (!error) return;
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => null);
    throw new Error(body?.error ?? 'server_error');
  }
  throw error;
}
