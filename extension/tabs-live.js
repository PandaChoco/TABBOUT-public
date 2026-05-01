import { renderIconSlot } from './ui-icons.js';

const FAVICON_SIZE = 64;

const FRIENDLY_DOMAINS = {
  'github.com': 'GitHub',
  'www.github.com': 'GitHub',
  'youtube.com': 'YouTube',
  'www.youtube.com': 'YouTube',
  'x.com': 'X',
  'www.x.com': 'X',
  'twitter.com': 'X',
  'mail.google.com': 'Gmail',
  'linkedin.com': 'LinkedIn',
  'www.linkedin.com': 'LinkedIn',
  'chatgpt.com': 'ChatGPT',
  'claude.ai': 'Claude',
  'figma.com': 'Figma',
  'www.xiaohongshu.com': 'RedNote',
  'xiaohongshu.com': 'RedNote',
  'local-files': 'Local Files',
};

function isUsableFaviconUrl(url) {
  return Boolean(url) && !String(url).startsWith('chrome://');
}

function getFaviconUrl(url) {
  if (!url || url.startsWith('chrome://') || url.startsWith('chrome-extension://') || url.startsWith('about:')) {
    return '';
  }
  return `${chrome.runtime.getURL('/_favicon/')}?pageUrl=${encodeURIComponent(url)}&size=${FAVICON_SIZE}`;
}

function getOriginFaviconUrl(url) {
  const parsed = safeParseUrl(url);
  if (!parsed || !/^https?:$/i.test(parsed.protocol)) return '';
  return `${parsed.origin}/favicon.ico`;
}

function getFaviconCandidates(url, preferredUrl = '') {
  return [
    isUsableFaviconUrl(preferredUrl) ? preferredUrl : '',
    getFaviconUrl(url),
    getOriginFaviconUrl(url),
  ].filter((candidate, index, list) => candidate && list.indexOf(candidate) === index);
}

function truncateMiddle(text, max = 34) {
  const value = String(text || '').trim();
  if (value.length <= max) return value;
  const keep = Math.max(6, Math.floor((max - 1) / 2));
  return `${value.slice(0, keep)}…${value.slice(-keep)}`;
}

function truncateEnd(text, max = 48) {
  const value = String(text || '').trim();
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(8, max - 1)).trimEnd()}…`;
}

function capitalize(text) {
  return !text ? '' : text.charAt(0).toUpperCase() + text.slice(1);
}

function friendlyDomain(hostname) {
  if (!hostname) return '';
  if (FRIENDLY_DOMAINS[hostname]) return FRIENDLY_DOMAINS[hostname];
  const clean = hostname
    .replace(/^www\./, '')
    .replace(/\.(com|org|net|io|co|ai|dev|app|so|me|xyz|info|us|uk|co\.uk|co\.jp)$/, '');
  return clean.split('.').map(capitalize).join(' ');
}

function linkSubtitle(url) {
  const parsed = safeParseUrl(url);
  if (!parsed) return 'Saved link';
  if (parsed.hostname === 'localhost' && parsed.port) {
    return `localhost:${parsed.port}`;
  }
  return friendlyDomain(parsed.hostname);
}

function faviconFallbackLabel(url, title = '') {
  const subtitle = linkSubtitle(url);
  const source = String(title || subtitle || '?').trim();
  return (source[0] || '?').toUpperCase();
}

function stripTitleNoise(title) {
  if (!title) return '';
  return title
    .replace(/^\(\d+\+?\)\s*/, '')
    .replace(/\s*\([\d,]+\+?\)\s*/g, ' ')
    .replace(/\s+on X:\s*/, ': ')
    .replace(/\s*\/\s*X\s*$/, '')
    .trim();
}

function smartTitle(title, url) {
  if (!url) return title || '';
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname;
    const hostname = parsed.hostname;
    const titleIsUrl = !title || title === url || title.startsWith(hostname) || title.startsWith('http');

    if ((hostname === 'github.com' || hostname === 'www.github.com') && pathname.split('/').filter(Boolean).length >= 2) {
      const parts = pathname.split('/').filter(Boolean);
      const [owner, repo, type, number] = parts;
      if (type === 'issues' && number) return `${owner}/${repo} Issue #${number}`;
      if (type === 'pull' && number) return `${owner}/${repo} PR #${number}`;
      if (titleIsUrl) return `${owner}/${repo}`;
    }

    if ((hostname === 'x.com' || hostname === 'twitter.com') && pathname.includes('/status/')) {
      const username = pathname.split('/')[1];
      return username ? `Post by @${username}` : title;
    }

    return title || url;
  } catch {
    return title || url;
  }
}

function cleanTitle(title, hostname) {
  if (!title) return '';
  const domain = hostname ? hostname.replace(/^www\./, '') : '';
  return title
    .replace(` - ${domain}`, '')
    .replace(` | ${friendlyDomain(hostname)}`, '')
    .trim();
}

function getLandingPatterns() {
  return [
    {
      hostname: 'mail.google.com',
      test: (pathname, url) => pathname === '/' && !url.includes('#inbox/')
    },
    { hostname: 'x.com', pathExact: ['/home'] },
    { hostname: 'www.linkedin.com', pathExact: ['/'] },
    { hostname: 'github.com', pathExact: ['/'] },
    { hostname: 'www.youtube.com', pathExact: ['/'] },
    ...(typeof LOCAL_LANDING_PAGE_PATTERNS !== 'undefined' ? LOCAL_LANDING_PAGE_PATTERNS : []),
  ];
}

function matchRule(parsed, rule) {
  const hostnameMatch = rule.hostname
    ? parsed.hostname === rule.hostname
    : rule.hostnameEndsWith
      ? parsed.hostname.endsWith(rule.hostnameEndsWith)
      : false;
  if (!hostnameMatch) return false;
  if (rule.test) return rule.test(parsed.pathname, parsed.href);
  if (rule.pathPrefix) return parsed.pathname.startsWith(rule.pathPrefix);
  if (rule.pathExact) return rule.pathExact.includes(parsed.pathname);
  return parsed.pathname === '/';
}

function safeParseUrl(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

function getRealTabs(tabs) {
  return tabs.filter(tab => {
    const url = tab.url || '';
    return (
      !url.startsWith('chrome://') &&
      !url.startsWith('chrome-extension://') &&
      !url.startsWith('about:') &&
      !url.startsWith('edge://') &&
      !url.startsWith('brave://')
    );
  });
}

function computeGroupId(domain, label) {
  return `${domain}::${label || ''}`.replace(/[^a-z0-9:]+/gi, '-').toLowerCase();
}

function isTabOutPage(url, extensionId) {
  return url === `chrome-extension://${extensionId}/index.html` || url === 'chrome://newtab/';
}

async function loadLiveSnapshot() {
  const extensionId = chrome.runtime.id;
  const [tabs, currentWindow] = await Promise.all([
    chrome.tabs.query({}),
    chrome.windows.getCurrent(),
  ]);
  const openTabs = tabs.map(tab => ({
    id: tab.id,
    url: tab.url,
    title: tab.title,
    favIconUrl: tab.favIconUrl,
    windowId: tab.windowId,
    index: tab.index,
    active: tab.active,
    isTabOut: isTabOutPage(tab.url, extensionId),
  }));
  const realTabs = getRealTabs(openTabs);
  const landingPatterns = getLandingPatterns();
  const customGroups = typeof LOCAL_CUSTOM_GROUPS !== 'undefined' ? LOCAL_CUSTOM_GROUPS : [];

  const groupMap = new Map();
  const landingTabs = [];

  for (const tab of realTabs) {
    if (!tab.url) continue;
    if (tab.url.startsWith('file://')) {
      const key = computeGroupId('local-files', 'Local Files');
      if (!groupMap.has(key)) {
        groupMap.set(key, { id: key, domain: 'local-files', label: 'Local Files', tabs: [] });
      }
      groupMap.get(key).tabs.push(tab);
      continue;
    }

    const parsed = safeParseUrl(tab.url);
    if (!parsed) continue;

    if (landingPatterns.some(rule => matchRule(parsed, rule))) {
      landingTabs.push(tab);
      continue;
    }

    const customRule = customGroups.find(rule => matchRule(parsed, rule));
    if (customRule) {
      const key = computeGroupId(customRule.groupKey, customRule.groupLabel);
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          id: key,
          domain: customRule.groupKey,
          label: customRule.groupLabel,
          custom: true,
          tabs: [],
        });
      }
      groupMap.get(key).tabs.push(tab);
      continue;
    }

    const hostname = parsed.hostname;
    const key = computeGroupId(hostname, friendlyDomain(hostname));
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        id: key,
        domain: hostname,
        label: friendlyDomain(hostname),
        tabs: [],
      });
    }
    groupMap.get(key).tabs.push(tab);
  }

  if (landingTabs.length) {
    const key = computeGroupId('__landing__', 'Homepages');
    groupMap.set(key, {
      id: key,
      domain: '__landing__',
      label: 'Homepages',
      tabs: landingTabs,
      landing: true,
    });
  }

  const groups = [...groupMap.values()].map(group => {
    const urlCounts = group.tabs.reduce((counts, tab) => {
      counts[tab.url] = (counts[tab.url] || 0) + 1;
      return counts;
    }, {});
    const representativeTabs = [];
    const seen = new Set();
    for (const tab of group.tabs) {
      if (seen.has(tab.url)) continue;
      seen.add(tab.url);
      representativeTabs.push(tab);
    }
    return {
      ...group,
      urlCounts,
      representativeTabs,
      duplicateCount: Object.values(urlCounts).reduce((sum, count) => sum + Math.max(0, count - 1), 0),
    };
  }).sort((a, b) => {
    if (a.landing !== b.landing) return a.landing ? -1 : 1;
    return b.tabs.length - a.tabs.length;
  });

  return {
    currentWindowId: currentWindow.id,
    openTabs,
    realTabs,
    groups,
    tabOutDupes: openTabs.filter(tab => tab.isTabOut),
  };
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderNow(snapshot) {
  function renderMenuItem({ action, label, icon, attrs = '' }) {
    return `
      <button class="menu-item" data-action="${escapeHtml(action)}" ${attrs}>
        ${renderIconSlot(icon, 'menu-item-icon')}
        <span>${escapeHtml(label)}</span>
      </button>
    `;
  }

  function renderOverflowMenu(items, label = 'More actions', className = '') {
    return `
      <details class="menu-shell ${className}">
        <summary class="menu-trigger" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">
          ${renderIconSlot('more')}
          <span class="sr-only">${escapeHtml(label)}</span>
        </summary>
        <div class="menu-panel">
          ${items.join('')}
        </div>
      </details>
    `;
  }

  if (!snapshot.groups.length) {
    return {
      html: `
        <div class="empty-state">
          <div class="empty-state-kicker">Desk cleared</div>
          <p>No live tabs to triage right now.</p>
        </div>
      `,
      countLabel: '0 tabs',
      statTabs: String(snapshot.openTabs.length),
      bannerHtml: '',
    };
  }

  const html = snapshot.groups.map(group => {
    const groupHtml = group.representativeTabs.slice(0, 6).map(tab => {
      const parsed = safeParseUrl(tab.url);
      const hostname = parsed?.hostname || group.domain;
      let label = cleanTitle(smartTitle(stripTitleNoise(tab.title || ''), tab.url), hostname);
      if (parsed?.hostname === 'localhost' && parsed.port) {
        label = `${parsed.port} ${label}`;
      }
      const compactLabel = truncateEnd(label, 34);
      const faviconCandidates = getFaviconCandidates(tab.url, tab.favIconUrl);
      const faviconMarkup = `
        <span class="favicon-shell" aria-hidden="true">
          ${faviconCandidates[0] ? `
            <img
              class="link-favicon link-favicon-image"
              src="${escapeHtml(faviconCandidates[0])}"
              data-favicon-candidates="${escapeHtml(faviconCandidates.join('|'))}"
              data-favicon-index="0"
              referrerpolicy="no-referrer"
              decoding="async"
              alt=""
            >
          ` : ''}
          <span class="link-favicon link-favicon-fallback ${faviconCandidates[0] ? 'is-hidden' : ''}">${escapeHtml(faviconFallbackLabel(tab.url, label))}</span>
        </span>
      `;
      return `
        <div
          class="now-row draggable-link-card"
          draggable="true"
          data-drag-kind="live-tab"
          data-tab-id="${tab.id}"
          data-link-title="${escapeHtml(label)}"
          data-link-url="${escapeHtml(tab.url)}"
        >
          <button class="row-primary" data-action="focus-live-tab" data-url="${encodeURIComponent(tab.url)}" title="${escapeHtml(label)}">
            ${faviconMarkup}
            <span>
              <strong>${escapeHtml(compactLabel)}</strong>
              <small class="row-subtitle">${escapeHtml(linkSubtitle(tab.url))}</small>
            </span>
          </button>
          <div class="row-trailing">
            ${group.urlCounts[tab.url] > 1 ? `<span class="dupe-badge">${group.urlCounts[tab.url]}x</span>` : ''}
            ${renderOverflowMenu([
              renderMenuItem({
                action: 'save-live-tab',
                label: 'Save to Captured',
                icon: 'tray',
                attrs: `data-tab-id="${tab.id}"`,
              }),
              renderMenuItem({
                action: 'close-live-tab',
                label: 'Close tab',
                icon: 'close',
                attrs: `data-tab-id="${tab.id}"`,
              }),
            ], 'Live tab actions', 'row-tools')}
          </div>
        </div>
      `;
    }).join('');

    const groupMenuItems = [
      renderMenuItem({
        action: 'capture-live-group',
        label: 'Save group',
        icon: 'capture',
        attrs: `data-group-id="${escapeHtml(group.id)}"`,
      }),
      ...(group.duplicateCount ? [renderMenuItem({
        action: 'dedupe-live-group',
        label: 'Close duplicates',
        icon: 'dedupe',
        attrs: `data-group-id="${escapeHtml(group.id)}"`,
      })] : []),
      renderMenuItem({
        action: 'close-live-group',
        label: 'Close all tabs',
        icon: 'close',
        attrs: `data-group-id="${escapeHtml(group.id)}"`,
      }),
    ];

    return `
      <article class="now-card live-group-card drop-zone" data-drop-target="open-tabs" data-drop-label="${escapeHtml(group.label || friendlyDomain(group.domain))}">
        <div class="now-card-head">
          <div class="now-card-title-block">
            <div class="now-card-title" title="${escapeHtml(group.label || friendlyDomain(group.domain))}">${escapeHtml(truncateMiddle(group.label || friendlyDomain(group.domain), 16))}</div>
            <div class="now-card-meta">${group.tabs.length} tabs${group.duplicateCount ? ` · ${group.duplicateCount} duplicates` : ''}</div>
          </div>
          <div class="header-tools">
            <button class="utility-button" data-action="capture-live-group" data-group-id="${escapeHtml(group.id)}" title="Save group" aria-label="Save group">
              ${renderIconSlot('capture')}
              <span class="sr-only">Save group</span>
            </button>
            ${renderOverflowMenu(groupMenuItems, 'Group actions')}
          </div>
        </div>
        <div class="now-card-body">${groupHtml}</div>
      </article>
    `;
  }).join('');

  return {
    html,
    countLabel: `${snapshot.realTabs.length} tab${snapshot.realTabs.length !== 1 ? 's' : ''}`,
    statTabs: String(snapshot.openTabs.length),
    bannerHtml: '',
  };
}

async function focusTab(url) {
  const decodedUrl = decodeURIComponent(url);
  const [allTabs, currentWindow] = await Promise.all([
    chrome.tabs.query({}),
    chrome.windows.getCurrent(),
  ]);
  let match = allTabs.find(tab => tab.url === decodedUrl);
  if (!match) {
    const parsed = safeParseUrl(decodedUrl);
    if (parsed) {
      match = allTabs.find(tab => {
        const candidate = safeParseUrl(tab.url);
        return candidate?.hostname === parsed.hostname;
      });
    }
  }
  if (!match) return;
  await chrome.tabs.update(match.id, { active: true });
  if (match.windowId !== currentWindow.id) {
    await chrome.windows.update(match.windowId, { focused: true });
  }
}

async function closeLiveTab(tabId) {
  return chrome.tabs.remove(Number(tabId));
}

async function closeLiveGroup(group) {
  return chrome.tabs.remove(group.tabs.map(tab => tab.id));
}

async function closeAllLiveTabs(snapshot) {
  return chrome.tabs.remove(snapshot.realTabs.map(tab => tab.id));
}

async function closeDuplicateTabs(group) {
  const seen = new Set();
  const toClose = [];
  for (const tab of group.tabs) {
    if (seen.has(tab.url)) {
      toClose.push(tab.id);
      continue;
    }
    seen.add(tab.url);
  }
  if (toClose.length) await chrome.tabs.remove(toClose);
}

async function closeTabOutDupes() {
  const extensionId = chrome.runtime.id;
  const currentWindow = await chrome.windows.getCurrent();
  const tabs = await chrome.tabs.query({});
  const tabOutTabs = tabs.filter(tab => isTabOutPage(tab.url, extensionId));
  if (tabOutTabs.length <= 1) return;
  const keep =
    tabOutTabs.find(tab => tab.active && tab.windowId === currentWindow.id) ||
    tabOutTabs.find(tab => tab.active) ||
    tabOutTabs[0];
  const toClose = tabOutTabs.filter(tab => tab.id !== keep.id).map(tab => tab.id);
  if (toClose.length) await chrome.tabs.remove(toClose);
}

function playCloseSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const t = ctx.currentTime;
    const duration = 0.25;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      const position = i / data.length;
      const envelope = position < 0.1 ? position / 0.1 : Math.pow(1 - (position - 0.1) / 0.9, 1.5);
      data[i] = (Math.random() * 2 - 1) * envelope;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.0;
    filter.frequency.setValueAtTime(4000, t);
    filter.frequency.exponentialRampToValueAtTime(400, t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(t);
    setTimeout(() => ctx.close(), 500);
  } catch {}
}

function shootConfetti(x, y) {
  const colors = ['#bc6f3c', '#f2c38e', '#48655c', '#9db6ab', '#a44739', '#e9dfd1'];
  for (let i = 0; i < 14; i += 1) {
    const particle = document.createElement('div');
    particle.className = 'confetti';
    particle.style.left = `${x}px`;
    particle.style.top = `${y}px`;
    particle.style.background = colors[Math.floor(Math.random() * colors.length)];
    document.body.appendChild(particle);

    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 100;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed - 80;
    const gravity = 200;
    const start = performance.now();
    const duration = 700 + Math.random() * 180;

    function frame(now) {
      const elapsed = (now - start) / 1000;
      const progress = elapsed / (duration / 1000);
      if (progress >= 1) {
        particle.remove();
        return;
      }
      const px = vx * elapsed;
      const py = vy * elapsed + 0.5 * gravity * elapsed * elapsed;
      particle.style.transform = `translate(${px}px, ${py}px) rotate(${elapsed * 220}deg)`;
      particle.style.opacity = String(progress < 0.5 ? 1 : 1 - (progress - 0.5) * 2);
      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  }
}

export {
  closeAllLiveTabs,
  closeDuplicateTabs,
  closeLiveGroup,
  closeLiveTab,
  closeTabOutDupes,
  FAVICON_SIZE,
  faviconFallbackLabel,
  focusTab,
  getFaviconCandidates,
  getFaviconUrl,
  linkSubtitle,
  loadLiveSnapshot,
  playCloseSound,
  renderNow,
  shootConfetti,
  truncateEnd,
  truncateMiddle,
};
