// The Movies and Series pages: a filterable, sortable grid. The Filter
// button opens a panel with type, genre, country, decade, rating, length,
// language and sort; choices are applied together and kept in the address.
import {
  activeCount, COUNTRY_OPTIONS, DECADES, discoverParams, filterQuery, hasFilters, LANGUAGES,
  matchesFilters, RATINGS, readFilters, RUNTIMES, SORT_OPTIONS, TYPES,
} from './filters.js';
import { provider } from './channels.js';
import { html } from './html.js';
import { genreNames, normalize, normalizeList, tmdb } from './tmdb.js';
import { empty, grid, ICONS, pager } from './ui.js';
import { pageNumber } from './util.js';
import { feedPage, titleInfo } from './vidsrc.js';

const BASES = { movie: '#/movies', tv: '#/series' };
const label = (list, value) => (list.find(([key]) => key === value) || [])[1] || '';

function hashFor(mediaType, filters, page = 1) {
  const query = filterQuery(filters);
  const parts = [query, page > 1 ? `page=${page}` : ''].filter(Boolean).join('&');
  return parts ? `${BASES[mediaType]}?${parts}` : BASES[mediaType];
}

function optionGroup({ legend, name, options, value, anyLabel, forType = '', hidden = false }) {
  return html`<fieldset class="fgroup" ${forType ? html`data-for="${forType}"` : ''} ${hidden ? html`hidden disabled` : ''}>
    <legend class="fgroup__legend">${legend}</legend>
    <div class="fgroup__opts">
      ${anyLabel ? html`<label class="opt"><input type="radio" name="${name}" value="" ${value ? '' : html`checked`}><span>${anyLabel}</span></label>` : ''}
      ${options.map(([key, text]) => html`<label class="opt"><input type="radio" name="${name}" value="${key}" ${key === value ? html`checked` : ''}><span>${text}</span></label>`)}
    </div>
  </fieldset>`;
}

function panel(mediaType, filters, genres) {
  return html`<form class="filter-panel" id="filter-panel" data-filter-panel hidden aria-label="Filters">
    ${filters.provider ? html`<input type="hidden" name="provider" value="${filters.provider}">` : ''}
    ${optionGroup({ legend: 'Type', name: 'type', options: TYPES, value: mediaType })}
    ${['movie', 'tv'].map((type) => optionGroup({
      legend: 'Genre', name: `genre-${type}`, forType: type, hidden: type !== mediaType, anyLabel: 'All genres',
      options: [...genres[type].entries()].map(([id, name]) => [String(id), name]),
      value: type === mediaType ? filters.genre : '',
    }))}
    ${optionGroup({ legend: 'Country', name: 'country', options: COUNTRY_OPTIONS, value: filters.country, anyLabel: 'All countries' })}
    ${optionGroup({ legend: 'Year', name: 'decade', options: DECADES, value: filters.decade, anyLabel: 'Any year' })}
    ${optionGroup({ legend: 'Rating', name: 'rating', options: RATINGS, value: filters.rating, anyLabel: 'Any rating' })}
    ${['movie', 'tv'].map((type) => optionGroup({
      legend: type === 'tv' ? 'Episode length' : 'Length', name: `runtime-${type}`, forType: type, hidden: type !== mediaType,
      options: RUNTIMES[type], value: type === mediaType ? filters.runtime : '', anyLabel: 'Any length',
    }))}
    ${optionGroup({ legend: 'Language', name: 'lang', options: LANGUAGES, value: filters.lang, anyLabel: 'Any language' })}
    ${optionGroup({ legend: 'Sort by', name: 'sort', options: SORT_OPTIONS, value: filters.sort })}
    <div class="filter-panel__actions">
      <button class="btn btn--play" type="submit">Apply filters</button>
      <button class="btn btn--quiet" type="button" data-filter-reset>Reset</button>
    </div>
  </form>`;
}

/** Removable chips for the filters in use, and the sort. */
function summary(mediaType, filters, genres, service) {
  const chips = [];
  const without = (key) => hashFor(mediaType, { ...filters, [key]: '' });
  const add = (key, text) => chips.push(html`<a class="chip chip--remove" href="${without(key)}" aria-label="Remove filter: ${text}">${text} ${ICONS.close}</a>`);
  if (filters.provider) add('provider', service ? `On ${service.name}` : 'Streaming service');
  if (filters.genre) add('genre', genres[mediaType].get(Number(filters.genre)) || 'Genre');
  if (filters.country) add('country', label(COUNTRY_OPTIONS, filters.country));
  if (filters.decade) add('decade', label(DECADES, filters.decade));
  if (filters.rating) add('rating', `Rated ${label(RATINGS, filters.rating)}`);
  if (filters.runtime) add('runtime', label(RUNTIMES[mediaType], filters.runtime));
  if (filters.lang) add('lang', label(LANGUAGES, filters.lang));
  return html`<div class="filter-summary">
    ${chips}
    ${chips.length > 1 ? html`<a class="filter-summary__clear" href="${hashFor(mediaType, { sort: filters.sort })}">Clear all</a>` : ''}
    <span class="filter-summary__sort">Sorted by ${label(SORT_OPTIONS, filters.sort)}</span>
  </div>`;
}

/** "Recent update": VidSrc's newest additions, filtered here against TMDB details. */
async function recentlyUpdated(mediaType, filters, page) {
  const feed = await feedPage(mediaType === 'tv' ? 'episodes' : 'movies', page);
  if (!feed) {
    const error = new Error('VidSrc feed unavailable');
    error.status = 503;
    throw error;
  }
  const picked = [];
  const seen = new Set();
  for (const row of feed.rows) {
    if (seen.has(row.id)) continue; // a show with several new episodes appears once
    seen.add(row.id);
    picked.push(row);
  }
  const details = await Promise.all(picked.map((row) => tmdb(`/${mediaType}/${row.id}`).catch(() => null)));
  const items = [];
  picked.forEach((row, index) => {
    const detail = details[index];
    if (!matchesFilters(detail, filters, mediaType)) return;
    const entry = normalize(detail, mediaType);
    if (!entry || !(entry.backdrop_path || entry.poster_path)) return;
    entry.tag = mediaType === 'tv' && row.season && row.episode ? `New S${row.season} E${row.episode}` : row.quality;
    items.push(entry);
  });
  return { items, totalPages: Math.min(500, feed.pages) };
}

export async function browse(route, ctx, mediaType) {
  const page = pageNumber(route.query.get('page'));
  const filters = readFilters(route.query, mediaType);
  const [movieGenres, tvGenres, service] = await Promise.all([
    genreNames('movie'), genreNames('tv'), filters.provider ? provider(Number(filters.provider)).catch(() => null) : null,
  ]);
  const genres = { movie: movieGenres, tv: tvGenres };
  if (filters.genre && !genres[mediaType].has(Number(filters.genre))) filters.genre = '';

  let items;
  let totalPages;
  let feedFailed = false;
  if (filters.sort === 'updated') {
    try {
      ({ items, totalPages } = await recentlyUpdated(mediaType, filters, page));
    } catch (error) {
      items = [];
      totalPages = 1;
      feedFailed = true;
    }
  } else {
    const data = await tmdb(`/discover/${mediaType}`, { ...discoverParams(filters, mediaType), page });
    items = normalizeList(data.results, mediaType);
    totalPages = data.total_pages;
  }

  const count = activeCount(filters);
  const heading = mediaType === 'tv' ? 'Series' : 'Movies';
  let results;
  if (items.length) {
    results = html`${grid(items)}${pager(page, totalPages, (p) => hashFor(mediaType, filters, p))}`;
  } else if (feedFailed) {
    results = empty("Recent updates didn't load", "VidSrc's list of new additions isn't responding. Try another sort, or come back in a moment.");
  } else if (filters.sort === 'updated' && page < totalPages) {
    results = html`${empty('Nothing on this page matches', 'Recent updates are checked a page at a time. Try the next page, or loosen the filters.')}
      ${pager(page, totalPages, (p) => hashFor(mediaType, filters, p))}`;
  } else if (hasFilters(filters)) {
    results = empty('Nothing matches these filters', 'Try a wider year, a lower rating, or any language. ',
      html`<br><a class="btn" href="${hashFor(mediaType, { sort: filters.sort })}">Clear filters</a>`);
  } else {
    results = empty('Nothing here yet', 'No titles came back for this list. Try again in a moment.');
  }

  return {
    title: heading,
    body: html`<div class="page browse">
      <div class="page__head"><h1 class="page__title display">${heading}</h1></div>
      <div class="filter-bar">
        <button class="btn btn--small filter-toggle" type="button" data-filter-toggle aria-expanded="false" aria-controls="filter-panel">
          ${ICONS.filter} Filter${count ? html` <span class="filter-toggle__count">${count}</span>` : ''}
        </button>
        ${summary(mediaType, filters, genres, service)}
      </div>
      ${panel(mediaType, filters, genres)}
      ${results}
    </div>`,
    mount(root, isCurrent) {
      const form = root.querySelector('[data-filter-panel]');
      const toggle = root.querySelector('[data-filter-toggle]');
      toggle.addEventListener('click', () => {
        const open = form.hidden;
        form.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        if (open) form.querySelector('input:checked, input').focus();
      });

      // Changing type swaps in that type's genres and lengths.
      const syncType = () => {
        const type = form.elements.type.value;
        form.querySelectorAll('[data-for]').forEach((group) => {
          const on = group.dataset.for === type;
          group.hidden = !on;
          group.disabled = !on;
          if (!on) {
            const any = group.querySelector('input[value=""]');
            if (any) any.checked = true;
          }
        });
      };
      form.addEventListener('change', (event) => { if (event.target.name === 'type') syncType(); });

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const values = new URLSearchParams(new FormData(form));
        const type = values.get('type') === 'tv' ? 'tv' : 'movie';
        // Genres and lengths have one group per type; use the chosen type's.
        values.set('genre', values.get(`genre-${type}`) || '');
        values.set('runtime', values.get(`runtime-${type}`) || '');
        window.location.hash = hashFor(type, readFilters(values, type));
      });
      form.querySelector('[data-filter-reset]').addEventListener('click', () => {
        window.location.hash = BASES[mediaType];
      });

      // Top IMDb: show each card's IMDb rating once VidSrc answers.
      if (filters.sort === 'imdb') {
        root.querySelectorAll('.tile').forEach((card) => {
          const [type, id] = card.dataset.title.split(':');
          titleInfo(type, Number(id)).then((info) => {
            if (!isCurrent() || !info || !info.imdbRating) return;
            const slot = card.querySelector('[data-imdb-slot]');
            slot.textContent = `IMDb ${info.imdbRating.toFixed(1)}`;
            slot.hidden = false;
          });
        });
      }
    },
  };
}
