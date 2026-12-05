// Router and page shell. Every page lives behind a #/ address so the site
// works from any folder on a static host such as GitHub Pages. A title's
// details open as a pop-up over the current page: the address gains
// ?title=movie-603, so Back closes it and the link can be shared.
import { createAccount } from './account.js';
import * as accountViews from './accountViews.js';
import * as explore from './explore.js';
import { html } from './html.js';
import { createModal } from './modal.js';
import { createMyList } from './mylist.js';
import { createPreview } from './preview.js';
import { createStore } from './store.js';
import * as views from './views.js';

const ctx = { store: createStore(window.localStorage), myList: createMyList(window.localStorage) };
ctx.account = createAccount(ctx, { onChange: onAccountChange, onRemoteChange: onDataChange });
const main = document.getElementById('view');
const nav = document.querySelector('[data-nav]');
const searchForm = document.querySelector('[data-search]');

const id = '(\\d{1,9})';
const ROUTES = [
  [/^$/, views.home, 'home'],
  [/^movies$/, views.movies, 'movies'],
  [/^series$/, views.series, 'series'],
  [/^genres$/, views.genres, ''],
  [/^genre\/(movie|tv)\/\d+(\/[^/]*)?$/, views.genre, ''],
  [/^countries$/, views.countries, ''],
  [/^country\/[A-Za-z]{2}$/, views.country, ''],
  [/^search$/, views.search, ''],
  [/^history$/, views.history, 'history'],
  [/^mylist$/, views.mylist, 'mylist'],
  [/^top(\/movies)?$/, views.top, 'top'],
  [/^anime$/, explore.anime, 'anime'],
  [/^channels$/, explore.channels, ''],
  [/^channel\/\d{1,7}(-[a-z0-9-]*)?$/, explore.channel, ''],
  [/^collections$/, explore.collections, ''],
  [new RegExp(`^collection/${id}$`), explore.collectionPage, ''],
  [/^signin$/, accountViews.signin, ''],
  [/^signup$/, accountViews.signup, ''],
  [/^reset$/, accountViews.reset, ''],
  [/^new-password$/, accountViews.newPassword, ''],
  [new RegExp(`^movie/${id}$`), views.movieDetail, 'movies'],
  [new RegExp(`^movie/${id}/watch$`), views.movieWatch, 'movies'],
  [new RegExp(`^tv/${id}$`), views.tvDetail, 'series'],
  [new RegExp(`^tv/${id}/(\\d{1,4})/(\\d{1,4})$`), views.episodeWatch, 'series'],
];

function parseHash() {
  const hash = window.location.hash || '#/';
  const [pathPart, queryPart = ''] = hash.replace(/^#\/?/, '').split('?');
  const path = pathPart.replace(/\/+$/, '');
  let segments;
  try {
    segments = path.split('/').filter(Boolean).map(decodeURIComponent);
  } catch (error) {
    segments = null; // a mangled %-escape
  }
  const query = new URLSearchParams(queryPart);
  const titleParam = /^(movie|tv)-(\d{1,9})$/.exec(query.get('title') || '');
  query.delete('title');
  const rest = query.toString();
  return {
    hash, path, segments, query,
    base: `#/${path}${rest ? `?${rest}` : ''}`,   // the address without the pop-up
    title: titleParam ? { mediaType: titleParam[1], id: Number(titleParam[2]) } : null,
  };
}

/** The current address with the pop-up for a title added (or removed with null). */
function withTitle(key) {
  const route = parseHash();
  if (!key) return route.base;
  const [mediaType, titleId] = key.split(':');
  return `${route.base}${route.base.includes('?') ? '&' : '?'}title=${mediaType}-${titleId}`;
}

let visit = 0;          // bumps on every navigation; stale renders check it and bail
let cleanup = null;     // undo function from the current page, if it has one
let renderedBase = null;
let lastPath = null;
let inAppSteps = 0;     // how many addresses this tab has moved through here
let modalFromClick = false;

/**
 * Change the address without reloading the page, for when the page itself
 * moved on (the player autoplaying the next episode).
 */
ctx.followAddress = (hash) => {
  window.history.replaceState(window.history.state, '', hash);
  const route = parseHash();
  renderedBase = route.base;
  lastPath = route.path;
};
let listChanged = false;   // a My List change to show once the pop-up or preview is gone

const modal = createModal({
  ctx,
  wire,
  requestClose() {
    // Opened by a click here: going back removes it. Otherwise drop the parameter.
    if (modalFromClick) {
      modalFromClick = false;
      window.history.back();
    } else {
      window.location.hash = withTitle(null);
    }
  },
});
const preview = createPreview(ctx);

/** Pages that show watch history or My List, and so redraw when they change. */
function listPage() {
  const path = parseHash().path;
  return path === '' || path === 'mylist' || path === 'history';
}

function refreshForList() {
  if (!listChanged || modal.isOpen()) return;
  listChanged = false;
  if (listPage()) render({ keepScroll: true, force: true });
}

function syncModal(route) {
  if (route.title) {
    modal.show(route.title.mediaType, route.title.id);
  } else {
    const wasOpen = modal.isOpen();
    modal.hide();
    modalFromClick = false;
    if (wasOpen) refreshForList();
  }
}

async function render({ keepScroll = false, force = false } = {}) {
  const route = parseHash();
  // Only the pop-up changed: leave the page underneath alone.
  if (!force && route.base === renderedBase) {
    syncModal(route);
    return;
  }

  const mine = ++visit;
  const isCurrent = () => mine === visit;
  const match = route.segments && ROUTES.find(([pattern]) => pattern.test(route.path));

  main.setAttribute('aria-busy', 'true');
  // About to play something: check the account for a newer position first.
  if (match && (match[1] === views.movieWatch || match[1] === views.episodeWatch) && ctx.account.user()) {
    await Promise.race([ctx.account.refresh(), new Promise((resolve) => { setTimeout(resolve, 1500); })]);
    if (!isCurrent()) return;
  }
  let page;
  try {
    page = match ? await match[1](route, ctx) : views.notFound();
  } catch (error) {
    page = error && error.status === 404 ? views.notFound() : views.failed(route);
  }
  if (!isCurrent()) return;
  if (page.redirect) {
    window.location.replace(page.redirect);
    return;
  }

  preview.remove();
  if (cleanup) { cleanup(); cleanup = null; }
  main.innerHTML = page.body.toString();
  main.removeAttribute('aria-busy');
  renderedBase = route.base;
  document.body.classList.toggle('has-hero', Boolean(page.hero));
  document.body.classList.toggle('is-watching', Boolean(page.fullscreen));
  document.title = page.title ? `${page.title} | Obit Movies` : 'Obit Movies';
  searchForm.elements.q.value = page.query || '';

  const key = match ? match[2] : '';
  document.querySelectorAll('[data-nav-key]').forEach((link) => {
    if (link.dataset.navKey === key) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  wire(main);
  if (page.mount) cleanup = page.mount(main, isCurrent, wire) || null;

  if (!keepScroll) window.scrollTo(0, 0);
  if (lastPath !== null && lastPath !== route.path) main.focus({ preventScroll: true });
  lastPath = route.path;
  paintNav();
  syncModal(route);
}

/** Arrow buttons page a row sideways; they hide at either end. */
function wire(root) {
  root.querySelectorAll('[data-row]').forEach((row) => {
    const track = row.querySelector('[data-row-track]');
    const prev = row.querySelector('[data-row-prev]');
    const next = row.querySelector('[data-row-next]');
    if (!track || !prev || !next || row.dataset.wired) return;
    row.dataset.wired = 'true';
    const sync = () => {
      prev.hidden = track.scrollLeft <= 4;
      next.hidden = track.scrollLeft >= track.scrollWidth - track.clientWidth - 4;
    };
    const page = (direction) => track.scrollBy({ left: direction * track.clientWidth * 0.9, behavior: 'smooth' });
    prev.addEventListener('click', () => page(-1));
    next.addEventListener('click', () => page(1));
    track.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
    // Artwork arrives after the row is drawn and changes how far it scrolls.
    track.querySelectorAll('img').forEach((image) => image.addEventListener('load', sync, { once: true }));
  });
}

function paintNav() {
  nav.classList.toggle('is-solid', window.scrollY > 24);
}

/** Every My List button for a title shows the same state. */
function paintListButtons(mediaType, titleId, saved) {
  document.querySelectorAll(`[data-action="toggle-list"][data-type="${mediaType}"][data-id="${titleId}"]`).forEach((button) => {
    button.setAttribute('aria-pressed', String(saved));
    const label = saved ? 'Remove from My List' : 'Add to My List';
    button.setAttribute('aria-label', label);
    button.title = label;
  });
}

document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  // Cards open the details pop-up instead of a new page.
  const titleLink = event.target.closest('a[data-title]');
  if (titleLink) {
    event.preventDefault();
    preview.remove();
    const wasOpen = modal.isOpen();
    window.location.hash = withTitle(titleLink.dataset.title);
    if (!wasOpen) modalFromClick = true;
    return;
  }

  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'retry') {
    event.preventDefault();
    render({ force: true });
  } else if (action === 'toggle-list') {
    const d = button.dataset;
    const saved = ctx.myList.toggle(d.type, Number(d.id), {
      title: d.name, year: d.year, posterPath: d.poster || null, backdropPath: d.backdrop || null,
    });
    paintListButtons(d.type, d.id, saved);
    // Keep the home page's My List row and the My List page current; changes
    // made in a pop-up or preview show once it's closed.
    if (listPage()) {
      listChanged = true;
      if (!button.closest('[data-modal]') && !button.closest('.preview')) refreshForList();
    }
  } else if (action === 'forget-title') {
    ctx.store.removeTitle(button.dataset.type, Number(button.dataset.id));
    render({ keepScroll: true, force: true });
  } else if (action === 'forget-entry') {
    ctx.store.remove(button.dataset.key);
    render({ keepScroll: true, force: true });
  } else if (action === 'clear-history') {
    if (window.confirm("Clear your whole watch history? This can't be undone.")) {
      ctx.store.clear();
      render({ keepScroll: true, force: true });
    }
  } else if (action === 'sign-out') {
    button.disabled = true;
    ctx.account.signOut().catch(() => {}).finally(() => {
      if (parseHash().path === '') render({ force: true });
      else window.location.hash = '#/';
    });
  } else if (action === 'watch-back' && inAppSteps > 1) {
    // Back to wherever you came from, like the player's back arrow on TV apps.
    event.preventDefault();
    window.history.back();
  }
});

// --- Accounts ----------------------------------------------------------------------

const accountSlot = document.querySelector('[data-account-slot]');
const AUTH_PAGES = ['signin', 'signup', 'reset', 'new-password'];
let lastUserId = null;

const SYNC_TEXT = {
  saving: 'Saving…',
  synced: 'History synced',
  offline: "Offline. Changes will save when you're back online.",
};

function paintAccount() {
  const user = ctx.account.user();
  const open = accountSlot.querySelector('details[open]');
  if (!user) {
    accountSlot.innerHTML = html`<a class="btn btn--small btn--accent" href="#/signin" data-sign-in-link>Sign in</a>`.toString();
    return;
  }
  const state = ctx.account.syncStatus().state;
  accountSlot.innerHTML = html`<details class="account__menu" ${open ? html`open` : ''}>
    <summary class="account__avatar" aria-label="Account: ${user.email}" title="${user.email}">${(user.email || '?').slice(0, 1).toUpperCase()}</summary>
    <div class="account__panel">
      <p class="account__email">${user.email}</p>
      ${SYNC_TEXT[state] ? html`<p class="account__sync account__sync--${state}">${SYNC_TEXT[state]}</p>` : ''}
      <a href="#/mylist">My List</a>
      <a href="#/history">Watch history</a>
      <button type="button" data-action="sign-out">Sign out</button>
    </div>
  </details>`.toString();
}

function onAccountChange() {
  paintAccount();
  const route = parseHash();
  if (ctx.account.recovering() && route.path !== 'new-password') {
    window.location.hash = '#/new-password'; // arrived from a password-reset link
    return;
  }
  const user = ctx.account.user();
  const userId = user ? user.id : null;
  if (userId !== lastUserId) {
    lastUserId = userId;
    if (AUTH_PAGES.includes(route.path)) render({ force: true });
    else if (listPage()) { listChanged = true; refreshForList(); }
  }
}

/** Another device's changes arrived: redraw pages that show them. */
function onDataChange() {
  if (!listPage()) return;
  listChanged = true;
  refreshForList();
}

// Remember where people were when they choose to sign in, to take them back.
document.addEventListener('click', (event) => {
  if (event.target.closest('[data-sign-in-link], a[href="#/signin"], a[href="#/signup"]')) {
    const route = parseHash();
    if (!AUTH_PAGES.includes(route.path)) accountViews.rememberReturn(route.hash);
  }
}, { capture: true });
document.addEventListener('click', (event) => {
  const menu = accountSlot.querySelector('details[open]');
  if (menu && !menu.contains(event.target)) menu.open = false;
});

searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const query = searchForm.elements.q.value.trim();
  if (query) window.location.hash = `#/search?q=${encodeURIComponent(query)}`;
});

window.addEventListener('hashchange', () => {
  inAppSteps += 1;
  render();
});
document.addEventListener('preview:closed', refreshForList);
window.addEventListener('scroll', paintNav, { passive: true });
inAppSteps = 1;
// A signed-in viewer's first page waits briefly for the account's latest
// history, so a title paused on another device resumes from the right spot.
// Guests don't wait: init() returns at once without a saved sign-in.
Promise.race([ctx.account.init(), new Promise((resolve) => { setTimeout(resolve, 3000); })])
  .catch(() => {})
  .then(() => render({ force: true }));
