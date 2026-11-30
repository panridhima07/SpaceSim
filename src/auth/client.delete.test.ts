// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// A fake Supabase client that records what deleteAccount asks of it.
const calls: string[] = [];
const fake = vi.hoisted(() => ({
  listPages: [] as Array<Array<{ name: string; id?: string | null }>>,
  rpcError: null as null | { code: string; message: string },
  dryError: null as null | { code: string; message: string },
  userError: null as null | { name?: string; message: string; status?: number; code?: string },
  listFull: false,
  listCalls: 0,
  removeNoop: false,
  removed: [] as string[][],
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getUser: async () =>
        fake.userError ? { data: { user: null }, error: fake.userError } : { data: { user: { id: 'u1' } }, error: null },
      signOut: async () => {
        calls.push('signOut');
        return { error: null };
      },
    },
    storage: {
      from: () => ({
        list: async () => {
          fake.listCalls++;
          if (fake.listFull) return { data: Array.from({ length: 100 }, (_, i) => ({ name: `f${i}`, id: `id${i}` })), error: null };
          return { data: fake.listPages.shift() ?? [], error: null };
        },
        remove: async (paths: string[]) => {
          fake.removed.push(paths);
          return { error: null };
        },
      }),
    },
    rpc: async (name: string, args: { p_dry_run?: boolean }) => {
      calls.push(`rpc:${name}:${args?.p_dry_run ? 'dry' : 'real'}`);
      return { error: args?.p_dry_run ? fake.dryError : fake.rpcError };
    },
  }),
}));

// Node's own (file-less) localStorage can shadow jsdom's: give the window a working one.
if (!window.localStorage) {
  const m = new Map<string, string>();
  const ls = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    get length() {
      return m.size;
    },
  };
  Object.defineProperty(window, 'localStorage', { value: ls, configurable: true });
}

async function load() {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  vi.resetModules();
  return import('./client');
}

beforeEach(() => {
  calls.length = 0;
  fake.listPages = [];
  fake.removed = [];
  fake.rpcError = null;
  fake.dryError = null;
  fake.userError = null;
  fake.listFull = false;
  fake.listCalls = 0;
  window.localStorage.clear();
});

describe('deleteAccount', () => {
  it('removes uploaded files under the user folder, then deletes the account and signs out', async () => {
    fake.listPages = [[{ name: 'a' }, { name: 'b' }]];
    const { deleteAccount } = await load();
    expect(await deleteAccount()).toBe('deleted');
    expect(fake.removed).toEqual([['u1/a', 'u1/b']]);
    expect(calls).toEqual(['rpc:delete_my_account:dry', 'rpc:delete_my_account:real', 'signOut']);
  });

  it('removes no files when the server function is missing, and does not sign out', async () => {
    fake.listPages = [[{ name: 'a' }]];
    fake.dryError = { code: 'PGRST202', message: 'not found' };
    const { deleteAccount } = await load();
    await expect(deleteAccount()).rejects.toThrow(/support page/);
    expect(fake.removed).toEqual([]);
    expect(calls).not.toContain('signOut');
  });

  it('says offline, not signed out, when the user check cannot reach the server', async () => {
    fake.userError = { name: 'AuthRetryableFetchError', message: 'Failed to fetch' };
    const { deleteAccount } = await load();
    await expect(deleteAccount()).rejects.toThrow(/offline/);
    expect(calls).not.toContain('signOut');
  });

  it('signs out when the account is already gone (an earlier reply was lost)', async () => {
    fake.userError = { name: 'AuthApiError', message: 'User not found', status: 404 };
    const { deleteAccount } = await load();
    expect(await deleteAccount()).toBe('already-deleted');
    expect(calls).toEqual(['signOut']);
  });

  it.each([429, 500])('rejects with a try-again message on status %i, without signing out or deleting', async (status) => {
    fake.userError = { name: 'AuthApiError', message: 'x', status };
    const { deleteAccount } = await load();
    await expect(deleteAccount()).rejects.toThrow(/Try again/);
    expect(calls).toEqual([]);
    expect(fake.listCalls).toBe(0);
    expect(fake.removed).toEqual([]);
  });

  it('asks to sign in again when the session is missing, and keeps local keys', async () => {
    window.localStorage.setItem('sfb.consent.v1', '1');
    fake.userError = { name: 'AuthSessionMissingError', message: 'Auth session missing!' };
    const { deleteAccount } = await load();
    await expect(deleteAccount()).rejects.toThrow(/Sign in again/);
    expect(calls).toEqual([]);
    expect(window.localStorage.getItem('sfb.consent.v1')).toBe('1');
  });

  it.each([
    [{ name: 'AuthApiError', message: 'x', status: 403, code: 'user_not_found' }],
    [{ name: 'AuthApiError', message: 'x', code: 'user_not_found' }],
  ])('treats %j as already deleted', async (err) => {
    fake.userError = err;
    const { deleteAccount } = await load();
    expect(await deleteAccount()).toBe('already-deleted');
    expect(calls).toEqual(['signOut']);
  });

  it('gives up when remove reports success but files stay, without the real delete', async () => {
    fake.listFull = true;
    const { deleteAccount } = await load();
    await expect(deleteAccount()).rejects.toThrow(/Could not delete your uploaded files/);
    expect(fake.listCalls).toBeLessThanOrEqual(3); // one repeat is allowed for a listing that lags
    expect(calls).not.toContain('rpc:delete_my_account:real');
  });

  it('does not pass folders to remove, and finishes when only folders are listed', async () => {
    fake.listPages = [[{ name: 'dir', id: null }, { name: 'a', id: 'x' }], [{ name: 'dir', id: null }]];
    const { deleteAccount } = await load();
    expect(await deleteAccount()).toBe('deleted');
    expect(fake.removed).toEqual([['u1/a']]);
  });

  it('removes every page of files: three of 100 then one of 20', async () => {
    const page = (p: number, n: number) => Array.from({ length: n }, (_, i) => ({ name: `p${p}_${i}`, id: `i${p}_${i}` }));
    fake.listPages = [page(0, 100), page(1, 100), page(2, 100), page(3, 20)];
    const { deleteAccount } = await load();
    expect(await deleteAccount()).toBe('deleted');
    expect(fake.removed.length).toBe(4);
    expect(fake.removed.flat().length).toBe(320);
  });
});

describe('isPersonalKey', () => {
  it('clears saved work and ids but keeps device settings', async () => {
    const { isPersonalKey } = await load();
    expect(isPersonalKey('sfb.builder.designs.v1')).toBe(false);
    expect(isPersonalKey('sfb.consent.v1')).toBe(true);
    expect(isPersonalKey('sfb.cloud.pendingDeletes.v1')).toBe(true);
    expect(isPersonalKey('astra-install-id')).toBe(true);
    expect(isPersonalKey('astra-quality')).toBe(false);
    expect(isPersonalKey('astra-usage-off')).toBe(false);
    expect(isPersonalKey('sfb.import.corrections.v1')).toBe(true);
    expect(isPersonalKey('sb-abcd-auth-token')).toBe(true);
    expect(isPersonalKey('sfb.builder.designs')).toBe(false);
  });
});
