import { registerHooks } from "node:module";
registerHooks({ resolve(specifier, context, next) {
  if (specifier === "@dancingai/feedback/storage" || /(?:^|\/)local\/runtime\.js$/.test(specifier) || ["node:net", "node:http", "node:https", "node:child_process"].includes(specifier)) throw new Error("Offline route acquired forbidden dependency: " + specifier);
  return next(specifier, context);
} });
globalThis.fetch = () => { throw new Error("Offline route attempted fetch"); };
