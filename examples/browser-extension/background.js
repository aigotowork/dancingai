chrome.action.onClicked.addListener(async tab => {
  if (!tab.id) return;
  try {
    await chrome.scripting.executeScript({target: {tabId: tab.id}, world: 'MAIN', files: ['dancingai.js']});
    await chrome.scripting.executeScript({target: {tabId: tab.id}, world: 'MAIN', func: () => {
      const key = Symbol.for('dancingai-extension-example');
      if (!window[key]) window[key] = window.DancingAI.mount({endpoint: 'http://127.0.0.1:8834/dancingai/', initiallyOpen: true});
      else window[key].open();
    }});
  } catch (error) {console.error('DancingAI injection failed', error);}
});
