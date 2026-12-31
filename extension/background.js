chrome.action.onClicked.addListener(async tab => {
  const url = tab.url || '';
  await chrome.tabs.create({ url: 'http://127.0.0.1:8765/?url=' + encodeURIComponent(url) });
});
