import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const styleCss = readFileSync(new URL('../extension/style.css', import.meta.url), 'utf8');
const tabsLiveJs = readFileSync(new URL('../extension/tabs-live.js', import.meta.url), 'utf8');

test('dashboard CSS avoids expensive full-page blur and backdrop filters', () => {
  assert.doesNotMatch(styleCss, /backdrop-filter\s*:/, 'backdrop-filter forces costly repaint work while scrolling');
  assert.doesNotMatch(styleCss, /filter\s*:\s*blur\(/, 'CSS blur filters are too expensive for the new-tab dashboard');
});

test('favicon images request enough source pixels for the rendered icon slot', () => {
  const faviconSizeMatch = tabsLiveJs.match(/FAVICON_SIZE\s*=\s*(\d+)/);
  assert.ok(faviconSizeMatch, 'expected a shared FAVICON_SIZE constant');
  assert.ok(Number(faviconSizeMatch[1]) >= 64, 'favicon source should be at least 64px for crisp Windows rendering');
  assert.match(tabsLiveJs, /favIconUrl/, 'live tabs should prefer Chrome tab favIconUrl before cached favicon URLs');
});
