// Site settings. Edit these to change the catalogue key or the player hosts.

// TMDB supplies titles, artwork and episode data. This key is sent from the
// visitor's browser, so anyone can read it; use a key made for this site.
export const TMDB_API_KEY = '81e845769a90cdbd18395b87427684b4';
export const TMDB_API = 'https://api.themoviedb.org/3';
export const IMAGE_BASE = 'https://image.tmdb.org/t/p/';

// VidSrc supplies the player. Every mirror serves the same content and API
// (docs: https://vsembed.ru/vidsrc/docs/). The first is the default; viewers
// can switch on the watch page. If one is blocked where you are, put another first.
export const VIDSRC_MIRRORS = ['https://vsembed.ru', 'https://vidsrc.sh', 'https://vsembed.su'];

// VidCore is a second player provider (https://vidcore.org). It shows no ads,
// but it doesn't report the playback position, so watching there can't save
// your place: it only records that you started or finished a title.
export const VIDCORE_HOST = 'https://vidcore.org';

// 2Embed (https://www.2embed.cc) is a third provider, with a backup domain.
// Like VidCore it doesn't report the playback position, and it also doesn't
// say when a title ends, so it can't save your place or play the next episode.
export const TWOEMBED_HOSTS = ['https://www.2embed.cc', 'https://www.2embed.skin'];

// The choices in the watch page's Server menu, default first.
export const SERVERS = [
  ...VIDSRC_MIRRORS.map((host, index) => ({
    id: host, provider: 'vidsrc', host, label: `Server ${index + 1}`,
  })),
  { id: VIDCORE_HOST, provider: 'vidcore', host: VIDCORE_HOST, label: `Server ${VIDSRC_MIRRORS.length + 1} (no ads)` },
  ...TWOEMBED_HOSTS.map((host, index) => ({
    id: host, provider: '2embed', host, label: `Server ${VIDSRC_MIRRORS.length + 2 + index} (2Embed${index ? ' backup' : ''})`,
  })),
];

export const COUNTRIES = {
  US: 'United States', GB: 'United Kingdom', CA: 'Canada', AU: 'Australia', IE: 'Ireland',
  FR: 'France', DE: 'Germany', IT: 'Italy', ES: 'Spain', SE: 'Sweden', DK: 'Denmark', NO: 'Norway',
  KR: 'South Korea', JP: 'Japan', CN: 'China', HK: 'Hong Kong', IN: 'India', TH: 'Thailand', PH: 'Philippines',
  TR: 'Turkey', MX: 'Mexico', BR: 'Brazil', AR: 'Argentina', NG: 'Nigeria', KE: 'Kenya', ZA: 'South Africa', EG: 'Egypt',
};

// Supabase keeps accounts, and each account's watch history and My List,
// so they follow viewers across devices. The publishable key is meant to be
// public: the database only lets each signed-in user touch their own rows.
export const SUPABASE_URL = 'https://vnvvcutkxnyuozmbtnbr.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_LJ8GfxHzkDsnMQTnBsynMQ_lBBGKBxB';
