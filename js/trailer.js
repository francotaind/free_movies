// Plays a title's trailer silently behind the hero after a short pause, the
// way streaming services do. Uses YouTube's embed and its postMessage API to
// mute, unmute, pause and notice the end. Skipped for viewers who ask for
// reduced motion. If YouTube is blocked, the backdrop simply stays.
import { ICONS } from './ui.js';

const ORIGIN = 'https://www.youtube-nocookie.com';
const START_DELAY = 2500;

/**
 * `host` is the hero element: it needs a [data-trailer] container and may
 * hold a [data-trailer-sound] button. Returns a cleanup function.
 */
export function mountTrailer(host, videoKey) {
  const slot = host.querySelector('[data-trailer]');
  const button = host.querySelector('[data-trailer-sound]');
  if (!slot || !videoKey) return () => {};
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};

  let frame = null;
  let muted = true;
  let ended = false;
  let visible = true;
  let timer = null;

  const send = (func, args = []) => {
    if (frame && frame.contentWindow) {
      frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), ORIGIN);
    }
  };

  function paintButton() {
    if (!button) return;
    button.hidden = !frame;
    button.innerHTML = (ended ? ICONS.replay : muted ? ICONS.muted : ICONS.sound).toString();
    const label = ended ? 'Replay trailer' : muted ? 'Turn trailer sound on' : 'Turn trailer sound off';
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  function start() {
    if (frame || document.hidden) return;
    ended = false;
    frame = document.createElement('iframe');
    frame.className = 'trailer__frame';
    frame.title = 'Trailer';
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.allow = 'autoplay; encrypted-media';
    const params = new URLSearchParams({
      autoplay: '1', mute: '1', controls: '0', disablekb: '1', fs: '0', iv_load_policy: '3',
      modestbranding: '1', playsinline: '1', rel: '0', enablejsapi: '1', origin: window.location.origin,
    });
    frame.src = `${ORIGIN}/embed/${encodeURIComponent(videoKey)}?${params}`;
    frame.addEventListener('load', () => {
      // Ask the player to report its state to this page.
      frame.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), ORIGIN);
    });
    slot.replaceChildren(frame);
    paintButton();
  }

  function stop() {
    if (frame) frame.remove();
    frame = null;
    host.classList.remove('is-trailing');
    paintButton();
  }

  function onMessage(event) {
    if (event.origin !== ORIGIN || !frame || event.source !== frame.contentWindow) return;
    let data;
    try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch (error) { return; }
    const state = data && data.info && typeof data.info === 'object' ? data.info.playerState : undefined;
    if (state === 1) {
      host.classList.add('is-trailing'); // fade the trailer in over the backdrop
      if (!visible) send('pauseVideo');
    } else if (state === 0) {
      ended = true;
      host.classList.remove('is-trailing'); // back to the backdrop
      paintButton();
    }
  }

  function onButton() {
    if (ended) {
      ended = false;
      send('seekTo', [0, true]);
      send('playVideo');
    } else {
      muted = !muted;
      send(muted ? 'mute' : 'unMute');
    }
    paintButton();
  }

  // Pause while the hero is scrolled out of sight or the tab is hidden.
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio > 0.3;
    if (!ended) send(visible ? 'playVideo' : 'pauseVideo');
  }, { threshold: [0, 0.3, 1] }) : null;
  const onVisibility = () => { if (!ended) send(document.hidden ? 'pauseVideo' : 'playVideo'); };

  window.addEventListener('message', onMessage);
  document.addEventListener('visibilitychange', onVisibility);
  if (button) button.addEventListener('click', onButton);
  if (observer) observer.observe(host);
  timer = setTimeout(start, START_DELAY);

  return function cleanup() {
    clearTimeout(timer);
    window.removeEventListener('message', onMessage);
    document.removeEventListener('visibilitychange', onVisibility);
    if (button) button.removeEventListener('click', onButton);
    if (observer) observer.disconnect();
    stop();
  };
}
