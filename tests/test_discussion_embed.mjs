/* Unit and fake-DOM behavior tests for public/discussion-embed.js.

   Run from the project root, no install needed:
       node tests/test_discussion_embed.mjs

   Every repository slug, discussion number, URL, and token below is made up. */

import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const {
  GISCUS_OAUTH_PENDING_KEY,
  GISCUS_ORIGIN,
  GISCUS_SESSION_KEY,
  buildGiscusWidgetUrl,
  consumeOAuthSessionFromUrl,
  initDiscussionEmbed,
  interpretGiscusMessage,
  parseGitHubRepoSlug,
  resolveGiscusTheme
} = await import(pathToFileURL(join(ROOT, 'public', 'discussion-embed.js')).href);

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
}

function makeFakeDom({
  provider = 'giscus',
  repo = 'example-org/campaigns',
  number = '42',
  briefTitle = 'Human Review First',
  description = 'Example proposal summary.',
  href = 'https://laborethics.org/drafts/human-review-first/',
  storedSessionRaw = null,
  oauthPending = false
} = {}) {
  const attrs = new Map();
  function makeElement(tagName) {
    const elAttrs = new Map();
    const listeners = new Map();
    const classSet = new Set();
    const el = {
      tagName: tagName.toUpperCase(),
      hidden: false,
      textContent: '',
      children: [],
      dataset: {},
      style: {},
      title: '',
      src: '',
      get className() {
        return [...classSet].join(' ');
      },
      set className(val) {
        classSet.clear();
        String(val || '').split(/\s+/).filter(Boolean).forEach((c) => classSet.add(c));
      },
      classList: {
        add(c) { classSet.add(c); },
        remove(c) { classSet.delete(c); },
        contains(c) { return classSet.has(c); }
      },
      setAttribute(name, val) {
        elAttrs.set(name, String(val));
      },
      getAttribute(name) {
        if (name === 'data-giscus-repo') return el.dataset.giscusRepo || '';
        if (name === 'data-giscus-number') return el.dataset.giscusNumber || '';
        if (name === 'data-brief-title') return el.dataset.briefTitle || '';
        return elAttrs.has(name) ? elAttrs.get(name) : null;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatch(type, event = {}) {
        for (const fn of listeners.get(type) || []) fn(event);
      },
      replaceChildren(...nodes) {
        el.children = nodes;
      },
      insertBefore(node, ref) {
        const existing = el.children.indexOf(node);
        if (existing >= 0) el.children.splice(existing, 1);
        const idx = el.children.indexOf(ref);
        if (idx >= 0) el.children.splice(idx, 0, node);
        else el.children.push(node);
        return node;
      },
      focus() {
        doc.activeElement = el;
      },
      closest(sel) {
        if (sel === 'section[id]') return section;
        return null;
      },
      querySelector(sel) {
        if (sel === '[data-load-discussion]') return loadBtn;
        if (sel === '[data-discussion-loaded]') return loadedWrap;
        if (sel === '[data-discussion-slot]') return slot;
        if (sel === '[data-discussion-error]') return errorBox;
        if (sel === '[data-hide-discussion]') return hideBtn;
        return null;
      }
    };
    return el;
  }

  const section = makeElement('section');
  section.id = 'dossier-discussion';

  const panel = makeElement('div');
  panel.dataset.giscusRepo = repo;
  panel.dataset.giscusNumber = number;
  panel.dataset.briefTitle = briefTitle;

  const loadBtn = makeElement('button');
  loadBtn.hidden = true;
  loadBtn.setAttribute('aria-expanded', 'false');

  const loadedWrap = makeElement('div');
  loadedWrap.hidden = true;

  const slot = makeElement('div');
  const errorBox = makeElement('p');
  errorBox.hidden = true;
  const hideBtn = makeElement('button');

  const metaProvider = provider !== null ? { content: provider } : null;
  const metaDescription = { content: description };

  const store = new Map();
  if (storedSessionRaw !== null) {
    store.set(GISCUS_SESSION_KEY, storedSessionRaw);
  }
  const localStorage = {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); }
  };

  const sessionStore = new Map();
  if (oauthPending) {
    sessionStore.set(GISCUS_OAUTH_PENDING_KEY, '1');
  }
  const sessionStorage = {
    getItem(k) { return sessionStore.has(k) ? sessionStore.get(k) : null; },
    setItem(k, v) { sessionStore.set(k, String(v)); },
    removeItem(k) { sessionStore.delete(k); }
  };

  const winListeners = new Map();
  const replaceStateCalls = [];
  const win = {
    location: { href },
    localStorage,
    sessionStorage,
    history: {
      replaceState(_state, _title, url) {
        replaceStateCalls.push(url);
        win.location.href = url;
      }
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type) || [];
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    emitMessage(origin, data) {
      for (const fn of winListeners.get('message') || []) {
        fn({ origin, data });
      }
    }
  };

  const doc = {
    title: `${briefTitle} — Brief Dossier`,
    activeElement: null,
    createElement(tag) {
      return makeElement(tag);
    },
    querySelector(sel) {
      if (sel === 'meta[name="discussion-provider"]') return metaProvider;
      if (sel === 'meta[name="description"]') return metaDescription;
      if (sel === '[data-discussion-panel]') return panel;
      return null;
    }
  };

  return {
    attrs,
    doc,
    win,
    store,
    sessionStore,
    replaceStateCalls,
    panel,
    loadBtn,
    loadedWrap,
    slot,
    errorBox,
    hideBtn,
    listenerCount: () => (winListeners.get('message') || []).length
  };
}

/* 1. Pure helpers */

test('parseGitHubRepoSlug accepts valid HTTPS GitHub repo URLs and rejects invalid ones', () => {
  assert.equal(parseGitHubRepoSlug('https://github.com/laborethics/campaigns/discussions/42'), 'laborethics/campaigns');
  assert.equal(parseGitHubRepoSlug('https://github.com/example-org/policy.repo'), 'example-org/policy.repo');
  assert.equal(parseGitHubRepoSlug('http://github.com/laborethics/campaigns/discussions/42'), '');
  assert.equal(parseGitHubRepoSlug('https://evil.example/laborethics/campaigns'), '');
  assert.equal(parseGitHubRepoSlug('https://github.com/only-owner'), '');
  assert.equal(parseGitHubRepoSlug(''), '');
});

test('consumeOAuthSessionFromUrl extracts ?giscus= and strips query param and hash', () => {
  const res = consumeOAuthSessionFromUrl('https://laborethics.org/drafts/human-review-first/?giscus=opaque-session-token&foo=bar#dossier-discussion');
  assert.equal(res.sessionToken, 'opaque-session-token');
  assert.equal(res.cleanUrl, 'https://laborethics.org/drafts/human-review-first/?foo=bar');

  const noToken = consumeOAuthSessionFromUrl('https://laborethics.org/drafts/human-review-first/#dossier-discussion');
  assert.equal(noToken.sessionToken, '');
  assert.equal(noToken.cleanUrl, 'https://laborethics.org/drafts/human-review-first/');
});

test('resolveGiscusTheme uses placard.css over HTTPS and light_high_contrast over local HTTP', () => {
  assert.equal(
    resolveGiscusTheme('https://laborethics.org/drafts/human-review-first/'),
    'https://laborethics.org/giscus/placard.css'
  );
  assert.equal(
    resolveGiscusTheme('http://127.0.0.1:4173/drafts/human-review-first/'),
    'light_high_contrast'
  );
});

test('buildGiscusWidgetUrl builds pinned discussion widget URL and rejects missing repo/number', () => {
  const widgetUrl = new URL(buildGiscusWidgetUrl({
    repo: 'example-org/campaigns',
    number: 17,
    pageUrl: 'https://laborethics.org/drafts/example-brief/?giscus=should-be-stripped#top',
    session: 'stored-tok',
    description: 'Short description'
  }));

  assert.equal(widgetUrl.origin, GISCUS_ORIGIN);
  assert.equal(widgetUrl.pathname, '/widget');
  assert.equal(widgetUrl.searchParams.get('repo'), 'example-org/campaigns');
  assert.equal(widgetUrl.searchParams.get('number'), '17');
  assert.equal(widgetUrl.searchParams.get('session'), 'stored-tok');
  assert.equal(widgetUrl.searchParams.get('theme'), 'https://laborethics.org/giscus/placard.css');
  assert.equal(widgetUrl.searchParams.get('origin'), 'https://laborethics.org/drafts/example-brief/#dossier-discussion');
  assert.equal(widgetUrl.searchParams.get('backLink'), 'https://laborethics.org/drafts/example-brief/');
  assert.equal(widgetUrl.searchParams.get('strict'), '0');
  assert.equal(widgetUrl.searchParams.get('description'), 'Short description');

  assert.throws(() => buildGiscusWidgetUrl({ repo: '', number: 1, pageUrl: 'https://laborethics.org/drafts/x/' }));
  assert.throws(() => buildGiscusWidgetUrl({ repo: 'a/b', number: 0, pageUrl: 'https://laborethics.org/drafts/x/' }));
});

test('interpretGiscusMessage ignores non-giscus origins and clamps/parses giscus payloads', () => {
  assert.equal(interpretGiscusMessage('https://evil.example', { giscus: { resizeHeight: 500 } }), null);
  assert.equal(interpretGiscusMessage(GISCUS_ORIGIN, { other: true }), null);

  const resized = interpretGiscusMessage(GISCUS_ORIGIN, { giscus: { resizeHeight: 40 } });
  assert.equal(resized.resizeHeight, 100);
  assert.equal(resized.clearSession, false);

  const clamped = interpretGiscusMessage(GISCUS_ORIGIN, { giscus: { resizeHeight: 99999 } });
  assert.equal(clamped.resizeHeight, 20000);

  const signedOut = interpretGiscusMessage(GISCUS_ORIGIN, { giscus: { signOut: true } });
  assert.equal(signedOut.signOut, true);
  assert.equal(signedOut.clearSession, true);

  const expired = interpretGiscusMessage(GISCUS_ORIGIN, { giscus: { error: 'Bad credentials' } });
  assert.equal(expired.clearSession, true);

  const missing = interpretGiscusMessage(GISCUS_ORIGIN, { giscus: { error: 'Discussion not found' } });
  assert.equal(missing.notFound, true);
  assert.equal(missing.clearSession, false);

  const limited = interpretGiscusMessage(GISCUS_ORIGIN, { giscus: { error: 'API rate limit exceeded' } });
  assert.equal(limited.rateLimited, true);
});

/* 2. initDiscussionEmbed DOM behavior */

test('initDiscussionEmbed is a no-op when meta discussion-provider is none', () => {
  const env = makeFakeDom({ provider: 'none' });
  const ctrl = initDiscussionEmbed(env.doc, env.win);
  assert.equal(ctrl, null);
  assert.equal(env.loadBtn.hidden, true);
  assert.equal(env.slot.children.length, 0);
  assert.equal(env.listenerCount(), 0);
});

test('initDiscussionEmbed stays click-to-load with stored session, resizes only from GISCUS_ORIGIN, clears on signOut, and restores focus on Hide', () => {
  const env = makeFakeDom({
    provider: 'giscus',
    storedSessionRaw: JSON.stringify('persisted-session-1')
  });
  const ctrl = initDiscussionEmbed(env.doc, env.win);
  assert.ok(ctrl);

  // Reveals trigger button, does NOT auto-load iframe on initial visit.
  assert.equal(env.loadBtn.hidden, false);
  assert.equal(env.loadedWrap.hidden, true);
  assert.equal(env.slot.children.length, 0);

  // Click loads giscus iframe with stored session and accessible title.
  env.loadBtn.dispatch('click');
  assert.equal(env.loadedWrap.hidden, false);
  assert.equal(env.loadBtn.getAttribute('aria-expanded'), 'true');
  assert.equal(env.slot.children.length, 1);

  const frame1 = env.slot.children[0];
  assert.equal(frame1.tagName, 'IFRAME');
  assert.equal(frame1.title, 'GitHub discussion for Human Review First (via giscus)');
  assert.ok(frame1.classList.contains('giscus-frame'));
  assert.ok(frame1.classList.contains('giscus-frame--loading'));
  const loadingStatus = env.loadedWrap.children[0];
  assert.ok(loadingStatus);
  assert.equal(loadingStatus.getAttribute('role'), 'status');
  assert.equal(loadingStatus.hidden, false);
  assert.equal(loadingStatus.textContent, 'Loading discussion…');
  frame1.dispatch('load');
  assert.equal(frame1.classList.contains('giscus-frame--loading'), false);
  assert.equal(loadingStatus.hidden, true);
  assert.equal(loadingStatus.textContent, '');
  assert.equal(env.sessionStore.get(GISCUS_OAUTH_PENDING_KEY), '1');

  const src1 = new URL(frame1.src);
  assert.equal(src1.searchParams.get('session'), 'persisted-session-1');

  // Untrusted origin postMessage is ignored completely.
  env.win.emitMessage('https://untrusted.example', { giscus: { resizeHeight: 888, signOut: true } });
  assert.equal(frame1.style.height, undefined);
  assert.equal(env.store.get(GISCUS_SESSION_KEY), JSON.stringify('persisted-session-1'));

  // Trusted giscus resize updates CSSOM iframe.style.height.
  env.win.emitMessage(GISCUS_ORIGIN, { giscus: { resizeHeight: 642 } });
  assert.equal(frame1.style.height, '642px');

  // signOut clears localStorage session and remounts anonymous iframe.
  env.win.emitMessage(GISCUS_ORIGIN, { giscus: { signOut: true } });
  assert.equal(env.store.has(GISCUS_SESSION_KEY), false);
  assert.equal(env.slot.children.length, 1);
  const frame2 = env.slot.children[0];
  assert.equal(new URL(frame2.src).searchParams.get('session'), '');

  // Rate limit error shows visible fallback note.
  env.win.emitMessage(GISCUS_ORIGIN, { giscus: { error: 'API rate limit exceeded' } });
  assert.equal(env.errorBox.hidden, false);
  assert.ok(env.errorBox.textContent.includes('rate-limited'));

  // Hide discussion removes iframe, clears error and OAuth pending flag, updates aria-expanded, and restores focus.
  env.hideBtn.dispatch('click');
  assert.equal(env.slot.children.length, 0);
  assert.equal(env.loadedWrap.hidden, true);
  assert.equal(env.errorBox.hidden, true);
  assert.equal(env.sessionStore.has(GISCUS_OAUTH_PENDING_KEY), false);
  assert.equal(env.loadBtn.getAttribute('aria-expanded'), 'false');
  assert.equal(env.doc.activeElement, env.loadBtn);

  ctrl.destroy();
  assert.equal(env.listenerCount(), 0);
});

test('initDiscussionEmbed handles legitimate ?giscus= OAuth return when same-tab flag is set', () => {
  const env = makeFakeDom({
    provider: 'giscus',
    href: 'https://laborethics.org/drafts/human-review-first/?giscus=fresh-oauth-tok#dossier-discussion',
    oauthPending: true
  });
  const ctrl = initDiscussionEmbed(env.doc, env.win);
  assert.ok(ctrl);

  assert.equal(env.store.get(GISCUS_SESSION_KEY), JSON.stringify('fresh-oauth-tok'));
  assert.deepEqual(env.replaceStateCalls, ['https://laborethics.org/drafts/human-review-first/']);
  assert.equal(env.loadedWrap.hidden, false);
  assert.equal(env.slot.children.length, 1);
  assert.equal(new URL(env.slot.children[0].src).searchParams.get('session'), 'fresh-oauth-tok');

  // Expired credential message clears localStorage and reloads anonymously.
  env.win.emitMessage(GISCUS_ORIGIN, { giscus: { error: 'State has expired' } });
  assert.equal(env.store.has(GISCUS_SESSION_KEY), false);
  assert.equal(new URL(env.slot.children[0].src).searchParams.get('session'), '');

  ctrl.destroy();
});

test('initDiscussionEmbed blocks unsolicited ?giscus= links when same-tab OAuth flag is absent', () => {
  const env = makeFakeDom({
    provider: 'giscus',
    href: 'https://laborethics.org/drafts/human-review-first/?giscus=ATTACKER_SESSION#dossier-discussion',
    storedSessionRaw: JSON.stringify('existing-session'),
    oauthPending: false
  });
  const ctrl = initDiscussionEmbed(env.doc, env.win);
  assert.ok(ctrl);

  // Strips ?giscus= from URL, refuses to overwrite localStorage, and does not auto-mount.
  assert.deepEqual(env.replaceStateCalls, ['https://laborethics.org/drafts/human-review-first/']);
  assert.equal(env.store.get(GISCUS_SESSION_KEY), JSON.stringify('existing-session'));
  assert.equal(env.loadedWrap.hidden, true);
  assert.equal(env.slot.children.length, 0);

  // Clicking Load discussion uses the pre-existing session, not the unsolicited token.
  env.loadBtn.dispatch('click');
  assert.equal(new URL(env.slot.children[0].src).searchParams.get('session'), 'existing-session');

  ctrl.destroy();
});

if (failures.length) {
  console.error(`\n${failures.length} discussion embed test(s) FAILED:\n  - ${failures.join('\n  - ')}`);
  console.error(`\n${passed} passed, ${failures.length} failed.`);
  process.exit(1);
}
console.log(`All ${passed} discussion embed tests passed.`);
