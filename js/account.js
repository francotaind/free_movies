// Accounts, with Supabase Auth (email and password). Signing in starts the
// sync of watch history and My List; signing out saves what's left, then
// clears this browser's copy so the next person on the device starts fresh.
//
// The Supabase library (~60 KB) loads only when it's needed: on the sign-in
// pages, when returning from an email link, or when a session is saved.
import { SUPABASE_KEY, SUPABASE_URL } from './config.js';
import { createSync } from './sync.js';

const AUTH_STORAGE_KEY = 'fm-auth';

const MESSAGES = [
  [/invalid login credentials/i, "That email and password don't match an account."],
  [/email not confirmed/i, 'Confirm your email first: open the link we sent you, then sign in.'],
  [/already registered|already exists/i, "There's already an account with that email. Sign in instead."],
  [/rate limit|too many|security purposes/i, 'Too many attempts. Wait a minute, then try again.'],
  [/password should be|password is too|weak/i, 'Choose a longer password: at least 8 characters, mixing letters and numbers.'],
  [/invalid.*email|unable to validate email/i, "That email address doesn't look right."],
  [/failed to fetch|network/i, "Couldn't reach the account service. Check your connection and try again."],
];

export function friendlyError(error) {
  const text = (error && (error.message || error.error_description || String(error))) || '';
  const hit = MESSAGES.find(([pattern]) => pattern.test(text));
  return hit ? hit[1] : text || 'Something went wrong. Try again.';
}

/** Where email links should land: this site's own address, without any #route. */
function siteAddress() {
  return `${window.location.origin}${window.location.pathname}`;
}

export function createAccount(local, { onChange = () => {}, onRemoteChange = () => {} } = {}) {
  let client = null;
  let loading = null;
  let user = null;
  let recovering = false; // signed in through a password-reset link
  let linkError = '';     // an email link that failed, to show on the sign-in page
  let syncStatus = { state: 'idle', at: 0 };
  let sync = null;
  let syncedFor = null;   // the user id the sync was started for
  let syncing = null;     // promise of that first sync

  /** Start syncing for a session's user, once. Resolves after the first sync. */
  function ensureSync(session) {
    if (syncedFor !== session.user.id) {
      syncedFor = session.user.id;
      syncing = sync.start(session);
    }
    return syncing;
  }

  function load() {
    if (!loading) {
      loading = import('./vendor/supabase.js').then(({ createClient }) => {
        client = createClient(SUPABASE_URL, SUPABASE_KEY, {
          auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: AUTH_STORAGE_KEY },
        });
        sync = createSync(client, local, {
          onRemoteChange,
          onStatus: (status) => { syncStatus = status; onChange(); },
        });
        client.auth.onAuthStateChange((event, session) => {
          if (event === 'PASSWORD_RECOVERY') recovering = true;
          if (event === 'TOKEN_REFRESHED') sync.setToken(session);
          const next = session ? session.user : null;
          if (next && (!user || user.id !== next.id)) {
            user = next;
            // Supabase asks that no other calls run inside this callback.
            setTimeout(() => ensureSync(session), 0);
          } else if (!next && user) {
            user = null;
            syncedFor = null;
            sync.stop();
          }
          onChange();
        });
        return client;
      }).catch((error) => {
        loading = null;
        throw error;
      });
    }
    return loading;
  }

  /**
   * Start up: load Supabase only if there's a saved session or an email link
   * to finish. Resolves once a signed-in viewer's first sync is done, so the
   * first page shows the account's latest history (the caller caps the wait).
   */
  async function init() {
    const params = new URLSearchParams(window.location.search);
    const fromLink = params.has('code') || params.has('error_description');
    let hasSession = false;
    try { hasSession = Boolean(localStorage.getItem(AUTH_STORAGE_KEY)); } catch (error) { /* blocked */ }
    if (params.has('error_description')) linkError = params.get('error_description');
    if (!fromLink && !hasSession) return;
    let session = null;
    try {
      const sb = await load();
      const { data, error } = await sb.auth.getSession(); // finishes an email-link sign-in, if there is one
      if (error && fromLink && !linkError) linkError = friendlyError(error);
      session = data && data.session;
    } catch (error) {
      if (fromLink && !linkError) linkError = friendlyError(error);
    }
    if (fromLink) {
      // Drop ?code= from the address, keeping the page (#/...) the link went to.
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.hash}`);
    }
    if (session) {
      user = session.user;
      onChange();
      await ensureSync(session);
    }
    onChange();
  }

  async function signIn(email, password) {
    const sb = await load();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  /** Returns 'signed-in', or 'confirm' when the email address must be confirmed first. */
  async function signUp(email, password) {
    const sb = await load();
    const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: siteAddress() } });
    if (error) throw error;
    // With confirmation on, Supabase returns no session (and, for an address
    // already registered, a user with no identities). Either way: check email.
    return data.session ? 'signed-in' : 'confirm';
  }

  async function resetPassword(email) {
    const sb = await load();
    // The link signs them in for a reset; the app then shows the new-password page.
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: siteAddress() });
    if (error) throw error;
  }

  async function updatePassword(password) {
    const sb = await load();
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;
    recovering = false;
    onChange();
  }

  async function signOut() {
    const sb = await load();
    if (sync) await sync.finish(); // save anything still waiting first
    await sb.auth.signOut();
    local.store.wipe();
    local.myList.wipe();
    user = null;
    syncedFor = null;
    recovering = false;
    onChange();
  }

  /** Bring in other devices' changes now, if signed in. */
  function refresh() {
    return user && sync ? sync.refresh() : Promise.resolve();
  }

  return {
    init,
    refresh,
    load,
    signIn,
    signUp,
    resetPassword,
    updatePassword,
    signOut,
    user: () => user,
    recovering: () => recovering,
    syncStatus: () => syncStatus,
    takeLinkError() { const message = linkError; linkError = ''; return message; },
  };
}
