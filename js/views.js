// One function per page. Each takes (route, ctx) where ctx is { store,
// myList }, and returns { title, body, mount, hero, fullscreen, redirect }:
// `body` is the page's HTML, `mount(root, isCurrent, wire)` (optional) wires
// up anything live and may return a cleanup function.
import { browse } from './browse.js';
import { COUNTRIES, SERVERS } from './config.js';
import { html } from './html.js';
import { mountPlayer } from './player.js';
import { watchRotation } from './rotate.js';
import { isEpisode, minutesLeft, percent, resumeSeconds, watchHash } from './store.js';
import { genreNames, img, normalizeList, pickLogo, pickTrailer, tmdb } from './tmdb.js';
import { titleContent } from './title.js';
import { SORTS, sortShows, TOP_SIZE, topShows } from './top.js';
import { mountTrailer } from './trailer.js';
import {
  arrows, empty, episodeList, grid, ICONS, playTarget, progressBar, realSeasons, row, shapeEpisodes,
  STAR, titleHash, top10Row, watchedMap,
} from './ui.js';
import { ago, clock } from './util.js';
import { latestMovies } from './vidsrc.js';
import { channelsRow, collectionsRow, comingSoon, newReleases } from './explore.js';

export function failed(route) {
  return {
    title: 'Something went wrong',
    body: html`<div class="page">${empty(
      "This page didn't load",
      "TMDB isn't responding, or you're offline. ",
      html`<br><a class="btn" href="${route.hash}" data-action="retry">Try again</a>`,
    )}</div>`,
  };
}

export function notFound() {
  return {
    title: 'Not found',
    body: html`<div class="page">${empty(
      "That page doesn't exist",
      'The title may have been removed, or the address is mistyped. ',
      html`<br><a class="btn btn--play" href="#/">Go to the home page</a>`,
    )}</div>`,
  };
}

// --- Home -----------------------------------------------------------------------

function continueRow(cards) {
  if (!cards.length) return '';
  const arrow = arrows('continue watching');
  return html`<section class="row row--resume" data-row id="continue-watching">
    <div class="row__head">
      <h2 class="row__title">Continue watching</h2>
      <a class="row__more" href="#/history">Watch history</a>
    </div>
    ${arrow.prev}
    <div class="row__track" data-row-track>${cards.map((item) => html`<article class="resume-card">
      <a class="resume-card__link" href="${item.hash}">
        <span class="resume-card__art${item.isPoster ? ' resume-card__art--poster' : ''}">
          ${item.imagePath ? html`<img src="${img(item.imagePath, 'w500')}" alt="" loading="lazy">` : ''}
          <span class="tile__name">${item.title}</span>
          <span class="resume-card__play" aria-hidden="true">${ICONS.play}</span>
          ${progressBar(item.percent)}
        </span>
        <span class="resume-card__sub">${[item.label, item.minutesLeft ? `${item.minutesLeft} min left` : ''].filter(Boolean).join(', ') || 'Pick up where you stopped'}</span>
      </a>
      <button class="icon-btn resume-card__remove" type="button" data-action="forget-title" data-type="${item.mediaType}" data-id="${item.tmdbId}"
              aria-label="Remove ${item.title} from continue watching" title="Remove">${ICONS.close}</button>
    </article>`)}</div>
    ${arrow.next}
  </section>`;
}

function myListItems(myList) {
  return myList.all().map((saved) => ({
    media_type: saved.mediaType, id: saved.id, title: saved.title, year: saved.year,
    poster_path: saved.posterPath, backdrop_path: saved.backdropPath, genre_ids: [],
  }));
}

export async function home(route, ctx) {
  const paths = {
    trending: '/trending/all/day', topMovies: '/trending/movie/day', topSeries: '/trending/tv/day',
    movies: '/movie/popular', series: '/tv/popular', cinemas: '/movie/now_playing', rated: '/movie/top_rated',
  };
  const keys = Object.keys(paths);
  const [answers, fresh, soon] = await Promise.all([
    Promise.all(keys.map((key) => tmdb(paths[key]).catch(() => null))),
    newReleases().catch(() => []),
    comingSoon().catch(() => []),
  ]);
  const data = Object.fromEntries(keys.map((key, i) => [key, (answers[i] && answers[i].results) || []]));
  if (!data.trending.length && !data.movies.length && !data.series.length) throw new Error('catalogue unavailable');

  const trending = normalizeList(data.trending);
  const featured = trending.filter((t) => t.backdrop_path && t.overview).slice(0, 5);
  const hero = featured.length ? featured[Math.floor(Date.now() / 86400000) % featured.length] : null;
  // The hero's trailer and title logo.
  const heroExtra = hero
    ? await tmdb(`/${hero.media_type}/${hero.id}`, { append_to_response: 'videos,images', include_image_language: 'en,null' }).catch(() => null)
    : null;
  const logo = heroExtra && pickLogo(heroExtra.images);
  const trailerKey = heroExtra && pickTrailer(heroExtra.videos);

  const heroHtml = hero ? html`<section class="hero" data-trailer-host>
    <div class="hero__art"><img src="${img(hero.backdrop_path, 'w1280')}" alt=""></div>
    <div class="trailer" data-trailer></div>
    <div class="hero__body">
      <h1 class="hero__title">${logo
        ? html`<img class="hero__logo" src="${img(logo, 'w500')}" alt="${hero.title}">`
        : html`<span class="display">${hero.title}</span>`}</h1>
      <p class="hero__overview">${hero.overview}</p>
      <div class="hero__actions">
        <a class="btn btn--play" href="${playTarget(hero.media_type, hero.id, ctx.store).hash}">${ICONS.play}Play</a>
        <a class="btn" href="${titleHash(hero.media_type, hero.id)}" data-title="${hero.media_type}:${hero.id}">More info</a>
      </div>
    </div>
    <button class="round-btn round-btn--large hero__sound" type="button" data-trailer-sound hidden></button>
  </section>` : '';

  return {
    title: '',
    hero: Boolean(hero),
    body: html`${heroHtml}
      <div class="rows">
        ${continueRow(ctx.store.continueWatching())}
        ${row({ title: 'My List', items: myListItems(ctx.myList), more: '#/mylist', id: 'my-list' })}
        <div data-channels></div>
        ${top10Row({ title: 'Top 10 series today', items: normalizeList(data.topSeries, 'tv', 'poster'), id: 'top10-series' })}
        ${row({ title: 'Trending now', items: trending, id: 'trending' })}
        <div data-just-added></div>
        ${row({ title: 'New releases', items: fresh, more: '#/movies?sort=latest', id: 'new-releases' })}
        ${row({ title: 'Coming soon', items: soon, id: 'coming-soon' })}
        <div data-collections></div>
        ${row({ title: 'Popular movies', items: normalizeList(data.movies, 'movie'), more: '#/movies' })}
        ${top10Row({ title: 'Top 10 movies today', items: normalizeList(data.topMovies, 'movie', 'poster'), id: 'top10-movies' })}
        ${row({ title: 'Popular series', items: normalizeList(data.series, 'tv'), more: '#/series' })}
        ${row({ title: 'In cinemas now', items: normalizeList(data.cinemas, 'movie') })}
        ${row({ title: 'Top rated', items: normalizeList(data.rated, 'movie'), more: '#/top/movies' })}
      </div>`,
    mount(root, isCurrent, wire) {
      const cleanups = [];
      const heroEl = root.querySelector('.hero');
      if (heroEl) cleanups.push(mountTrailer(heroEl, trailerKey));
      // The VidSrc feed is slower than TMDB, so it joins the page when it arrives.
      // Channels and film series need several lookups each, so they join when ready.
      const fill = (selector, promise) => promise.then((markup) => {
        const slot = root.querySelector(selector);
        if (!isCurrent() || !slot || !markup) return;
        slot.innerHTML = markup.toString();
        wire(slot);
      }).catch(() => {});
      fill('[data-channels]', channelsRow());
      fill('[data-collections]', collectionsRow());
      latestMovies().then((items) => {
        const slot = root.querySelector('[data-just-added]');
        if (!isCurrent() || !slot || !items.length) return;
        slot.innerHTML = row({ title: 'Just added', items: items.map((m) => ({ ...m, tag: m.quality })), more: '#/movies?sort=updated' }).toString();
        wire(slot);
      });
      return () => cleanups.forEach((fn) => fn());
    },
  };
}

// --- Browsing -------------------------------------------------------------------

export const movies = (route, ctx) => browse(route, ctx, 'movie');
export const series = (route, ctx) => browse(route, ctx, 'tv');

// Old addresses from before the filter panel lead to the filtered list.
export function genre(route) {
  const [, mediaType, id] = route.segments;
  return { redirect: `${mediaType === 'tv' ? '#/series' : '#/movies'}?genre=${id}` };
}

export function country(route) {
  return { redirect: `#/movies?country=${encodeURIComponent((route.segments[1] || '').toUpperCase())}` };
}

export async function genres() {
  const [movieGenres, tvGenres] = await Promise.all([genreNames('movie'), genreNames('tv')]);
  const cloud = (names, base) => html`<div class="chip-cloud">${[...names.entries()].map(
    ([id, name]) => html`<a class="chip" href="${base}?genre=${id}">${name}</a>`,
  )}</div>`;
  return {
    title: 'Genres',
    body: html`<div class="page">
      <div class="page__head"><h1 class="page__title display">Genres</h1></div>
      <h2 class="subhead">Movies</h2>${cloud(movieGenres, '#/movies')}
      <h2 class="subhead">Series</h2>${cloud(tvGenres, '#/series')}
    </div>`,
  };
}

export function countries() {
  return {
    title: 'Countries',
    body: html`<div class="page">
      <div class="page__head"><h1 class="page__title display">Browse by country</h1></div>
      <div class="chip-cloud">${Object.entries(COUNTRIES).map(
        ([code, name]) => html`<a class="chip" href="#/movies?country=${code}">${name}</a>`,
      )}</div>
    </div>`,
  };
}

export async function search(route) {
  const query = (route.query.get('q') || '').trim();
  if (!query) {
    return {
      title: 'Search',
      body: html`<div class="page">
        <div class="page__head"><h1 class="page__title display">Search</h1></div>
        ${empty('Find something to watch', 'Type a movie or series title in the search box above.')}
      </div>`,
    };
  }
  const page = Math.max(1, Math.min(500, parseInt(route.query.get('page'), 10) || 1));
  const data = await tmdb('/search/multi', { query, page });
  const items = normalizeList(data.results);
  const last = Math.min(500, data.total_pages || 1);
  const link = (p) => `#/search?q=${encodeURIComponent(query)}&page=${p}`;
  return {
    title: `${query} | Search`,
    query,
    body: html`<div class="page">
      <div class="page__head"><h1 class="page__title display">Results for &ldquo;${query}&rdquo;</h1></div>
      ${items.length
        ? html`${grid(items)}${last > 1 ? html`<nav class="pager" aria-label="Pages">
            ${page > 1 ? html`<a class="btn btn--small" href="${link(page - 1)}">Previous</a>` : html`<a class="btn btn--small" aria-disabled="true">Previous</a>`}
            <span>Page ${page}</span>
            ${page < last ? html`<a class="btn btn--small" href="${link(page + 1)}">Next</a>` : html`<a class="btn btn--small" aria-disabled="true">Next</a>`}
          </nav>` : ''}`
        : empty(`No matches for “${query}”`, 'Check the spelling, or search for the original title.')}
    </div>`,
  };
}

// --- My List --------------------------------------------------------------------

export function mylist(route, ctx) {
  const items = myListItems(ctx.myList);
  return {
    title: 'My List',
    body: html`<div class="page">
      <div class="page__head"><h1 class="page__title display">My List</h1></div>
      ${items.length ? grid(items) : empty(
        'Your list is empty',
        'Press + on any title to save it here for later. ',
        html`<br><a class="btn btn--play" href="#/">Find something to watch</a>`,
      )}
    </div>`,
  };
}

// --- Title pages (a direct link to a title) ------------------------------------

async function titlePage(route, ctx, mediaType) {
  const id = Number(route.segments[1]);
  const content = await titleContent(mediaType, id, ctx, { asPage: true });
  return { title: content.title, body: content.body, mount: content.mount, hero: true };
}

export const movieDetail = (route, ctx) => titlePage(route, ctx, 'movie');
export const tvDetail = (route, ctx) => titlePage(route, ctx, 'tv');

// --- Watch pages: the player fills the screen -----------------------------------

function watchPage({ heading, title, subtitle, drawer, ctx }) {
  const next = title.next;
  return {
    title: heading,
    fullscreen: true,
    body: html`<div class="watch-full">
      <header class="watch-bar">
        <a class="watch-bar__back" href="${titleHash(title.mediaType, title.tmdbId)}" data-action="watch-back" aria-label="Back" title="Back">${ICONS.back}</a>
        <div class="watch-bar__title">
          <strong>${title.name}</strong>
          ${subtitle ? html`<span data-watch-subtitle>${subtitle}</span>` : ''}
        </div>
        <div class="watch-bar__controls">
          ${title.mediaType === 'tv' ? html`<label class="switch" title="Play the next episode when this one ends">
            <input type="checkbox" data-autoplay> <span class="switch__track" aria-hidden="true"></span> <span class="switch__label">Autoplay</span>
          </label>` : ''}
          ${drawer ? html`<button class="btn btn--small btn--ghost" type="button" data-drawer-toggle aria-expanded="false" aria-controls="episode-drawer">${ICONS.list}<span>Episodes</span></button>` : ''}
          ${title.mediaType === 'tv' ? html`<a class="btn btn--small btn--ghost" data-next-link href="${next ? next.hash : '#/'}" ${next ? '' : html`hidden`}>${ICONS.next}<span>Next episode</span></a>` : ''}
          <label class="field watch-bar__server" title="Player not loading? Try another server.">Server
            <select data-mirror aria-label="Player server">${SERVERS.map(
              (server) => html`<option value="${server.id}">${server.label}</option>`,
            )}</select>
          </label>
        </div>
      </header>
      <div class="player player--full" data-player>
        <button class="watch-peek" type="button" data-watch-peek aria-label="Show controls" title="Show controls">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>
        </button>
        <iframe title="${title.name} player" allowfullscreen referrerpolicy="origin"
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"></iframe>
        <div class="toast" data-resume-bar hidden>
          <span>Picking up at <strong data-resume-time></strong></span>
          <button class="btn btn--small" type="button" data-restart>Start from the beginning</button>
        </div>
        <p class="toast toast--note" data-server-note hidden>This server has no ads, but it can't save where you stop. Your place is kept from the other servers.</p>
        <div class="up-next" data-up-next hidden>
          <p class="up-next__label">Next episode in <span data-up-next-count>8</span>s</p>
          <p class="up-next__title" data-up-next-title>${next ? next.label : ''}</p>
          <div class="up-next__actions">
            <a class="btn btn--small btn--play" data-up-next-go href="${next ? next.hash : '#/'}">Play now</a>
            <button class="btn btn--small" type="button" data-up-next-cancel>Cancel</button>
          </div>
        </div>
        ${drawer ? html`<aside class="drawer" id="episode-drawer" data-drawer hidden aria-label="Episodes">
          <div class="drawer__head">
            <h2 class="drawer__title" data-drawer-title>${drawer.heading}</h2>
            <button class="icon-btn" type="button" data-drawer-close aria-label="Close episodes">${ICONS.close}</button>
          </div>
          <div data-drawer-list>${drawer.body}</div>
        </aside>` : ''}
      </div>
    </div>`,
    mount(root) {
      const stopPlayback = mountPlayer(root, title, ctx.store);
      const stopRotation = watchRotation(root);
      const stopPlayer = () => { stopRotation(); stopPlayback(); };
      const toggle = root.querySelector('[data-drawer-toggle]');
      const panel = root.querySelector('[data-drawer]');
      if (!toggle || !panel) return stopPlayer;
      const setOpen = (open) => {
        panel.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        if (open) {
          const currentEp = panel.querySelector('[aria-current="true"]');
          if (currentEp) currentEp.scrollIntoView({ block: 'center' });
        }
      };
      const onKey = (event) => { if (event.key === 'Escape' && !panel.hidden) { setOpen(false); toggle.focus(); } };
      toggle.addEventListener('click', () => setOpen(panel.hidden));
      root.querySelector('[data-drawer-close]').addEventListener('click', () => { setOpen(false); toggle.focus(); });
      document.addEventListener('keydown', onKey);
      return () => { document.removeEventListener('keydown', onKey); stopPlayer(); };
    },
  };
}

export async function movieWatch(route, ctx) {
  const id = Number(route.segments[1]);
  const movie = await tmdb(`/movie/${id}`);
  const name = movie.title || 'Untitled';
  ctx.store.recordStart('movie', id, null, null, {
    title: name, posterPath: movie.poster_path || null, backdropPath: movie.backdrop_path || null,
  });
  return watchPage({
    heading: name, ctx,
    title: { mediaType: 'movie', tmdbId: id, season: null, episode: null, name, next: null },
  });
}

/** The episode after this one, if it has aired: [season, episode] or null. */
function nextEpisodeOf(episodes, counts, season, episode) {
  const upcoming = episodes.find((ep) => ep.number === episode + 1);
  if (upcoming) return upcoming.aired ? [season, episode + 1] : null;
  if (!episodes.length) return [season, episode + 1]; // TMDB is down: let the viewer try
  if (counts.get(season + 1)) return [season + 1, 1];
  return null;
}

function nextLinkOf(id, next) {
  return next ? { season: next[0], episode: next[1], hash: `#/tv/${id}/${next[0]}/${next[1]}`, label: `Season ${next[0]}, episode ${next[1]}` } : null;
}

/** Record that an episode was opened, with what comes after it. */
function recordEpisode(ctx, show, id, season, episode, current, next) {
  ctx.store.recordStart('tv', id, season, episode, {
    title: show.name || 'Unknown show',
    episodeTitle: current ? current.name : '',
    posterPath: show.poster_path || null,
    backdropPath: (current && current.still) || show.backdrop_path || null,
    nextSeason: next ? next[0] : null,
    nextEpisode: next ? next[1] : null,
  });
}

export async function episodeWatch(route, ctx) {
  const [id, season, episode] = route.segments.slice(1).map(Number);
  if (season < 1 || episode < 1) return notFound();
  const [show, seasonData] = await Promise.all([
    tmdb(`/tv/${id}`),
    tmdb(`/tv/${id}/season/${season}`).catch(() => null),
  ]);
  const episodes = shapeEpisodes(seasonData);
  const current = episodes.find((ep) => ep.number === episode);
  if (episodes.length && !current) return notFound();

  const counts = new Map(realSeasons(show).map((s) => [s.season_number, s.episode_count]));
  const next = nextEpisodeOf(episodes, counts, season, episode);
  recordEpisode(ctx, show, id, season, episode, current, next);
  const name = show.name || 'Unknown show';

  const title = { mediaType: 'tv', tmdbId: id, season, episode, name, next: nextLinkOf(id, next) };
  const page = watchPage({
    heading: `${name} S${season} E${episode}`,
    subtitle: `S${season} E${episode}${current ? `: ${current.name}` : ''}`,
    drawer: episodes.length ? {
      heading: `Season ${season}`,
      body: episodeList({ showId: id, season, episodes, watched: watchedMap(ctx.store, id), current: episode, overview: false }),
    } : null,
    ctx,
    title,
  });

  const mount = page.mount;
  page.mount = (root, isCurrent, wire) => {
    // The player moved on by itself (autoplay): bring the page along with it.
    title.onEpisodeChange = async (s, e) => {
      const list = shapeEpisodes(await tmdb(`/tv/${id}/season/${s}`).catch(() => null));
      if (!isCurrent() || title.season !== s || title.episode !== e) return;
      const ep = list.find((item) => item.number === e);
      const after = nextEpisodeOf(list, counts, s, e);
      recordEpisode(ctx, show, id, s, e, ep, after);
      title.next = nextLinkOf(id, after);

      const subtitleEl = root.querySelector('[data-watch-subtitle]');
      if (subtitleEl) subtitleEl.textContent = `S${s} E${e}${ep ? `: ${ep.name}` : ''}`;
      const nextLink = root.querySelector('[data-next-link]');
      if (nextLink) {
        nextLink.hidden = !title.next;
        if (title.next) nextLink.href = title.next.hash;
      }
      const drawerTitle = root.querySelector('[data-drawer-title]');
      const drawerList = root.querySelector('[data-drawer-list]');
      if (drawerTitle && drawerList && list.length) {
        drawerTitle.textContent = `Season ${s}`;
        drawerList.innerHTML = episodeList({ showId: id, season: s, episodes: list, watched: watchedMap(ctx.store, id), current: e, overview: false }).toString();
      }
      document.title = `${name} S${s} E${e} | Obit Movies`;
      ctx.followAddress(`#/tv/${id}/${s}/${e}`);
    };
    return mount(root, isCurrent, wire);
  };
  return page;
}

// --- Watch history --------------------------------------------------------------

export function history(route, ctx) {
  const entries = ctx.store.all();
  return {
    title: 'Watch history',
    body: html`<div class="page">
      <div class="page__head">
        <h1 class="page__title display">Watch history</h1>
        ${entries.length ? html`<button class="btn btn--small btn--quiet btn--danger" type="button" data-action="clear-history">Clear history</button>` : ''}
      </div>
      ${ctx.account.user() ? '' : html`<p class="page__lede">Saved in this browser only. <a class="link" href="#/signin" data-sign-in-link>Sign in</a> to keep your history on every device.</p>`}
      ${entries.length ? html`<ul class="history">${entries.map((entry) => {
        const resume = resumeSeconds(entry);
        const left = minutesLeft(entry);
        const art = entry.backdropPath || entry.posterPath;
        const name = entry.title || 'Untitled';
        const label = isEpisode(entry) ? `S${entry.season} E${entry.episode}` : '';
        return html`<li class="history__item">
          <a class="history__art" href="${watchHash(entry)}" tabindex="-1" aria-hidden="true">
            ${art ? html`<img src="${img(art, 'w300')}" alt="" loading="lazy">` : html`<span class="tile__name">${name}</span>`}
            ${progressBar(percent(entry), false)}
          </a>
          <div>
            <a class="history__title" href="${titleHash(entry.mediaType, entry.tmdbId)}" data-title="${entry.mediaType}:${entry.tmdbId}">${name}</a>
            <div class="history__meta">
              ${label ? html`<span>${label}${entry.episodeTitle ? ` ${entry.episodeTitle}` : ''}</span>` : ''}
              ${entry.completed ? html`<span class="watched-mark">Watched</span>`
                : left ? html`<span>${left} min left</span>`
                : resume ? html`<span>Stopped at ${clock(resume)}</span>` : ''}
              <span>${ago(entry.updatedAt)}</span>
            </div>
          </div>
          <div class="history__actions">
            <a class="btn btn--small" href="${watchHash(entry)}">${entry.completed ? 'Watch again' : resume ? 'Resume' : 'Play'}</a>
            <button class="icon-btn" type="button" data-action="forget-entry" data-key="${entry.key}"
                    aria-label="Remove ${name}${label ? ` ${label}` : ''} from history" title="Remove">${ICONS.close}</button>
          </div>
        </li>`;
      })}</ul>` : empty(
        'Nothing watched yet',
        'Everything you play shows up here, with your place saved so you can pick it up later. ',
        html`<br><a class="btn btn--play" href="#/">Find something to watch</a>`,
      )}
    </div>`,
  };
}

// --- Top IMDb series and movies -------------------------------------------------

function compact(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

function topList(rows, mediaType) {
  return html`<ol class="ranked">${rows.map((show, index) => html`<li class="ranked__item">
    <span class="ranked__num">${index + 1}</span>
    <a class="ranked__art" href="${titleHash(mediaType, show.id)}" data-title="${mediaType}:${show.id}" tabindex="-1" aria-hidden="true">
      ${show.poster_path ? html`<img src="${img(show.poster_path, 'w154')}" alt="" loading="lazy" width="154" height="231">` : ''}
    </a>
    <div class="ranked__body">
      <a class="ranked__title" href="${titleHash(mediaType, show.id)}" data-title="${mediaType}:${show.id}">${show.title}</a>
      <div class="ranked__meta">
        ${show.year ? html`<span>${show.year}</span>` : ''}
        <span>${STAR} <strong>${show.rating.toFixed(1)}</strong> ${show.imdbRating ? 'IMDb' : 'TMDB'}</span>
        <span>${compact(show.votes)} ratings on TMDB</span>
      </div>
    </div>
    <span class="ranked__score" title="Overall score out of 100">${show.score.toFixed(1)}</span>
  </li>`)}</ol>`;
}

export function top(route) {
  const sort = SORTS[route.query.get('sort')] ? route.query.get('sort') : 'score';
  const mediaType = route.segments[1] === 'movies' ? 'movie' : 'tv';
  const noun = mediaType === 'movie' ? 'movies' : 'series';
  const base = mediaType === 'movie' ? '#/top/movies' : '#/top';
  const sortQuery = sort === 'score' ? '' : `?sort=${sort}`;
  return {
    title: `Top IMDb ${noun}`,
    body: html`<div class="page">
      <div class="page__head">
        <h1 class="page__title display">Top IMDb ${noun}</h1>
        <nav class="tabs" aria-label="List">
          ${mediaType === 'tv' ? html`<span class="chip" aria-current="true">Series</span>` : html`<a class="chip" href="#/top${sortQuery}">Series</a>`}
          ${mediaType === 'movie' ? html`<span class="chip" aria-current="true">Movies</span>` : html`<a class="chip" href="#/top/movies${sortQuery}">Movies</a>`}
        </nav>
      </div>
      <p class="page__lede">The ${TOP_SIZE} best-rated ${noun}, ranked by IMDb rating, how many people rated them, and how popular they are now.
        IMDb ratings come from VidSrc; rating counts and popularity from TMDB. Updated daily.</p>
      <nav class="sort-bar" aria-label="Sort by">${Object.entries(SORTS).map(([key, { label }]) => (key === sort
        ? html`<span class="chip" aria-current="true">${label}</span>`
        : html`<a class="chip" href="${base}?sort=${key}">${label}</a>`))}</nav>
      <div data-top><p class="empty" role="status"><strong>Ranking ${noun}</strong><span data-top-progress>Fetching the most-rated ${noun}…</span></p></div>
    </div>`,
    mount(root, isCurrent) {
      const slot = root.querySelector('[data-top]');
      const progress = root.querySelector('[data-top-progress]');
      topShows(mediaType, (done, total) => {
        if (isCurrent() && progress) progress.textContent = `Checking IMDb ratings: ${done} of ${total}`;
      }).then(({ rows }) => {
        if (!isCurrent()) return;
        slot.innerHTML = rows.length
          ? topList(sortShows(rows, sort), mediaType).toString()
          : empty('The ranking is empty', `No ${noun} could be ranked right now. Reload the page in a moment.`).toString();
      }).catch(() => {
        if (!isCurrent()) return;
        slot.innerHTML = empty("The ranking didn't load", "TMDB isn't responding, or you're offline. ",
          html`<br><a class="btn" href="${route.hash}" data-action="retry">Try again</a>`).toString();
      });
    },
  };
}

