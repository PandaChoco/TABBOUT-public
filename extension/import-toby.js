import {
  addLinkToFolder,
  createCollection,
  createGroup,
  saveImportMeta,
  toStableId,
} from './library-store.js';

function pickTitle(node, fallback = 'Untitled') {
  const candidates = [
    node?.title,
    node?.name,
    node?.label,
    node?.text,
    node?.displayName,
  ];
  const match = candidates.find(value => typeof value === 'string' && value.trim());
  return match ? match.trim() : fallback;
}

function pickUrl(node) {
  const candidates = [node?.url, node?.href, node?.link, node?.uri];
  const match = candidates.find(value => typeof value === 'string' && /^https?:/i.test(value));
  return match || null;
}

function collectChildNodes(node) {
  if (!node || typeof node !== 'object') return [];
  const children = [];
  for (const value of Object.values(node)) {
    if (!value) continue;
    if (Array.isArray(value)) {
      children.push(...value.filter(Boolean));
      continue;
    }
    if (typeof value === 'object') {
      children.push(value);
    }
  }
  return children;
}

function dedupeLinks(links) {
  const seen = new Set();
  return links.filter(link => {
    const key = `${link.title}::${link.url}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeCollections(collections) {
  return collections
    .map(collection => ({
      title: String(collection.title || 'Imported').trim() || 'Imported',
      groups: (collection.groups || [])
        .map(group => ({
          title: String(group.title || 'Ungrouped').trim() || 'Ungrouped',
          links: dedupeLinks((group.links || []).filter(link => link?.url).map(link => ({
            title: String(link.title || link.url).trim() || link.url,
            url: link.url,
          }))),
        }))
        .filter(group => group.links.length > 0),
    }))
    .filter(collection => collection.groups.length > 0);
}

function buildPreview(format, collections) {
  const normalized = normalizeCollections(collections);
  if (!normalized.length) {
    throw new Error('No links found in the import file.');
  }
  return {
    format,
    source: `import:${format}`,
    collections: normalized,
  };
}

function buildPreviewFromJson(json) {
  const flattened = [];

  function walk(node, ancestors = []) {
    if (!node) return;

    if (Array.isArray(node)) {
      node.forEach(child => walk(child, ancestors));
      return;
    }

    if (typeof node !== 'object') return;

    const url = pickUrl(node);
    if (url) {
      flattened.push({
        title: pickTitle(node, url),
        url,
        ancestors,
      });
      return;
    }

    const nextAncestors = (() => {
      const title = pickTitle(node, '');
      return title ? [...ancestors, title] : ancestors;
    })();

    collectChildNodes(node).forEach(child => walk(child, nextAncestors));
  }

  walk(json, []);

  const grouped = new Map();
  for (const entry of flattened) {
    const collectionTitle = entry.ancestors[0] || 'Imported JSON';
    const groupTitle = entry.ancestors[1] || 'Ungrouped';
    if (!grouped.has(collectionTitle)) {
      grouped.set(collectionTitle, new Map());
    }
    const groups = grouped.get(collectionTitle);
    if (!groups.has(groupTitle)) {
      groups.set(groupTitle, []);
    }
    groups.get(groupTitle).push({
      title: entry.title,
      url: entry.url,
    });
  }

  return buildPreview('json', [...grouped.entries()].map(([collectionTitle, groups]) => ({
    title: collectionTitle,
    groups: [...groups.entries()].map(([groupTitle, links]) => ({
      title: groupTitle,
      links,
    })),
  })));
}

function parseBookmarkDl(dl, depth = 0, currentCollection = 'Imported HTML') {
  const collections = [];
  let workingCollection = currentCollection;
  let pendingRootLinks = [];

  for (let index = 0; index < dl.children.length; index += 1) {
    const node = dl.children[index];
    if (node.tagName !== 'DT') continue;

    const anchor = node.querySelector(':scope > a');
    if (anchor) {
      pendingRootLinks.push({
        title: anchor.textContent.trim() || anchor.href,
        url: anchor.href,
      });
      continue;
    }

    const heading = node.querySelector(':scope > h1, :scope > h2, :scope > h3');
    const nested = dl.children[index + 1]?.tagName === 'DL' ? dl.children[index + 1] : null;
    if (!heading || !nested) continue;

    const headingTitle = heading.textContent.trim() || 'Imported';

    if (depth === 0) {
      const nestedCollections = parseBookmarkDl(nested, depth + 1, headingTitle);
      collections.push(...nestedCollections);
      index += 1;
      continue;
    }

    const groupLinks = [];
    for (const groupNode of nested.querySelectorAll('a[href]')) {
      if (!/^https?:/i.test(groupNode.href)) continue;
      groupLinks.push({
        title: groupNode.textContent.trim() || groupNode.href,
        url: groupNode.href,
      });
    }

    collections.push({
      title: workingCollection,
      groups: [{
        title: headingTitle,
        links: groupLinks,
      }],
    });
    index += 1;
  }

  if (!collections.length && pendingRootLinks.length) {
    collections.push({
      title: workingCollection,
      groups: [{
        title: 'Ungrouped',
        links: pendingRootLinks,
      }],
    });
  } else if (pendingRootLinks.length) {
    collections.push({
      title: workingCollection,
      groups: [{
        title: 'Ungrouped',
        links: pendingRootLinks,
      }],
    });
  }

  return collections;
}

function buildPreviewFromHtml(text) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'text/html');
  const firstDl = doc.querySelector('dl');

  if (firstDl) {
    return buildPreview('html', parseBookmarkDl(firstDl));
  }

  const links = [...doc.querySelectorAll('a[href]')]
    .filter(link => /^https?:/i.test(link.href))
    .map(link => ({
      title: link.textContent.trim() || link.href,
      url: link.href,
    }));

  return buildPreview('html', [{
    title: doc.title?.trim() || 'Imported HTML',
    groups: [{
      title: 'Ungrouped',
      links,
    }],
  }]);
}

function parseStructuredText(text) {
  const lines = text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);

  const collections = [];
  let currentCollection = 'Imported Text';
  let currentGroup = 'Ungrouped';
  let pendingTitle = '';

  function ensureCollection(title) {
    let collection = collections.find(item => item.title === title);
    if (!collection) {
      collection = { title, groups: [] };
      collections.push(collection);
    }
    return collection;
  }

  function ensureGroup(collectionTitle, groupTitle) {
    const collection = ensureCollection(collectionTitle);
    let group = collection.groups.find(item => item.title === groupTitle);
    if (!group) {
      group = { title: groupTitle, links: [] };
      collection.groups.push(group);
    }
    return group;
  }

  function pushLink(title, url) {
    ensureGroup(currentCollection, currentGroup).links.push({
      title: title || url,
      url,
    });
  }

  for (const line of lines) {
    const collectionMatch = line.match(/^(?:\[collection\]|collection:|#)\s*(.+)$/i);
    if (collectionMatch) {
      currentCollection = collectionMatch[1].trim() || 'Imported Text';
      currentGroup = 'Ungrouped';
      pendingTitle = '';
      continue;
    }

    const groupMatch = line.match(/^(?:\[group\]|group:|##)\s*(.+)$/i);
    if (groupMatch) {
      currentGroup = groupMatch[1].trim() || 'Ungrouped';
      pendingTitle = '';
      continue;
    }

    const markdownMatch = line.match(/^\[(.+?)\]\((https?:\/\/\S+)\)$/i);
    if (markdownMatch) {
      pushLink(markdownMatch[1].trim(), markdownMatch[2].trim());
      pendingTitle = '';
      continue;
    }

    const titleUrlMatch = line.match(/^(.*?)\s*(?:\||\t| - | — | – )\s*(https?:\/\/\S+)$/i);
    if (titleUrlMatch) {
      pushLink(titleUrlMatch[1].trim(), titleUrlMatch[2].trim());
      pendingTitle = '';
      continue;
    }

    if (/^https?:\/\/\S+$/i.test(line)) {
      pushLink(pendingTitle.trim(), line.trim());
      pendingTitle = '';
      continue;
    }

    pendingTitle = line;
  }

  return buildPreview('txt', collections);
}

async function parseImportFile(file) {
  const text = await file.text();
  const extension = (file.name.split('.').pop() || '').toLowerCase();

  if (extension === 'json') {
    return buildPreviewFromJson(JSON.parse(text));
  }

  if (extension === 'txt') {
    return parseStructuredText(text);
  }

  if (extension === 'html' || extension === 'htm') {
    return buildPreviewFromHtml(text);
  }

  try {
    return buildPreviewFromJson(JSON.parse(text));
  } catch {}

  if (/<[a-z][\s\S]*>/i.test(text)) {
    return buildPreviewFromHtml(text);
  }

  return parseStructuredText(text);
}

function summarizeImportPreview(preview) {
  const groupCount = preview.collections.reduce((sum, collection) => sum + collection.groups.length, 0);
  const linkCount = preview.collections.reduce(
    (sum, collection) => sum + collection.groups.reduce((sub, group) => sub + group.links.length, 0),
    0
  );

  return {
    collectionCount: preview.collections.length,
    groupCount,
    linkCount,
  };
}

async function commitImport(preview) {
  const importedIds = [];
  const source = preview.source || 'import';

  for (const collection of preview.collections) {
    const createdCollection = await createCollection(collection.title);
    importedIds.push(toStableId([collection.title]));

    for (const group of collection.groups) {
      const createdGroup = await createGroup(createdCollection.id, group.title);
      importedIds.push(toStableId([collection.title, group.title]));

      for (const link of group.links) {
        await addLinkToFolder(createdGroup.id, link, source);
        importedIds.push(toStableId([collection.title, group.title, link.title, link.url]));
      }
    }
  }

  const summary = summarizeImportPreview(preview);
  await saveImportMeta({
    lastImportedAt: new Date().toISOString(),
    lastImportSource: source,
    lastImportCount: summary.linkCount,
    lastImportedIds: importedIds,
  });

  return summary;
}

const parseTobyFile = parseImportFile;
const commitTobyImport = commitImport;

export {
  commitImport,
  commitTobyImport,
  parseImportFile,
  parseTobyFile,
  summarizeImportPreview,
};
