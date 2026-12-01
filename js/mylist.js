// My List: titles saved to watch later, kept in this browser's localStorage.

const STORAGE_KEY = 'fm:mylist:v1';
const MAX_ITEMS = 500;

export function createMyList(storage, now = () => Date.now()) {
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
    if (index >= 0) {
      items.splice(index, 1);
      write(items);
      return false;
    }
    items.unshift({
      mediaType, id,
      title: details.title || 'Untitled',
      posterPath: details.posterPath || null,
      backdropPath: details.backdropPath || null,
      year: details.year || '',
      addedAt: now(),
    });
    write(items);
    return true;
  }

  function remove(mediaType, id) {
    write(read().filter((item) => !same(item, mediaType, id)));
  }

  return { all, has, toggle, remove };
}
