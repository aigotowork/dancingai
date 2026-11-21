/** Webpack pre-loader; Next's original SWC pipeline still owns JSX compilation. */
module.exports = function(source) {
  const done = this.async(), options = this.getOptions();
  if (options.server && this._module?.layer !== 'ssr') {done(null, source); return;}
  import('./transform.js').then(({transformNext}) => transformNext(source, this.resourcePath, options.root, options.registry))
    .then(result => done(null, result.code, result.map), done);
};
