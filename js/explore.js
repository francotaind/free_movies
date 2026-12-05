// Ways in besides the main lists: streaming services ("channels"), film
// series in watch order, new and upcoming releases, and anime.
import { provider, providerParams, providers, region, regions, setRegion, slug } from './channels.js';
import { collection, featuredCollections } from './collections.js';
import { html } from './html.js';
import { percent } from './store.js';
import { genreNames, img, normalizeList, tmdb } from './tmdb.js';
import { empty, ICONS, playTarget, row, rowShell } from './ui.js';
import { daysFromToday, plural, shortDate, today } from './util.js';

// --- Pieces shared with the home page -------------------------------------------

export function channelHash(p) {
  return `#/channel/${p.id}-${slug(p.name)}`;
}

function channelCard(p) {
  return html`<a class="channel" href="${channelHash(p)}">
    <span class="channel__logo"><img src="${img(p.logo, 'w154')}" alt="" loading="lazy"></span>
    <span class="channel__name">${p.name}</span>
  </a>`;
}

/** The home page's row of services in the viewer's country. */
export async function channelsRow() {
  const list = (await providers()).slice(0, 16);
  if (!list.length) return '';
  return rowShell({ title: 'Channels & apps', more: '#/channels', id: 'channels', kind: ' row--channels', body: list.map(channelCard) });
}

function yearsOf(c) {
  const years = c.parts.filter((p) => !p.upcoming && p.year).map((p) => p.year);
  if (!years.length) return '';
  return years[0] === years[years.length - 1] ? years[0] : `${years[0]}–${years[years.length - 1]}`;
}

function collectionCard(c) {
  const released = c.parts.filter((p) => !p.upcoming).length;
  return html`<a class="collection-card" href="#/collection/${c.id}">
    <span class="collection-card__art">
      ${c.backdrop ? html`<img src="${img(c.backdrop, 'w780')}" alt="" loading="lazy">` : ''}
      <span class="collection-card__text">
        <span class="collection-card__name">${c.name}</span>
        <span class="collection-card__meta">${[plural(released, 'film'), yearsOf(c)].filter(Boolean).join(', ')}</span>
      </span>
    </span>
  </a>`;
}

/** The home page's row of film series. */
export async function collectionsRow() {
  const list = await featuredCollections(14);
  if (!list.length) return '';
  return rowShell({ title: 'Watch in order', more: '#/collections', id: 'watch-in-order', kind: ' row--collections', body: list.map(collectionCard) });
}

/** Movies released to stream or buy in the last two months, most popular first. */
export async function newReleases() {
  const data = await tmdb('/discover/movie', {
    sort_by: 'popularity.desc', region: region(), with_release_type: '4|5',
    'release_date.gte': daysFromToday(-60), 'release_date.lte': today(), 'vote_count.gte': 10,
  });
  return normalizeList(data.results, 'movie');
}

/** Movies coming out in the next four months, most anticipated first, tagged with the date. */
export async function comingSoon() {
  const data = await tmdb('/discover/movie', {
    sort_by: 'popularity.desc', 'primary_release_date.gte': daysFromToday(1), 'primary_release_date.lte': daysFromToday(120),
  });
  return (data.results || []).map((item) => ({ item, list: normalizeList([item], 'movie') }))
    .filter(({ list }) => list.length)
    .map(({ item, list }) => ({ ...list[0], tag: `Out ${shortDate(item.release_date)}` }));
}

// --- Region picker ---------------------------------------------------------------

async function regionPicker() {
  const code = region();
  const list = await regions();
  if (!list.some(([key]) => key === code)) list.unshift([code, code]);
  return html`<label class="field region-picker" title="Which country's catalogues to show">Country
    <select data-region aria-label="Country for streaming catalogues">${list.map(
      ([key, name]) => html`<option value="${key}" ${key === code ? html`selected` : ''}>${name}</option>`,
    )}</select>
  </label>`;
}

function mountRegionPicker(root) {
  const select = root.querySelector('[data-region]');
  if (!select) return;
  select.addEventListener('change', () => {
    setRegion(select.value);
    window.location.reload(); // every list on the page depends on it
  });
}

// --- Channels --------------------------------------------------------------------

export async function channels() {
  const [list, picker] = await Promise.all([providers(), regionPicker()]);
  return {
    title: 'Channels & apps',
    body: html`<div class="page">
      <div class="page__head">
        <h1 class="page__title display">Channels &amp; apps</h1>
        ${picker}
      </div>
      <p class="page__lede">Browse by streaming service. Lists show what each service carries in the country you pick.</p>
      ${list.length
        ? html`<div class="channel-grid">${list.map(channelCard)}</div>`
        : empty('No services listed for this country', 'Pick another country above.')}
    </div>`,
    mount: mountRegionPicker,
  };
}

const CHANNEL_GENRES = {
  movie: [28, 35, 18, 53, 878, 27, 10749, 16, 99],
  tv: [10759, 35, 18, 80, 10765, 16, 99, 10764],
};

export async function channel(route) {
  const id = Number((/^(\d{1,7})/.exec(route.segments[1] || '') || [])[1]);
  const type = route.query.get('type') === 'tv' ? 'tv' : 'movie';
  const code = region();
  const [info, genres, picker] = await Promise.all([provider(id, code), genreNames(type), regionPicker()]);
  if (!info) {
    return { title: 'Not found', body: html`<div class="page">${empty('That service isn\'t listed', 'It may not be available any more. ', html`<br><a class="btn" href="#/channels">See all channels</a>`)}</div>` };
  }

  const dateField = type === 'tv' ? 'first_air_date' : 'primary_release_date';
  const base = providerParams(id, code);
  const listBase = type === 'tv' ? '#/series' : '#/movies';
  const more = (extra = '') => `${listBase}?provider=${id}${extra}`;
  const lists = [
    { title: `Popular on ${info.name}`, params: { sort_by: 'popularity.desc' }, more: more() },
    { title: 'Newest releases', params: { sort_by: `${dateField}.desc`, [`${dateField}.lte`]: today(), 'vote_count.gte': 5 }, more: more('&sort=latest') },
    { title: 'Top rated', params: { sort_by: 'vote_average.desc', 'vote_count.gte': type === 'tv' ? 200 : 500 }, more: more('&sort=imdb') },
    ...CHANNEL_GENRES[type].filter((g) => genres.has(g)).map((g) => ({
      title: genres.get(g), params: { sort_by: 'popularity.desc', with_genres: g }, more: more(`&genre=${g}`),
    })),
  ];
  const answers = await Promise.all(lists.map((list) => tmdb(`/discover/${type}`, { ...base, ...list.params })
    .then((data) => normalizeList(data.results, type)).catch(() => [])));
  const rows = lists.map((list, i) => row({ title: list.title, items: answers[i], more: list.more })).filter(Boolean);
  const tab = (key, label) => html`<a class="chip" href="#/channel/${id}-${slug(info.name)}${key === 'tv' ? '?type=tv' : ''}"
    ${key === type ? html`aria-current="true"` : ''}>${label}</a>`;

  return {
    title: info.name,
    body: html`<div class="page page--rows">
      <div class="page__head channel-head">
        <a class="btn btn--small btn--ghost" href="#/channels">${ICONS.back}<span>All channels</span></a>
        <div class="channel-head__id">
          <span class="channel__logo channel__logo--large"><img src="${img(info.logo, 'w154')}" alt=""></span>
          <h1 class="page__title display">${info.name}</h1>
        </div>
        ${picker}
      </div>
      <div class="tabs" role="group" aria-label="Show">${tab('movie', 'Movies')} ${tab('tv', 'Series')}</div>
    </div>
    <div class="rows">${rows.length ? rows : html`<div class="page">${empty(
      `Nothing listed for ${info.name} here`,
      `TMDB has no ${type === 'tv' ? 'series' : 'movies'} for this service in the country you picked. Try the other tab or another country.`,
    )}</div>`}</div>`,
    mount: mountRegionPicker,
  };
}

// --- Watch in order --------------------------------------------------------------

export async function collections() {
  const list = await featuredCollections();
  return {
    title: 'Watch in order',
    body: html`<div class="page">
      <div class="page__head"><h1 class="page__title display">Watch in order</h1></div>
      <p class="page__lede">Film series with every film in release order, so you can watch them start to finish.</p>
      ${list.length ? html`<div class="collection-grid">${list.map(collectionCard)}</div>` : empty('Collections didn\'t load', 'TMDB isn\'t responding. Try again in a moment.')}
    </div>`,
  };
}

export async function collectionPage(route, ctx) {
  const c = await collection(Number(route.segments[1]));
  const released = c.parts.filter((p) => !p.upcoming);
  // Play next: the film in progress, or the first one not finished.
  const status = (part) => ctx.store.get('movie', part.id);
  const next = released.find((p) => { const e = status(p); return e && !e.completed; })
    || released.find((p) => { const e = status(p); return !e || !e.completed; });
  const doneCount = released.filter((p) => { const e = status(p); return e && e.completed; }).length;

  return {
    title: c.name,
    body: html`<div class="collection">
      <header class="collection__head">
        ${c.backdrop ? html`<div class="collection__art"><img src="${img(c.backdrop, 'w1280')}" alt=""></div>` : ''}
        <div class="collection__intro">
          <a class="btn btn--small btn--ghost" href="#/collections">${ICONS.back}<span>Watch in order</span></a>
          <h1 class="page__title display">${c.name}</h1>
          <p class="collection__meta">${[plural(released.length, 'film'), yearsOf(c), doneCount ? `${doneCount} watched` : ''].filter(Boolean).join(', ')}</p>
          ${c.overview ? html`<p class="collection__overview">${c.overview}</p>` : ''}
          ${next ? html`<a class="btn btn--play" href="${playTarget('movie', next.id, ctx.store).hash}">${ICONS.play}${doneCount || status(next) ? `Continue with ${next.title}` : `Start with ${next.title}`}</a>` : ''}
        </div>
      </header>
      <ol class="collection__list">${c.parts.map((part, index) => {
        const entry = status(part);
        const watched = entry && entry.completed;
        const pct = entry && !watched ? percent(entry) : 0;
        return html`<li class="cpart${watched ? ' cpart--watched' : ''}${part.upcoming ? ' cpart--upcoming' : ''}">
          <span class="cpart__num" aria-hidden="true">${index + 1}</span>
          <a class="cpart__art" href="#/movie/${part.id}" data-title="movie:${part.id}" tabindex="-1" aria-hidden="true">
            ${part.poster_path ? html`<img src="${img(part.poster_path, 'w185')}" alt="" loading="lazy">` : ''}
            ${pct ? html`<span class="progress"><span style="width: ${pct}%"></span></span>` : ''}
          </a>
          <div class="cpart__body">
            <h2 class="cpart__title"><a href="#/movie/${part.id}" data-title="movie:${part.id}">${part.title}</a></h2>
            <p class="cpart__meta">${part.upcoming
              ? (part.releaseDate ? `Out ${shortDate(part.releaseDate)}` : 'Release date to be announced')
              : [part.year, watched ? 'Watched' : '', pct ? `${pct}% watched` : ''].filter(Boolean).join(', ')}</p>
            ${part.overview ? html`<p class="cpart__overview">${part.overview}</p>` : ''}
          </div>
          ${part.upcoming ? '' : html`<a class="btn btn--small${watched ? '' : ' btn--play'} cpart__play" href="${playTarget('movie', part.id, ctx.store).hash}"
              aria-label="${watched ? 'Watch again' : 'Play'}: ${part.title}">${ICONS.play}<span>${watched ? 'Again' : playTarget('movie', part.id, ctx.store).verb}</span></a>`}
        </li>`;
      })}</ol>
    </div>`,
  };
}

// --- Anime -----------------------------------------------------------------------

export async function anime() {
  const ja = { with_genres: 16, with_original_language: 'ja' };
  const lists = [
    { title: 'Popular anime series', type: 'tv', params: { ...ja, sort_by: 'popularity.desc' }, more: '#/series?genre=16&lang=ja' },
    { title: 'Airing now', type: 'tv', params: { ...ja, sort_by: 'popularity.desc', 'air_date.gte': daysFromToday(-14), 'air_date.lte': daysFromToday(7) } },
    { title: 'New series', type: 'tv', params: { ...ja, sort_by: 'popularity.desc', 'first_air_date.gte': daysFromToday(-180), 'first_air_date.lte': today() }, more: '#/series?genre=16&lang=ja&sort=latest' },
    { title: 'Top rated anime', type: 'tv', params: { ...ja, sort_by: 'vote_average.desc', 'vote_count.gte': 300 }, more: '#/series?genre=16&lang=ja&sort=imdb' },
    { title: 'Anime movies', type: 'movie', params: { ...ja, sort_by: 'popularity.desc' }, more: '#/movies?genre=16&lang=ja' },
    { title: 'Top rated anime movies', type: 'movie', params: { ...ja, sort_by: 'vote_average.desc', 'vote_count.gte': 300 }, more: '#/movies?genre=16&lang=ja&sort=imdb' },
  ];
  const answers = await Promise.all(lists.map((list) => tmdb(`/discover/${list.type}`, list.params)
    .then((data) => normalizeList(data.results, list.type)).catch(() => [])));
  if (!answers.some((items) => items.length)) throw new Error('catalogue unavailable');
  return {
    title: 'Anime',
    body: html`<div class="page page--rows"><div class="page__head"><h1 class="page__title display">Anime</h1></div></div>
      <div class="rows">${lists.map((list, i) => row({ title: list.title, items: answers[i], more: list.more }))}</div>`,
  };
}
