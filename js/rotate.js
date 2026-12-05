// Turning a phone sideways on the watch page gives the video the whole screen.
//
// Browsers only let a page go full screen right after a tap, so the page
// can't always do it the moment the phone turns. What always happens: in
// landscape on a phone the bar above the player hides (CSS, see
// .watch-full in app.css) and the video fills the window, with a small
// button to bring the bar back. Where the browser allows it, the page also
// goes truly full screen (hiding the browser's own address bar), and leaves
// full screen again when the phone turns back upright. And when the viewer
// taps the player's own full-screen button, the phone turns the video
// sideways by itself (screen orientation lock, supported on Android).

const PEEK_MS = 5000;

export function watchRotation(root) {
  const shell = root.querySelector('.watch-full');
  const peek = root.querySelector('[data-watch-peek]');
  if (!shell) return () => {};
  const phone = window.matchMedia('(pointer: coarse)');
  const landscape = window.matchMedia('(orientation: landscape)');
  let ownFullscreen = false; // full screen that this page asked for (not the player's)
  let peekTimer = null;

  const lock = () => {
    if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
  };
  const unlock = () => {
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (error) { /* not locked */ }
  };

  function enterFullscreen() {
    const el = document.documentElement;
    if (document.fullscreenElement || !el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => { ownFullscreen = true; })
      .catch(() => { /* no recent tap: the landscape layout still fills the window */ });
  }

  function leaveOwnFullscreen() {
    if (ownFullscreen && document.fullscreenElement === document.documentElement) {
      document.exitFullscreen().catch(() => {});
    }
    ownFullscreen = false;
  }

  function onOrientation() {
    if (!phone.matches) return;
    if (landscape.matches) enterFullscreen();
    else leaveOwnFullscreen();
    hidePeek();
  }

  function onFullscreenChange() {
    if (!document.fullscreenElement) {
      ownFullscreen = false;
      unlock();
      return;
    }
    // The player went full screen from its own button: show it sideways.
    if (phone.matches && document.fullscreenElement !== document.documentElement) lock();
  }

  function hidePeek() {
    clearTimeout(peekTimer);
    shell.classList.remove('is-peeking');
  }

  function onPeek() {
    if (shell.classList.contains('is-peeking')) { hidePeek(); return; }
    shell.classList.add('is-peeking');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(hidePeek, PEEK_MS);
    // This tap counts as permission to go full screen, if the turn couldn't.
    if (landscape.matches) enterFullscreen();
  }

  // Keep the bar open while it's being used.
  function onBarUse() {
    if (!shell.classList.contains('is-peeking')) return;
    clearTimeout(peekTimer);
    peekTimer = setTimeout(hidePeek, PEEK_MS);
  }

  landscape.addEventListener('change', onOrientation);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  if (peek) peek.addEventListener('click', onPeek);
  shell.addEventListener('pointerdown', onBarUse);
  shell.addEventListener('focusin', onBarUse);

  return () => {
    landscape.removeEventListener('change', onOrientation);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    clearTimeout(peekTimer);
    leaveOwnFullscreen();
    unlock();
  };
}
