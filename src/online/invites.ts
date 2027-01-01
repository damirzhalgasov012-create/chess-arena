import { load, save } from '../lib/storage.ts';
import { supabase } from './supabase.ts';

export interface InviteState {
  status: 'waiting' | 'started' | 'gone';
  game_id?: string; time_control?: string; host?: string; avatar?: string; stand?: string | null; mine?: boolean;
  /** The guest still has to choose a stand. */ choose?: boolean;
}

export async function joinInvite(id: string, stand?: string): Promise<InviteState> {
  const { data, error } = await supabase.rpc('join_invite', { p_id: id, ...(stand && { p_stand: stand }) });
  // A mangled link is simply an invite that doesn't exist.
  if (error?.code === '22P02') return { status: 'gone' };
  if (error) throw error;
  return data as InviteState;
}

/** Points at the home page, the one address every static host serves directly. */
export const inviteLink = (id: string) => `${window.location.origin}${import.meta.env.BASE_URL}?invite=${id}`;

// Remembers the invite while a new player signs up and confirms their email.
const KEY = 'pendingInvite';
const DAY = 24 * 3600_000;
export const rememberInvite = (id: string) => save('local', KEY, { id, at: Date.now() });
export const forgetInvite = () => save('local', KEY, null);
export function pendingInvite(): string | null {
  const saved = load<{ id: string; at: number }>('local', KEY);
  return saved && Date.now() - saved.at < DAY ? saved.id : null;
}
