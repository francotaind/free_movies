// Top 250 series and movies: ranks the most-rated titles on TMDB by a score
// that blends rating (IMDb where VidSrc knows it, else TMDB), number of
// ratings and popularity.
//
// There's no free IMDb API a browser can call, so:
//   - candidates, vote counts and popularity come from TMDB
//     (/discover/{tv|movie} sorted by vote count);
//   - the IMDb rating comes from VidSrc's /info/{tv|movie}/{id}.json, which
//     includes imdb_rating. A title VidSrc doesn't have (404) can't be played
//     here, so it is left out.
import { tmdb } from './tmdb.js';
import { vidsrcHost } from './servers.js';

const CANDIDATE_PAGES = 20;          // 20 x 20 = 400 most-rated titles to rank from
const CACHE_TTL = 24 * 60 * 60 * 1000;
const INFO_CONCURRENCY = 10;
const INFO_TIMEOUT = 6000;

export const TOP_SIZE = 250;

// Score weights. Rating dominates; popularity breaks ties toward what people
// watch now. The rating is first "shrunk" toward the average by how few votes
// it has (the weighted-rating method IMDb describes for its own Top 250), so a
// 9.5 from 300 votes doesn't beat an 8.9 from 20,000.
// Per list: genres left out, and the votes a title needs to count fully (the
// m in the formula). Movies get far more votes on TMDB than series, so their
// bar is higher.
const LISTS = {
  tv: { excludedGenres: '10763|10767', minVotes: 1000, cacheKey: 'fm:top250:v1' },   // News, Talk
  movie: { excludedGenres: '', minVotes: 3000, cacheKey: 'fm:top250-movies:v1' },
};
const RATING_WEIGHT = 0.8;
const POPULARITY_WEIGHT = 0.2;

export const SORTS = {
  score: { label: 'Overall', key: (s) => s.score },
  rating: { label: 'Rating', key: (s) => s.rating },
  votes: { label: 'Most rated', key: (s) => s.votes },
  popular: { label: 'Popular now', key: (s) => s.popularity },
};

function finite(value) {
  const n = typeof value === 'string' ? parseFloat(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/**
 * Rank candidates. Pure: `shows` are TMDB results, `imdb` maps TMDB id to an
 * IMDb rating (number), or to false when VidSrc doesn't have the show, or is
 * missing when VidSrc couldn't be reached (then the TMDB rating is used).
 */
export function rankShows(shows, imdb = new Map(), size = TOP_SIZE, minVotes = LISTS.tv.minVotes) {
  const rows = [];
  const seen = new Set();
  for (const show of shows) {
    if (!show || !show.id || seen.has(show.id)) continue;
    seen.add(show.id);
    if (imdb.get(show.id) === false) continue; // not playable here
    const imdbRating = finite(imdb.get(show.id));
    const rating = imdbRating && imdbRating > 0 ? imdbRating : finite(show.vote_average) || 0;
    const votes = Math.max(0, finite(show.vote_count) || 0);
    if (!rating || !votes) continue;
    rows.push({
      id: show.id,
      title: show.name || show.title || 'Untitled',
      year: (show.first_air_date || show.release_date || '').slice(0, 4),
      poster_path: show.poster_path || null,
      rating,
      imdbRating: imdbRating && imdbRating > 0 ? imdbRating : null,
      votes,
      popularity: Math.max(0, finite(show.popularity) || 0),
    });
  }
  if (!rows.length) return [];

  const mean = rows.reduce((sum, r) => sum + r.rating, 0) / rows.length;
  const maxPop = Math.log1p(Math.max(...rows.map((r) => r.popularity)));
  for (const r of rows) {
    const weighted = (r.votes / (r.votes + minVotes)) * r.rating + (minVotes / (r.votes + minVotes)) * mean;
    const pop = maxPop > 0 ? Math.log1p(r.popularity) / maxPop : 0;
    r.score = Math.round((RATING_WEIGHT * (weighted / 10) + POPULARITY_WEIGHT * pop) * 1000) / 10; // 0-100
  }
  rows.sort((a, b) => b.score - a.score || b.votes - a.votes);
  rows.splice(size);
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

/** Re-order a ranked list by another measure, keeping each show's overall rank. */
export function sortShows(rows, sort) {
  const pick = SORTS[sort] || SORTS.score;
  return [...rows].sort((a, b) => pick.key(b) - pick.key(a) || a.rank - b.rank);
}

async function imdbRating(mediaType, id) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), INFO_TIMEOUT);
  try {
    const response = await fetch(`${vidsrcHost()}/info/${mediaType}/${id}.json`, { signal: controller.signal });
    if (response.status === 404) return false;
    if (!response.ok) return undefined;
    const info = await response.json();
    return finite(info.imdb_rating) || undefined;
  } catch (error) {
    return undefined; // unreachable: fall back to the TMDB rating
  } finally {
    clearTimeout(timer);
  }
}

async function imdbRatings(mediaType, ids, onProgress) {
  const out = new Map();
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < ids.length) {
      const id = ids[next];
      next += 1;
      const value = await imdbRating(mediaType, id);
      if (value !== undefined) out.set(id, value);
      done += 1;
      if (onProgress) onProgress(done, ids.length);
    }
  }
  await Promise.all(Array.from({ length: INFO_CONCURRENCY }, worker));
  return out;
}

/** A Top 250 ('tv' or 'movie'), from a one-day cache in this browser or built fresh. */
export async function topShows(mediaType, onProgress) {
  const list = LISTS[mediaType] || LISTS.tv;
  try {
    const cached = JSON.parse(localStorage.getItem(list.cacheKey));
    if (cached && Date.now() - cached.at < CACHE_TTL && Array.isArray(cached.rows) && cached.rows.length) {
      return { rows: cached.rows, builtAt: cached.at };
    }
  } catch (error) { /* no cache */ }

  const pages = await Promise.all(
    Array.from({ length: CANDIDATE_PAGES }, (_, i) => tmdb(`/discover/${mediaType}`, {
      sort_by: 'vote_count.desc', without_genres: list.excludedGenres, page: i + 1,
    }).catch(() => null)),
  );
  const shows = pages.flatMap((page) => (page && page.results) || []);
  if (!shows.length) throw new Error('TMDB unavailable');

  const imdb = await imdbRatings(mediaType, [...new Set(shows.map((s) => s.id))], onProgress);
  const rows = rankShows(shows, imdb, TOP_SIZE, list.minVotes);
  const builtAt = Date.now();
  // Only cache a list that got IMDb ratings; otherwise try again next visit.
  if (imdb.size) {
    try { localStorage.setItem(list.cacheKey, JSON.stringify({ at: builtAt, rows })); } catch (error) { /* ignore */ }
  }
  return { rows, builtAt };
}
