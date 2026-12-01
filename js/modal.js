// The details pop-up. It opens over whatever page you're on when a card is
// clicked, and its address (?title=movie-603) means Back closes it and the
// link can be shared. Built on <dialog>, which keeps focus inside it and
// closes on Escape.
import { html } from './html.js';
import { titleContent } from './title.js';
import { empty } from './ui.js';

export function createModal({ ctx, wire, requestClose }) {
  const dialog = document.querySelector('[data-modal]');
  const content = dialog.querySelector('[data-modal-content]');
  let current = null;   // 'movie:603'
  let cleanup = null;
  let token = 0;
  let opener = null;    // element to give focus back to
  let pageTitle = '';

  function show(mediaType, id) {
    const key = `${mediaType}:${id}`;
    if (key === current) return;
    const firstOpen = !current;
    current = key;
    const mine = ++token;
    if (cleanup) { cleanup(); cleanup = null; }
    if (firstOpen) {
      opener = document.activeElement;
      pageTitle = document.title;
    }
    content.innerHTML = html`<div class="modal__loading" role="status">Loading…</div>`.toString();
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('modal-open');
    dialog.scrollTop = 0;

    titleContent(mediaType, id, ctx).then((page) => {
      if (mine !== token) return;
      content.innerHTML = page.body.toString();
      document.title = `${page.title} | Obit Movies`;
      wire(content);
      cleanup = page.mount(content, () => mine === token) || null;
      dialog.scrollTop = 0;
      const close = dialog.querySelector('[data-modal-close]');
      if (close) close.focus({ preventScroll: true });
    }).catch((error) => {
      if (mine !== token) return;
      content.innerHTML = html`<div class="modal__error">${error && error.status === 404
        ? empty("That title doesn't exist", 'It may have been removed from the catalogue.')
        : empty("This title didn't load", "TMDB isn't responding, or you're offline. Close this and try again.")}</div>`.toString();
    });
  }

  function hide() {
    if (!current) return;
    current = null;
    token += 1;
    if (cleanup) { cleanup(); cleanup = null; }
    if (dialog.open) dialog.close();
    content.innerHTML = '';
    document.body.classList.remove('modal-open');
    if (pageTitle) document.title = pageTitle;
    if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    opener = null;
  }

  // Close requests go through the address, so Back and the X behave the same.
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); requestClose(); });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-modal-close]')) requestClose();
  });

  return { show, hide, isOpen: () => Boolean(current) };
}
