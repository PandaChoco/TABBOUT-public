import {
  faviconFallbackLabel,
  getFaviconCandidates,
  linkSubtitle,
  truncateEnd,
  truncateMiddle,
} from './tabs-live.js';
import {
  renderIconSlot,
} from './ui-icons.js';

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function timeAgo(dateLike) {
  const timestamp = Number(dateLike) || Date.parse(dateLike);
  if (!timestamp) return 'just now';
  const diffMs = Date.now() - timestamp;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function renderEmptyState(title, body, actionLabel = '', action = '') {
  return `
    <div class="empty-state">
      <div class="empty-state-kicker">${escapeHtml(title)}</div>
      <p>${escapeHtml(body)}</p>
      ${actionLabel ? `<button class="mini-action" data-action="${escapeHtml(action)}">${escapeHtml(actionLabel)}</button>` : ''}
    </div>
  `;
}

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

function renderLinkRow(link, options = {}) {
  const encodedUrl = encodeURIComponent(link.url);
  const { menu = '' } = options;
  const faviconCandidates = getFaviconCandidates(link.url);
  const primaryTitle = truncateEnd(link.title, 34);
  const secondaryTitle = linkSubtitle(link.url);
  const faviconAlt = faviconFallbackLabel(link.url, link.title);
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
      <span class="link-favicon link-favicon-fallback ${faviconCandidates[0] ? 'is-hidden' : ''}">${escapeHtml(faviconAlt)}</span>
    </span>
  `;

  return `
    <div
      class="now-row library-row draggable-link-card"
      draggable="true"
      data-drag-kind="library-link"
      data-bookmark-id="${escapeHtml(link.bookmarkId)}"
      data-source-folder-id="${escapeHtml(link.parentFolderId || '')}"
      data-link-title="${escapeHtml(link.title)}"
      data-link-url="${escapeHtml(link.url)}"
    >
      <button class="row-primary" data-action="open-library-link" data-url="${encodedUrl}" title="${escapeHtml(link.title)}">
        ${faviconMarkup}
        <span>
          <strong>${escapeHtml(primaryTitle)}</strong>
          <small class="row-subtitle">${escapeHtml(secondaryTitle)}</small>
        </span>
      </button>
      <div class="row-trailing">
        ${menu}
      </div>
    </div>
  `;
}

function renderCollectionLinks(group) {
  return `
    <div class="collection-links compact library-rows">
      ${group.links.map(link => {
        const menu = renderOverflowMenu([
          renderMenuItem({
            action: 'move-link-to-captured',
            label: 'Move to Captured',
            icon: 'tray',
            attrs: `data-bookmark-id="${escapeHtml(link.bookmarkId)}"`,
          }),
          renderMenuItem({
            action: 'open-rename-node',
            label: 'Rename',
            icon: 'rename',
            attrs: `data-node-id="${escapeHtml(link.bookmarkId)}" data-node-kind="link" data-current-title="${escapeHtml(link.title)}"`,
          }),
          renderMenuItem({
            action: 'delete-node',
            label: 'Delete',
            icon: 'delete',
            attrs: `data-node-id="${escapeHtml(link.bookmarkId)}" data-node-kind="link"`,
          }),
        ], 'Link actions', 'row-tools');
        return renderLinkRow(link, { menu });
      }).join('')}
    </div>
  `;
}

function renderGroupCard(title, meta, bodyHtml, menuItems, groupId = '') {
  const dropAttrs = groupId
    ? `data-drop-target="bookmark-folder" data-target-folder-id="${escapeHtml(groupId)}" data-drop-label="${escapeHtml(title)}"`
    : '';
  return `
    <article class="now-card library-group-card drop-zone" ${dropAttrs}>
      <div class="now-card-head">
        <div class="now-card-title-block">
          <div class="now-card-title" title="${escapeHtml(title)}">${escapeHtml(truncateMiddle(title, 18))}</div>
          <div class="now-card-meta">${escapeHtml(meta)}</div>
        </div>
        <div class="header-tools">
          ${groupId ? `
            <button class="utility-button" data-action="open-group" data-group-id="${escapeHtml(groupId)}" title="Open group" aria-label="Open group">
              ${renderIconSlot('open')}
              <span class="sr-only">Open group</span>
            </button>
          ` : ''}
          ${menuItems.length ? renderOverflowMenu(menuItems, groupId ? 'Group actions' : 'Collection actions') : ''}
        </div>
      </div>
      <div class="now-card-body">${bodyHtml}</div>
    </article>
  `;
}

function renderGroupSection(group) {
  const menuItems = [];
  if (!group.synthetic) {
    menuItems.push(
      renderMenuItem({
        action: 'open-rename-node',
        label: 'Rename group',
        icon: 'rename',
        attrs: `data-node-id="${escapeHtml(group.bookmarkFolderId)}" data-node-kind="group" data-current-title="${escapeHtml(group.title)}"`,
      }),
      renderMenuItem({
        action: 'move-node',
        label: 'Move up',
        icon: 'chevron-up',
        attrs: `data-node-id="${escapeHtml(group.bookmarkFolderId)}" data-direction="up"`,
      }),
      renderMenuItem({
        action: 'move-node',
        label: 'Move down',
        icon: 'chevron-down',
        attrs: `data-node-id="${escapeHtml(group.bookmarkFolderId)}" data-direction="down"`,
      }),
      renderMenuItem({
        action: 'delete-node',
        label: 'Delete group',
        icon: 'delete',
        attrs: `data-node-id="${escapeHtml(group.bookmarkFolderId)}" data-node-kind="group-folder"`,
      }),
    );
  }
  return renderGroupCard(
    group.title,
    `${group.linkCount} link${group.linkCount !== 1 ? 's' : ''}`,
    renderCollectionLinks(group),
    menuItems,
    group.bookmarkFolderId
  );
}

function renderLibrary(snapshot, expandedCollectionIds = []) {
  if (!snapshot.collections.length) {
    return {
      html: renderEmptyState(
        'Blank shelf',
        'Start with one collection or import your Toby export to turn this into your persistent workspace.',
        'Create collection',
        'open-create-collection'
      ),
      countLabel: '0 collections',
    };
  }

  const html = snapshot.collections.map(collection => {
    const expanded = expandedCollectionIds.includes(collection.bookmarkFolderId);
    const flattened = collection.groups.length === 1;
    const flatGroup = flattened ? collection.groups[0] : null;
    const groupsHtml = flattened
      ? renderCollectionLinks(flatGroup)
      : collection.groups.map(renderGroupSection).join('');
    const collectionMenu = renderOverflowMenu([
      renderMenuItem({
        action: 'open-create-group',
        label: 'New group',
        icon: 'plus',
        attrs: `data-collection-id="${escapeHtml(collection.bookmarkFolderId)}"`,
      }),
      renderMenuItem({
        action: 'open-rename-node',
        label: 'Rename collection',
        icon: 'rename',
        attrs: `data-node-id="${escapeHtml(collection.bookmarkFolderId)}" data-node-kind="collection" data-current-title="${escapeHtml(collection.title)}"`,
      }),
      renderMenuItem({
        action: 'move-node',
        label: 'Move up',
        icon: 'chevron-up',
        attrs: `data-node-id="${escapeHtml(collection.bookmarkFolderId)}" data-direction="up"`,
      }),
      renderMenuItem({
        action: 'move-node',
        label: 'Move down',
        icon: 'chevron-down',
        attrs: `data-node-id="${escapeHtml(collection.bookmarkFolderId)}" data-direction="down"`,
      }),
      renderMenuItem({
        action: 'delete-node',
        label: 'Delete collection',
        icon: 'delete',
        attrs: `data-node-id="${escapeHtml(collection.bookmarkFolderId)}" data-node-kind="collection-folder"`,
      }),
    ], 'Collection actions');

    if (flattened && flatGroup) {
      return renderGroupCard(
        collection.title,
        `${collection.linkCount} links · ${timeAgo(collection.updatedAt)}`,
        groupsHtml,
        [
          renderMenuItem({
            action: 'open-create-group',
            label: 'New group',
            icon: 'plus',
            attrs: `data-collection-id="${escapeHtml(collection.bookmarkFolderId)}"`,
          }),
          renderMenuItem({
            action: 'open-rename-node',
            label: 'Rename collection',
            icon: 'rename',
            attrs: `data-node-id="${escapeHtml(collection.bookmarkFolderId)}" data-node-kind="collection" data-current-title="${escapeHtml(collection.title)}"`,
          }),
          renderMenuItem({
            action: 'move-node',
            label: 'Move up',
            icon: 'chevron-up',
            attrs: `data-node-id="${escapeHtml(collection.bookmarkFolderId)}" data-direction="up"`,
          }),
          renderMenuItem({
            action: 'move-node',
            label: 'Move down',
            icon: 'chevron-down',
            attrs: `data-node-id="${escapeHtml(collection.bookmarkFolderId)}" data-direction="down"`,
          }),
          renderMenuItem({
            action: 'delete-node',
            label: 'Delete collection',
            icon: 'delete',
            attrs: `data-node-id="${escapeHtml(collection.bookmarkFolderId)}" data-node-kind="collection-folder"`,
          }),
        ],
        flatGroup.bookmarkFolderId
      );
    }

    return `
      <article
        class="collection-card library-collection-shell drop-zone ${expanded ? 'expanded' : ''}"
        data-drop-target="bookmark-folder"
        data-target-folder-id="${escapeHtml(collection.bookmarkFolderId)}"
        data-drop-label="${escapeHtml(collection.title)}"
      >
        <div class="collection-head">
          <button class="collection-toggle" data-action="toggle-collection" data-collection-id="${escapeHtml(collection.bookmarkFolderId)}">
            <span class="collection-title" title="${escapeHtml(collection.title)}">${escapeHtml(truncateMiddle(collection.title, 16))}</span>
            <span class="collection-metrics">${flattened ? `${collection.linkCount} links` : `${collection.groupCount} groups · ${collection.linkCount} links`} · ${timeAgo(collection.updatedAt)}</span>
          </button>
          <div class="header-tools">
            ${collectionMenu}
          </div>
        </div>
        <div class="collection-body library-collection-body">
          ${groupsHtml}
        </div>
      </article>
    `;
  }).join('');

  return {
    html,
    countLabel: `${snapshot.collections.length} collection${snapshot.collections.length !== 1 ? 's' : ''}`,
  };
}

function renderSyncBanner(syncState) {
  if (!syncState.warning) return '';
  return `
    <div class="banner-copy">
      <strong>Sync needs attention.</strong>
      <span>${escapeHtml(syncState.warning)}</span>
    </div>
  `;
}

function renderImportPreview(preview, summary) {
  return `
    <div class="import-preview">
      <div class="preview-summary">
        <div class="metric-block"><span>${summary.collectionCount}</span><small>Collections</small></div>
        <div class="metric-block"><span>${summary.groupCount}</span><small>Groups</small></div>
        <div class="metric-block"><span>${summary.linkCount}</span><small>Links</small></div>
      </div>
      <div class="preview-list">
        ${preview.collections.map(collection => `
          <div class="preview-collection">
            <h4>${escapeHtml(collection.title)}</h4>
            ${collection.groups.map(group => `
              <div class="preview-group">
                <strong>${escapeHtml(group.title)}</strong>
                <span>${group.links.length} links</span>
              </div>
            `).join('')}
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

export {
  renderImportPreview,
  renderLibrary,
  renderSyncBanner,
  timeAgo,
};
