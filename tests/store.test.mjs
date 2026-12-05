// Run with: npm test (or: node --test)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { esc, html, raw } from '../js/html.js';
import { createStore, minutesLeft, percent, resumeSeconds, watchHash } from '../js/store.js';
import { ago, clock, pageNumber, runtime } from '../js/util.js';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
}

function setup() {
  let time = 1_000_000;
  const store = createStore(fakeStorage(), () => (time += 1000));
  return store;
}

const MATRIX = { title: 'The Matrix', posterPath: '/m.jpg', backdropPath: '/mb.jpg' };
const GOT = { title: 'Game of Thrones', posterPath: '/g.jpg', backdropPath: '/s.jpg' };

test('opening a title records it once and keeps the saved position', () => {
  const store = setup();
  store.recordStart('movie', 603, null, null, MATRIX);
  store.setProgress('movie', 603, null, null, { progress: 1500.4, duration: 8160 });
  store.recordStart('movie', 603, null, null, MATRIX);

  assert.equal(store.all().length, 1);
  const entry = store.get('movie', 603);
  assert.equal(resumeSeconds(entry), 1500);
  assert.equal(percent(entry), 18);
  assert.equal(minutesLeft(entry), 111);
  assert.equal(watchHash(entry), '#/movie/603/watch');
});

test('the first few seconds are not worth resuming', () => {
  const store = setup();
  store.recordStart('movie', 603, null, null, MATRIX);
  store.setProgress('movie', 603, null, null, { progress: 9, duration: 8160 });
  assert.equal(resumeSeconds(store.get('movie', 603)), 0);
});

test('near the end counts as watched, and watching again reopens it', () => {
  const store = setup();
  store.recordStart('movie', 603, null, null, MATRIX);
  let entry = store.setProgress('movie', 603, null, null, { progress: 7700, duration: 8160 });
  assert.equal(entry.completed, true);
  assert.equal(resumeSeconds(entry), 0);
  assert.equal(percent(entry), 100);

  entry = store.setProgress('movie', 603, null, null, { progress: 600, duration: 8160 });
  assert.equal(entry.completed, false);
  assert.equal(resumeSeconds(entry), 600);
});

test('a completed event marks it watched whatever the position', () => {
  const store = setup();
  store.recordStart('movie', 603, null, null, MATRIX);
  assert.equal(store.setProgress('movie', 603, null, null, { progress: 10, duration: 0, finished: true }).completed, true);
});

test('nonsense numbers are made safe', () => {
  const store = setup();
  store.recordStart('movie', 603, null, null, MATRIX);
  for (const progress of [NaN, Infinity, -50, null, 'abc', undefined]) {
    assert.equal(store.setProgress('movie', 603, null, null, { progress, duration: 100 }).progress, 0);
  }
});

test('progress for a title that was never opened is ignored', () => {
  const store = setup();
  assert.equal(store.setProgress('movie', 42, null, null, { progress: 10 }), null);
  assert.equal(store.all().length, 0);
});

test('an episode switched inside the player gets its own entry', () => {
  const store = setup();
  store.recordStart('tv', 1399, 1, 1, GOT);
  const entry = store.setProgress('tv', 1399, 1, 2, { progress: 120, duration: 3300 });
  assert.equal(entry.title, 'Game of Thrones');
  assert.equal(store.episodesOf(1399).length, 2);
  assert.equal(watchHash(entry), '#/tv/1399/1/2');
});

test('continue watching: half-watched titles, newest first, one card per show', () => {
  const store = setup();
  store.recordStart('movie', 603, null, null, MATRIX);
  store.setProgress('movie', 603, null, null, { progress: 1200, duration: 8160 });
  store.recordStart('tv', 1399, 1, 1, GOT);
  store.setProgress('tv', 1399, 1, 1, { progress: 300, duration: 3300 });
  store.recordStart('tv', 1399, 1, 2, GOT);
  store.setProgress('tv', 1399, 1, 2, { progress: 600, duration: 3300 });

  const cards = store.continueWatching();
  assert.deepEqual(cards.map((c) => c.title), ['Game of Thrones', 'The Matrix']);
  assert.equal(cards[0].label, 'S1 E2');
  assert.equal(cards[0].minutesLeft, 45);
  assert.equal(cards[0].hash, '#/tv/1399/1/2');
  assert.equal(cards[1].percent, 15);
});

test('continue watching: a finished movie drops out', () => {
  const store = setup();
  store.recordStart('movie', 603, null, null, MATRIX);
  store.setProgress('movie', 603, null, null, { progress: 8100, duration: 8160, finished: true });
  assert.deepEqual(store.continueWatching(), []);
});

test('continue watching: a finished episode offers the next one', () => {
  const store = setup();
  store.recordStart('tv', 1399, 1, 2, { ...GOT, nextSeason: 2, nextEpisode: 1 });
  store.setProgress('tv', 1399, 1, 2, { progress: 3290, duration: 3300, finished: true });
  const [card] = store.continueWatching();
  assert.equal(card.label, 'Next: S2 E1');
  assert.equal(card.hash, '#/tv/1399/2/1');
  assert.equal(card.percent, 0);
});

test('continue watching: a finished series drops out', () => {
  const store = setup();
  store.recordStart('tv', 1399, 2, 2, { ...GOT, nextSeason: null, nextEpisode: null });
  store.setProgress('tv', 1399, 2, 2, { progress: 3290, duration: 3300, finished: true });
  assert.deepEqual(store.continueWatching(), []);
});

test('remove one entry, a whole show, or everything', () => {
  const store = setup();
  store.recordStart('movie', 603, null, null, MATRIX);
  store.recordStart('tv', 1399, 1, 1, GOT);
  store.recordStart('tv', 1399, 1, 2, GOT);

  store.remove('tv:1399:1:1');
  assert.equal(store.all().length, 2);
  store.removeTitle('tv', 1399);
  assert.deepEqual(store.all().map((e) => e.key), ['movie:603']);
  store.clear();
  assert.equal(store.all().length, 0);
});

test('bad or blocked storage never throws', () => {
  const broken = createStore(fakeStorage({ 'fm:history:v1': '{not json' }));
  assert.deepEqual(broken.all(), []);
  const blocked = createStore({
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
  });
  assert.deepEqual(blocked.all(), []);
  assert.doesNotThrow(() => blocked.recordStart('movie', 603, null, null, MATRIX));
});

test('history is capped, dropping the oldest', () => {
  const store = setup();
  for (let i = 1; i <= 520; i += 1) store.recordStart('movie', i, null, null, { title: `Movie ${i}` });
  const all = store.all();
  assert.equal(all.length, 500);
  assert.equal(all[0].tmdbId, 520);
  assert.equal(store.get('movie', 1), null);
});

test('templates escape everything that is not marked safe', () => {
  const title = '<img src=x onerror=alert(1)> & "friends"';
  const out = html`<a title="${title}">${title}</a>${[html`<b>${'<i>'}</b>`, raw('<hr>')]}${null}${false}${0}`.toString();
  assert.equal(out, `<a title="${esc(title)}">${esc(title)}</a><b>&lt;i&gt;</b><hr>0`);
  assert.ok(!out.includes('<img'));
});

test('formatting helpers', () => {
  assert.equal(clock(754), '12:34');
  assert.equal(clock(5025), '1:23:45');
  assert.equal(clock('junk'), '0:00');
  assert.equal(runtime(134), '2h 14m');
  assert.equal(runtime(45), '45m');
  assert.equal(runtime(120), '2h');
  assert.equal(runtime(null), '');
  assert.equal(ago(1000, 30_000), 'Just now');
  assert.equal(ago(0, 3 * 3600 * 1000), '3 hours ago');
  assert.equal(ago(0, 86400 * 1000), '1 day ago');
  assert.equal(pageNumber('abc'), 1);
  assert.equal(pageNumber('-4'), 1);
  assert.equal(pageNumber('99999'), 500);
  assert.equal(pageNumber('7'), 7);
});

test('VidCore player messages are read in either shape', async () => {
  const { readVidcoreEvent } = await import('../js/servers.js');
  assert.deepEqual(readVidcoreEvent('vidcore:play'), { status: 'playing', progress: null, duration: null });
  assert.deepEqual(readVidcoreEvent({ type: 'vidcore:ended' }), { status: 'completed', progress: null, duration: null });
  assert.deepEqual(readVidcoreEvent({ event: 'vidcore:pause', data: { currentTime: 61.5, duration: 5400 } }),
    { status: 'paused', progress: 61.5, duration: 5400 });
  assert.equal(readVidcoreEvent({ type: 'PLAYER_EVENT' }), null);
  assert.equal(readVidcoreEvent('vidcore:hacked'), null);
  assert.equal(readVidcoreEvent(null), null);
  assert.deepEqual(readVidcoreEvent({ type: 'vidcore:pause', currentTime: 'NaN' }).progress, null);
});

test('player URLs follow each provider', async () => {
  const { embedUrl } = await import('../js/servers.js');
  const vidsrc = { provider: 'vidsrc', host: 'https://vsembed.ru' };
  const vidcore = { provider: 'vidcore', host: 'https://vidcore.org' };
  assert.equal(embedUrl(vidsrc, 'tv', 1399, 1, 2, 300.7), 'https://vsembed.ru/embed/tv/1399/1/2?autoplay=1&autonext=0&startAt=300');
  assert.equal(embedUrl(vidcore, 'movie', 603, null, null, 0), 'https://vidcore.org/embed/movie/603?autoplay=true');
  assert.equal(embedUrl(vidcore, 'tv', 1399, 1, 2, 300), 'https://vidcore.org/embed/tv/1399/1/2?autoplay=true&startAt=300');
});

test('Top 250 ranking: IMDb rating preferred, few votes shrunk, unplayable left out', async () => {
  const { rankShows, sortShows } = await import('../js/top.js');
  const shows = [
    { id: 1, name: 'Many votes', vote_average: 8.6, vote_count: 20000, popularity: 50, first_air_date: '2008-01-20' },
    { id: 2, name: 'Few votes', vote_average: 9.6, vote_count: 40, popularity: 50 },
    { id: 3, name: 'Hot now', vote_average: 8.0, vote_count: 9000, popularity: 900 },
    { id: 4, name: 'Not on VidSrc', vote_average: 9.9, vote_count: 50000, popularity: 900 },
    { id: 5, name: 'No votes', vote_average: 8, vote_count: 0, popularity: 10 },
    { id: 1, name: 'Duplicate', vote_average: 1, vote_count: 1, popularity: 1 },
  ];
  const imdb = new Map([[1, 9.5], [4, false]]);
  const rows = rankShows(shows, imdb);
  assert.deepEqual(rows.map((r) => r.title), ['Many votes', 'Hot now', 'Few votes']);
  assert.equal(rows[0].rating, 9.5);
  assert.equal(rows[0].imdbRating, 9.5);
  assert.equal(rows[1].imdbRating, null);
  assert.equal(rows[0].year, '2008');
  assert.deepEqual(rows.map((r) => r.rank), [1, 2, 3]);
  assert.deepEqual(sortShows(rows, 'rating').map((r) => r.title), ['Few votes', 'Many votes', 'Hot now']);
  assert.deepEqual(sortShows(rows, 'popular').map((r) => r.title), ['Hot now', 'Many votes', 'Few votes']);
  assert.deepEqual(sortShows(rows, 'votes').map((r) => r.title), ['Many votes', 'Hot now', 'Few votes']);
  assert.equal(rankShows(shows, imdb, 2).length, 2);
});

test('Top 250 ranking works for movies (title and release date)', async () => {
  const { rankShows } = await import('../js/top.js');
  const [row] = rankShows([{ id: 9, title: 'A Film', release_date: '1994-09-23', vote_average: 8.7, vote_count: 28000, popularity: 80 }],
    new Map([[9, 9.3]]), 250, 3000);
  assert.equal(row.title, 'A Film');
  assert.equal(row.year, '1994');
  assert.equal(row.rating, 9.3);
});

test('list filters: read from the address, turned into TMDB discover parameters', async () => {
  const { discoverParams, filterQuery, hasFilters, readFilters, activeCount } = await import('../js/filters.js');
  const f = readFilters(new URLSearchParams('genre=28&country=kr&decade=1990&rating=7&runtime=long&lang=ko&sort=latest&page=3&bogus=1'), 'movie');
  assert.deepEqual(f, { genre: '28', provider: '', country: 'KR', decade: '1990', rating: '7', runtime: 'long', lang: 'ko', sort: 'latest' });
  assert.equal(activeCount(f), 6);
  assert.equal(filterQuery(f), 'genre=28&country=KR&decade=1990&rating=7&runtime=long&lang=ko&sort=latest');
  assert.deepEqual(discoverParams(f, 'movie'), {
    with_genres: '28', with_origin_country: 'KR',
    'primary_release_date.gte': '1990-01-01', 'primary_release_date.lte': '1999-12-31',
    'vote_average.gte': '7', 'with_runtime.gte': 121, with_original_language: 'ko',
    sort_by: 'primary_release_date.desc', 'vote_count.gte': 100,
  });
  const tv = discoverParams({ genre: '', country: '', decade: 'old', rating: '', runtime: 'short', lang: '', sort: 'imdb' }, 'tv');
  assert.deepEqual(tv, { 'first_air_date.lte': '1949-12-31', 'with_runtime.lte': 29, sort_by: 'vote_average.desc', 'vote_count.gte': 300 });
  assert.equal(discoverParams(readFilters(new URLSearchParams('sort=votes'), 'movie'), 'movie').sort_by, 'vote_count.desc');
  const latest = discoverParams(readFilters(new URLSearchParams('sort=latest'), 'tv'), 'tv');
  assert.ok(latest['first_air_date.lte'] <= new Date().toISOString().slice(0, 10) + 'z');
  assert.equal(latest['vote_count.gte'], 10);
  const junk = readFilters(new URLSearchParams('genre=abc&country=XX&decade=1993&rating=9.9&runtime=epic&lang=xx&sort=random'), 'tv');
  assert.equal(hasFilters(junk), false);
  assert.equal(junk.sort, 'popular');
  assert.equal(filterQuery(junk), '');
  // A streaming service limits the list to what it carries in the viewer's country.
  const onNetflix = readFilters(new URLSearchParams('provider=8&genre=35'), 'movie');
  assert.equal(onNetflix.provider, '8');
  assert.equal(filterQuery(onNetflix), 'genre=35&provider=8');
  const params = discoverParams(onNetflix, 'movie');
  assert.equal(params.with_watch_providers, '8');
  assert.match(params.watch_region, /^[A-Z]{2}$/);
  assert.equal(readFilters(new URLSearchParams('provider=netflix'), 'movie').provider, '');
});

test('date helpers and channel slugs', async () => {
  const { shortDate, daysFromToday, today } = await import('../js/util.js');
  const { slug } = await import('../js/channels.js');
  assert.equal(daysFromToday(0), today());
  assert.ok(daysFromToday(1) > today() && daysFromToday(-1) < today());
  assert.equal(shortDate(`${new Date().getFullYear()}-12-19`), '19 Dec');
  assert.equal(shortDate('2031-03-05'), '5 Mar 2031');
  assert.equal(shortDate('soon'), '');
  assert.equal(slug('Disney Plus'), 'disney-plus');
  assert.equal(slug('Paramount+'), 'paramount-plus');
  assert.equal(slug('Apple TV+'), 'apple-tv-plus');
});

test('Recent update filters check full TMDB details', async () => {
  const { matchesFilters } = await import('../js/filters.js');
  const movie = { genres: [{ id: 28 }], origin_country: ['KR'], release_date: '1997-05-01', vote_average: 7.4, runtime: 130, original_language: 'ko' };
  const all = { genre: '28', country: 'KR', decade: '1990', rating: '7', runtime: 'long', lang: 'ko', sort: 'updated' };
  assert.equal(matchesFilters(movie, all, 'movie'), true);
  assert.equal(matchesFilters(movie, { ...all, genre: '35' }, 'movie'), false);
  assert.equal(matchesFilters(movie, { ...all, decade: '2000' }, 'movie'), false);
  assert.equal(matchesFilters(movie, { ...all, runtime: 'short' }, 'movie'), false);
  assert.equal(matchesFilters({ ...movie, origin_country: [], production_countries: [{ iso_3166_1: 'KR' }] }, all, 'movie'), true);
  const show = { genres: [], origin_country: ['US'], first_air_date: '1965-01-01', vote_average: 8, episode_run_time: [25], original_language: 'en' };
  assert.equal(matchesFilters(show, { genre: '', country: 'US', decade: '1960', rating: '', runtime: 'short', lang: 'en' }, 'tv'), true);
  assert.equal(matchesFilters(null, all, 'movie'), false);
});

test('My List: add, remove, newest first, survives bad storage', async () => {
  const { createMyList } = await import('../js/mylist.js');
  let t = 0;
  const list = createMyList(fakeStorage(), () => (t += 1));
  assert.equal(list.toggle('movie', 603, { title: 'The Matrix', posterPath: '/m.jpg' }), true);
  assert.equal(list.toggle('tv', 1399, { title: 'Game of Thrones' }), true);
  assert.equal(list.has('movie', 603), true);
  assert.deepEqual(list.all().map((i) => i.title), ['Game of Thrones', 'The Matrix']);
  assert.equal(list.toggle('movie', 603), false);
  assert.equal(list.has('movie', 603), false);
  list.remove('tv', 1399);
  assert.deepEqual(list.all(), []);
  assert.deepEqual(createMyList(fakeStorage({ 'fm:mylist:v1': '{oops' })).all(), []);
});

test('VidSrc autonext is on only when asked', async () => {
  const { embedUrl } = await import('../js/servers.js');
  const vidsrc = { provider: 'vidsrc', host: 'https://vsembed.ru' };
  assert.equal(embedUrl(vidsrc, 'tv', 1399, 1, 2, 0, { autonext: true }), 'https://vsembed.ru/embed/tv/1399/1/2?autoplay=1&autonext=1');
  assert.equal(embedUrl(vidsrc, 'movie', 603, null, null, 0, { autonext: true }), 'https://vsembed.ru/embed/movie/603?autoplay=1');
});

test('account merge: newer entries win, positions judged on their own', async () => {
  const { createStore, combineEntries } = await import('../js/store.js');
  let t = Date.now();
  const store = createStore(fakeStorage(), () => (t += 1000));
  store.recordStart('movie', 603, null, null, MATRIX);
  store.setProgress('movie', 603, null, null, { progress: 1500, duration: 6000 });
  const mine = store.get('movie', 603);

  // Another device moved the position later.
  const theirs = { ...mine, progress: 2400, updatedAt: mine.updatedAt + 5000, progressAt: mine.updatedAt + 5000 };
  // Then this device merely reopened the title (newer updatedAt, old position).
  t = mine.updatedAt + 9000;
  store.recordStart('movie', 603, null, null, MATRIX);
  const changed = store.merge([{ key: 'movie:603', data: theirs, updatedAt: theirs.updatedAt, deleted: false }]);
  assert.deepEqual(changed, ['movie:603']);
  assert.equal(store.get('movie', 603).progress, 2400, 'newer position kept');
  assert.equal(store.get('movie', 603).updatedAt, mine.updatedAt + 10000, 'still most recently opened here');

  // Nothing new: no change.
  assert.deepEqual(store.merge([{ key: 'movie:603', data: theirs, updatedAt: theirs.updatedAt, deleted: false }]), []);

  // A newer removal from elsewhere wins; an older one doesn't.
  assert.deepEqual(store.merge([{ key: 'movie:603', data: null, updatedAt: 1, deleted: true }]), []);
  assert.deepEqual(store.merge([{ key: 'movie:603', data: null, updatedAt: t + 99999, deleted: true }]), ['movie:603']);
  assert.equal(store.get('movie', 603), null);
  assert.deepEqual(store.rows().map((r) => [r.key, r.deleted]), [['movie:603', true]]);

  // Local removals are kept as tombstones for the account.
  store.recordStart('tv', 1399, 1, 1, GOT);
  store.remove('tv:1399:1:1');
  assert.equal(store.rowFor('tv:1399:1:1').deleted, true);
  assert.equal(combineEntries({ a: 1, updatedAt: 5 }, { a: 1, updatedAt: 5 }), null);
});

test('change events fire for every edit, not for merges', async () => {
  const { createStore } = await import('../js/store.js');
  const store = createStore(fakeStorage());
  const seen = [];
  store.onChange((keys) => seen.push(...keys));
  store.recordStart('movie', 603, null, null, MATRIX);
  store.setProgress('movie', 603, null, null, { progress: 30 });
  store.removeTitle('movie', 603);
  store.merge([{ key: 'movie:9', data: { key: 'movie:9', mediaType: 'movie', tmdbId: 9, updatedAt: 5 }, updatedAt: 5, deleted: false }]);
  assert.deepEqual(seen, ['movie:603', 'movie:603', 'movie:603']);
  store.wipe();
  assert.deepEqual(store.all(), []);
});
