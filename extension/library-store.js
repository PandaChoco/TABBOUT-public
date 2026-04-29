const LIBRARY_ROOT_TITLE = 'Tab Out Library';
const INBOX_TITLE = 'Inbox';
const DEFAULT_CAPTURE_COLLECTION = 'Captured';
const UI_PREFS_KEY = 'taboutUiPrefsV2';
const LOCAL_STATE_KEY = 'taboutLocalStateV2';
const LEGACY_DEFERRED_KEY = 'deferred';

const DEFAULT_UI_PREFS = {
  pinnedCollections: [],
  lastOpenedCollectionId: null,
  migrationFlags: {
    migration_v2_complete: false,
  },
  importMeta: {
    lastImportedAt: null,
    lastImportSource: null,
    lastImportCount: 0,
    lastImportedIds: [],
  },
};

const DEFAULT_LOCAL_STATE = {
  expandedCollectionIds: [],
  lastSelectedCollectionId: null,
  importPreviewCache: null,
};

function flattenNodes(nodes, bucket = []) {
  for (const node of nodes || []) {
    bucket.push(node);
    flattenNodes(node.children || [], bucket);
  }
  return bucket;
}

function hashString(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function escapeTitle(title) {
  return (title || '').trim() || 'Untitled';
}

function toStableId(parts) {
  return hashString(parts.join('::'));
}

function buildWarningMessage({ syncing, duplicateRoots }) {
  const warnings = [];
  if (duplicateRoots > 1) {
    warnings.push('Multiple "Tab Out Library" bookmark folders were found. Tab Out picked the most complete one, but you should merge or remove duplicates to avoid split sync state.');
  }
  if (!syncing) {
    warnings.push('Library is currently stored in a local bookmark tree. Turn on bookmark sync in Chrome to keep collections across machines.');
  }
  return warnings.join(' ');
}

function describeSyncState({ rootId, syncing, warning }) {
  if (!rootId) {
    return {
      label: 'Library not created',
      tone: 'idle',
      warning,
    };
  }

  return {
    label: syncing ? 'Bookmarks syncing' : 'Local bookmarks only',
    tone: syncing ? 'ok' : 'warning',
    warning,
  };
}

function countRootContent(rootNode) {
  return flattenNodes(rootNode.children || [], []).length;
}

function pickExistingRoot(existingRoots) {
  const syncedWithContent = existingRoots
    .filter(node => node.syncing === true && countRootContent(node) > 0)
    .sort((a, b) => countRootContent(b) - countRootContent(a));
  if (syncedWithContent.length) return syncedWithContent[0];

  const anyWithContent = existingRoots
    .filter(node => countRootContent(node) > 0)
    .sort((a, b) => countRootContent(b) - countRootContent(a));
  if (anyWithContent.length) return anyWithContent[0];

  return existingRoots.find(node => node.syncing === true) || existingRoots[0] || null;
}

function shapeRootState(rootNode, inboxNode, duplicateRoots) {
  const syncing = Boolean(rootNode?.syncing);
  const warning = buildWarningMessage({
    syncing,
    duplicateRoots,
  });
  const syncDescriptor = describeSyncState({
    rootId: rootNode?.id || null,
    syncing,
    warning,
  });

  return {
    rootId: rootNode?.id || null,
    inboxId: inboxNode?.id || null,
    syncing,
    warning: syncDescriptor.warning,
    parentId: rootNode?.parentId || null,
    duplicateRoots,
    label: syncDescriptor.label,
    tone: syncDescriptor.tone,
  };
}

async function getUiPrefs() {
  const data = await chrome.storage.sync.get(UI_PREFS_KEY);
  return {
    ...DEFAULT_UI_PREFS,
    ...(data[UI_PREFS_KEY] || {}),
    migrationFlags: {
      ...DEFAULT_UI_PREFS.migrationFlags,
      ...((data[UI_PREFS_KEY] || {}).migrationFlags || {}),
    },
    importMeta: {
      ...DEFAULT_UI_PREFS.importMeta,
      ...((data[UI_PREFS_KEY] || {}).importMeta || {}),
    },
  };
}

async function patchUiPrefs(patch) {
  const current = await getUiPrefs();
  const next = {
    ...current,
    ...patch,
    migrationFlags: {
      ...current.migrationFlags,
      ...(patch.migrationFlags || {}),
    },
    importMeta: {
      ...current.importMeta,
      ...(patch.importMeta || {}),
    },
  };
  await chrome.storage.sync.set({ [UI_PREFS_KEY]: next });
  return next;
}

async function getLocalState() {
  const data = await chrome.storage.local.get(LOCAL_STATE_KEY);
  return {
    ...DEFAULT_LOCAL_STATE,
    ...(data[LOCAL_STATE_KEY] || {}),
  };
}

async function patchLocalState(patch) {
  const current = await getLocalState();
  const next = {
    ...current,
    ...patch,
  };
  await chrome.storage.local.set({ [LOCAL_STATE_KEY]: next });
  return next;
}

function pickBookmarkParent(flatNodes) {
  const ranked = [
    node => node.folderType === 'other' && node.syncing === true && !node.unmodifiable,
    node => node.folderType === 'bookmarks-bar' && node.syncing === true && !node.unmodifiable,
    node => node.folderType === 'other' && !node.unmodifiable,
    node => node.folderType === 'bookmarks-bar' && !node.unmodifiable,
    node => !node.url && !node.unmodifiable,
  ];

  for (const matcher of ranked) {
    const match = flatNodes.find(matcher);
    if (match) return match;
  }
  throw new Error('No writable bookmark parent available for Tab Out Library.');
}

async function getLibraryRootState({ createIfMissing = false } = {}) {
  const tree = await chrome.bookmarks.getTree();
  const flat = flattenNodes(tree);
  const existingRoots = flat.filter(node => !node.url && node.title === LIBRARY_ROOT_TITLE);
  const existingRoot = pickExistingRoot(existingRoots);

  if (existingRoot) {
    const inbox = (existingRoot.children || []).find(node => !node.url && node.title === INBOX_TITLE) || null;
    return shapeRootState(existingRoot, inbox, existingRoots.length);
  }

  if (!createIfMissing) {
    return shapeRootState(null, null, 0);
  }

  const parent = pickBookmarkParent(flat);
  const root = await chrome.bookmarks.create({
    parentId: parent.id,
    title: LIBRARY_ROOT_TITLE,
  });

  return shapeRootState(root, null, 1);
}

async function ensureLibraryRoot() {
  return getLibraryRootState({ createIfMissing: true });
}

function deriveBookmarkDate(node) {
  return node.dateGroupModified || node.dateAdded || Date.now();
}

function bookmarkNodeToLink(node, collectionTitle, groupTitle, importedIds = new Set(), source = 'manual') {
  const stableId = toStableId([collectionTitle, groupTitle, node.title || '', node.url || '']);
  return {
    id: stableId,
    title: node.title || node.url,
    url: node.url,
    bookmarkId: node.id,
    parentFolderId: node.parentId,
    createdAt: node.dateAdded || Date.now(),
    source: importedIds.has(stableId) ? 'toby-import' : source,
  };
}

function normalizeGroupNode(groupNode, collectionTitle, importedIds) {
  const links = (groupNode.children || [])
    .filter(node => Boolean(node.url))
    .map(node => bookmarkNodeToLink(node, collectionTitle, groupNode.title || 'Untitled', importedIds));

  return {
    id: toStableId([collectionTitle, groupNode.title || 'Untitled']),
    bookmarkFolderId: groupNode.id,
    collectionId: toStableId([collectionTitle]),
    title: groupNode.title || 'Untitled Group',
    order: groupNode.index || 0,
    linkCount: links.length,
    updatedAt: deriveBookmarkDate(groupNode),
    links,
  };
}

function normalizeCollectionNode(collectionNode, importedIds) {
  const groupFolders = (collectionNode.children || []).filter(node => !node.url);
  const directLinks = (collectionNode.children || []).filter(node => Boolean(node.url));
  const groups = groupFolders.map(group => normalizeGroupNode(group, collectionNode.title || 'Untitled', importedIds));

  if (directLinks.length > 0) {
    groups.unshift({
      id: toStableId([collectionNode.title || 'Untitled', 'Ungrouped']),
      bookmarkFolderId: collectionNode.id,
      collectionId: toStableId([collectionNode.title || 'Untitled']),
      title: 'Ungrouped',
      order: -1,
      linkCount: directLinks.length,
      updatedAt: deriveBookmarkDate(collectionNode),
      links: directLinks.map(node => bookmarkNodeToLink(node, collectionNode.title || 'Untitled', 'Ungrouped', importedIds)),
      synthetic: true,
    });
  }

  const linkCount = groups.reduce((sum, group) => sum + group.linkCount, 0);

  return {
    id: toStableId([collectionNode.title || 'Untitled']),
    bookmarkFolderId: collectionNode.id,
    title: collectionNode.title || 'Untitled Collection',
    order: collectionNode.index || 0,
    theme: 'default',
    groupCount: groups.length,
    linkCount,
    updatedAt: deriveBookmarkDate(collectionNode),
    groups,
  };
}

async function getLibrarySnapshot() {
  const [rootInfo, uiPrefs] = await Promise.all([getLibraryRootState(), getUiPrefs()]);
  if (!rootInfo.rootId) {
    return {
      syncState: {
        rootId: null,
        inboxId: null,
        syncing: false,
        warning: '',
        duplicateRoots: 0,
        label: rootInfo.label,
        tone: rootInfo.tone,
      },
      collections: [],
    };
  }

  const [subtree] = await chrome.bookmarks.getSubTree(rootInfo.rootId);
  const children = subtree.children || [];
  const collectionNodes = children.filter(node => !node.url && node.title !== INBOX_TITLE);
  const importedIds = new Set(uiPrefs.importMeta.lastImportedIds || []);

  const collections = collectionNodes.map(node => normalizeCollectionNode(node, importedIds));

  return {
    syncState: {
      rootId: rootInfo.rootId,
      inboxId: rootInfo.inboxId,
      syncing: rootInfo.syncing,
      warning: rootInfo.warning,
      duplicateRoots: rootInfo.duplicateRoots,
      label: rootInfo.label,
      tone: rootInfo.tone,
    },
    collections,
  };
}

async function createCollection(title) {
  const root = await ensureLibraryRoot();
  return chrome.bookmarks.create({
    parentId: root.rootId,
    title: escapeTitle(title),
  });
}

async function ensureDefaultCollection() {
  const root = await ensureLibraryRoot();
  const children = await chrome.bookmarks.getChildren(root.rootId);
  const existing = children.find(node => !node.url && node.title === DEFAULT_CAPTURE_COLLECTION);
  if (existing) return existing;
  return createCollection(DEFAULT_CAPTURE_COLLECTION);
}

async function createGroup(collectionId, title) {
  return chrome.bookmarks.create({
    parentId: collectionId,
    title: escapeTitle(title),
  });
}

async function renameNode(bookmarkId, title) {
  return chrome.bookmarks.update(bookmarkId, {
    title: escapeTitle(title),
  });
}

async function bookmarkFolderHasLinks(folderId) {
  const [subtree] = await chrome.bookmarks.getSubTree(folderId);
  const nodes = flattenNodes(subtree.children || [], []);
  return nodes.some(node => Boolean(node.url));
}

async function pruneEmptyContainers(startFolderId) {
  if (!startFolderId) return 0;
  const root = await getLibraryRootState();
  if (!root.rootId) return 0;

  let folderId = startFolderId;
  let deleted = 0;

  while (folderId && folderId !== root.rootId) {
    let node;
    try {
      [node] = await chrome.bookmarks.get(folderId);
    } catch {
      break;
    }

    if (!node || node.url) break;
    const parentId = node.parentId;
    let hasLinks = true;
    try {
      hasLinks = await bookmarkFolderHasLinks(folderId);
    } catch {
      break;
    }

    if (hasLinks) break;
    await chrome.bookmarks.removeTree(folderId);
    deleted += 1;
    folderId = parentId;
  }

  return deleted;
}

async function deleteNode(bookmarkId, isFolder) {
  const [node] = await chrome.bookmarks.get(bookmarkId);
  const parentId = node?.parentId || null;
  if (isFolder) {
    await chrome.bookmarks.removeTree(bookmarkId);
  } else {
    await chrome.bookmarks.remove(bookmarkId);
  }
  if (parentId) await pruneEmptyContainers(parentId);
}

async function moveNodeWithinParent(bookmarkId, direction) {
  const [node] = await chrome.bookmarks.get(bookmarkId);
  if (!node || !node.parentId) return;
  const siblings = await chrome.bookmarks.getChildren(node.parentId);
  const index = siblings.findIndex(item => item.id === bookmarkId);
  if (index === -1) return;

  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= siblings.length) return;

  await chrome.bookmarks.move(bookmarkId, {
    parentId: node.parentId,
    index: targetIndex,
  });
}

async function addLinkToFolder(folderId, link, source = 'manual') {
  const bookmark = await chrome.bookmarks.create({
    parentId: folderId,
    title: escapeTitle(link.title || link.url),
    url: link.url,
  });
  return {
    bookmark,
    source,
  };
}

async function addLinkToCaptured(link) {
  const targetCollection = await ensureDefaultCollection();
  return addLinkToFolder(targetCollection.id, link, 'captured');
}

async function moveBookmarkToFolder(bookmarkId, targetFolderId) {
  const [node] = await chrome.bookmarks.get(bookmarkId);
  if (!node || !node.url || !targetFolderId || node.parentId === targetFolderId) return;
  const previousParentId = node.parentId;
  await chrome.bookmarks.move(bookmarkId, {
    parentId: targetFolderId,
  });
  await pruneEmptyContainers(previousParentId);
}

async function moveLinkToCaptured(bookmarkId) {
  const targetCollection = await ensureDefaultCollection();
  return moveBookmarkToFolder(bookmarkId, targetCollection.id);
}

async function openGroup(groupBookmarkId) {
  const children = await chrome.bookmarks.getChildren(groupBookmarkId);
  const links = children.filter(node => Boolean(node.url));
  if (!links.length) return;

  const urls = links.map(link => link.url).filter(Boolean);
  if (!urls.length) return;

  await Promise.all(urls.map(url => chrome.tabs.create({
    url,
    active: false,
  })));
}

async function captureTabsToGroup({ tabs, groupTitle, collectionId }) {
  const targetCollection = collectionId ? { id: collectionId } : await ensureDefaultCollection();
  const group = await createGroup(targetCollection.id, escapeTitle(groupTitle));
  for (const tab of tabs) {
    if (!tab.url) continue;
    await addLinkToFolder(group.id, {
      title: tab.title || tab.url,
      url: tab.url,
    }, 'captured');
  }
  return group;
}

async function migrateLegacyDeferred() {
  const prefs = await getUiPrefs();
  let migratedCount = 0;

  if (!prefs.migrationFlags.migration_v2_complete) {
    const legacyData = await chrome.storage.local.get(LEGACY_DEFERRED_KEY);
    const legacy = legacyData[LEGACY_DEFERRED_KEY] || [];
    const visible = legacy.filter(item => item && item.url && !item.dismissed);

    for (const item of visible) {
      await addLinkToCaptured({
        title: item.title || item.url,
        url: item.url,
      });
    }

    migratedCount += visible.length;

    await patchUiPrefs({
      migrationFlags: {
        migration_v2_complete: true,
      },
    });
  }

  migratedCount += await migrateInboxToCaptured();

  return migratedCount > 0;
}

async function migrateInboxToCaptured() {
  const root = await getLibraryRootState();
  if (!root.rootId || !root.inboxId) return 0;

  let inboxNode;
  try {
    [inboxNode] = await chrome.bookmarks.get(root.inboxId);
  } catch {
    return 0;
  }

  if (!inboxNode || inboxNode.url) return 0;
  const children = await chrome.bookmarks.getChildren(root.inboxId);
  const links = children.filter(node => Boolean(node.url));

  if (links.length) {
    const targetCollection = await ensureDefaultCollection();
    for (const link of links) {
      await chrome.bookmarks.move(link.id, {
        parentId: targetCollection.id,
      });
    }
  }

  await chrome.bookmarks.removeTree(root.inboxId);
  return links.length;
}

async function setExpandedCollections(expandedCollectionIds) {
  return patchLocalState({ expandedCollectionIds });
}

async function setLastSelectedCollection(collectionId) {
  await patchLocalState({ lastSelectedCollectionId: collectionId });
  await patchUiPrefs({ lastOpenedCollectionId: collectionId });
}

async function saveImportMeta({ lastImportedAt, lastImportSource, lastImportCount, lastImportedIds }) {
  return patchUiPrefs({
    importMeta: {
      lastImportedAt,
      lastImportSource,
      lastImportCount,
      lastImportedIds: lastImportedIds.slice(0, 96),
    },
  });
}

async function getSelectionState() {
  const [uiPrefs, localState] = await Promise.all([getUiPrefs(), getLocalState()]);
  return {
    uiPrefs,
    localState,
  };
}

export {
  createCollection,
  createGroup,
  deleteNode,
  ensureDefaultCollection,
  ensureLibraryRoot,
  getLibrarySnapshot,
  getSelectionState,
  moveBookmarkToFolder,
  moveLinkToCaptured,
  moveNodeWithinParent,
  openGroup,
  patchLocalState,
  patchUiPrefs,
  renameNode,
  setExpandedCollections,
  setLastSelectedCollection,
  addLinkToCaptured,
  captureTabsToGroup,
  migrateLegacyDeferred,
  saveImportMeta,
  toStableId,
  addLinkToFolder,
};
