/** One real React DOM 19.1.1 layout/producer gate using already prepared dependencies; never installs. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const names = ["react", "react-dom", "playwright", "esbuild", "dependencies", "browser", "output"];
const args = {};
const argv = process.argv.slice(2);
if (argv.length % 2)
  throw new Error("Expected explicit --name value pairs; no install or implicit version matrix");
for (let at = 0; at < argv.length; at += 2) {
  const name = argv[at].slice(2);
  if (
    !argv[at].startsWith("--") ||
    ![...names, "stage"].includes(name) ||
    Object.hasOwn(args, name)
  )
    throw new Error("Unknown or duplicate gate argument");
  if (name !== "stage" && !isAbsolute(argv[at + 1]))
    throw new Error(`--${name} requires an explicit absolute path`);
  args[name] = argv[at + 1];
}
if (args.stage !== undefined && args.stage !== "observation")
  throw new Error("Only the explicit new observation stage is selectable");
const stages = args.stage === "observation" ? ["observation"] : ["layout", "producer"];
for (const name of names)
  if (!args[name]) throw new Error(`Missing --${name}; see docs/react-19-1-1-compatibility.md`);
if (process.platform !== "linux")
  throw new Error("This owned-process gate currently requires Linux /proc");
for (const name of ["react", "react-dom"]) {
  const manifest = JSON.parse(readFileSync(join(args[name], "package.json"), "utf8"));
  assert.equal(manifest.name, name);
  assert.equal(
    manifest.version,
    "19.1.1",
    "Only the original exact real-renderer gate, not a version matrix",
  );
  args[name] = await realpath(args[name]);
}
const repository = fileURLToPath(new URL("../../../../../", import.meta.url));
await mkdir(args.output, { recursive: false });
const record = {
  version: 1,
  scope:
    args.stage === "observation"
      ? "single real React DOM19.1.1 inventory observation correctness gate"
      : "single actual React DOM 19.1.1 layout then producer correctness gate",
  startedAt: new Date().toISOString(),
  sourceRoot: repository,
  dependencies: args,
  phase: "dependencies",
  status: "pending",
  stages: [],
  errors: [],
  browser: null,
  ownedBrowser: null,
  server: null,
  cleanup: {},
  limits: [
    "No performance/physical-display verdict",
    "No other React versions, Vite HMR, Page/Runtime transport or user installation acceptance",
  ],
};
const save = () =>
  writeFileSync(join(args.output, "results.json"), JSON.stringify(record, null, 2));
let host, server, browser, owner, timer, cleanupTimer, hardTail;
let interrupted = false,
  acquiringBrowser = false;
function identity(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const fields = stat
      .slice(stat.lastIndexOf(")") + 2)
      .trim()
      .split(/\s+/);
    return {
      pid,
      state: fields[0],
      pgrp: Number(fields[2]),
      session: Number(fields[3]),
      startTicks: fields[19],
    };
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ESRCH") return null;
    throw error;
  }
}
function members() {
  if (!owner || owner.pgrp !== owner.pid || owner.session !== owner.pid) return [];
  return readdirSync("/proc")
    .filter((name) => /^\d+$/.test(name))
    .flatMap((name) => {
      const member = identity(Number(name));
      return member &&
        member.state !== "Z" &&
        member.pgrp === owner.pid &&
        member.session === owner.pid
        ? [member]
        : [];
    });
}
function killOwned() {
  if (!owner) return;
  const current = identity(owner.pid);
  if (current && current.startTicks !== owner.startTicks) {
    record.cleanup.identityMismatch = true;
    return;
  }
  if (owner.pgrp !== owner.pid || owner.session !== owner.pid) {
    // Acquisition failed before navigation; only the exact public child PID is ours.
    if (current)
      try {
        process.kill(owner.pid, "SIGKILL");
        record.cleanup.ownedPidSigkillSent = true;
      } catch (error) {
        if (error.code !== "ESRCH") record.cleanup.signalError = String(error);
      }
    return;
  }
  if (current && (current.pgrp !== owner.pid || current.session !== owner.pid)) {
    record.cleanup.identityMismatch = true;
    return;
  }
  if (!current) {
    record.cleanup.browserLeaderGone = true;
    const survivors = members();
    // A detached session/group remains ours after the leader exits; reject any
    // member older than that session rather than assuming a reused ID is ours.
    if (!survivors.length) return;
    if (survivors.some((member) => BigInt(member.startTicks) < BigInt(owner.startTicks))) {
      record.cleanup.identityMismatch = true;
      return;
    }
  }
  try {
    process.kill(-owner.pid, "SIGKILL");
    record.cleanup.ownedGroupSigkillSent = true;
  } catch (error) {
    if (error.code !== "ESRCH") record.cleanup.signalError = String(error);
  }
}
function forceTail() {
  if (hardTail) return;
  hardTail = setTimeout(() => {
    killOwned();
    record.cleanup.remainingBrowserMembers = members();
    record.cleanup.serverListening = host?.listening ?? false;
    record.cleanup.forcedNodeExit = true;
    record.phase = "forced-terminal";
    save();
    process.exit(1);
  }, 4000);
}
function stop(reason) {
  if (interrupted) return;
  clearTimeout(timer);
  clearTimeout(cleanupTimer);
  interrupted = true;
  record.status = "interrupted";
  record.errors.push(reason);
  save();
  killOwned();
  host?.closeAllConnections();
  host?.close();
  // launchServer owns its bounded 30s acquisition failure cleanup. Do not exit
  // while it may still be creating a process whose public handle is not available.
  if (!acquiringBrowser) forceTail();
}
function requireRunning() {
  if (interrupted) throw new Error("Gate was interrupted; cannot publish success");
}
process.once("SIGINT", () => stop("Owned gate received SIGINT"));
process.once("SIGTERM", () => stop("Owned gate received SIGTERM"));
save();
try {
  const loadedPlaywright = await import(pathToFileURL(args.playwright).href);
  const { chromium } = loadedPlaywright.chromium ? loadedPlaywright : loadedPlaywright.default;
  const loadedBuild = await import(pathToFileURL(args.esbuild).href);
  const { build } = loadedBuild.build ? loadedBuild : loadedBuild.default;
  requireRunning();
  record.phase = "bundle";
  save();
  const alias = Object.fromEntries(
    ["shared", "protocol", "runtime-core"].map((name) => [
      `@dancingai/${name}`,
      join(repository, "capabilities/inspection", name, "src/index.ts"),
    ]),
  );
  const bundles = {};
  for (const name of stages) {
    const source =
      name === "observation"
        ? "inventory-observation-fixture.js"
        : name === "layout"
          ? "layout-fixture.js"
          : "fixture.js";
    const result = await build({
      entryPoints: [fileURLToPath(new URL(source, import.meta.url))],
      bundle: true,
      write: false,
      format: "esm",
      platform: "browser",
      target: "es2022",
      outfile: `${name}.js`,
      define: { "process.env.NODE_ENV": '"development"' },
      alias: { ...alias, react: args.react, "react-dom": args["react-dom"] },
      nodePaths: [args.dependencies],
    });
    assert.equal(result.outputFiles.length, 1);
    bundles[`/${name}.js`] = result.outputFiles[0].text;
  }
  requireRunning();
  host = createServer((request, response) => {
    response.setHeader("cache-control", "no-store");
    if (Object.hasOwn(bundles, request.url)) {
      response.setHeader("content-type", "text/javascript");
      response.end(bundles[request.url]);
    } else if (request.url === "/") {
      response.setHeader("content-type", "text/html");
      response.end("<!doctype html><title>Real React compatibility gate</title><body>");
    } else {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise((done, reject) => {
    host.once("error", reject);
    host.listen(0, "127.0.0.1", done);
  });
  record.server = { host: "127.0.0.1", port: host.address().port };
  record.phase = "browser-acquisition";
  save();
  acquiringBrowser = true;
  try {
    server = await chromium.launchServer({
      executablePath: args.browser,
      headless: true,
      host: "127.0.0.1",
      timeout: 30000,
    });
  } finally {
    acquiringBrowser = false;
  }
  owner = server.process()?.pid ? identity(server.process().pid) : null;
  record.ownedBrowser = owner;
  save();
  if (!owner || owner.pgrp !== owner.pid || owner.session !== owner.pid)
    throw new Error("Public browser acquisition did not establish an owned Linux group");
  if (interrupted) {
    killOwned();
    throw new Error("Gate interrupted during browser acquisition");
  }
  // Node's timer is independent of a blocked renderer. Never await renderer cooperation to end ownership.
  timer = setTimeout(() => stop("Real-renderer correctness gate total deadline 60000ms"), 60000);
  browser = await chromium.connect(server.wsEndpoint());
  record.browser = browser.version();
  const required = {
    observation: [
      "one real root group observes both direct candidates",
      "real commit stops sampling and retains stale geometry interval",
      "removed original identity has an explicit observation gap",
      "same identity survives a real alternate commit",
      "release stops the real observation lease",
      "new observation reentry is bounded",
      "old current borrowing remains independent",
      "observation producer unmount clears the index",
      "observation producer disposal is terminal",
    ],
    layout: [
      "HostRoot current/backlink/container",
      "own data Fiber links and supported tags",
      "symmetric alternate pairs",
      "held Fiber resolves updated current alternate",
      "deleted Fiber absent from committed tree",
    ],
    producer: [
      "repeated components, portal and multiple roots",
      "selected instance borrows its exact DOM root",
      "commit revokes old DOM association before refresh",
      "Hook read resolves current alternate",
      "stale operation blocked before refresh",
      "identity survives alternate flip",
      "remount has new identity",
      "old instance unavailable",
      "definition replacement revokes old source association",
      "released lease cannot borrow DOM roots",
      "unmount clears index",
      "disposal is terminal",
    ],
  };
  for (const name of stages) {
    const entry =
      name === "observation"
        ? "runInventoryObservationFixture"
        : name === "layout"
          ? "runLayoutFixture"
          : "runCompatibilityFixture";
    requireRunning();
    record.phase = name;
    const stage = { name, status: "running", pageErrors: [] };
    record.stages.push(stage);
    save();
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      page.on("pageerror", (error) => {
        stage.pageErrors.push(String(error));
        save();
      });
      const response = await page.goto(`http://127.0.0.1:${record.server.port}/`, {
        waitUntil: "domcontentloaded",
        timeout: 4000,
      });
      assert.equal(response.status(), 200);
      stage.result = await page.evaluate(
        async ({ name, entry }) => (await import(`/${name}.js`))[entry](),
        { name, entry },
      );
      assert.equal(stage.result.version, "19.1.1");
      for (const label of required[name])
        assert(
          stage.result.checks.includes(label),
          `Required original fixture state missing: ${label}`,
        );
    } finally {
      await context.close();
    }
    requireRunning();
    assert.deepEqual(stage.pageErrors, []);
    stage.status = "passed";
    save();
  }
  requireRunning();
  record.status = "passed";
} catch (error) {
  record.errors.push(String(error));
  if (!interrupted) record.status = "failed";
  const active = record.stages.at(-1);
  if (active?.status === "running") active.status = "failed";
} finally {
  clearTimeout(timer);
  record.phase = "cleanup";
  save();
  if (interrupted) {
    killOwned();
    forceTail();
  } else cleanupTimer = setTimeout(() => stop("Gate finalization deadline 4000ms"), 4000);
  try {
    await browser?.close();
    await server?.close();
  } catch (error) {
    record.errors.push(`Public browser close: ${error}`);
    killOwned();
  }
  host?.closeAllConnections();
  if (host?.listening) await new Promise((done) => host.close(done));
  while (members().length) await new Promise((done) => setTimeout(done, 50));
  record.cleanup.remainingBrowserMembers = members();
  record.cleanup.serverListening = host?.listening ?? false;
  if (interrupted) record.status = "interrupted";
  else if (
    record.errors.length ||
    record.cleanup.identityMismatch ||
    record.cleanup.serverListening
  )
    record.status = "failed";
  clearTimeout(cleanupTimer);
  clearTimeout(hardTail);
  record.phase = "terminal";
  save();
}
if (
  record.status !== "passed" ||
  record.errors.length ||
  record.cleanup.remainingBrowserMembers.length ||
  record.cleanup.serverListening ||
  record.cleanup.identityMismatch
)
  process.exitCode = 1;
