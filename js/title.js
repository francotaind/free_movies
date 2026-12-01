// A title's details: hero with trailer, facts, episodes, "More like this".
// The same content fills the pop-up (opened from any card) and the full page
// a direct link to #/movie/{id} or #/tv/{id} shows.
import { html } from './html.js';
import { minutesLeft, percent, resumeSeconds } from './store.js';
import { img, normalizeList, pickLogo, pickTrailer, tmdb } from './tmdb.js';
import { mountTrailer } from './trailer.js';
import {
  episodeList, ICONS, myListButton, playTarget, realSeasons, shapeEpisodes, STAR, tile, watchedMap,
} from './ui.js';
import { clock, plural, runtime } from './util.js';
import { titleInfo } from './vidsrc.js';

function browseHash(mediaType) {
  return mediaType === 'tv' ? '#/series' : '#/movies';
}

/**
 * Load a title and build its content. `asPage` makes the heading an h1 (the
 * full page) instead of an h2 (the pop-up). Rejects with .status 404 when
 * TMDB doesn't know the title.
 */
export async function titleContent(mediaType, id, ctx, { asPage = false } = {}) {
  const { store, myList } = ctx;
  const data = await tmdb(`/${mediaType}/${id}`, {
    append_to_response: 'credits,recommendations,videos,images', include_image_language: 'en,null',
  });
  const tv = mediaType === 'tv';
  const name = data.title || data.name || 'Untitled';
  const year = (data.release_date || data.first_air_date || '').slice(0, 4);
  const item = {
    media_type: mediaType, id, title: name, year,
    poster_path: data.poster_path || null, backdrop_path: data.backdrop_path || null,
  };
  const logo = pickLogo(data.images);
  const trailerKey = pickTrailer(data.videos);
  const play = playTarget(mediaType, id, store);

  // Where you are in it.
  let resumeNote = '';
  if (!tv) {
    const entry = store.get('movie', id);
    const resume = resumeSeconds(entry);
    if (resume) {
      const left = minutesLeft(entry);
      resumeNote = html`<div class="tl__resume"><div class="progress"><span style="width: ${percent(entry)}%"></span></div>
        <span>${left ? `${left} min left` : `Stopped at ${clock(resume)}`}</span></div>`;
    }
  }

  // Episodes: the season you were watching, else the first.
  let seasonsHtml = '';
  let seasons = [];
  let currentSeason = null;
  if (tv) {
    seasons = realSeasons(data);
    const last = store.episodesOf(id)[0];
    const lastResume = last && !last.completed ? resumeSeconds(last) : 0;
    if (lastResume) {
      resumeNote = html`<div class="tl__resume"><div class="progress"><span style="width: ${percent(last)}%"></span></div>
        <span>S${last.season} E${last.episode}: ${minutesLeft(last) ? `${minutesLeft(last)} min left` : `stopped at ${clock(lastResume)}`}</span></div>`;
    }
    const numbers = seasons.map((s) => s.season_number);
    currentSeason = last && numbers.includes(last.season) ? last.season : numbers[0] || null;
    const episodes = currentSeason ? shapeEpisodes(await tmdb(`/tv/${id}/season/${currentSeason}`).catch(() => null)) : [];
    seasonsHtml = html`<section class="tl__section" data-episodes>
      <div class="tl__section-head">
        <h3 class="tl__section-title">Episodes</h3>
        ${seasons.length > 1 ? html`<select class="select" data-season aria-label="Season">${seasons.map((s) => html`<option value="${s.season_number}"
            ${s.season_number === currentSeason ? html`selected` : ''}>Season ${s.season_number}</option>`)}</select>`
          : seasons.length ? html`<span class="tl__season-name">Season ${currentSeason}</span>` : ''}
      </div>
      <div data-episode-list>${seasons.length
        ? episodeList({ showId: id, season: currentSeason, episodes, watched: watchedMap(store, id) })
        : html`<p class="empty">No episodes are listed for this series yet.</p>`}</div>
    </section>`;
  }

  const castNames = ((data.credits && data.credits.cast) || []).slice(0, 5).map((p) => p.name).filter(Boolean);
  const more = normalizeList(data.recommendations && data.recommendations.results, mediaType).slice(0, 12);
  const heading = logo
    ? html`<img class="tl__logo" src="${img(logo, 'w500')}" alt="${name}">`
    : html`<span class="display">${name}</span>`;

  const body = html`<article class="tl${asPage ? ' tl--page' : ''}" aria-labelledby="tl-title-${mediaType}-${id}">
    <div class="tl__hero" data-trailer-host>
      ${data.backdrop_path ? html`<img class="tl__backdrop" src="${img(data.backdrop_path, 'w1280')}" alt="">` : ''}
      <div class="trailer" data-trailer></div>
      <div class="tl__hero-body">
        ${asPage
          ? html`<h1 class="tl__title" id="tl-title-${mediaType}-${id}">${heading}</h1>`
          : html`<h2 class="tl__title" id="tl-title-${mediaType}-${id}">${heading}</h2>`}
        <div class="tl__actions">
          <a class="btn btn--play" href="${play.hash}">${ICONS.play}${play.verb}</a>
          ${myListButton(item, myList.has(mediaType, id), { large: true })}
          <button class="round-btn round-btn--large tl__sound" type="button" data-trailer-sound hidden></button>
        </div>
      </div>
    </div>
    <div class="tl__info">
      <div class="tl__main">
        <div class="facts">
          <span class="imdb" data-imdb hidden></span>
          ${data.vote_average ? html`<span>${STAR} <strong>${data.vote_average.toFixed(1)}</strong> TMDB</span>` : ''}
          ${year ? html`<span>${year}</span>` : ''}
          ${!tv && data.runtime ? html`<span>${runtime(data.runtime)}</span>` : ''}
          ${tv && data.number_of_seasons ? html`<span>${plural(data.number_of_seasons, 'season')}</span>` : ''}
          <span class="badge" data-vidsrc-quality hidden></span>
        </div>
        ${resumeNote}
        ${data.tagline ? html`<p class="tl__tagline">${data.tagline}</p>` : ''}
        <p class="tl__overview">${data.overview || 'No synopsis is available for this title.'}</p>
        <p class="tl__note" data-vidsrc-missing hidden>VidSrc doesn't have this title yet, so the player may come up empty. Try another server.</p>
      </div>
      <div class="tl__side">
        ${castNames.length ? html`<p><span class="tl__label">Cast</span> ${castNames.join(', ')}</p>` : ''}
        ${(data.genres || []).length ? html`<p><span class="tl__label">Genres</span> ${data.genres.map((g, i) => html`${i ? ', ' : ''}<a href="${browseHash(mediaType)}?genre=${g.id}">${g.name}</a>`)}</p>` : ''}
        ${tv && data.number_of_episodes ? html`<p><span class="tl__label">Episodes</span> ${data.number_of_episodes}</p>` : ''}
      </div>
    </div>
    ${seasonsHtml}
    ${more.length ? html`<section class="tl__section">
      <h3 class="tl__section-title">More like this</h3>
      <div class="tile-grid tile-grid--compact">${more.map((m) => tile(m))}</div>
    </section>` : ''}
  </article>`;

  return {
    title: name,
    body,
    mount(root, isCurrent = () => true) {
      const cleanups = [];
      const hero = root.querySelector('[data-trailer-host]');
      if (hero) cleanups.push(mountTrailer(hero, trailerKey));

      // VidSrc knows the IMDb rating and the best available quality.
      titleInfo(mediaType, id).then((info) => {
        if (!info || !isCurrent()) return;
        if (!info.available) {
          const missing = root.querySelector('[data-vidsrc-missing]');
          if (missing) missing.hidden = false;
          return;
        }
        const imdb = root.querySelector('[data-imdb]');
        if (imdb && info.imdbRating) {
          imdb.innerHTML = html`<span class="imdb__mark">IMDb</span> <strong>${info.imdbRating.toFixed(1)}</strong>`.toString();
          imdb.hidden = false;
        }
        const badge = root.querySelector('[data-vidsrc-quality]');
        if (badge && info.quality) {
          badge.textContent = info.quality;
          badge.classList.toggle('badge--low', info.quality === 'CAM');
          badge.hidden = false;
        }
      });

      // Switching season redraws the episode list in place.
      const select = root.querySelector('[data-season]');
      if (select) {
        const onChange = async () => {
          const season = Number(select.value);
          const list = root.querySelector('[data-episode-list]');
          list.setAttribute('aria-busy', 'true');
          const episodes = shapeEpisodes(await tmdb(`/tv/${id}/season/${season}`).catch(() => null));
          if (!isCurrent() || Number(select.value) !== season) return;
          list.innerHTML = episodeList({ showId: id, season, episodes, watched: watchedMap(store, id) }).toString();
          list.removeAttribute('aria-busy');
        };
        select.addEventListener('change', onChange);
        cleanups.push(() => select.removeEventListener('change', onChange));
      }
      return () => cleanups.forEach((fn) => fn());
    },
  };
}
