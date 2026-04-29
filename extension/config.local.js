/*
  Optional local customization for TABBOUT.

  The default file is intentionally empty so a fresh clone loads cleanly.
  You can edit it locally to tune grouping rules; `app.js` reads these
  globals automatically when the new-tab page loads.

  Supported globals:
  - LOCAL_LANDING_PAGE_PATTERNS
  - LOCAL_CUSTOM_GROUPS

  Rule shape:
  {
    hostname: 'github.com',              // exact hostname match
    hostnameEndsWith: '.openai.com',     // suffix match, alternative to hostname
    pathExact: ['/'],                    // optional exact path list
    pathPrefix: '/docs',                 // optional path prefix
    test: (pathname, url) => true,       // optional custom matcher
    groupKey: 'openai-work',             // required for LOCAL_CUSTOM_GROUPS
    groupLabel: 'OpenAI Work'            // required for LOCAL_CUSTOM_GROUPS
  }
*/

// Pages that should be pulled into the special "Homepages" card.
window.LOCAL_LANDING_PAGE_PATTERNS = [
  // Example: treat Xiaohongshu's main feed as a landing page.
  // { hostname: 'www.xiaohongshu.com', pathExact: ['/explore'] },
];

// Merge or split sites into your own logical groups.
window.LOCAL_CUSTOM_GROUPS = [
  // Example: keep all OpenAI surfaces together.
  // { hostname: 'chatgpt.com', groupKey: 'openai-work', groupLabel: 'OpenAI Work' },
  // { hostname: 'platform.openai.com', groupKey: 'openai-work', groupLabel: 'OpenAI Work' },
  // { hostname: 'help.openai.com', groupKey: 'openai-work', groupLabel: 'OpenAI Work' },

  // Example: treat localhost docs/admin pages as their own group.
  // { hostname: 'localhost', pathPrefix: '/admin', groupKey: 'local-admin', groupLabel: 'Local Admin' },
];
