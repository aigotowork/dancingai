/** Register the renderer before module dependencies evaluate ReactDOM. The Document
 * owns this passive registry; Runtime leases only wrap its observation callbacks. */
export const rendererBootstrapSource = `(() => {
  if (globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ !== undefined) return;
  let nextId = 0;
  const renderers = new Map();
  globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers,
    inject(renderer) {const id = ++nextId; renderers.set(id, renderer); return id;},
  };
})();`;
