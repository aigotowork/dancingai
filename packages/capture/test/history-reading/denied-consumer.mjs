/** Separate consumer process: imports fail before evaluation if an old writer enters the closure. */
import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, next) {
    const r = next(specifier, context);
    if (
      /\/(?:delivery\/(?:node|coordinator)\.js|vscode\/src\/delivery\.js|cli\/src\/(?:journal|import-control|runner)\.js)|\/(?:feedback\/application|@harness\/feedback)\/dist\/(?:application|journal|node|index\.js)/.test(
        r.url,
      )
    )
      throw Error("Writable dependency denied: " + r.url);
    return r;
  },
});
const [{ openCaptureHistory }, { openVscodeCaptureHistory }, { openCliImportHistory }, { verifyCaptureReceipt }] =
  await Promise.all([
    import("../../dist/delivery/history-reading/node.js"),
    import("../../dist/vscode/src/history-reading/index.js"),
    import("../../dist/cli/src/history-reading/index.js"),
    import("@dancingai/feedback/intent-history"),
  ]);
const input = JSON.parse(process.argv[2]),
  verifier = (request, receipt, target = input.target) =>
    verifyCaptureReceipt({ projectId: target.projectId, actor: target.actor }, request, receipt);
const selected =
  input.kind === "capture"
    ? openCaptureHistory
    : input.kind === "vscode"
      ? openVscodeCaptureHistory
      : openCliImportHistory;
const result = await selected({ ...input, verifyReceipt: verifier });
if (result.status !== "available") throw Error(JSON.stringify(result));
const observed = result.value.list ? result.value.list() : result.value.inspect();
await result.value.close();
console.log(JSON.stringify({ kind: input.kind, read: observed.status, writers: "import-denied" }));
