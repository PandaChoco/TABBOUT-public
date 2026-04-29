const REFRESH_MESSAGE = { type: 'tabout:data-changed' };
let refreshTimer = null;
let suppressedUntil = 0;
let trailingNotifyTimer = null;

async function updateBadge() {
  try {
    const tabs = await chrome.tabs.query({});
    const count = tabs.filter(tab => {
      const url = tab.url || '';
      return (
        !url.startsWith('chrome://') &&
        !url.startsWith('chrome-extension://') &&
        !url.startsWith('about:') &&
        !url.startsWith('edge://') &&
        !url.startsWith('brave://')
      );
    }).length;

    await chrome.action.setBadgeText({ text: count > 0 ? String(count) : '' });

    if (count === 0) {
      await chrome.action.setBadgeBackgroundColor({ color: '#4f5d5a' });
      return;
    }

    const color =
      count <= 10 ? '#48655c' :
      count <= 20 ? '#bc6f3c' :
      '#aa4d40';

    await chrome.action.setBadgeBackgroundColor({ color });
  } catch {
    chrome.action.setBadgeText({ text: '' });
  }
}

function notifyPages() {
  chrome.runtime.sendMessage(REFRESH_MESSAGE).catch(() => {});
}

function scheduleRefreshNotification() {
  if (Date.now() < suppressedUntil) {
    clearTimeout(trailingNotifyTimer);
    trailingNotifyTimer = setTimeout(() => {
      notifyPages();
    }, Math.max(80, suppressedUntil - Date.now() + 80));
    return;
  }

  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    notifyPages();
  }, 120);
}

chrome.runtime.onMessage.addListener(message => {
  if (message?.type !== 'tabout:suppress-refresh') return;
  const ms = Math.max(0, Number(message.ms) || 0);
  suppressedUntil = Date.now() + ms;
  clearTimeout(refreshTimer);
  clearTimeout(trailingNotifyTimer);
  trailingNotifyTimer = setTimeout(() => {
    notifyPages();
  }, ms + 80);
});

chrome.runtime.onInstalled.addListener(updateBadge);
chrome.runtime.onStartup.addListener(updateBadge);
chrome.tabs.onCreated.addListener(() => {
  updateBadge();
  scheduleRefreshNotification();
});
chrome.tabs.onRemoved.addListener(() => {
  updateBadge();
  scheduleRefreshNotification();
});
chrome.tabs.onUpdated.addListener(() => {
  updateBadge();
  scheduleRefreshNotification();
});
chrome.tabs.onActivated?.addListener(() => {
  scheduleRefreshNotification();
});

chrome.bookmarks.onCreated.addListener(scheduleRefreshNotification);
chrome.bookmarks.onRemoved.addListener(scheduleRefreshNotification);
chrome.bookmarks.onChanged.addListener(scheduleRefreshNotification);
chrome.bookmarks.onMoved.addListener(scheduleRefreshNotification);
chrome.storage.onChanged.addListener(() => scheduleRefreshNotification());

updateBadge();
