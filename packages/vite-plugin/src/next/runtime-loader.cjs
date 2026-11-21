/** Generate the same early component Runtime bootstrap used by Vite. */
module.exports = function() {
  const done = this.async(), {endpoint, registry} = this.getOptions();
  import('../client-entry/component-runtime-source.js').then(({createComponentRuntimeSource}) => {
    const code = createComponentRuntimeSource({endpoint})
      .replace(/'virtual:dancingai-(?:definitions|hook-source-maps|style-hints)'/g, JSON.stringify(registry))
      .replace('import.meta.hot?.dispose(dispose)', 'import.meta.webpackHot?.dispose(dispose)');
    done(null, code);
  }, done);
};
