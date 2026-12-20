/* Click-to-load self-hosted giscus loader for /drafts/<slug>/ Brief Dossier pages.

   Connects to https://giscus.app only when the visitor clicks "Load discussion" (or returns from
   GitHub OAuth with ?giscus= in the URL). Keeps the returned giscus session in localStorage
   (docs/PARTICIPATION.md §11.3, O2) and clears it on Sign out or credential-expiry messages.

   Maps to a pinned GitHub Discussion number (never fuzzy search, never auto-creates threads).
   Strict DOM builders only — zero innerHTML. */

export const GISCUS_ORIGIN = 'https://giscus.app';
export const GISCUS_SESSION_KEY = 'giscus-session';
export const GISCUS_OAUTH_PENDING_KEY = 'giscus-oauth-pending';

const MAX_RESIZE_HEIGHT = 20000;
const MIN_RESIZE_HEIGHT = 100;

export function parseGitHubRepoSlug(url) {
  if (typeof url !== 'string' || !url.startsWith('https://github.com/')) return '';
  try {
    const parsed = new URL(url);
    if (parsed.origin !== 'https://github.com') return '';
    const parts = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
    if (parts.length < 2) return '';
    const owner = parts[0];
    const repo = parts[1];
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return '';
    return `${owner}/${repo}`;
  } catch {
    return '';
  }
}

export function consumeOAuthSessionFromUrl(href) {
  try {
    const url = new URL(String(href || ''));
    const sessionToken = url.searchParams.get('giscus') || '';
    url.searchParams.delete('giscus');
    url.hash = '';
    return {
      sessionToken,
      cleanUrl: url.toString()
    };
  } catch {
    return { sessionToken: '', cleanUrl: '' };
  }
}

export function resolveGiscusTheme(pageHref) {
  try {
    const url = new URL(String(pageHref || ''));
    if (url.protocol === 'https:') {
      return new URL('../../giscus/placard.css', url.href).href;
    }
  } catch {
    // Fall back to a built-in high-contrast theme for local HTTP previews without theme CORS.
  }
  return 'light_high_contrast';
}

export function buildGiscusWidgetUrl({
  repo,
  number,
  pageUrl,
  containerId = 'dossier-discussion',
  session = '',
  theme = '',
  lang = 'en',
  description = ''
} = {}) {
  const num = Number(number);
  if (!repo || !Number.isInteger(num) || num <= 0) {
    throw new Error('buildGiscusWidgetUrl requires a repository slug and positive discussion number.');
  }

  const basePage = consumeOAuthSessionFromUrl(pageUrl).cleanUrl || String(pageUrl || '');
  const originWithAnchor = containerId ? `${basePage}#${containerId}` : basePage;
  const resolvedTheme = theme || resolveGiscusTheme(basePage);

  const params = new URLSearchParams({
    origin: originWithAnchor,
    session: session || '',
    theme: resolvedTheme,
    reactionsEnabled: '1',
    emitMetadata: '0',
    inputPosition: 'bottom',
    repo,
    repoId: '',
    category: '',
    categoryId: '',
    strict: '0',
    description: String(description || ''),
    backLink: basePage,
    number: String(num)
  });

  const langPrefix = lang && lang !== 'en' ? `/${encodeURIComponent(lang)}` : '';
  return `${GISCUS_ORIGIN}${langPrefix}/widget?${params.toString()}`;
}

export function interpretGiscusMessage(origin, data) {
  if (origin !== GISCUS_ORIGIN) return null;
  if (!data || typeof data !== 'object' || !data.giscus || typeof data.giscus !== 'object') {
    return null;
  }

  const payload = data.giscus;
  const resizeRaw = Number(payload.resizeHeight);
  const resizeHeight = Number.isFinite(resizeRaw) && resizeRaw > 0
    ? Math.min(MAX_RESIZE_HEIGHT, Math.max(MIN_RESIZE_HEIGHT, Math.ceil(resizeRaw)))
    : null;

  const signOut = Boolean(payload.signOut);
  const error = typeof payload.error === 'string' ? payload.error : '';
  const clearSession = signOut
    || error.includes('Bad credentials')
    || error.includes('Invalid state value')
    || error.includes('State has expired');

  const notFound = error.includes('Discussion not found');
  const rateLimited = error.includes('API rate limit exceeded');

  return {
    resizeHeight,
    signOut,
    clearSession,
    notFound,
    rateLimited,
    error
  };
}

function readStoredSession(storage) {
  if (!storage) return '';
  try {
    const raw = storage.getItem(GISCUS_SESSION_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    return typeof parsed === 'string' ? parsed : '';
  } catch {
    try {
      storage.removeItem(GISCUS_SESSION_KEY);
    } catch {
      // Ignore storage failures in restricted contexts.
    }
    return '';
  }
}

function writeStoredSession(storage, token) {
  if (!storage || !token) return;
  try {
    storage.setItem(GISCUS_SESSION_KEY, JSON.stringify(token));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function clearStoredSession(storage) {
  if (!storage) return;
  try {
    storage.removeItem(GISCUS_SESSION_KEY);
  } catch {
    // Ignore storage failures.
  }
}

function readOAuthPending(storage) {
  if (!storage) return false;
  try {
    return storage.getItem(GISCUS_OAUTH_PENDING_KEY) === '1';
  } catch {
    return false;
  }
}

function writeOAuthPending(storage) {
  if (!storage) return;
  try {
    storage.setItem(GISCUS_OAUTH_PENDING_KEY, '1');
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function clearOAuthPending(storage) {
  if (!storage) return;
  try {
    storage.removeItem(GISCUS_OAUTH_PENDING_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function initDiscussionEmbed(doc = document, win = window) {
  const provider = (doc.querySelector('meta[name="discussion-provider"]')?.content || '').trim();
  if (provider !== 'giscus') return null;

  const panel = doc.querySelector('[data-discussion-panel]');
  if (!panel) return null;

  const repo = (panel.dataset?.giscusRepo || panel.getAttribute('data-giscus-repo') || '').trim();
  const number = Number(panel.dataset?.giscusNumber || panel.getAttribute('data-giscus-number') || '');
  if (!repo || !Number.isInteger(number) || number <= 0) return null;

  const loadBtn = panel.querySelector('[data-load-discussion]');
  const loadedWrap = panel.querySelector('[data-discussion-loaded]');
  const slot = panel.querySelector('[data-discussion-slot]');
  const errorBox = panel.querySelector('[data-discussion-error]');
  const hideBtn = panel.querySelector('[data-hide-discussion]');
  if (!loadBtn || !loadedWrap || !slot) return null;

  const containerId = panel.closest('section[id]')?.id || 'dossier-discussion';
  const briefTitle = (panel.dataset?.briefTitle || panel.getAttribute('data-brief-title') || '').trim();
  const description = (doc.querySelector('meta[name="description"]')?.content || '').trim();

  // Reveal the interactive trigger only once JS is active so no-JS visitors see the GitHub link alone.
  loadBtn.hidden = false;

  const oauth = consumeOAuthSessionFromUrl(win.location.href);
  let session = '';
  let autoMountFromOAuth = false;
  if (oauth.sessionToken) {
    const oauthPending = readOAuthPending(win.sessionStorage);
    clearOAuthPending(win.sessionStorage);
    try {
      win.history.replaceState(undefined, doc.title, oauth.cleanUrl);
    } catch {
      // Ignore history restrictions.
    }
    if (oauthPending) {
      session = oauth.sessionToken;
      writeStoredSession(win.localStorage, session);
      autoMountFromOAuth = true;
    } else {
      session = readStoredSession(win.localStorage);
    }
  } else {
    session = readStoredSession(win.localStorage);
  }

  let iframe = null;
  let loadingStatus = null;

  function ensureLoadingStatus() {
    if (loadingStatus) return loadingStatus;
    loadingStatus = doc.createElement('p');
    loadingStatus.className = 'discussion-status';
    loadingStatus.setAttribute('role', 'status');
    loadingStatus.setAttribute('aria-live', 'polite');
    loadingStatus.hidden = true;
    if (typeof loadedWrap.insertBefore === 'function') {
      loadedWrap.insertBefore(loadingStatus, slot);
    }
    return loadingStatus;
  }

  function showLoadingStatus() {
    const status = ensureLoadingStatus();
    status.textContent = 'Loading discussion…';
    status.hidden = false;
  }

  function clearLoadingStatus() {
    if (!loadingStatus) return;
    loadingStatus.textContent = '';
    loadingStatus.hidden = true;
  }

  function showError(message) {
    if (!errorBox) return;
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function clearError() {
    if (!errorBox) return;
    errorBox.textContent = '';
    errorBox.hidden = true;
  }

  function mountFrame(activeSession) {
    clearError();
    writeOAuthPending(win.sessionStorage);
    const src = buildGiscusWidgetUrl({
      repo,
      number,
      pageUrl: win.location.href,
      containerId,
      session: activeSession,
      description
    });

    const status = ensureLoadingStatus();
    showLoadingStatus();

    const nextFrame = doc.createElement('iframe');
    nextFrame.className = 'giscus-frame giscus-frame--loading';
    nextFrame.title = briefTitle
      ? `GitHub discussion for ${briefTitle} (via giscus)`
      : 'GitHub discussion (via giscus)';
    nextFrame.setAttribute('scrolling', 'no');
    nextFrame.setAttribute('allow', 'clipboard-write');
    nextFrame.src = src;
    nextFrame.addEventListener('load', () => {
      nextFrame.classList.remove('giscus-frame--loading');
      clearLoadingStatus();
    });
    nextFrame.addEventListener('error', () => {
      nextFrame.classList.remove('giscus-frame--loading');
      clearLoadingStatus();
      showError('Unable to load the discussion widget right now. Open the thread on GitHub instead.');
    });

    if (typeof loadedWrap.insertBefore === 'function') {
      slot.replaceChildren(nextFrame);
    } else {
      slot.replaceChildren(status, nextFrame);
    }
    iframe = nextFrame;
    loadedWrap.hidden = false;
    loadBtn.setAttribute('aria-expanded', 'true');
  }

  function unmountFrame() {
    clearOAuthPending(win.sessionStorage);
    clearLoadingStatus();
    slot.replaceChildren();
    iframe = null;
    loadedWrap.hidden = true;
    clearError();
    loadBtn.setAttribute('aria-expanded', 'false');
    loadBtn.focus();
  }

  function onMessage(event) {
    const info = interpretGiscusMessage(event.origin, event.data);
    if (!info) return;

    if (info.resizeHeight && iframe) {
      iframe.style.height = `${info.resizeHeight}px`;
    }

    if (info.clearSession) {
      const hadSession = Boolean(session || readStoredSession(win.localStorage));
      session = '';
      clearStoredSession(win.localStorage);
      if (hadSession && iframe) {
        mountFrame('');
      }
      return;
    }

    if (info.notFound) {
      showError('This discussion thread could not be loaded. Use the GitHub link above instead.');
    } else if (info.rateLimited) {
      showError('GitHub rate-limited anonymous discussion reads right now. Sign in inside the widget or open the thread on GitHub.');
    } else if (info.error) {
      showError('Unable to load the discussion widget right now. Open the thread on GitHub instead.');
    }
  }

  loadBtn.addEventListener('click', () => {
    if (iframe) return;
    mountFrame(session);
  });

  if (hideBtn) {
    hideBtn.addEventListener('click', unmountFrame);
  }

  win.addEventListener('message', onMessage);

  // When returning from a same-tab giscus OAuth flow (?giscus=...), open the signed-in widget right away.
  if (autoMountFromOAuth) {
    mountFrame(session);
  }

  return {
    mount: () => mountFrame(session),
    unmount: unmountFrame,
    destroy: () => win.removeEventListener('message', onMessage)
  };
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initDiscussionEmbed(document, window));
  } else {
    initDiscussionEmbed(document, window);
  }
}
