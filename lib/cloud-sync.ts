import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DotSession } from '@dot-workspace/dot-id';
import {
  hasLedgerContent,
  normalizeLedgerState,
  type LedgerState,
} from './ledger';

interface CloudLedgerRow {
  user_id: string;
  state: Partial<LedgerState> | null;
  updated_at: number;
}

export type SyncStatus =
  | 'offline'
  | 'unconfigured'
  | 'syncing'
  | 'synced'
  | 'setup-required'
  | 'error';

export function isCloudSyncConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

function clientFor(accessToken: string): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return null;
  return createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('dot_ledger') && msg.includes('does not exist'))
  );
}

export async function pushLedgerToCloud(
  session: DotSession,
  state: LedgerState,
): Promise<{ ok: boolean; setupRequired?: boolean; error?: string }> {
  const db = clientFor(session.accessToken);
  if (!db) return { ok: false, error: 'Cloud sync env vars missing' };

  const updatedAt = state.updatedAt && state.updatedAt > 0 ? state.updatedAt : Date.now();
  const payload: CloudLedgerRow = {
    user_id: session.user.id,
    state: { ...state, updatedAt },
    updated_at: updatedAt,
  };

  const { error } = await db
    .from('dot_ledger')
    .upsert(payload, { onConflict: 'user_id' });

  if (error) {
    if (isMissingTableError(error)) {
      return { ok: false, setupRequired: true, error: 'Create dot_ledger table in Supabase' };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncLedgerWithCloud(
  session: DotSession,
  localState: LedgerState,
): Promise<{
  state: LedgerState;
  status: SyncStatus;
  direction?: 'pulled' | 'pushed' | 'noop';
  error?: string;
}> {
  const db = clientFor(session.accessToken);
  if (!db) return { state: localState, status: 'unconfigured' };

  const { data, error } = await db
    .from('dot_ledger')
    .select('user_id, state, updated_at')
    .eq('user_id', session.user.id)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return {
        state: localState,
        status: 'setup-required',
        error: 'Run supabase/dot-ledger.sql in Supabase SQL Editor',
      };
    }
    return { state: localState, status: 'error', error: error.message };
  }

  const row = data as CloudLedgerRow | null;
  const localHas = hasLedgerContent(localState);
  const localUpdated = localState.updatedAt || 0;

  if (!row || !row.state) {
    if (localHas) {
      const stamped: LedgerState = { ...localState, updatedAt: localUpdated || Date.now() };
      const pushed = await pushLedgerToCloud(session, stamped);
      if (!pushed.ok) {
        return {
          state: localState,
          status: pushed.setupRequired ? 'setup-required' : 'error',
          error: pushed.error,
        };
      }
      return { state: stamped, status: 'synced', direction: 'pushed' };
    }
    return { state: localState, status: 'synced', direction: 'noop' };
  }

  const cloudState = normalizeLedgerState({
    ...row.state,
    updatedAt: Number(row.updated_at) || row.state.updatedAt || 0,
  });
  const cloudHas = hasLedgerContent(cloudState);
  const cloudUpdated = cloudState.updatedAt || 0;

  // Empty local device + non-empty cloud -> pull cloud
  if (!localHas && cloudHas) {
    return { state: cloudState, status: 'synced', direction: 'pulled' };
  }
  // Non-empty local + empty cloud -> push local
  if (localHas && !cloudHas) {
    const stamped: LedgerState = { ...localState, updatedAt: localUpdated || Date.now() };
    const pushed = await pushLedgerToCloud(session, stamped);
    return pushed.ok
      ? { state: stamped, status: 'synced', direction: 'pushed' }
      : { state: localState, status: 'error', error: pushed.error };
  }
  // Both have data -> newer timestamp wins
  if (cloudUpdated > localUpdated) {
    return { state: cloudState, status: 'synced', direction: 'pulled' };
  }
  if (localUpdated > cloudUpdated) {
    const pushed = await pushLedgerToCloud(session, localState);
    return pushed.ok
      ? { state: localState, status: 'synced', direction: 'pushed' }
      : { state: localState, status: 'error', error: pushed.error };
  }

  return { state: localState, status: 'synced', direction: 'noop' };
}
