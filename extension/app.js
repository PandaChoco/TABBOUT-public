import {
  addLinkToFolder,
  addLinkToCaptured,
  captureTabsToGroup,
  createCollection,
  createGroup,
  deleteNode,
  getLibrarySnapshot,
  getSelectionState,
  migrateLegacyDeferred,
  moveBookmarkToFolder,
  moveLinkToCaptured,
  moveNodeWithinParent,
  openGroup,
  renameNode,
  setExpandedCollections,
  setLastSelectedCollection,
} from './library-store.js';
import {
  commitImport,
  parseImportFile,
  summarizeImportPreview,
} from './import-toby.js';
import {
  renderImportPreview,
  renderLibrary,
  renderSyncBanner,
} from './library-render.js';
import {
  closeAllLiveTabs,
  closeDuplicateTabs,
  closeLiveGroup,
  closeLiveTab,
  closeTabOutDupes,
  focusTab,
  loadLiveSnapshot,
  playCloseSound,
  renderNow,
  shootConfetti,
} from './tabs-live.js';
import {
  renderIcon,
} from './ui-icons.js';

const state = {
  library: null,
  live: null,
  expandedCollectionIds: [],
  lastSelectedCollectionId: null,
  importPreview: null,
  importFileName: '',
  suppressRefreshUntil: 0,
  suppressRefreshTimer: 0,
  refreshQueuedDuringSuppression: false,
  closedLiveTabUndo: null,
  closedLiveTabUndoTimer: 0,
  dragSourceCard: null,
  activeDropTarget: null,
};

const els = {};

function cacheElements() {
  els.greeting = document.getElementById('greeting');
  els.dateDisplay = document.getElementById('dateDisplay');
  els.nowGrid = document.getElementById('nowGrid');
  els.nowCount = document.getElementById('nowCount');
  els.libraryRoot = document.getElementById('libraryRoot');
  els.libraryCount = document.getElementById('libraryCount');
  els.statTabs = document.getElementById('statTabs');
  els.syncPill = document.getElementById('syncPill');
  els.syncBanner = document.getElementById('syncBanner');
  els.toast = document.getElementById('toast');
  els.importFilePicker = document.getElementById('importFilePicker');
  els.modalBackdrop = document.getElementById('modalBackdrop');
  els.modalEyebrow = document.getElementById('modalEyebrow');
  els.modalTitle = document.getElementById('modalTitle');
  els.modalBody = document.getElementById('modalBody');
  els.tabOutDupeBanner = document.getElementById('tabOutDupeBanner');
  els.modalClose = document.getElementById('modalClose');
}

function hydrateStaticIcons(scope = document) {
  scope.querySelectorAll('[data-icon-name]').forEach(node => {
    node.innerHTML = renderIcon(node.dataset.iconName || 'more');
  });
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('visible');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    els.toast.classList.remove('visible');
  }, 2400);
}

function undoShortcutLabel() {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  return isMac ? 'Cmd+Z' : 'Ctrl+Z';
}

function clearClosedLiveTabUndo() {
  state.closedLiveTabUndo = null;
  window.clearTimeout(state.closedLiveTabUndoTimer);
  state.closedLiveTabUndoTimer = 0;
}

function rememberClosedLiveTabUndo(tab) {
  if (!tab?.url) return;
  clearClosedLiveTabUndo();
  state.closedLiveTabUndo = {
    url: tab.url,
    title: tab.title || tab.url,
    windowId: tab.windowId,
    index: typeof tab.index === 'number' ? tab.index : undefined,
    active: Boolean(tab.active),
    expiresAt: Date.now() + 8000,
  };
  state.closedLiveTabUndoTimer = window.setTimeout(() => {
    clearClosedLiveTabUndo();
  }, 8000);
}

function canHandleUndoShortcut(event) {
  if (event.defaultPrevented) return false;
  if (event.altKey || event.shiftKey) return false;
  if (!(event.metaKey || event.ctrlKey)) return false;
  if (String(event.key || '').toLowerCase() !== 'z') return false;
  const target = event.target;
  if (!target || !(target instanceof HTMLElement)) return true;
  if (target.isContentEditable) return false;
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return false;
  return true;
}

async function undoClosedLiveTab() {
  const undo = state.closedLiveTabUndo;
  if (!undo || undo.expiresAt < Date.now()) {
    clearClosedLiveTabUndo();
    return false;
  }

  clearClosedLiveTabUndo();

  const createProps = {
    url: undo.url,
    active: undo.active,
  };

  try {
    if (typeof undo.windowId === 'number') createProps.windowId = undo.windowId;
    if (typeof undo.index === 'number') createProps.index = undo.index;
    await chrome.tabs.create(createProps);
  } catch {
    await chrome.tabs.create({
      url: undo.url,
      active: undo.active,
    });
  }

  showToast(`Restored tab. ${undoShortcutLabel()} is no longer available.`);
  await refresh();
  return true;
}

function updateHeader() {
  const now = new Date();
  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good morning' :
    hour < 17 ? 'Good afternoon' :
    'Good evening';

  els.greeting.textContent = greeting;
  els.dateDisplay.textContent = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function openModal({ eyebrow = '', title = '', bodyHtml = '' }) {
  els.modalEyebrow.textContent = eyebrow;
  els.modalTitle.textContent = title;
  els.modalBody.innerHTML = bodyHtml;
  els.modalBackdrop.hidden = false;
}

function closeModal() {
  els.modalBackdrop.hidden = true;
  els.modalBody.innerHTML = '';
  state.importPreview = null;
  state.importFileName = '';
  if (els.importFilePicker) {
    els.importFilePicker.value = '';
  }
}

function closeNearestMenu(actionEl) {
  const menu = actionEl.closest('details.menu-shell');
  if (menu) menu.open = false;
}

function menuLayerHost(menuEl) {
  return menuEl.closest('.library-group-card, .collection-card, .top-stage, .surface');
}

function syncMenuLayer(menuEl) {
  const host = menuLayerHost(menuEl);
  if (!host) return;
  host.classList.toggle('menu-open', menuEl.open);
}

function buildTextForm({ label, buttonLabel, action, currentValue = '', extra = '' }) {
  const safeValue = String(currentValue || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `
    <form class="modal-form" data-submit-action="${action}">
      <label class="form-label">
        ${label}
        <input class="text-input" name="title" value="${safeValue}" required autofocus>
      </label>
      ${extra}
      <div class="modal-actions">
        <button type="button" class="mini-action" data-action="close-modal">Cancel</button>
        <button type="submit" class="top-action accent">${buttonLabel}</button>
      </div>
    </form>
  `;
}

function buildImportModal() {
  return `
    <div class="modal-form">
      <label class="form-label" for="importFilePicker">
        Import file
      </label>
      <input
        class="text-input file-input"
        id="importFilePicker"
        type="file"
        accept=".json,.txt,.html,.htm,text/plain,text/html,application/json"
      >
      <p class="help-copy">支持 JSON、TXT、HTML。选中文件后会立刻生成预览。</p>
      <p class="help-copy">如果是浏览器导出的书签 HTML，也会自动识别。</p>
      <div class="modal-actions">
        <button type="button" class="mini-action" data-action="close-modal">Cancel</button>
      </div>
    </div>
  `;
}

function buildImportPreviewModal(fileName, preview, summary) {
  const formatLabel = String(preview.format || 'unknown').toUpperCase();
  return `
    <div class="modal-form">
      <div class="form-label">
        Selected file
        <div class="import-file-pill">${fileName}</div>
      </div>
      <p class="help-copy">Detected format: ${formatLabel}</p>
      ${renderImportPreview(preview, summary)}
      <div class="modal-actions">
        <button type="button" class="mini-action" data-action="open-import-modal">Choose another file</button>
        <button type="button" class="mini-action" data-action="close-modal">Cancel</button>
        <button type="button" class="top-action accent" data-action="commit-import">Import to library</button>
      </div>
    </div>
  `;
}

function renderSyncState() {
  if (!state.library) return;
  els.syncPill.textContent = state.library.syncState.label || 'Library';
  els.syncPill.className = `sync-pill ${state.library.syncState.tone || 'idle'}`;

  const bannerHtml = renderSyncBanner(state.library.syncState);
  els.syncBanner.innerHTML = bannerHtml;
  els.syncBanner.hidden = !bannerHtml;
}

function renderDashboard() {
  const nowView = renderNow(state.live);
  els.nowGrid.innerHTML = nowView.html;
  els.nowCount.textContent = nowView.countLabel;
  els.statTabs.textContent = nowView.statTabs;
  els.tabOutDupeBanner.innerHTML = nowView.bannerHtml;

  const libraryView = renderLibrary(state.library, state.expandedCollectionIds);
  els.libraryRoot.innerHTML = libraryView.html;
  els.libraryCount.textContent = libraryView.countLabel;

  renderSyncState();
}

async function loadState() {
  const [library, live, selectionState] = await Promise.all([
    getLibrarySnapshot(),
    loadLiveSnapshot(),
    getSelectionState(),
  ]);

  state.library = library;
  state.live = live;
  state.expandedCollectionIds = selectionState.localState.expandedCollectionIds || [];
  state.lastSelectedCollectionId = selectionState.localState.lastSelectedCollectionId || null;
}

async function refresh() {
  await loadState();
  renderDashboard();
}

function suppressRefreshFor(ms = 1800) {
  state.suppressRefreshUntil = Date.now() + ms;
  state.refreshQueuedDuringSuppression = false;
  window.clearTimeout(state.suppressRefreshTimer);
  state.suppressRefreshTimer = window.setTimeout(() => {
    state.suppressRefreshUntil = 0;
    if (!state.refreshQueuedDuringSuppression) return;
    state.refreshQueuedDuringSuppression = false;
    refresh().catch(() => {});
  }, ms + 40);
}

async function previewImportFile(file) {
  try {
    const preview = await parseImportFile(file);
    const summary = summarizeImportPreview(preview);
    state.importPreview = preview;
    state.importFileName = file.name || 'Selected file';
    openModal({
      eyebrow: 'Import',
      title: 'Review import',
      bodyHtml: buildImportPreviewModal(state.importFileName, preview, summary),
    });
    showToast(`识别到 ${summary.linkCount} 个链接。`);
  } catch (error) {
    showToast(error.message || 'Could not parse the import file.');
  }
}

function requestImportFilePicker() {
  const input = document.getElementById('importFilePicker');
  if (!input) return;
  input.value = '';
  input.focus();
}

async function init() {
  cacheElements();
  updateHeader();
  await migrateLegacyDeferred();
  await refresh();
}

function lookupLiveGroup(groupId) {
  return state.live.groups.find(group => group.id === groupId);
}

function lookupLiveTab(tabId) {
  return state.live.openTabs.find(tab => tab.id === Number(tabId));
}

function confettiFromEvent(event) {
  if (!event) return;
  const x = event.clientX || window.innerWidth / 2;
  const y = event.clientY || window.innerHeight / 2;
  shootConfetti(x, y);
}

function confettiFromElement(element) {
  if (!element) return;
  const rect = element.getBoundingClientRect();
  shootConfetti(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

function closestWebsiteCard(actionEl) {
  return actionEl.closest('.draggable-link-card, .library-group-card, .collection-card, .now-card');
}

function waitForCardMotion(element, className, timeout = 240) {
  if (!element) return Promise.resolve();
  element.classList.add(className);
  return new Promise(resolve => {
    window.setTimeout(resolve, timeout);
  });
}

async function animateCardRemoval(actionEl) {
  const card = closestWebsiteCard(actionEl);
  confettiFromElement(card || actionEl);
  playCloseSound();
  await waitForCardMotion(card, 'is-removing', 240);
}

async function animateCardTransfer(card) {
  await waitForCardMotion(card, 'is-transferring', 180);
}

function pulseDropTarget(target) {
  if (!target) return;
  target.classList.remove('drop-pulse');
  target.getBoundingClientRect();
  target.classList.add('drop-pulse');
  window.setTimeout(() => target.classList.remove('drop-pulse'), 420);
}

function dragPayloadFromCard(card) {
  if (!card) return null;
  const kind = card.dataset.dragKind;
  const url = card.dataset.linkUrl;
  if (!kind || !url) return null;
  return {
    kind,
    url,
    title: card.dataset.linkTitle || url,
    tabId: card.dataset.tabId || '',
    bookmarkId: card.dataset.bookmarkId || '',
    sourceFolderId: card.dataset.sourceFolderId || '',
  };
}

function parseDragPayload(event) {
  const fromCard = dragPayloadFromCard(state.dragSourceCard);
  if (fromCard) return fromCard;
  if (!event.dataTransfer) return null;
  try {
    return JSON.parse(event.dataTransfer.getData('application/x-tabout-card') || 'null');
  } catch {
    return null;
  }
}

function findDropTarget(target) {
  if (!(target instanceof Element)) return null;
  return target.closest('[data-drop-target]');
}

function setActiveDropTarget(target) {
  if (state.activeDropTarget === target) return;
  state.activeDropTarget?.classList.remove('drop-hover');
  state.activeDropTarget = target;
  state.activeDropTarget?.classList.add('drop-hover');
}

function clearDragState() {
  state.dragSourceCard?.classList.remove('is-dragging', 'is-transferring');
  state.activeDropTarget?.classList.remove('drop-hover');
  state.dragSourceCard = null;
  state.activeDropTarget = null;
}

function canDropPayload(payload, target) {
  if (!payload || !target) return false;
  const targetKind = target.dataset.dropTarget;
  if (targetKind === 'open-tabs') return payload.kind === 'library-link';
  if (targetKind === 'captured') return payload.kind === 'live-tab' || payload.kind === 'library-link';
  if (targetKind === 'bookmark-folder') {
    if (payload.kind !== 'live-tab' && payload.kind !== 'library-link') return false;
    return payload.sourceFolderId !== target.dataset.targetFolderId;
  }
  return false;
}

async function saveLivePayloadToTarget(payload, target) {
  const tab = lookupLiveTab(payload.tabId);
  if (!tab?.url) return false;

  const targetKind = target.dataset.dropTarget;
  if (targetKind === 'bookmark-folder' && target.dataset.targetFolderId) {
    await addLinkToFolder(target.dataset.targetFolderId, {
      title: tab.title || payload.title || tab.url,
      url: tab.url,
    }, 'captured');
  } else {
    await addLinkToCaptured({
      title: tab.title || payload.title || tab.url,
      url: tab.url,
    });
  }

  await closeLiveTab(tab.id);
  return true;
}

async function moveLibraryPayloadToTarget(payload, target) {
  if (!payload.bookmarkId) return false;
  const targetKind = target.dataset.dropTarget;

  if (targetKind === 'open-tabs') {
    await chrome.tabs.create({
      url: payload.url,
      active: false,
    });
    await deleteNode(payload.bookmarkId, false);
    return true;
  }

  if (targetKind === 'bookmark-folder' && target.dataset.targetFolderId) {
    await moveBookmarkToFolder(payload.bookmarkId, target.dataset.targetFolderId);
    return true;
  }

  if (targetKind === 'captured') {
    await moveLinkToCaptured(payload.bookmarkId);
    return true;
  }

  return false;
}

async function handleCardDrop(payload, target) {
  if (!canDropPayload(payload, target)) return;
  pulseDropTarget(target);
  await animateCardTransfer(state.dragSourceCard);

  const changed = payload.kind === 'live-tab'
    ? await saveLivePayloadToTarget(payload, target)
    : await moveLibraryPayloadToTarget(payload, target);

  if (!changed) return;
  const targetName = target.dataset.dropLabel || 'target';
  showToast(payload.kind === 'live-tab' ? `Saved to ${targetName}.` : `Moved to ${targetName}.`);
  await refresh();
}

async function handleAction(actionEl, event) {
  const action = actionEl.dataset.action;
  closeNearestMenu(actionEl);

  if (action === 'close-modal') {
    closeModal();
    return;
  }

  if (action === 'open-create-collection') {
    openModal({
      eyebrow: 'Library',
      title: 'Create collection',
      bodyHtml: buildTextForm({
        label: 'Collection title',
        buttonLabel: 'Create collection',
        action: 'create-collection',
      }),
    });
    return;
  }

  if (action === 'open-create-group') {
    openModal({
      eyebrow: 'Collection',
      title: 'Create group',
      bodyHtml: buildTextForm({
        label: 'Group title',
        buttonLabel: 'Create group',
        action: 'create-group',
        extra: `<input type="hidden" name="collectionId" value="${actionEl.dataset.collectionId}">`,
      }),
    });
    return;
  }

  if (action === 'open-rename-node') {
    openModal({
      eyebrow: 'Rename',
      title: `Rename ${actionEl.dataset.nodeKind.replace('-', ' ')}`,
      bodyHtml: buildTextForm({
        label: 'New title',
        buttonLabel: 'Save title',
        action: 'rename-node',
        currentValue: actionEl.dataset.currentTitle || '',
        extra: `
          <input type="hidden" name="nodeId" value="${actionEl.dataset.nodeId}">
          <input type="hidden" name="nodeKind" value="${actionEl.dataset.nodeKind}">
        `,
      }),
    });
    return;
  }

  if (action === 'open-import-modal') {
    openModal({
      eyebrow: 'Import',
      title: 'Import links into Library',
      bodyHtml: buildImportModal(),
    });
    requestImportFilePicker();
    return;
  }

  if (action === 'capture-window') {
    const tabs = state.live.realTabs.filter(tab => tab.windowId === state.live.currentWindowId);
    if (!tabs.length) {
      showToast('No live tabs in the current window.');
      return;
    }
    await captureTabsToGroup({
      tabs,
      groupTitle: `Window · ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`,
    });
    showToast(`Saved ${tabs.length} tabs into Captured.`);
    await refresh();
    return;
  }

  if (action === 'capture-live-group') {
    const group = lookupLiveGroup(actionEl.dataset.groupId);
    if (!group) return;
    await captureTabsToGroup({
      tabs: group.tabs,
      groupTitle: group.label,
    });
    showToast(`Saved ${group.tabs.length} tabs from ${group.label}.`);
    await refresh();
    return;
  }

  if (action === 'focus-live-tab') {
    await focusTab(actionEl.dataset.url);
    return;
  }

  if (action === 'save-live-tab') {
    const tabId = Number(actionEl.dataset.tabId);
    const tab = state.live.openTabs.find(item => item.id === tabId);
    if (!tab) return;
    await animateCardTransfer(closestWebsiteCard(actionEl));
    await addLinkToCaptured({
      title: tab.title || tab.url,
      url: tab.url,
    });
    await closeLiveTab(tabId);
    showToast('Saved to Captured.');
    await refresh();
    return;
  }

  if (action === 'close-live-tab') {
    const tabId = Number(actionEl.dataset.tabId);
    const liveTab = state.live.openTabs.find(item => item.id === tabId);
    if (liveTab) {
      rememberClosedLiveTabUndo(liveTab);
    }
    await animateCardRemoval(actionEl);
    await closeLiveTab(tabId);
    showToast(`Closed tab. Press ${undoShortcutLabel()} to undo.`);
    await refresh();
    return;
  }

  if (action === 'close-live-group') {
    const group = lookupLiveGroup(actionEl.dataset.groupId);
    if (!group) return;
    await animateCardRemoval(actionEl);
    await closeLiveGroup(group);
    await refresh();
    return;
  }

  if (action === 'dedupe-live-group') {
    const group = lookupLiveGroup(actionEl.dataset.groupId);
    if (!group) return;
    confettiFromEvent(event);
    playCloseSound();
    await closeDuplicateTabs(group);
    showToast('Closed duplicate live tabs.');
    await refresh();
    return;
  }

  if (action === 'close-all-open-tabs') {
    confettiFromEvent(event);
    playCloseSound();
    await closeAllLiveTabs(state.live);
    showToast('Closed all live tabs.');
    await refresh();
    return;
  }

  if (action === 'close-tabout-dupes') {
    await closeTabOutDupes();
    showToast('Closed extra Tab Out tabs.');
    await refresh();
    return;
  }

  if (action === 'toggle-collection') {
    const collectionId = actionEl.dataset.collectionId;
    const expanded = new Set(state.expandedCollectionIds);
    if (expanded.has(collectionId)) {
      expanded.delete(collectionId);
    } else {
      expanded.add(collectionId);
    }
    state.expandedCollectionIds = [...expanded];
    await setExpandedCollections(state.expandedCollectionIds);
    await setLastSelectedCollection(collectionId);
    renderDashboard();
    return;
  }

  if (action === 'open-group') {
    suppressRefreshFor(2800);
    chrome.runtime.sendMessage({ type: 'tabout:suppress-refresh', ms: 3200 }).catch(() => {});
    await openGroup(actionEl.dataset.groupId);
    showToast('Opened group in new tabs.');
    return;
  }

  if (action === 'open-library-link') {
    suppressRefreshFor(900);
    await chrome.tabs.create({
      url: decodeURIComponent(actionEl.dataset.url),
      active: false,
    });
    return;
  }

  if (action === 'move-link-to-captured') {
    await animateCardTransfer(closestWebsiteCard(actionEl));
    await moveLinkToCaptured(actionEl.dataset.bookmarkId);
    showToast('Moved to Captured.');
    await refresh();
    return;
  }

  if (action === 'move-node') {
    await moveNodeWithinParent(actionEl.dataset.nodeId, actionEl.dataset.direction);
    await refresh();
    return;
  }

  if (action === 'delete-node') {
    const isFolder = actionEl.dataset.nodeKind.includes('folder');
    if (isFolder) {
      const confirmed = window.confirm('Delete this group and all tabs inside it?');
      if (!confirmed) return;
    }
    await animateCardRemoval(actionEl);
    await deleteNode(actionEl.dataset.nodeId, isFolder);
    showToast('Deleted.');
    await refresh();
    return;
  }

  if (action === 'commit-import') {
    if (!state.importPreview) return;
    const summary = await commitImport(state.importPreview);
    closeModal();
    showToast(`Imported ${summary.linkCount} links.`);
    await refresh();
  }
}

async function handleFormSubmit(form) {
  const action = form.dataset.submitAction;
  const formData = new FormData(form);

  if (action === 'create-collection') {
    await createCollection(formData.get('title'));
    closeModal();
    showToast('Collection created.');
    await refresh();
    return;
  }

  if (action === 'create-group') {
    await createGroup(formData.get('collectionId'), formData.get('title'));
    closeModal();
    showToast('Group created.');
    await refresh();
    return;
  }

  if (action === 'rename-node') {
    await renameNode(formData.get('nodeId'), formData.get('title'));
    closeModal();
    showToast('Renamed.');
    await refresh();
    return;
  }

}

document.addEventListener('click', async event => {
  if (!event.target.closest('details.menu-shell')) {
    document.querySelectorAll('details.menu-shell[open]').forEach(menu => {
      menu.open = false;
      syncMenuLayer(menu);
    });
  }
  const actionEl = event.target.closest('[data-action]');
  if (!actionEl) return;
  await handleAction(actionEl, event);
});

document.addEventListener('dragstart', event => {
  if (!event.dataTransfer) return;
  const card = event.target.closest('.draggable-link-card');
  if (!card) return;
  if (event.target.closest('.row-trailing, details.menu-shell')) {
    event.preventDefault();
    return;
  }

  const payload = dragPayloadFromCard(card);
  if (!payload) {
    event.preventDefault();
    return;
  }

  state.dragSourceCard = card;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('application/x-tabout-card', JSON.stringify(payload));
  event.dataTransfer.setData('text/plain', payload.url);
  if (payload.url.startsWith('http')) {
    event.dataTransfer.setData('text/uri-list', payload.url);
  }
  window.requestAnimationFrame(() => card.classList.add('is-dragging'));
});

document.addEventListener('dragover', event => {
  if (!event.dataTransfer) return;
  const payload = parseDragPayload(event);
  const target = findDropTarget(event.target);
  if (!canDropPayload(payload, target)) {
    setActiveDropTarget(null);
    return;
  }

  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  setActiveDropTarget(target);
});

document.addEventListener('dragleave', event => {
  if (!state.activeDropTarget) return;
  const nextTarget = event.relatedTarget;
  if (nextTarget instanceof Node && state.activeDropTarget.contains(nextTarget)) return;
  setActiveDropTarget(null);
});

document.addEventListener('drop', async event => {
  if (!event.dataTransfer) return;
  const payload = parseDragPayload(event);
  const target = findDropTarget(event.target);
  if (!canDropPayload(payload, target)) {
    clearDragState();
    return;
  }

  event.preventDefault();
  try {
    await handleCardDrop(payload, target);
  } finally {
    clearDragState();
  }
});

document.addEventListener('dragend', () => {
  clearDragState();
});

document.addEventListener('toggle', event => {
  const target = event.target;
  if (!(target instanceof HTMLDetailsElement)) return;
  if (!target.classList.contains('menu-shell')) return;
  syncMenuLayer(target);
  if (!target.open) return;
  document.querySelectorAll('details.menu-shell[open]').forEach(menu => {
    if (menu !== target) {
      menu.open = false;
      syncMenuLayer(menu);
    }
  });
}, true);

document.addEventListener('submit', async event => {
  const form = event.target.closest('form');
  if (!form) return;
  event.preventDefault();
  await handleFormSubmit(form);
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !els.modalBackdrop.hidden) {
    closeModal();
    return;
  }
  if (!canHandleUndoShortcut(event)) return;
  if (!state.closedLiveTabUndo) return;
  event.preventDefault();
  undoClosedLiveTab().catch(() => {});
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    window.clearTimeout(showToast.timer);
  }
});

document.addEventListener('error', event => {
  const target = event.target;
  if (!(target instanceof HTMLImageElement)) return;
  if (!target.classList.contains('link-favicon-image')) return;

  const candidates = (target.dataset.faviconCandidates || '')
    .split('|')
    .filter(Boolean);
  const currentIndex = Number(target.dataset.faviconIndex || 0);
  const nextIndex = currentIndex + 1;

  if (nextIndex < candidates.length) {
    target.dataset.faviconIndex = String(nextIndex);
    target.src = candidates[nextIndex];
    return;
  }

  target.classList.add('is-hidden');
  const fallback = target.parentElement?.querySelector('.link-favicon-fallback');
  fallback?.classList.remove('is-hidden');
}, true);

chrome.runtime.onMessage.addListener(message => {
  if (message?.type === 'tabout:data-changed') {
    if (Date.now() < state.suppressRefreshUntil) {
      state.refreshQueuedDuringSuppression = true;
      return;
    }
    refresh().catch(() => {});
  }
});

document.addEventListener('DOMContentLoaded', () => {
  cacheElements();
  hydrateStaticIcons();
  els.modalClose.addEventListener('click', closeModal);
  els.modalBackdrop.addEventListener('click', event => {
    if (event.target === els.modalBackdrop) closeModal();
  });
  init().catch(error => {
    console.error('[tab-out] init failed', error);
    showToast('Tab Out could not initialize.');
  });
});

document.addEventListener('change', async event => {
  const input = event.target.closest('#importFilePicker');
  if (!input) return;
  const file = input.files?.[0];
  if (!file) return;
  await previewImportFile(file);
});
