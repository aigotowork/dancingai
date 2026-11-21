/** Refuse retired application acquisition in current/recovery public import closure. */
export async function resolve(specifier, context, next) {
  const result = await next(specifier, context);
  if (/\/apps\/vscode\/dist\/(?:intents\/|desktop\/(?:child|child-runtime|session|host|actions|native-actions|review-actions|workflow-actions|registration-actions|vscode-activation)\.js)|\/capabilities\/capture\/dist\/vscode\/src\/(?:extension|delivery|project-session|native-review)\.js|\/capabilities\/feedback\/application\/dist\/(?:node\/|journal\/|service\.js|capture\/service)/.test(result.url)) throw new Error('Forbidden legacy writer: ' + result.url);
  return result;
}
