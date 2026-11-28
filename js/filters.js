// Filters for the movie and series lists: decade, minimum rating, runtime
// and language. They live in the page address (?decade=1990&rating=7...), so
// a filtered list can be bookmarked or shared, and they combine freely.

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

const KEYS = ['decade', 'rating', 'runtime', 'lang'];

function allowed(list, value) {
  return list.some(([key]) => key === value) ? value : '';
}

/** Read filters from the address query, dropping anything unknown. */
export function readFilters(query, mediaType) {
  return {
    decade: allowed(DECADES, query.get('decade') || ''),
    rating: allowed(RATINGS, query.get('rating') || ''),
    runtime: allowed(RUNTIMES[mediaType] || RUNTIMES.movie, query.get('runtime') || ''),
    lang: allowed(LANGUAGES, query.get('lang') || ''),
  };
}

export function hasFilters(filters) {
  return KEYS.some((key) => filters[key]);
}

/** The filters as an address query, e.g. "decade=1990&rating=7", or ''. */
export function filterQuery(filters) {
  return KEYS.filter((key) => filters[key]).map((key) => `${key}=${encodeURIComponent(filters[key])}`).join('&');
}

/** TMDB /discover parameters for the filters. */
export function discoverParams(filters, mediaType) {
  const params = {};
  const dateField = mediaType === 'tv' ? 'first_air_date' : 'primary_release_date';
  if (filters.decade === 'old') {
    params[`${dateField}.lte`] = '1949-12-31';
  } else if (filters.decade) {
    const start = Number(filters.decade);
    params[`${dateField}.gte`] = `${start}-01-01`;
    params[`${dateField}.lte`] = `${start + 9}-12-31`;
  }
  if (filters.rating) {
    params['vote_average.gte'] = filters.rating;
    // A few votes can give anything a 9: ask for enough to mean something.
    params['vote_count.gte'] = mediaType === 'tv' ? 50 : 100;
  }
  const runtime = (RUNTIMES[mediaType] || RUNTIMES.movie).find(([key]) => key === filters.runtime);
  if (runtime) {
    const [, , min, max] = runtime;
    if (min) params['with_runtime.gte'] = min;
    if (max) params['with_runtime.lte'] = max;
  }
  if (filters.lang) params.with_original_language = filters.lang;
  return params;
}
