/** Open the trusted current-file view from the explicit native action. */
chrome.action.onClicked.addListener(() => {void chrome.tabs.create({url: chrome.runtime.getURL('extension/current-view.html')});});
