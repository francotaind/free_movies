// Hover previews: rest the pointer on a card and it grows into a larger card
// with Play, My List and More info buttons, the rating and genres. Mouse and
// trackpad only; on touch screens a tap opens the details pop-up instead.
import { html } from './html.js';
import { genreNames, img } from './tmdb.js';
import { ICONS, myListButton, playTarget, STAR, titleHash, typeLabel } from './ui.js';

const DELAY = 450;
const SCALE = 1.45;

export function createPreview({ store, myList }) {
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  let timer = null;
  let card = null;      // the card being hovered
  let preview = null;   // the floating preview element

  function remove() {
    clearTimeout(timer);
    timer = null;
    card = null;
    if (preview) {
      preview.remove();
      document.dispatchEvent(new CustomEvent('preview:closed'));
    }
    preview = null;
  }

  function build(source) {
    const d = source.dataset;
    const item = {
      media_type: d.type, id: Number(d.id), title: d.name, year: d.year,
      poster_path: d.poster || null, backdrop_path: d.backdrop || null,
    };
    const art = item.backdrop_path || item.poster_path;
    const play = playTarget(item.media_type, item.id, store);
    const el = document.createElement('div');
    el.className = 'preview';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', item.title);
    el.innerHTML = html`
      <a class="preview__art${item.backdrop_path ? '' : ' preview__art--poster'}" href="${titleHash(item.media_type, item.id)}" data-title="${item.media_type}:${item.id}" tabindex="-1">
        ${art ? html`<img src="${img(art, item.backdrop_path ? 'w780' : 'w342')}" alt="">` : ''}
        <span class="preview__name">${item.title}</span>
      </a>
      <div class="preview__body">
        <div class="preview__buttons">
          <a class="round-btn round-btn--play" href="${play.hash}" aria-label="${play.verb} ${item.title}" title="${play.verb}">${ICONS.play}</a>
          ${myListButton(item, myList.has(item.media_type, item.id))}
          <a class="round-btn preview__more" href="${titleHash(item.media_type, item.id)}" data-title="${item.media_type}:${item.id}"
             aria-label="More info about ${item.title}" title="More info">${ICONS.info}</a>
        </div>
        <div class="preview__meta">
          ${d.rating ? html`<span>${STAR} <strong>${Number(d.rating).toFixed(1)}</strong></span>` : ''}
          ${item.year ? html`<span>${item.year}</span>` : ''}
          <span class="badge">${typeLabel(item.media_type)}</span>
        </div>
        <p class="preview__genres" data-genres></p>
      </div>`.toString();

    const ids = (d.genres || '').split(',').map(Number).filter(Boolean);
    if (ids.length) {
      genreNames(item.media_type).then((names) => {
        const line = el.querySelector('[data-genres]');
        if (line) line.textContent = ids.map((gid) => names.get(gid)).filter(Boolean).slice(0, 3).join(', ');
      });
    }
    return el;
  }

  function place(el, source) {
    const rect = source.getBoundingClientRect();
    const gutter = 12;
    const width = Math.min(Math.max(rect.width * SCALE, 280), window.innerWidth - gutter * 2);
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(gutter, Math.min(left, window.innerWidth - width - gutter));
    const artHeight = (width * 9) / 16;
    const top = rect.top + rect.height / 2 - artHeight / 2;
    el.style.width = `${width}px`;
    el.style.left = `${left + window.scrollX}px`;
    el.style.top = `${Math.max(top, 8) + window.scrollY}px`;
    // Grow out of the card: start at its size and position.
    const originX = rect.left + rect.width / 2 - left;
    el.style.transformOrigin = `${originX}px ${artHeight / 2}px`;
    el.style.setProperty('--from-scale', String(rect.width / width));
  }

  function open(source) {
    if (!document.contains(source)) return;
    const el = build(source);
    document.body.appendChild(el);
    place(el, source);
    preview = el;
    el.addEventListener('pointerleave', (event) => {
      if (!card || !card.contains(event.relatedTarget)) remove();
    });
    el.addEventListener('click', (event) => {
      if (event.target.closest('a')) setTimeout(remove, 0); // let the link act first
    });
  }

  document.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'mouse' || !canHover.matches) return;
    const source = event.target.closest('[data-preview]');
    if (!source || source === card || (preview && preview.contains(event.target))) return;
    if (source.closest('[data-modal]')) return; // the pop-up sits above everything; no previews in it
    remove();
    card = source;
    timer = setTimeout(() => { timer = null; open(source); }, DELAY);
  });
  document.addEventListener('pointerout', (event) => {
    if (!card || card.contains(event.relatedTarget)) return;
    if (preview && preview.contains(event.relatedTarget)) return;
    remove();
  });
  window.addEventListener('scroll', remove, { passive: true });
  window.addEventListener('resize', remove);
  window.addEventListener('hashchange', remove);
  document.addEventListener('scroll', (event) => {
    if (event.target && event.target.matches && event.target.matches('[data-row-track], [data-modal]')) remove();
  }, { capture: true, passive: true });

  return { remove };
}
