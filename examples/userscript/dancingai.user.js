// ==UserScript==
// @name         DancingAI example
// @match        http://127.0.0.1:5437/*
// @run-at       document-end
// @grant        GM_addElement
// ==/UserScript==
GM_addElement(document.head, 'script', {
  src: 'http://127.0.0.1:8834/dancingai/dancingai.js',
  'data-endpoint': 'http://127.0.0.1:8834/dancingai/'
});
