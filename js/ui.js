// Building blocks shared by the pages: cards, rows, pagers, episode lists.
import { html } from './html.js';
import { minutesLeft, percent, resumeSeconds } from './store.js';
import { img } from './tmdb.js';
import { runtime, today } from './util.js';

export const ICONS = {
  play: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>`,
  close: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  plus: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  check: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  info: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`,
  back: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>`,
  muted: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zM16 9l5 6M21 9l-5 6"/></svg>`,
  sound: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/></svg>`,
  replay: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v6h6"/><path d="M4.6 15a8 8 0 101.8-8.4L4 10"/></svg>`,
  list: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>`,
  next: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14l10-7zM18 5v14"/></svg>`,
  filter: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>`,
};
export const STAR = html`<span class="star" aria-hidden="true">★</span>`;

export function typeLabel(mediaType) {
  return mediaType === 'tv' ? 'Series' : 'Movie';
}

/** Address of a title's page. Clicking one opens it as a pop-up instead (see app.js). */
export function titleHash(mediaType, id) {
  return `#/${mediaType}/${id}`;
}

/**
 * Where Play should go: a movie's watch page, or for a series the episode to
 * resume, the next one after a finished episode, or S1 E1.
 */
export function playTarget(mediaType, id, store) {
  if (mediaType === 'movie') {
    const entry = store.get('movie', id);
    return { hash: `#/movie/${id}/watch`, verb: resumeSeconds(entry) ? 'Resume' : 'Play' };
  }
  const last = store.episodesOf(id)[0];
  if (last && last.completed && last.nextSeason && last.nextEpisode) {
    return { hash: `#/tv/${id}/${last.nextSeason}/${last.nextEpisode}`, verb: `Play S${last.nextSeason} E${last.nextEpisode}` };
  }
  if (last && !last.completed) {
    return { hash: `#/tv/${id}/${last.season}/${last.episode}`, verb: `${resumeSeconds(last) ? 'Resume' : 'Play'} S${last.season} E${last.episode}` };
  }
  return { hash: `#/tv/${id}/1/1`, verb: 'Play' };
}

/** The data a hover preview needs, kept on the card itself. */
function previewData(item) {
  return html`data-preview data-type="${item.media_type}" data-id="${item.id}" data-name="${item.title}"
    data-year="${item.year || ''}" data-rating="${item.rating || ''}" data-genres="${(item.genre_ids || []).join(',')}"
    data-backdrop="${item.backdrop_path || ''}" data-poster="${item.poster_path || ''}"`;
}

/** A wide 16:9 card: artwork with the title over it. */
export function tile(item, extra = '') {
  const art = item.backdrop_path || item.poster_path;
  return html`<a class="tile" href="${titleHash(item.media_type, item.id)}" data-title="${item.media_type}:${item.id}" ${previewData(item)}>
    <span class="tile__art${item.backdrop_path ? '' : ' tile__art--poster'}">
      ${art ? html`<img src="${img(art, item.backdrop_path ? 'w500' : 'w342')}" alt="" loading="lazy">` : ''}
      <span class="tile__name">${item.title}</span>
      ${item.tag ? html`<span class="tile__tag${item.tag === 'CAM' ? ' tile__tag--low' : ''}">${item.tag}</span>` : ''}
      <span class="tile__imdb" data-imdb-slot hidden></span>
    </span>
    ${extra}
  </a>`;
}

export function arrows(label) {
  return {
    prev: html`<button class="row__arrow row__arrow--prev" type="button" data-row-prev aria-label="Scroll ${label} back" hidden>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>`,
    next: html`<button class="row__arrow row__arrow--next" type="button" data-row-next aria-label="Scroll ${label} forward" hidden>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`,
  };
}

/** A sideways-scrolling row around any cards: `kind` adds a modifier class. */
export function rowShell({ title, more, id, kind = '', body, extra = '' }) {
  const arrow = arrows(title);
  return html`<section class="row${kind}" data-row ${id ? html`id="${id}"` : ''}>
    <div class="row__head">
      <h2 class="row__title">${title}</h2>
      ${more ? html`<a class="row__more" href="${more}">See all</a>` : ''}
      ${extra}
    </div>
    ${arrow.prev}
    <div class="row__track" data-row-track>${body}</div>
    ${arrow.next}
  </section>`;
}

/** A sideways-scrolling row of wide cards. */
export function row({ title, items, more, id = '' }) {
  if (!items || !items.length) return '';
  return rowShell({ title, more, id, body: items.map((item) => tile(item)) });
}

/** A Top 10 row: big outlined numbers beside posters. */
export function top10Row({ title, items, id = '' }) {
  const top = (items || []).filter((item) => item.poster_path).slice(0, 10);
  if (!top.length) return '';
  return rowShell({
    title, id, kind: ' row--top10',
    body: top.map((item, index) => html`<a class="top10" href="${titleHash(item.media_type, item.id)}"
        data-title="${item.media_type}:${item.id}" ${previewData(item)}>
      <span class="top10__num" aria-hidden="true">${index + 1}</span>
      <span class="top10__art"><img src="${img(item.poster_path, 'w342')}" alt="" loading="lazy"></span>
      <span class="visually-hidden">Number ${index + 1}: ${item.title}</span>
    </a>`),
  });
}

export function grid(items) {
  return html`<div class="tile-grid">${items.map((item) => tile(item))}</div>`;
}

export function progressBar(value, label = true) {
  if (!value) return '';
  return label
    ? html`<div class="progress" role="img" aria-label="${value}% watched"><span style="width: ${value}%"></span></div>`
    : html`<span class="progress"><span style="width: ${value}%"></span></span>`;
}

export function pager(page, totalPages, hashFor) {
  const last = Math.min(500, totalPages || 1);
  if (page <= 1 && page >= last) return '';
  return html`<nav class="pager" aria-label="Pages">
    ${page > 1 ? html`<a class="btn btn--small" href="${hashFor(page - 1)}">Previous</a>` : html`<a class="btn btn--small" aria-disabled="true">Previous</a>`}
    <span>Page ${page}</span>
    ${page < last ? html`<a class="btn btn--small" href="${hashFor(page + 1)}">Next</a>` : html`<a class="btn btn--small" aria-disabled="true">Next</a>`}
  </nav>`;
}

export function empty(heading, text, action = '') {
  return html`<p class="empty"><strong>${heading}</strong>${text}${action}</p>`;
}

/** The My List button: a round + that turns into a check once saved. */
export function myListButton(item, saved, { large = false } = {}) {
  return html`<button class="round-btn${large ? ' round-btn--large' : ''}" type="button" data-action="toggle-list"
      data-type="${item.media_type}" data-id="${item.id}" data-name="${item.title}" data-year="${item.year || ''}"
      data-poster="${item.poster_path || ''}" data-backdrop="${item.backdrop_path || ''}"
      aria-pressed="${saved ? 'true' : 'false'}" aria-label="${saved ? 'Remove from My List' : 'Add to My List'}" title="${saved ? 'Remove from My List' : 'Add to My List'}">
    <span class="round-btn__off">${ICONS.plus}</span><span class="round-btn__on">${ICONS.check}</span>
  </button>`;
}

// --- Episodes ---------------------------------------------------------------------

export function aired(airDate) {
  return !airDate || airDate <= today();
}

/** Real seasons only: no specials, nothing empty. */
export function realSeasons(show) {
  return (show.seasons || []).filter((s) => s.season_number > 0 && s.episode_count > 0);
}

export function shapeEpisodes(seasonData) {
  return ((seasonData && seasonData.episodes) || []).map((ep) => ({
    number: ep.episode_number,
    name: ep.name || `Episode ${ep.episode_number}`,
    overview: ep.overview || '',
    still: ep.still_path || null,
    runtime: ep.runtime || 0,
    airDate: ep.air_date || '',
    aired: aired(ep.air_date),
  }));
}

export function watchedMap(store, tmdbId) {
  const map = new Map();
  for (const entry of store.episodesOf(tmdbId)) map.set(`${entry.season}:${entry.episode}`, entry);
  return map;
}

export function episodeList({ showId, season, episodes, watched, current = 0, overview = true }) {
  if (!episodes.length) return html`<p class="empty">Episodes for this season didn't load. Try again in a moment.</p>`;
  return html`<ol class="episodes">${episodes.map((ep) => {
    const entry = watched.get(`${season}:${ep.number}`);
    const left = minutesLeft(entry);
    const inner = html`
      <span class="episode__num">${ep.number}</span>
      <span class="episode__still">
        ${ep.still ? html`<img src="${img(ep.still, 'w300')}" alt="" loading="lazy">` : ''}
        ${ep.aired ? html`<span class="episode__play" aria-hidden="true">${ICONS.play}</span>` : ''}
        ${progressBar(percent(entry), false)}
      </span>
      <span class="episode__text">
        <span class="episode__name">
          <span>${ep.name}</span>
          ${ep.runtime ? html`<span class="episode__meta">${runtime(ep.runtime)}</span>` : ''}
        </span>
        ${!ep.aired ? html`<span class="episode__status">Airs ${ep.airDate}</span>`
          : ep.number === current ? html`<span class="episode__status watched-mark">Playing now</span>`
          : entry && entry.completed ? html`<span class="episode__status watched-mark">Watched</span>`
          : left ? html`<span class="episode__status watched-mark">${left} min left</span>` : ''}
        ${overview && ep.overview ? html`<span class="episode__overview">${ep.overview}</span>` : ''}
      </span>`;
    return html`<li class="episode${ep.number === current ? ' is-current' : ''}${ep.aired ? '' : ' episode--soon'}">
      ${ep.aired
        ? html`<a class="episode__link" href="#/tv/${showId}/${season}/${ep.number}" ${ep.number === current ? html`aria-current="true"` : ''}>${inner}</a>`
        : html`<div class="episode__link">${inner}</div>`}
    </li>`;
  })}</ol>`;
}
