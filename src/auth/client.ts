// The Supabase client and the sign-in calls. Works on the website and inside the Android app.
//
// Website: Google sends the browser back to the page with ?code=..., which the client
// exchanges for a session on load.
// Android: Google opens in the system browser and returns through the deep link
// com.astra.spaceflightbuilder://auth-callback?code=..., handled in listenForNativeCallback.

import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const NATIVE_REDIRECT = 'com.astra.spaceflightbuilder://auth-callback';

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
      })
    : null;

function client(): SupabaseClient {
  if (!supabase) throw new Error('Sign-in is not set up: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are missing.');
  return supabase;
}

/** What an OAuth or email-link return URL carries: a code to exchange, or an error to show. */
export function parseAuthCallback(href: string): { code?: string; error?: string } {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return {};
  }
  const hash = new URLSearchParams(u.hash.replace(/^#/, ''));
  const get = (name: string) => u.searchParams.get(name) ?? hash.get(name) ?? undefined;
  const error = get('error_description') ?? get('error');
  if (error) return { error: error.replace(/\+/g, ' ') };
  const code = get('code');
  return code ? { code } : {};
}

export async function currentSession(): Promise<Session | null> {
  const { data } = await client().auth.getSession();
  return data.session;
}

export function onSignedIn(cb: (session: Session) => void): () => void {
  const { data } = client().auth.onAuthStateChange((_event, session) => {
    if (session) cb(session);
  });
  return () => data.subscription.unsubscribe();
}

/** Where Google and the confirmation email send people back to: this page, or the app's deep link. */
function returnUrl(): string {
  return Capacitor.isNativePlatform() ? NATIVE_REDIRECT : window.location.origin + window.location.pathname;
}

export async function signInWithGoogle(): Promise<void> {
  await signInWithProvider('google');
}

/**
 * Sign in with Apple. App Store guideline 4.8 requires it in the iOS app because Google sign-in
 * is offered; the gate shows it on iOS only. Needs the Apple provider switched on in Supabase Auth.
 */
export async function signInWithApple(): Promise<void> {
  await signInWithProvider('apple');
}

/** Whether the Sign in with Apple button is shown (iOS app only). */
export function offersAppleSignIn(platform = Capacitor.getPlatform()): boolean {
  return platform === 'ios';
}

async function signInWithProvider(provider: 'google' | 'apple'): Promise<void> {
  const native = Capacitor.isNativePlatform();
  const { data, error } = await client().auth.signInWithOAuth({
    provider,
    options: { redirectTo: returnUrl(), skipBrowserRedirect: native },
  });
  if (error) throw error;
  if (native && data.url) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: data.url });
  }
}

/** Android and iOS apps: finish a Google or Apple sign-in or an email confirmation when the app is reopened through its deep link. */
export async function listenForNativeCallback(onError: (message: string) => void): Promise<void> {
  if (!Capacitor.isNativePlatform() || !supabase) return;
  const { App } = await import('@capacitor/app');
  const { Browser } = await import('@capacitor/browser');
  await App.addListener('appUrlOpen', async ({ url: opened }) => {
    if (!opened.startsWith(NATIVE_REDIRECT)) return;
    await Browser.close().catch(() => {});
    const { code, error } = parseAuthCallback(opened);
    if (error) return onError(error);
    if (!code) return;
    // A thrown network error or a Supabase error ("invalid flow state") both mean the sign-in
    // did not finish; say that plainly instead of showing raw text or nothing.
    const failed = 'Sign-in did not finish. Try again.';
    try {
      const res = await client().auth.exchangeCodeForSession(code);
      if (res.error) onError(failed);
    } catch {
      onError(failed);
    }
  });
}

export type SignUpResult = 'verify' | 'exists' | 'signed-in';

export async function signUpWithEmail(email: string, password: string): Promise<SignUpResult> {
  const { data, error } = await client().auth.signUp({ email, password, options: { emailRedirectTo: returnUrl() } });
  if (error) throw error;
  if (data.session) return 'signed-in';
  // Supabase hides whether an address is taken: a taken one comes back with no identities.
  if (data.user && data.user.identities && data.user.identities.length === 0) return 'exists';
  return 'verify';
}

/** Sends the confirmation email again. */
export async function resendConfirmation(email: string): Promise<void> {
  const { error } = await client().auth.resend({ type: 'signup', email, options: { emailRedirectTo: returnUrl() } });
  if (error) throw error;
}

/** Returns 'unverified' when the password is right but the address was never confirmed. */
export async function signInWithEmail(email: string, password: string): Promise<'ok' | 'unverified'> {
  const { error } = await client().auth.signInWithPassword({ email, password });
  if (!error) return 'ok';
  if (error.code === 'email_not_confirmed' || /not confirmed/i.test(error.message)) return 'unverified';
  throw error;
}

export async function signOut(): Promise<void> {
  await client().auth.signOut();
}

const ROCKET_FILES_BUCKET = 'rocket-files';

/**
 * Local keys tied to the account that go when it is deleted: the consent decision, the cloud
 * sync queue, the guest flag and the usage install id. Rockets saved on this device
 * (sfb.builder.*) and device settings stay, as the delete dialog says.
 */
export function isPersonalKey(key: string): boolean {
  return (
    key.startsWith('sfb.consent') ||
    key.startsWith('sfb.cloud.') ||
    key.startsWith('sfb.import.corrections') || // import fixes, with the file names they were made for
    key.startsWith('sb-') || // anything the sign-in library left behind after signing out
    key === 'astra-guest' ||
    key === 'astra-install-id'
  );
}

/** Signs out on this device and clears the account's local keys. Never throws. */
async function clearLocalAccount(c: SupabaseClient): Promise<void> {
  await c.auth.signOut({ scope: 'local' }).catch(() => {});
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && isPersonalKey(k)) keys.push(k);
    }
    for (const k of keys) window.localStorage.removeItem(k);
    window.sessionStorage.clear();
  } catch {
    // Storage blocked: nothing stored to clear.
  }
}

const OFFLINE = 'You are offline. Connect to the internet and try again.';

function isNetworkError(err: { name?: string; message?: string; status?: number } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.name === 'AuthRetryableFetchError' ||
    err.status === 0 ||
    /failed to fetch|network|load failed/i.test(err.message ?? '')
  );
}

export type DeleteOutcome = 'deleted' | 'already-deleted';

/**
 * Deletes the signed-in account and everything linked to it, then signs out on this device.
 *
 * Order matters, so a failure never leaves half a deletion:
 * 1. a dry run of the server function (supabase/migrations/0005_delete_account.sql) proves it
 *    is installed and the session is valid, before anything is removed;
 * 2. uploaded files are removed through the Storage API (the database cannot remove them);
 * 3. the function deletes the user, which cascades to every table.
 * If the account is already gone (an earlier attempt succeeded but its reply was lost), the
 * device is still signed out and 'already-deleted' is returned. Throws a readable message
 * otherwise.
 */
export async function deleteAccount(): Promise<DeleteOutcome> {
  const c = client();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error(OFFLINE);

  const { data: userData, error: userError } = await c.auth.getUser();
  if (userError || !userData.user) {
    if (isNetworkError(userError)) throw new Error(OFFLINE);
    const e = userError as { status?: number; code?: string; name?: string } | null;
    // Only "this user does not exist" means the account is gone. A rate limit, a server fault or a
    // lapsed sign-in must not be reported as a deletion, nor sign the person out of a live account.
    // (A bare 403 is not enough: the server also answers 403 for a damaged token or a banned account.)
    if (e && (e.status === 404 || e.code === 'user_not_found')) {
      await clearLocalAccount(c);
      return 'already-deleted';
    }
    if (!e || e.name === 'AuthSessionMissingError' || e.status === 400 || e.status === 401 || e.status === 403
      || /^(refresh_token|bad_jwt|session)/.test(e.code ?? '')) {
      throw new Error('Your sign-in has lapsed. Sign in again, then delete the account.');
    }
    throw new Error('Could not check your account just now. Try again in a minute.');
  }
  const uid = userData.user.id;

  const dry = await c.rpc('delete_my_account', { p_dry_run: true });
  if (dry.error) {
    if (dry.error.code === 'PGRST202') {
      throw new Error('Account deletion is not available yet. Ask for it on the support page and we will do it.');
    }
    if (isNetworkError(dry.error as never)) throw new Error(OFFLINE);
    throw new Error('Could not delete your account. Try again, or ask on the support page.');
  }

  const bucket = c.storage.from(ROCKET_FILES_BUCKET);
  let lastPage: string | null = null, repeats = 0;
  for (let pass = 0; ; pass++) {
    const { data: files, error } = await bucket.list(uid, { limit: 100 });
    if (error) throw new Error('Could not reach your uploaded files. Check your connection and try again.');
    // Folders come back with a null id and cannot be removed by name; uploads are flat, so none is expected.
    const paths = (files ?? []).filter((f) => (f as { id?: string | null }).id !== null).map((f) => `${uid}/${f.name}`);
    if (paths.length === 0) break;
    // A remove that reports no error but removes nothing would list the same page for ever.
    // The same page once more can be a listing that has not caught up: wait and look again, once.
    const page = paths.join('|');
    if (page === lastPage) {
      if (++repeats > 1) throw new Error('Could not delete your uploaded files. Try again.');
      await new Promise((r) => setTimeout(r, 400));
    } else repeats = 0;
    if (pass >= 200) throw new Error('Could not delete your uploaded files. Try again.');
    lastPage = page;
    const { error: rmError } = await bucket.remove(paths);
    if (rmError) throw new Error('Could not delete your uploaded files. Try again.');
    if ((files ?? []).length < 100) break;
  }

  const { error } = await c.rpc('delete_my_account', { p_dry_run: false });
  if (error) {
    if (isNetworkError(error as never)) {
      throw new Error('The connection dropped. Try again: if the account was already deleted, you will be signed out.');
    }
    throw new Error('Your uploaded files were removed, but the account was not deleted. Try again.');
  }

  await clearLocalAccount(c);
  return 'deleted';
}
