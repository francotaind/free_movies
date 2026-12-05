// My List: titles saved to watch later, kept in this browser's localStorage
// (and in the account, when signed in; see sync.js).
import { createEmitter, createTombstones, mergeRows } from './changes.js';

const STORAGE_KEY = 'fm:mylist:v1';
const MAX_ITEMS = 500;

export function createMyList(storage, now = () => Date.now()) {
  const changes = createEmitter();
  const tombs = createTombstones(storage, 'fm:mylist:deleted:v1');
  const keyOf = (mediaType, id) => `${mediaType}:${id}`;

  function read() {
    try {
      const data = JSON.parse(storage.getItem(STORAGE_KEY));
      return Array.isArray(data) ? data.filter((item) => item && item.id && item.mediaType) : [];
    } catch (error) {
      return [];
    }
  }

  function write(items) {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS))); } catch (error) { /* full or blocked */ }
  }

  const same = (item, mediaType, id) => item.mediaType === mediaType && item.id === id;

  /** Saved titles, most recently added first. */
  function all() {
    return read().sort((a, b) => b.addedAt - a.addedAt);
  }

  function has(mediaType, id) {
    return read().some((item) => same(item, mediaType, id));
  }

  /** Add the title if it isn't saved, remove it if it is. Returns true when saved. */
  function toggle(mediaType, id, details = {}) {
    const items = read();
    const index = items.findIndex((item) => same(item, mediaType, id));
    const key = keyOf(mediaType, id);
    if (index >= 0) {
      items.splice(index, 1);
      write(items);
      tombs.set([key], now());
      changes.emit([key]);
      return false;
    }
    const at = now();
    items.unshift({
      mediaType, id,
      title: details.title || 'Untitled',
      posterPath: details.posterPath || null,
      backdropPath: details.backdropPath || null,
      year: details.year || '',
      addedAt: at,
      updatedAt: at,
    });
    write(items);
    tombs.drop([key]);
    changes.emit([key]);
    return true;
  }

  function remove(mediaType, id) {
    if (has(mediaType, id)) toggle(mediaType, id);
  }

  // --- For the account sync ---------------------------------------------------

  function asMap() {
    return Object.fromEntries(read().map((item) => [keyOf(item.mediaType, item.id), item]));
  }

  function rowFor(key) {
    const item = asMap()[key];
    if (item) return { key, data: item, updatedAt: item.updatedAt || item.addedAt || now(), deleted: false };
    const at = tombs.all()[key];
    return at ? { key, data: null, updatedAt: at, deleted: true } : null;
  }

  function rows() {
    const map = asMap();
    return [...Object.keys(map), ...Object.keys(tombs.all()).filter((key) => !map[key])].map(rowFor).filter(Boolean);
  }

  function merge(incoming) {
    const map = asMap();
    const deleted = tombs.all();
    const changed = mergeRows(map, deleted, incoming, (item) => item.updatedAt || item.addedAt);
    if (changed.length) {
      write(Object.values(map).filter((item) => item && item.id && item.mediaType).sort((a, b) => b.addedAt - a.addedAt));
      tombs.replace(deleted);
    }
    return changed;
  }

  function wipe() {
    write([]);
    tombs.clear();
  }

  return { all, has, toggle, remove, onChange: changes.on, rowFor, rows, merge, wipe };
}
