// Streaming services ("channels"): which ones are available where the viewer
// lives, and what each one carries. All of it comes from TMDB's watch-provider
// data (supplied to TMDB by JustWatch), so a channel page lists what that
// service streams in the chosen country. Playback still goes through the
// site's own servers; the service is only how the catalogue is grouped.
import { tmdb } from './tmdb.js';

const REGION_KEY = 'fm:region';

// Bundles, add-on "channels" and ad tiers duplicate a main service.
const DUPLICATE = /channel|with ads|ads tier|basic with|standard with|amazon video|apple tv store|google play|youtube|fandango|vudu|microsoft store|rakuten tv/i;

/** The viewer's country for streaming catalogues: saved, else guessed from the browser, else US. */
export function region() {
  try {
    const saved = localStorage.getItem(REGION_KEY);
    if (saved && /^[A-Z]{2}$/.test(saved)) return saved;
  } catch (error) { /* storage blocked */ }
  const langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ''];
  for (const lang of langs) {
    const match = /-([A-Za-z]{2})$/.exec(lang || '');
    if (match) return match[1].toUpperCase();
  }
  return 'US';
}

export function setRegion(code) {
  if (!/^[A-Z]{2}$/.test(code)) return;
  try { localStorage.setItem(REGION_KEY, code); } catch (error) { /* storage blocked */ }
}

/** Countries TMDB has streaming data for: [[code, name]], by name. */
export async function regions() {
  try {
    const data = await tmdb('/watch/providers/regions');
    return (data.results || [])
      .map((r) => [r.iso_3166_1, r.english_name || r.native_name || r.iso_3166_1])
      .sort((a, b) => a[1].localeCompare(b[1]));
  } catch (error) {
    return [['US', 'United States']];
  }
}

/**
 * The main subscription services in a country, most prominent first:
 * [{ id, name, logo }]. Movies and series lists are merged.
 */
export async function providers(code = region()) {
  const lists = await Promise.all(['movie', 'tv'].map((type) => tmdb(`/watch/providers/${type}`, { watch_region: code })
    .then((data) => data.results || []).catch(() => [])));
  const byId = new Map();
  lists.flat().forEach((p) => {
    if (!p.logo_path || DUPLICATE.test(p.provider_name)) return;
    const priority = (p.display_priorities && p.display_priorities[code]) ?? p.display_priority ?? 999;
    const known = byId.get(p.provider_id);
    if (!known || priority < known.priority) {
      byId.set(p.provider_id, { id: p.provider_id, name: p.provider_name, logo: p.logo_path, priority });
    }
  });
  return [...byId.values()].sort((a, b) => a.priority - b.priority);
}

/** One service by id, in the given country (or anywhere, if it isn't listed there). */
export async function provider(id, code = region()) {
  const here = (await providers(code)).find((p) => p.id === id);
  if (here) return here;
  const anywhere = await Promise.all(['movie', 'tv'].map((type) => tmdb(`/watch/providers/${type}`)
    .then((data) => data.results || []).catch(() => [])));
  const found = anywhere.flat().find((p) => p.provider_id === id);
  return found ? { id, name: found.provider_name, logo: found.logo_path, priority: 999 } : null;
}

/** TMDB /discover parameters that limit a list to one service in a country. */
export function providerParams(id, code = region()) {
  return { with_watch_providers: id, watch_region: code, with_watch_monetization_types: 'flatrate|free|ads' };
}

/** A short address-friendly name: "Prime Video" -> "prime-video". */
export function slug(name) {
  return (name || '').toLowerCase().replace(/\+/g, '-plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
