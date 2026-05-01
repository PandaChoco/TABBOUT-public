# TABBOUT

[English](README.md) | [中文](README.zh-CN.md)

**TABBOUT** is a local-first Chrome new-tab extension for people who live with too many tabs open.

It replaces the blank new-tab page with a calm dashboard of your current tabs, grouped by domain, plus a bookmark-backed library for links you want to keep.

No server. No account. No analytics. Your tab data stays in Chrome.

![TABBOUT preview](docs/assets/tabbout-preview.png)

## Origin

TABBOUT is forked from [zarazhangrui/tab-out](https://github.com/zarazhangrui/tab-out).

Thank you to Zara for the original Tab Out project and for making the idea visible. Seeing that work shipped gave me the motivation to quickly vibecode my own version and shape it around my daily tab-cleanup workflow.

## What It Does

- Shows all open tabs grouped by domain.
- Puts common landing pages into a **Homepages** group.
- Lets you click any tab title to jump to the real Chrome tab.
- Saves tabs into a bookmark-backed **Captured** collection.
- Saves whole tab groups or windows.
- Flags duplicate open tabs.
- Closes tabs with motion, sound, and a small confetti burst.
- Lets you drag cards between Open Tabs and saved collections.
- Keeps destructive confirmation only for deleting whole groups or collections.
- Imports link libraries from `JSON`, `TXT`, and bookmark-style `HTML`.

## Why Use It

Chrome's tab strip is fine until a research session becomes 40 tabs. TABBOUT gives that session a visible shape:

- Use it while researching products, papers, docs, or design references.
- Save a few links and close the rest without losing context.
- Clean duplicate tabs quickly.
- Move saved pages between collection boxes like sorting cards on a desk.
- Keep everything local and bookmark-backed instead of sending your browsing state to a web app.

## Install

TABBOUT is just a Chrome extension folder. You do not need Git, npm, Node.js, or a build step to use it.

### Option A: Download ZIP

Use this if you just want to install the extension.

1. Open this GitHub repository page.
2. Click the green **Code** button.
3. Click **Download ZIP**.

![Download ZIP from GitHub](docs/assets/download-zip-guide.svg)

4. Unzip the downloaded file.
5. Open the unzipped folder. You should see an `extension/` folder inside it.

The folder you will load into Chrome is:

```text
TABBOUT-public-main/
└── extension/
    ├── manifest.json
    ├── index.html
    └── app.js
```

### Option B: Clone with Git

Use this if you already use Git.

1. Clone the repo:

```bash
git clone https://github.com/PandaChoco/TABBOUT-public.git
cd TABBOUT-public
```

The folder you will load into Chrome is:

```text
TABBOUT-public/extension/
```

### Load the Extension in Chrome

After downloading or cloning the project:

1. Open Chrome extensions:

```text
chrome://extensions
```

2. Turn on **Developer mode** in the top-right corner.

3. Click **Load unpacked**.

4. Select the `extension/` folder. Do not select the whole project folder.

![Load unpacked in Chrome](docs/assets/load-unpacked-guide.svg)

5. Open a new tab.

If Chrome says the manifest is missing, you selected the wrong folder. Select the folder that directly contains `manifest.json`.

## Storage

TABBOUT uses Chrome-native storage:

- Open-tab state comes from `chrome.tabs`.
- Saved links and collections are Chrome bookmarks.
- Small UI preferences are stored in Chrome extension storage.
- Optional grouping tweaks live in `extension/config.local.js`.

The extension does not run a backend and does not send browsing data to external services.

## Local Customization

Edit `extension/config.local.js` if you want custom grouping rules for your own workflow.

For example, you can group several work domains together or treat a specific route as a homepage.

## Development

This is a plain Chrome extension. There is no bundler and no install step.

Useful checks:

```bash
for f in extension/*.js; do node --check "$f" || exit 1; done
node -e "JSON.parse(require('fs').readFileSync('extension/manifest.json','utf8'));"
git diff --check
```

## License

MIT. See [LICENSE](LICENSE).
