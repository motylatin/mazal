// Extension page: content.js may click the cards with the camera cursor,
// but nothing here is a real tab action.
window.__cameraBrowserPractice = true;
chrome.tabs.getCurrent().then((tab) => (window.__cameraBrowserTabId = tab?.id));
