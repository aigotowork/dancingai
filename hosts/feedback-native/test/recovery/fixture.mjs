import assert from "node:assert/strict";
import { mkdtemp, realpath, mkdir, writeFile, rm, cp, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createStdioChannel } from "../../dist/native/framing.js";
import { configuration } from "../../../browser/profiles/native/configuration.js";
export { configuration };
export const ok = (r) => {
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.value;
};
export async function hashes(root) {
  root = root.replace(/\/+$/, "");
  const out = {};
  for (const e of await readdir(root, { recursive: true, withFileTypes: true }))
    if (e.isFile()) {
      const p = join(e.parentPath, e.name);
      out[p.slice(root.length)] = createHash("sha256")
        .update(await readFile(p))
        .digest("hex");
    }
  return out;
}
const event = () => {
  const listeners = new Set();
  return {
    addListener: (l) => listeners.add(l),
    removeListener: (l) => listeners.delete(l),
    emit: (v) => {
      for (const l of listeners) l(v);
    },
  };
};
export async function fixture(
  backend = "sqlite",
  main = fileURLToPath(new URL("../../dist/recovery/main.js", import.meta.url)),
) {
  const sourceDirectory = fileURLToPath(new URL("./fixtures/" + backend + "/", import.meta.url));
  const expected = JSON.parse(await readFile(join(sourceDirectory, "sha256.json"), "utf8")),
    sourceHashes = await hashes(sourceDirectory);
  for (const [file, digest] of Object.entries(expected)) assert.equal(sourceHashes[file], digest, file);
  const { target, reference } = JSON.parse(await readFile(join(sourceDirectory, "facts.json"), "utf8"));
  const root = await realpath(await mkdtemp(join(tmpdir(), "kulo-native-readonly-copy-")));
  await cp(join(sourceDirectory, "intents"), join(root, "intent-copy"), { recursive: true });
  await cp(join(sourceDirectory, "provider"), join(root, "provider-copy"), { recursive: true });
  const planPath = join(root, "intent-copy", reference + ".review.json");
  const profile = { id: "original", label: "原 Native 操作（只读副本）", target },
    config = {
      schemaVersion: "harness.native-recovery/2",
      runtimeExecutable: process.execPath,
      extensionId: configuration.extensionId,
      limits: configuration.limits,
      transport: configuration.transport,
      profiles: [
        {
          ...profile,
          intentLimits: { maxEntries: 64, maxFileBytes: 1048576, maxTotalBytes: 4194304 },
          copies: {
            intents: { review: join(root, "intent-copy") },
            history: {
              sourceId: "closed-original",
              dataDirectory: join(root, "provider-copy"),
              limits: { metadataBytes: 16777216, records: 1000, commits: 1000, evidenceBytes: 8388608 },
            },
          },
        },
      ],
    };
  const configPath = join(root, "recovery.json");
  await writeFile(configPath, JSON.stringify(config));
  const probePath=join(root,'deny-writers.mjs');await cp(fileURLToPath(new URL('./deny-writers.mjs',import.meta.url)),probePath);
  const children = [];
  function start() {
    const nodeArgs=['--import',probePath,main,'--config',configPath,`chrome-extension://${configuration.extensionId}/`];
    const denied=process.env.NATIVE_REPO_DENY;
    const child=spawn(denied?'/usr/bin/sandbox-exec':process.execPath,denied?['-p',`(version 1)(allow default)(deny file-read* file-write* (subpath ${JSON.stringify(denied)}))`,process.execPath,...nodeArgs]:nodeArgs,{cwd:root,stdio:['pipe','pipe','pipe']});
    let stderr = "",
      closed = false;
    child.stderr.on("data", (b) => (stderr += b));
    const channel = createStdioChannel(
        child.stdout,
        child.stdin,
        configuration.transport.maxPacketBytes,
        configuration.transport.partialTimeoutMs,
      ),
      onMessage = event(),
      onDisconnect = event(),
      port = {
        onMessage,
        onDisconnect,
        postMessage: (p) => {
          void channel.send(p).catch(() => port.disconnect());
        },
        disconnect() {
          if (closed) return;
          closed = true;
          channel.close();
          child.stdin.end();
          onDisconnect.emit();
        },
      };
    channel.onMessage((p) => onMessage.emit(p));
    channel.onClose(() => port.disconnect());
    const exited = new Promise((resolve) =>
      child.once("exit", (code, signal) => {
        port.disconnect();
        resolve({ pid: child.pid, code, signal, stderr });
      }),
    );
    const owned = { child, port, exited };
    children.push(owned);
    return owned;
  }
  return {
    root,
    target,
    profile,
    reference,
    config,
    configPath,
    planPath,
    children,
    start,
    runtime: () => ({ id: configuration.extensionId, connectNative: () => start().port }),
    async close() {
      for (const c of children) {
        c.port.disconnect();
        let timer;
        try {
          await Promise.race([
            c.exited,
            new Promise(
              (_, reject) =>
                (timer = setTimeout(() => {
                  c.child.kill("SIGKILL");
                  reject(Error("Native cleanup deadline"));
                }, 5000)),
            ),
          ]);
        } finally {
          clearTimeout(timer);
        }
      }
      await rm(root, { recursive: true, force: true });
    },
  };
}
