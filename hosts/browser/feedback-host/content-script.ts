/** @aiPurpose Loads the review session in the extension isolated world only after explicit activation. */
(() => {
  const api = (globalThis as unknown as {
    chrome: { runtime: { getURL(path: string): string; getManifest(): { version: string } } };
  }).chrome;
  void import(api.runtime.getURL('extension/review-view.js')).then((view) => {
    view.startReview(document, { version: api.runtime.getManifest().version });
  });
})();
