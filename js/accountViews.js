// Sign in, create an account, reset a password, choose a new one.
import { friendlyError } from './account.js';
import { html } from './html.js';

const RETURN_KEY = 'fm:return-to';
const MIN_PASSWORD = 8;

/** Remember the page to come back to after signing in. */
export function rememberReturn(hash) {
  if (!hash || /^#\/(signin|signup|reset|new-password)/.test(hash)) return;
  try { sessionStorage.setItem(RETURN_KEY, hash); } catch (error) { /* blocked */ }
}

function returnHash() {
  try { return sessionStorage.getItem(RETURN_KEY) || '#/'; } catch (error) { return '#/'; }
}

function panel({ title, lede, body }) {
  return html`<div class="auth">
    <div class="auth__panel">
      <h1 class="auth__title display">${title}</h1>
      ${lede ? html`<p class="auth__lede">${lede}</p>` : ''}
      ${body}
    </div>
  </div>`;
}

function field({ name, label, type = 'text', autocomplete, hint = '' }) {
  return html`<label class="auth__field">
    <span>${label}</span>
    <input name="${name}" type="${type}" autocomplete="${autocomplete}" required>
    ${hint ? html`<small>${hint}</small>` : ''}
  </label>`;
}

/** After success, keep the message but put away the boxes and button. */
function hideInputs(root) {
  root.querySelectorAll('form .auth__field, form button[type="submit"]').forEach((el) => { el.hidden = true; });
}

const status = html`<p class="auth__status" data-auth-status role="alert" hidden></p>`;

/** Wire a form: run `action(values)`, show errors, disable while busy. */
function mountForm(root, action) {
  const form = root.querySelector('form');
  const out = root.querySelector('[data-auth-status]');
  const button = form.querySelector('button[type="submit"]');
  const show = (text, kind = 'error') => {
    out.textContent = text;
    out.dataset.kind = kind;
    out.hidden = !text;
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    button.disabled = true;
    show('');
    try {
      await action(values, show);
    } catch (error) {
      show(friendlyError(error));
    } finally {
      button.disabled = false;
    }
  });
  return show;
}

function signedInPanel(ctx) {
  const user = ctx.account.user();
  return {
    title: 'Your account',
    body: panel({
      title: 'You’re signed in',
      lede: html`As <strong>${user.email}</strong>. Your watch history and My List are saved to your account and follow you to any device you sign in on.`,
      body: html`<div class="auth__actions">
        <a class="btn btn--play" href="${returnHash()}">Keep watching</a>
        <button class="btn" type="button" data-action="sign-out">Sign out</button>
      </div>`,
    }),
  };
}

export function signin(route, ctx) {
  if (ctx.account.user()) return signedInPanel(ctx);
  const linkError = ctx.account.takeLinkError();
  return {
    title: 'Sign in',
    body: panel({
      title: 'Sign in',
      lede: 'Pick up where you left off on any device. Your watch history and My List are saved to your account.',
      body: html`<form class="auth__form" novalidate>
        ${field({ name: 'email', label: 'Email', type: 'email', autocomplete: 'email' })}
        ${field({ name: 'password', label: 'Password', type: 'password', autocomplete: 'current-password' })}
        ${status}
        <button class="btn btn--play" type="submit">Sign in</button>
      </form>
      <p class="auth__switch"><a href="#/reset">Forgot your password?</a></p>
      <p class="auth__switch">New to Obit Movies? <a href="#/signup">Create an account</a></p>`,
    }),
    mount(root) {
      const show = mountForm(root, async ({ email, password }) => {
        await ctx.account.signIn(email.trim(), password);
        window.location.hash = returnHash();
      });
      if (linkError) show(`That link didn't work: ${linkError}. Sign in, or ask for a new link.`);
    },
  };
}

export function signup(route, ctx) {
  if (ctx.account.user()) return signedInPanel(ctx);
  return {
    title: 'Create an account',
    body: panel({
      title: 'Create an account',
      lede: 'Free. It keeps your watch history and My List in step across your phone, laptop and TV. Anything you’ve watched on this device comes with you.',
      body: html`<form class="auth__form" novalidate>
        ${field({ name: 'email', label: 'Email', type: 'email', autocomplete: 'email' })}
        ${field({ name: 'password', label: 'Password', type: 'password', autocomplete: 'new-password', hint: `At least ${MIN_PASSWORD} characters.` })}
        ${status}
        <button class="btn btn--play" type="submit">Create account</button>
      </form>
      <p class="auth__switch">Already have an account? <a href="#/signin">Sign in</a></p>`,
    }),
    mount(root) {
      mountForm(root, async ({ email, password }, show) => {
        if (password.length < MIN_PASSWORD) {
          show(`Choose a password of at least ${MIN_PASSWORD} characters.`);
          return;
        }
        const result = await ctx.account.signUp(email.trim(), password);
        if (result === 'signed-in') {
          window.location.hash = returnHash();
        } else {
          hideInputs(root);
          show(`Almost done. We sent a confirmation link to ${email.trim()}. Open it on this device to finish, then you're signed in. No email? Check spam, or wait a few minutes and try again.`, 'success');
        }
      });
    },
  };
}

export function reset(route, ctx) {
  return {
    title: 'Reset your password',
    body: panel({
      title: 'Reset your password',
      lede: 'Enter your account’s email and we’ll send you a link to choose a new password.',
      body: html`<form class="auth__form" novalidate>
        ${field({ name: 'email', label: 'Email', type: 'email', autocomplete: 'email' })}
        ${status}
        <button class="btn btn--play" type="submit">Send reset link</button>
      </form>
      <p class="auth__switch"><a href="#/signin">Back to sign in</a></p>`,
    }),
    mount(root) {
      mountForm(root, async ({ email }, show) => {
        await ctx.account.resetPassword(email.trim());
        hideInputs(root);
        show(`If ${email.trim()} has an account, a reset link is on its way. Open it on this device.`, 'success');
      });
    },
  };
}

export function newPassword(route, ctx) {
  if (!ctx.account.user()) {
    return {
      title: 'Choose a new password',
      body: panel({
        title: 'This link has expired',
        lede: 'Password links work once, for a limited time, on the device that asked for them. Ask for a new one.',
        body: html`<div class="auth__actions"><a class="btn btn--play" href="#/reset">Send a new link</a></div>`,
      }),
    };
  }
  return {
    title: 'Choose a new password',
    body: panel({
      title: 'Choose a new password',
      lede: html`For <strong>${ctx.account.user().email}</strong>.`,
      body: html`<form class="auth__form" novalidate>
        ${field({ name: 'password', label: 'New password', type: 'password', autocomplete: 'new-password', hint: `At least ${MIN_PASSWORD} characters.` })}
        ${status}
        <button class="btn btn--play" type="submit">Save password</button>
      </form>`,
    }),
    mount(root) {
      mountForm(root, async ({ password }, show) => {
        if (password.length < MIN_PASSWORD) {
          show(`Choose a password of at least ${MIN_PASSWORD} characters.`);
          return;
        }
        await ctx.account.updatePassword(password);
        hideInputs(root);
        show('Password saved. You’re signed in.', 'success');
      });
    },
  };
}
