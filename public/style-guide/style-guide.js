/* Style Guide Workbench interactions: Invoker Commands with zero-double-fire legacy fallback */

import '../nav.js';

const timers = new WeakMap();
let lastMessage = '';

const FIELD_DEMOS = {
  default: {
    value: '',
    invalid: false,
    statusState: 'idle',
    statusText: ''
  },
  'in-state': {
    value: '10001',
    invalid: false,
    statusState: 'in-state',
    statusText: 'Specimen City, ST — verified in-region postal range'
  },
  'out-of-state': {
    value: '90210',
    invalid: false,
    statusState: 'out-of-state',
    statusText: 'ZIP 90210 is outside this specimen region'
  },
  error: {
    value: '123',
    invalid: true,
    statusState: 'idle',
    statusText: ''
  }
};

function legacyCopy(text) {
  const previousFocus = document.activeElement;
  const field = Object.assign(document.createElement('textarea'), {
    value: text,
    className: 'visually-hidden'
  });
  field.setAttribute('readonly', '');
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

function report(button, ok) {
  const tip = button.nextElementSibling;
  if (!tip) return;
  clearTimeout(timers.get(button));
  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');

  let message = ok ? 'Copied' : 'Copy failed';
  // VoiceOver skips repeated identical live-region announcements; append NBSP when unchanged.
  if (message === lastMessage) message += '\u00A0';
  lastMessage = message;

  tip.textContent = '';
  void button.offsetWidth;
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
  requestAnimationFrame(() => {
    tip.textContent = message;
  });

  timers.set(
    button,
    setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      tip.textContent = '';
    }, 2000)
  );
}

async function copy(button, target) {
  const text = target.matches('input, textarea')
    ? target.value
    : target.textContent.trim();
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    report(button, true);
  } catch {
    report(button, legacyCopy(text));
  }
}

function syncPressed(targetId, prefix, activeCommand) {
  const groupButtons = document.querySelectorAll(
    `button[commandfor="${targetId}"][command^="${prefix}"]`
  );
  for (const btn of groupButtons) {
    btn.setAttribute('aria-pressed', btn.getAttribute('command') === activeCommand ? 'true' : 'false');
  }
}

function setPreviewWidth(target, command) {
  const width = command.slice('--width-'.length);
  if (!['full', 'tablet', 'mobile'].includes(width)) return;
  target.setAttribute('data-preview-width', width);
  syncPressed(target.id, '--width-', command);
}

function setCategoryFilter(target, command) {
  const cat = command.slice('--cat-'.length);
  if (!['all', 'primitives', 'forms', 'layout', 'data', 'civic'].includes(cat)) return;

  target.setAttribute('data-category-filter', cat);
  syncPressed(target.id, '--cat-', command);

  const specimens = target.querySelectorAll('.sg-specimen[data-category]');
  let visibleCount = 0;
  for (const specimen of specimens) {
    const show = cat === 'all' || specimen.dataset.category === cat;
    specimen.hidden = !show;
    if (show) visibleCount += 1;
  }

  const civicBand = document.getElementById('civic-components');
  if (civicBand) {
    civicBand.hidden = cat !== 'all' && cat !== 'civic';
  }

  const countEl = document.getElementById('sg-component-count');
  if (countEl) {
    countEl.textContent = `${visibleCount} shown`;
  }
}

function setFieldDemoState(target, command) {
  const state = command.slice('--field-'.length);
  const spec = FIELD_DEMOS[state];
  if (!spec) return;

  target.setAttribute('data-demo-state', state);
  syncPressed(target.id, '--field-', command);

  const input = target.querySelector('input');
  const statusEl = target.querySelector('.zip-status');
  if (input) {
    input.value = spec.value;
    if (spec.invalid) {
      input.setAttribute('aria-invalid', 'true');
      input.classList.add('user-invalid-fallback');
    } else {
      input.removeAttribute('aria-invalid');
      input.classList.remove('user-invalid-fallback');
    }
  }
  if (statusEl) {
    statusEl.setAttribute('data-state', spec.statusState);
    statusEl.textContent = spec.statusText;
    statusEl.hidden = !spec.statusText;
  }
}

function handleCustomCommand(command, source, target) {
  if (!target) return false;
  if (command === '--copy' && source) {
    copy(source, target);
    return true;
  }
  if (command.startsWith('--width-')) {
    setPreviewWidth(target, command);
    return true;
  }
  if (command.startsWith('--cat-')) {
    setCategoryFilter(target, command);
    return true;
  }
  if (command.startsWith('--field-')) {
    setFieldDemoState(target, command);
    return true;
  }
  if (command === '--open-demo-dialog' && typeof target.showModal === 'function' && !target.open) {
    target.showModal();
    return true;
  }
  return false;
}

document.addEventListener(
  'command',
  (event) => {
    handleCustomCommand(event.command, event.source, event.target);
  },
  true
);

if (!Object.hasOwn(HTMLButtonElement.prototype, 'commandForElement')) {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented) return;
    const button = event.target.closest('button[command][commandfor]');
    if (!button) return;
    const command = button.getAttribute('command');
    const target = document.getElementById(button.getAttribute('commandfor'));
    if (!command || !target) return;

    if (command === 'show-modal' && typeof target.showModal === 'function' && !target.open) {
      target.showModal();
      return;
    }
    handleCustomCommand(command, button, target);
  });
}

// On-demand Index drawer: backdrop dismiss, filter search, jump reset, and '/' shortcut
const indexDialog = document.getElementById('sg-index-dialog');
const navFilterInput = document.getElementById('sg-nav-filter');
const navEmptyEl = document.getElementById('sg-nav-empty');
const navGroups = document.querySelectorAll('#sg-index-dialog .sg-nav-group');
const stageEl = document.getElementById('sg-components-stage');

if (navFilterInput) {
  navFilterInput.addEventListener('input', () => {
    const q = navFilterInput.value.trim().toLowerCase();
    let totalVisible = 0;

    for (const group of navGroups) {
      let groupVisible = 0;
      for (const item of group.querySelectorAll('li')) {
        const text = `${item.textContent} ${item.dataset.keywords || ''}`.toLowerCase();
        const match = !q || text.includes(q);
        item.hidden = !match;
        if (match) {
          groupVisible += 1;
          totalVisible += 1;
        }
      }
      group.hidden = groupVisible === 0;
    }

    if (navEmptyEl) {
      navEmptyEl.hidden = totalVisible > 0;
    }
  });
}

if (indexDialog) {
  indexDialog.addEventListener('click', (event) => {
    if (event.target === indexDialog) {
      indexDialog.close();
      return;
    }

    const link = event.target.closest('.sg-nav a[href^="#"]');
    if (!link) return;

    const targetId = link.getAttribute('href').slice(1);
    const targetEl = document.getElementById(targetId);
    if (stageEl && targetEl?.classList.contains('sg-specimen') && targetEl.hidden) {
      setCategoryFilter(stageEl, '--cat-all');
    }
    indexDialog.close();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (indexDialog.open || document.querySelector('dialog[open]')) return;
    const active = document.activeElement;
    if (active && active.matches('input, textarea, select, [contenteditable="true"]')) return;
    event.preventDefault();
    indexDialog.showModal();
    navFilterInput?.focus();
  });
}

// Scroll-spy keeps active section highlighted inside #sg-index-dialog
const indexLinks = [...document.querySelectorAll('#sg-index-dialog .sg-nav a[href^="#"]')];
const linkById = new Map(indexLinks.map((a) => [a.getAttribute('href').slice(1), a]));

function setActiveIndexLink(id) {
  for (const a of indexLinks) {
    if (a.getAttribute('href') === `#${id}`) {
      a.setAttribute('aria-current', 'location');
    } else {
      a.removeAttribute('aria-current');
    }
  }
}

if ('IntersectionObserver' in window && indexLinks.length) {
  const spyTargets = [
    ...document.querySelectorAll('main > section[id]:not(#components), .sg-specimen[id]')
  ];
  const visibleRatios = new Map();

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          visibleRatios.set(entry.target.id, entry.intersectionRatio);
        } else {
          visibleRatios.delete(entry.target.id);
        }
      }

      if (visibleRatios.size > 0) {
        let topId = null;
        let topY = Infinity;
        for (const id of visibleRatios.keys()) {
          const el = document.getElementById(id);
          if (!el || el.hidden) continue;
          const top = Math.abs(el.getBoundingClientRect().top - 64);
          if (top < topY) {
            topY = top;
            topId = id;
          }
        }
        if (topId && linkById.has(topId)) {
          setActiveIndexLink(topId);
        }
      }
    },
    { rootMargin: '-64px 0px -65% 0px', threshold: [0, 0.25, 0.6] }
  );

  for (const target of spyTargets) {
    observer.observe(target);
  }
}
