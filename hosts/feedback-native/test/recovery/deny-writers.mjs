import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, next) {
    const result = next(specifier, context);
    if (
      /\/(?:capabilities\/feedback\/application|node_modules\/@harness\/feedback)\/dist\/(?:application|journal|node\.js|index\.js)/.test(
        result.url,
      ) ||
      /\/(?:capabilities\/feedback\/storage|node_modules\/@icomment\/storage)\/(?:dist\/)?(?:node|sqlite|filesystem|index)/.test(
        result.url,
      ) ||
      /\/(?:actions\/|native\/host\.js|capture\/dist\/(?:delivery\/node|delivery\/coordinator|vscode\/src\/delivery\.js|cli\/src\/(?:journal\.js|import-control|runner)))/.test(
        result.url,
      )
    )
      throw new Error("Denied writable closure: " + result.url);
    return result;
  },
});
