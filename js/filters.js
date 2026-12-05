// Filters for the movie and series lists. They live in the page address
// (#/movies?genre=28&decade=1990&sort=latest...), so a filtered list can be
// bookmarked or shared, and they combine freely.
import { providerParams, region } from './channels.js';
import { COUNTRIES } from './config.js';
import { today } from './util.js';

export const TYPES = [['movie', 'Movies'], ['tv', 'Series']];

export const DECADES = [
  ['2020', '2020s'], ['2010', '2010s'], ['2000', '2000s'], ['1990', '1990s'],
  ['1980', '1980s'], ['1970', '1970s'], ['1960', '1960s'], ['1950', '1950s'], ['old', 'Before 1950'],
];

export const RATINGS = [['6', '6+'], ['7', '7+'], ['8', '8+']];

// Movie runtime is the film's length; for series TMDB uses episode length.
export const RUNTIMES = {
  movie: [['short', 'Under 90 min', 0, 89], ['medium', '90 to 120 min', 90, 120], ['long', 'Over 2 hours', 121, 0]],
  tv: [['short', 'Under 30 min', 0, 29], ['medium', '30 to 60 min', 30, 60], ['long', 'Over an hour', 61, 0]],
};

export const LANGUAGES = [
  ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'],
  ['pt', 'Portuguese'], ['ja', 'Japanese'], ['ko', 'Korean'], ['zh', 'Chinese'], ['hi', 'Hindi'],
  ['tr', 'Turkish'], ['ar', 'Arabic'], ['sw', 'Swahili'],
];

export const COUNTRY_OPTIONS = Object.entries(COUNTRIES);

// "Most favorite" is TMDB popularity; "Top IMDb" ranks by rating among
// well-voted titles and shows IMDb ratings; "Recent update" is what VidSrc
// added most recently (new movies, or series with new episodes).
export const SORT_OPTIONS = [
  ['popular', 'Most favorite'], ['latest', 'Latest release'], ['updated', 'Recent update'],
  ['votes', 'Most rated'], ['imdb', 'Top IMDb'],
];

const FILTER_KEYS = ['genre', 'country', 'decade', 'rating', 'runtime', 'lang', 'provider'];

function allowed(list, value) {
  return list.some(([key]) => key === value) ? value : '';
}

/**
 * Read filters from the address query, dropping anything unknown. Genre is
 * checked to be a number here; the page checks it against the genre list.
 */
export function readFilters(query, mediaType) {
  const genre = query.get('genre') || '';
  const service = query.get('provider') || '';
  return {
    genre: /^\d{1,6}$/.test(genre) ? genre : '',
    provider: /^\d{1,7}$/.test(service) ? service : '',
    country: allowed(COUNTRY_OPTIONS, (query.get('country') || '').toUpperCase()),
    decade: allowed(DECADES, query.get('decade') || ''),
    rating: allowed(RATINGS, query.get('rating') || ''),
    runtime: allowed(RUNTIMES[mediaType] || RUNTIMES.movie, query.get('runtime') || ''),
    lang: allowed(LANGUAGES, query.get('lang') || ''),
    sort: allowed(SORT_OPTIONS, query.get('sort') || '') || 'popular',
  };
}

/** True when anything beyond the default sort is set. */
export function hasFilters(filters) {
  return FILTER_KEYS.some((key) => filters[key]);
}

export function activeCount(filters) {
  return FILTER_KEYS.filter((key) => filters[key]).length;
}

/** The filters as an address query, e.g. "genre=28&decade=1990", or ''. */
export function filterQuery(filters) {
  const parts = FILTER_KEYS.filter((key) => filters[key]).map((key) => `${key}=${encodeURIComponent(filters[key])}`);
  if (filters.sort && filters.sort !== 'popular') parts.push(`sort=${filters.sort}`);
  return parts.join('&');
}

/** TMDB /discover parameters for the filters and sort ('updated' isn't a discover sort). */
export function discoverParams(filters, mediaType) {
  const tv = mediaType === 'tv';
  const dateField = tv ? 'first_air_date' : 'primary_release_date';
  const params = {};
  if (filters.genre) params.with_genres = filters.genre;
  if (filters.country) params.with_origin_country = filters.country;
  if (filters.decade === 'old') {
    params[`${dateField}.lte`] = '1949-12-31';
  } else if (filters.decade) {
    const start = Number(filters.decade);
    params[`${dateField}.gte`] = `${start}-01-01`;
    params[`${dateField}.lte`] = `${start + 9}-12-31`;
  }
  // A few votes can give anything a 9: ask for enough to mean something.
  let minVotes = 0;
  if (filters.rating) {
    params['vote_average.gte'] = filters.rating;
    minVotes = tv ? 50 : 100;
  }
  const runtime = (RUNTIMES[mediaType] || RUNTIMES.movie).find(([key]) => key === filters.runtime);
  if (runtime) {
    const [, , min, max] = runtime;
    if (min) params['with_runtime.gte'] = min;
    if (max) params['with_runtime.lte'] = max;
  }
  if (filters.lang) params.with_original_language = filters.lang;
  // A streaming service ("channel"), in the viewer's country.
  if (filters.provider) Object.assign(params, providerParams(filters.provider, region()));

  switch (filters.sort) {
    case 'latest': {
      params.sort_by = `${dateField}.desc`;
      // Nothing that hasn't come out yet, and nothing nobody has seen.
      const end = today();
      if (!params[`${dateField}.lte`] || params[`${dateField}.lte`] > end) params[`${dateField}.lte`] = end;
      minVotes = Math.max(minVotes, 10);
      break;
    }
    case 'votes':
      params.sort_by = 'vote_count.desc';
      break;
    case 'imdb':
      params.sort_by = 'vote_average.desc';
      minVotes = Math.max(minVotes, tv ? 300 : 1000);
      break;
    default:
      params.sort_by = 'popularity.desc';
  }
  if (minVotes) params['vote_count.gte'] = minVotes;
  return params;
}

/**
 * Whether a full TMDB title (from /movie/{id} or /tv/{id}) passes the
 * filters. Used for "Recent update", which lists VidSrc's feed instead of
 * asking TMDB to filter.
 */
export function matchesFilters(details, filters, mediaType) {
  if (!details) return false;
  if (filters.genre && !(details.genres || []).some((g) => String(g.id) === filters.genre)) return false;
  if (filters.country) {
    const countries = [
      ...(details.origin_country || []),
      ...(details.production_countries || []).map((c) => c.iso_3166_1),
    ];
    if (!countries.includes(filters.country)) return false;
  }
  const year = parseInt((details.release_date || details.first_air_date || '').slice(0, 4), 10);
  if (filters.decade === 'old' && !(year < 1950)) return false;
  if (filters.decade && filters.decade !== 'old') {
    const start = Number(filters.decade);
    if (!(year >= start && year <= start + 9)) return false;
  }
  if (filters.rating && !((details.vote_average || 0) >= Number(filters.rating))) return false;
  const runtime = (RUNTIMES[mediaType] || RUNTIMES.movie).find(([key]) => key === filters.runtime);
  if (runtime) {
    const length = mediaType === 'tv' ? (details.episode_run_time || [])[0] || 0 : details.runtime || 0;
    const [, , min, max] = runtime;
    if (!length || (min && length < min) || (max && length > max)) return false;
  }
  if (filters.lang && details.original_language !== filters.lang) return false;
  return true;
}
