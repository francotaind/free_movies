// "Watch in order": film series as TMDB collections, each film in release
// order. TMDB has no list of popular collections, so the site keeps its own
// list below. Each entry is a TMDB collection id with the name it should
// have; if TMDB answers with a different collection (or none), the name is
// looked up instead, and the answer is remembered in this browser.
import { normalize, tmdb } from './tmdb.js';
import { today } from './util.js';

export const COLLECTIONS = [
  [86311, 'The Avengers'], [1241, 'Harry Potter'], [10, 'Star Wars'], [119, 'The Lord of the Rings'],
  [9485, 'The Fast and the Furious'], [404609, 'John Wick'], [87359, 'Mission: Impossible'], [2344, 'The Matrix'],
  [263, 'The Dark Knight'], [328, 'Jurassic Park'], [295, 'Pirates of the Caribbean'], [10194, 'Toy Story'],
  [131296, 'Thor'], [131295, 'Captain America'], [131292, 'Iron Man'], [284433, 'Guardians of the Galaxy'],
  [531241, 'Spider-Man'], [748, 'X-Men'], [448150, 'Deadpool'], [558216, 'Venom'],
  [121938, 'The Hobbit'], [435259, 'Fantastic Beasts'], [420, 'The Chronicles of Narnia'], [84, 'Indiana Jones'],
  [264, 'Back to the Future'], [528, 'The Terminator'], [31562, 'The Bourne'], [8091, 'Alien'],
  [399, 'Predator'], [8650, 'Transformers'], [8945, 'Mad Max'], [173710, 'Planet of the Apes'],
  [535313, 'Godzilla'], [726871, 'Dune'], [1570, 'Die Hard'], [1575, 'Rocky'], [553717, 'Creed'],
  [126125, 'The Expendables'], [135483, 'Taken'], [86055, 'Men in Black'], [313086, 'The Conjuring'],
  [2602, 'Scream'], [2150, 'Shrek'], [89137, 'How to Train Your Dragon'], [86066, 'Despicable Me'],
  [77816, 'Kung Fu Panda'], [8354, 'Ice Age'], [495527, 'Jumanji'], [2980, 'Ghostbusters'],
  [720879, 'Sonic the Hedgehog'], [131635, 'The Hunger Games'],
];

const RESOLVED_KEY = 'fm:collections:v1';

function remembered() {
  try { return JSON.parse(localStorage.getItem(RESOLVED_KEY)) || {}; } catch (error) { return {}; }
}

function remember(label, id) {
  const map = remembered();
  map[label] = id;
  try { localStorage.setItem(RESOLVED_KEY, JSON.stringify(map)); } catch (error) { /* storage full or blocked */ }
}

const fits = (data, label) => Boolean(data && data.name && data.name.toLowerCase().includes(label.toLowerCase()));

/** A collection, its films sorted by release date: { id, name, overview, poster, backdrop, parts }. */
export async function collection(id) {
  const data = await tmdb(`/collection/${id}`);
  return shape(data);
}

function shape(data) {
  const now = today();
  const parts = (data.parts || [])
    .filter((part) => part.id && (part.media_type || 'movie') === 'movie')
    .map((part) => {
      const entry = normalize(part, 'movie');
      entry.releaseDate = part.release_date || '';
      entry.upcoming = !part.release_date || part.release_date > now;
      return entry;
    })
    .sort((a, b) => (a.releaseDate || '9999').localeCompare(b.releaseDate || '9999'));
  return {
    id: data.id,
    name: (data.name || 'Collection').replace(/ Collection$/, ''),
    overview: data.overview || '',
    poster: data.poster_path || null,
    backdrop: data.backdrop_path || (parts.find((p) => p.backdrop_path) || {}).backdrop_path || null,
    parts,
  };
}

/** The collection for one list entry, or null if TMDB can't find it. */
async function resolve([id, label]) {
  const known = remembered()[label];
  try {
    const data = await tmdb(`/collection/${known || id}`);
    if (fits(data, label)) return shape(data);
  } catch (error) { /* moved or gone: look it up by name */ }
  try {
    const found = await tmdb('/search/collection', { query: label });
    const match = (found.results || []).find((r) => fits(r, label));
    if (!match) return null;
    remember(label, match.id);
    return shape(await tmdb(`/collection/${match.id}`));
  } catch (error) {
    return null;
  }
}

/** The first `count` collections from the list that TMDB has, with at least two released films. */
export async function featuredCollections(count = COLLECTIONS.length) {
  const all = await Promise.all(COLLECTIONS.slice(0, count).map(resolve));
  return all.filter((c) => c && c.parts.filter((p) => !p.upcoming).length >= 2);
}
