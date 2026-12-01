// Client for The Movie Database (TMDB) API, called straight from the browser.
import { IMAGE_BASE, TMDB_API, TMDB_API_KEY } from './config.js';

const cache = new Map(); // URL -> promise, for the life of the page

/** GET a TMDB path. Rejects with an Error carrying .status on failure. */
export function tmdb(path, params = {}) {
  const url = new URL(TMDB_API + path);
  url.searchParams.set('api_key', TMDB_API_KEY);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(name, value);
  }
  const key = url.toString();
  if (!cache.has(key)) {
    const request = fetch(key).then((response) => {
      if (!response.ok) {
        const error = new Error(`TMDB answered ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return response.json();
    });
    request.catch(() => cache.delete(key)); // let a failed request be retried
    cache.set(key, request);
  }
  return cache.get(key);
}

/** Full image URL for a poster/backdrop path, or '' when missing. */
export function img(path, size = 'w342') {
  return path ? `${IMAGE_BASE}${size}${path}` : '';
}

/** Flatten a movie or TV result into the shape the cards use. */
export function normalize(item, mediaType) {
  const kind = mediaType || (item && item.media_type);
  if (!item || !item.id || (kind !== 'movie' && kind !== 'tv')) return null;
  const date = item.release_date || item.first_air_date || '';
  return {
    id: item.id,
    media_type: kind,
    title: item.title || item.name || 'Untitled',
    year: date.slice(0, 4),
    poster_path: item.poster_path || null,
    backdrop_path: item.backdrop_path || null,
    rating: Math.round((item.vote_average || 0) * 10) / 10,
    overview: item.overview || '',
    genre_ids: item.genre_ids || (item.genres || []).map((g) => g.id),
  };
}

/** Normalized titles that have artwork. `need` is 'poster', 'backdrop' or 'any'. */
export function normalizeList(items, mediaType, need = 'any') {
  return (items || []).map((item) => normalize(item, mediaType)).filter((entry) => {
    if (!entry) return false;
    if (need === 'poster') return Boolean(entry.poster_path);
    if (need === 'backdrop') return Boolean(entry.backdrop_path);
    return Boolean(entry.poster_path || entry.backdrop_path);
  });
}

/** Genre id -> name for movies or series (cached for the page's life by tmdb()). */
export async function genreNames(mediaType) {
  try {
    const data = await tmdb(`/genre/${mediaType}/list`);
    return new Map((data.genres || []).map((g) => [g.id, g.name]));
  } catch (error) {
    return new Map();
  }
}

/** A title's trailer on YouTube, preferring official trailers. */
export function pickTrailer(videos) {
  const list = ((videos && videos.results) || []).filter((v) => v.site === 'YouTube' && v.key);
  const rank = (v) => (v.type === 'Trailer' ? 0 : v.type === 'Teaser' ? 1 : 2) * 2 + (v.official ? 0 : 1);
  list.sort((a, b) => rank(a) - rank(b));
  return list.length && list[0].type !== 'Featurette' ? list[0].key : null;
}

/** A title's logo image (its name as artwork), preferring English. */
export function pickLogo(images) {
  const logos = ((images && images.logos) || []).filter((l) => l.file_path && (l.iso_639_1 === 'en' || !l.iso_639_1));
  logos.sort((a, b) => (a.iso_639_1 === 'en' ? 0 : 1) - (b.iso_639_1 === 'en' ? 0 : 1) || (b.vote_average || 0) - (a.vote_average || 0));
  return logos.length ? logos[0].file_path : null;
}
