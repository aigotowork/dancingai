/** @aiPurpose Wait for the actual target Document to finish native sidepanel resize before a new screenshot observation. */
/** @aiUsage Call after opening the panel and any viewport/screenshot setup, before capture; never use this to replay a save. */
export async function waitForCaptureReady(page, {quietMs = 1200, timeoutMs = 5000} = {}) {
  return page.evaluate(async ({quietMs, timeoutMs}) => {
    const start = performance.now(); let lastChange = start, mutations = 0, geometryChanges = 0;
    const geometry = () => JSON.stringify([innerWidth, innerHeight, devicePixelRatio, scrollX, scrollY,
      visualViewport?.width, visualViewport?.height, visualViewport?.scale, visualViewport?.offsetLeft, visualViewport?.offsetTop]);
    let previous = geometry();
    return new Promise((resolve, reject) => {
      const observer = new MutationObserver(() => {lastChange = performance.now(); mutations++;});
      observer.observe(document.documentElement, {subtree: true, attributes: true, childList: true, characterData: true});
      let timer;
      const release = () => {observer.disconnect(); clearTimeout(timer);};
      const check = () => {
        const now = performance.now(), current = geometry();
        if (current !== previous) {previous = current; lastChange = now; geometryChanges++;}
        if (document.readyState === 'complete' && document.fonts.status === 'loaded' && now - lastChange >= quietMs) {
          release(); resolve({elapsedMs: now - start, quietMs: now - lastChange, mutations, geometryChanges, geometry: JSON.parse(previous)});
        } else if (now - start >= timeoutMs) {
          release(); reject(new Error('Original page did not reach stable DOM/viewport within the capture readiness deadline'));
        } else timer = setTimeout(check, 25);
      };
      check();
    });
  }, {quietMs, timeoutMs});
}
