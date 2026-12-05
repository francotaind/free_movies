// What the account sync needs from a local store: change notifications, and
// tombstones (when each removed entry was removed), so a removal on one
// device can win over an older copy on another.

export function createEmitter() {
  const listeners = new Set();
  return {
    on(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    emit(keys) { if (keys.length) listeners.forEach((listener) => listener(keys)); },
  };
}

export function createTombstones(storage, storageKey) {
  function read() {
    try {
      const data = JSON.parse(storage.getItem(storageKey));
      return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch (error) {
      return {};
    }
  }
  function write(map) {
    // Keep a month of removals; older ones have long since reached every device.
    const cutoff = Date.now() - 31 * 24 * 60 * 60 * 1000;
    for (const [key, at] of Object.entries(map)) if (!(at > cutoff)) delete map[key];
    try { storage.setItem(storageKey, JSON.stringify(map)); } catch (error) { /* full or blocked */ }
  }
  return {
    all: read,
    set(keys, at) { const map = read(); keys.forEach((key) => { map[key] = at; }); write(map); },
    drop(keys) { const map = read(); let changed = false; keys.forEach((key) => { if (key in map) { delete map[key]; changed = true; } }); if (changed) write(map); },
    replace(map) { write({ ...map }); },
    clear() { try { storage.removeItem(storageKey); } catch (error) { /* blocked */ } },
  };
}

/**
 * Merge rows from the account into a local { key: item } map, newest wins.
 * A row is { key, data, updatedAt, deleted }; `stamp(item)` reads a local
 * item's time. `combine(local, remote)`, if given, merges two live copies
 * (returning the merged item, or null when the local one already wins).
 * Returns the keys that changed locally.
 */
export function mergeRows(items, tombstones, rows, stamp, combine = null) {
  const changed = [];
  for (const row of rows) {
    if (!row || typeof row.key !== 'string') continue;
    const local = items[row.key];
    if (combine && local && row.data && !row.deleted) {
      const merged = combine(local, row.data);
      if (merged) {
        items[row.key] = merged;
        changed.push(row.key);
      }
      continue;
    }
    const localTime = Math.max(local ? stamp(local) || 0 : 0, tombstones[row.key] || 0);
    if (!(row.updatedAt > localTime)) continue;
    if (row.deleted || !row.data) {
      if (local) changed.push(row.key);
      delete items[row.key];
      tombstones[row.key] = row.updatedAt;
    } else {
      items[row.key] = row.data;
      delete tombstones[row.key];
      changed.push(row.key);
    }
  }
  return changed;
}
