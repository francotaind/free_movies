// Keeps this browser's watch history and My List in step with the signed-in
// account. The browser copy stays the one the pages read; this module copies
// changes up as they happen and brings in changes from other devices.
//
// Rows: { user_id, key, entry|item (jsonb), updated_at (ms), deleted }.
// Whichever copy of an entry is newer wins; removals are kept as
// tombstones (deleted = true) so they spread too.
import { SUPABASE_KEY, SUPABASE_URL } from './config.js';

const PUSH_DELAY = 3000;      // gather changes for a moment before saving
const PUSH_MAX_WAIT = 20000;  // but never sit on them longer than this
const PULL_EVERY = 90000;     // check for other devices' changes while open
const RETRY_AFTER = 30000;
const CLOCK_SLACK = 5 * 60 * 1000; // devices' clocks differ; look back a little
const PAGE = 1000;
const CHUNK = 200;

export function createSync(client, local, { onRemoteChange = () => {}, onStatus = () => {} } = {}) {
  const tables = [
    { name: 'watch_history', column: 'entry', store: local.store, pending: new Set(), lastPulled: 0 },
    { name: 'my_list', column: 'item', store: local.myList, pending: new Set(), lastPulled: 0 },
  ];
  let userId = null;
  let token = null;
  let pushTimer = null;
  let firstPending = 0;
  let pullTimer = null;
  let retryTimer = null;
  let unsubscribes = [];
  let status = { state: 'idle', at: 0 };

  function setStatus(state) {
    status = { state, at: Date.now() };
    onStatus(status);
  }

  const toRow = (table, row) => ({
    user_id: userId, key: row.key, [table.column]: row.deleted ? null : row.data,
    updated_at: Math.round(row.updatedAt), deleted: Boolean(row.deleted),
  });
  const fromRow = (table, row) => ({
    key: row.key, data: row[table.column], updatedAt: Number(row.updated_at), deleted: row.deleted,
  });

  async function fetchRows(table, since) {
    const out = [];
    for (let from = 0; ; from += PAGE) {
      let query = client.from(table.name).select(`key, ${table.column}, updated_at, deleted`)
        .order('updated_at', { ascending: true }).range(from, from + PAGE - 1);
      if (since) query = query.gt('updated_at', since);
      const { data, error } = await query;
      if (error) throw error;
      out.push(...data);
      if (data.length < PAGE) return out;
    }
  }

  async function upsert(table, rows) {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await client.from(table.name).upsert(rows.slice(i, i + CHUNK), { onConflict: 'user_id,key' });
      if (error) throw error;
    }
  }

  /** Bring in other devices' changes. Full on sign-in, then only what's new. */
  async function pull(full = false) {
    const changed = [];
    for (const table of tables) {
      const since = full || !table.lastPulled ? 0 : table.lastPulled - CLOCK_SLACK;
      const rows = await fetchRows(table, since);
      for (const row of rows) table.lastPulled = Math.max(table.lastPulled, Number(row.updated_at));
      const keys = table.store.merge(rows.map((row) => fromRow(table, row)));
      if (keys.length) changed.push(table.name);
      // Merged copies that now differ from the account's, and (on a full pull)
      // anything here the account doesn't have yet, go up.
      const remote = new Map(rows.map((row) => [row.key, row]));
      const ahead = (full ? table.store.rows() : keys.map((key) => table.store.rowFor(key)).filter(Boolean))
        .filter((row) => {
          const theirs = remote.get(row.key);
          if (!theirs) return full;
          return JSON.stringify(row.data) !== JSON.stringify(theirs[table.column]) || Boolean(row.deleted) !== Boolean(theirs.deleted);
        });
      if (ahead.length) await upsert(table, ahead.map((row) => toRow(table, row)));
    }
    if (changed.length) onRemoteChange(changed);
  }

  async function push() {
    clearTimeout(pushTimer);
    pushTimer = null;
    firstPending = 0;
    if (!userId) return;
    const work = tables.map((table) => {
      const keys = [...table.pending];
      table.pending.clear();
      return { table, keys };
    }).filter(({ keys }) => keys.length);
    if (!work.length) return;
    setStatus('saving');
    try {
      for (const { table, keys } of work) {
        const rows = keys.map((key) => table.store.rowFor(key)).filter(Boolean);
        if (rows.length) await upsert(table, rows.map((row) => toRow(table, row)));
      }
      setStatus('synced');
    } catch (error) {
      work.forEach(({ table, keys }) => keys.forEach((key) => table.pending.add(key)));
      setStatus('offline');
      clearTimeout(retryTimer);
      retryTimer = setTimeout(push, RETRY_AFTER);
    }
  }

  function schedule() {
    const now = Date.now();
    if (!firstPending) firstPending = now;
    clearTimeout(pushTimer);
    const wait = Math.min(PUSH_DELAY, Math.max(0, firstPending + PUSH_MAX_WAIT - now));
    pushTimer = setTimeout(push, wait);
  }

  /**
   * Last-moment save as the page closes. The normal path can't finish once
   * the page is going, so post straight to the database with keepalive.
   */
  function pushOnLeave() {
    if (!userId || !token) return;
    for (const table of tables) {
      const rows = [...table.pending].map((key) => table.store.rowFor(key)).filter(Boolean);
      if (!rows.length) continue;
      try {
        fetch(`${SUPABASE_URL}/rest/v1/${table.name}?on_conflict=user_id,key`, {
          method: 'POST',
          keepalive: true,
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify(rows.slice(0, CHUNK).map((row) => toRow(table, row))),
        }).catch(() => {});
        table.pending.clear();
      } catch (error) { /* the next visit catches up */ }
    }
  }

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') pushOnLeave();
    else if (userId) pull().catch(() => {});
  };
  const onOnline = () => { if (userId) { push(); pull().catch(() => {}); } };

  async function start(session) {
    stop();
    userId = session.user.id;
    token = session.access_token;
    unsubscribes = tables.map((table) => table.store.onChange((keys) => {
      keys.forEach((key) => table.pending.add(key));
      schedule();
    }));
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', pushOnLeave);
    window.addEventListener('online', onOnline);
    pullTimer = setInterval(() => { if (document.visibilityState === 'visible') pull().catch(() => {}); }, PULL_EVERY);
    setStatus('saving');
    try {
      await pull(true);
      setStatus('synced');
    } catch (error) {
      setStatus('offline');
    }
  }

  function setToken(session) {
    if (session) token = session.access_token;
  }

  /** Save anything waiting, then stop (signing out). */
  async function finish() {
    if (userId) await push();
    stop();
  }

  function stop() {
    unsubscribes.forEach((off) => off());
    unsubscribes = [];
    clearTimeout(pushTimer);
    clearTimeout(retryTimer);
    clearInterval(pullTimer);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', pushOnLeave);
    window.removeEventListener('online', onOnline);
    tables.forEach((table) => { table.pending.clear(); table.lastPulled = 0; });
    userId = null;
    token = null;
    setStatus('idle');
  }

  /** Check for other devices' changes now (cheap: only what's new). */
  async function refresh() {
    if (!userId) return;
    try { await pull(); } catch (error) { /* offline: carry on with this device's copy */ }
  }

  return { start, finish, stop, setToken, refresh, status: () => status };
}
