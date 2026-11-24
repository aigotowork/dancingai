import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { referenceImageMetadata, type GetIssueReferenceImageResult, type GetIssueScreenshotResult } from "@dancingai/inspection-contracts/protocol";
import { InspectionAnnotationAggregate } from "@dancingai/inspection-contracts/values";
import { expect, it } from "vitest";
import {
  convertInspectionStorage,
  createFilesystemBlobStore,
  createLocalInspectionBinding,
  createLocalRepositories,
  createServerServiceFoundation,
  createSqliteRepositories,
  FileStorage,
  inspectInspectionStorage,
  migrateSqliteRepositories,
} from "../../../src/inspection/server/index.js";
import { retainedAnnotation } from "../../../src/inspection/server/storage/annotation.js";
import { SQLITE_MIGRATION } from "../../../src/inspection/server/storage/sqlite/migration.js";
import { issueBundle, OPERATOR_SECRET, setupFoundation } from "./service-fixtures.js";

const filename = "dancingai-storage.json";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const scope = { projectId: "original-project", sessionId: "original-session" };
const receiptRequest = { issueId: "issue-same", expectedRevision: 1, clientMutationId: "original-receipt", action: "resolve" as const, note: "Original decision" };
const sourceOptions = (kind: "file" | "sqlite", source: string) => ({ kind, source, closedCopy: true as const });
const digest = (bytes: Buffer) => "sha256:" + createHash("sha256").update(bytes).digest("hex");

function addScreenshot(issue: ReturnType<typeof issueBundle>["issue"]) {
  const screenshot = { status: "found", ...issue.scope, issueId: issue.id, referenceId: "original-screen",
    mimeType: "image/png", width: 1, height: 1, base64: PNG, capturedAt: 99 } satisfies GetIssueScreenshotResult;
  issue.evidence.screenshot = { status: "captured", capturedAt: 99, references: [{
    ...issue.scope, id: screenshot.referenceId, kind: "screenshot", capturedAt: 99,
  }], partial: false, truncated: false, limitations: [] };
  return screenshot;
}

function nativeState(issue: ReturnType<typeof issueBundle>["issue"]) {
  const material = { address: "native-material", content: "", metadata: {
    schema: "feedback-resource" as const, location: { uri: "data:text/plain;base64,bmF0aXZl" },
    name: "native.txt", mediaType: "text/plain", byteLength: 6,
  } };
  const replied = new InspectionAnnotationAggregate(retainedAnnotation(issue)).reply({
    id: "native-reply", content: "Original response", expectedRevision: 1, resources: [material],
  });
  if (replied.status !== "created") throw new Error("Expected original response");
  const handled = new InspectionAnnotationAggregate(replied.value).handle({
    action: "report", expectedRevision: 2, note: "Original handling", author: "Reviewer",
  }, 500);
  if (handled.status !== "updated") throw new Error("Expected original handling");
  handled.value.annotation.metadata.status = "external-triage";
  return handled.value;
}

it("converts a mixed retained file and preserves the exact reader, image bytes, native workflow and receipt", async () => {
  const root = await mkdtemp(join(tmpdir(), "inspection-offline-files-"));
  const source = join(root, "source"), destination = join(root, "destination"), path = join(source, filename);
  const storage = new FileStorage({ directory: source });
  try {
    const legacy = issueBundle(scope.projectId, scope.sessionId);
    const other = issueBundle(scope.projectId, "original-other-session");
    const native = nativeState(other.issue);
    const screenshot = addScreenshot(legacy.issue);
    const image = { id: "user-image", role: "user-reference" as const, name: "paper.png", mediaType: "image/png" as const,
      width: 1, height: 1, byteLength: Buffer.from(PNG, "base64").length, base64: PNG };
    legacy.issue.referenceImages = [referenceImageMetadata(image)];
    const reference = { status: "found", ...scope, issueId: legacy.issue.id, referenceId: image.id,
      expectedRevision: 1, image } satisfies GetIssueReferenceImageResult;

    await storage.open();
    await storage.issues.create(scope, legacy.issue, legacy.events, [screenshot], [reference]);
    const receipt = await storage.issues.resolve(scope, receiptRequest);
    if (receipt.status !== "updated") throw new Error("Expected original receipt");
    await storage.dispose();
    const saved = JSON.parse(await readFile(path, "utf8"));
    saved.version = 1;
    saved.state.issues = [receipt.issue, native];
    saved.state.timeline.push(...other.events);
    await writeFile(path, JSON.stringify(saved));

    async function readThroughBinding(directory: string) {
      const provider = new FileStorage({ directory });
      const binding = createLocalInspectionBinding({ projectId: scope.projectId, storage: provider });
      const reader = binding.inspection.createRetainedReader({ authorityId: "copy-fixture", projectId: scope.projectId });
      await binding.open();
      try {
        const selected = { retainedSessionId: scope.sessionId, issueId: legacy.issue.id, expectedRevision: 2 };
        const archive = await reader.read(selected);
        expect(archive).toMatchObject({ status: "found", snapshot: { identity: {
          ...scope, issueId: legacy.issue.id, revision: 2,
        }, trace: { issue: receipt.issue, events: [legacy.events[0]] } } });
        const screen = await reader.readScreenshot!({ ...selected, referenceId: screenshot.referenceId });
        expect(screen).toEqual(screenshot);
        const originalImage = await reader.readReferenceImage!({ ...selected, referenceId: image.id });
        expect(originalImage).toEqual({ ...reference, expectedRevision: 2 });
        const annotation = await reader.readAnnotation!({ ...selected, retainedSessionId: native.context.scope.sessionId, expectedRevision: 3 });
        expect(annotation).toMatchObject({ result: { status: "found", value: native } });
        expect(await reader.read({ ...selected, retainedSessionId: "unrelated" })).toMatchObject({ status: "not-found" });
        const timeline = await provider.timeline.recent(scope, { limit: 10 });
        expect(timeline).toMatchObject({ events: expect.arrayContaining([legacy.events[0]]) });
        return { archive, screen, originalImage, annotation, timeline };
      } finally {
        await binding.close();
      }
    }

    const before = await readThroughBinding(source);
    const sourceBytes = await readFile(path);
    const input = sourceOptions("file", source);
    const report = await inspectInspectionStorage(input);
    expect(report).toMatchObject({ format: "retained-file", sourceVersion: 1, canonicalVersion: 2, issues: 2,
      legacyIssues: 1, embeddedAttachments: 2, resolutionReceipts: 1, sourceDigest: digest(sourceBytes) });
    expect(await readdir(source)).toEqual([filename]);
    expect(await readdir(root)).toEqual(["source"]);
    expect(await convertInspectionStorage({ ...input, destination })).toEqual({ ...report, destination });
    expect(await readFile(path)).toEqual(sourceBytes);
    expect((await inspectInspectionStorage(sourceOptions("file", destination))).legacyIssues).toBe(0);
    expect(JSON.parse(await readFile(join(destination, filename), "utf8")).state.issues[1]).toEqual(native);
    expect(await readThroughBinding(destination)).toEqual(before);
    const converted = new FileStorage({ directory: destination });
    await converted.open();
    try {
      expect(await converted.issues.resolve(scope, receiptRequest)).toEqual(receipt);
    } finally {
      await converted.dispose();
    }
    await expect(convertInspectionStorage({ ...input, destination })).rejects.toThrow("already exists");
    await expect(convertInspectionStorage({ ...input, destination: join(source, "nested") })).rejects.toThrow("outside");
    await expect(stat(join(source, "nested"))).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await storage.dispose();
    await rm(root, { recursive: true, force: true });
  }
});

it("rejects the file provider's open lock, malformed snapshots and duplicate scoped identities without publishing", async () => {
  const root = await mkdtemp(join(tmpdir(), "inspection-offline-refusal-"));
  const source = join(root, "source"), destination = join(root, "destination"), path = join(source, filename);
  const storage = new FileStorage({ directory: source });
  try {
    const { issue } = issueBundle(scope.projectId, scope.sessionId);
    const validScreenshot = addScreenshot(issue);
    const input = sourceOptions("file", source);
    await storage.open();
    await expect(inspectInspectionStorage(input)).rejects.toThrow("lock or pending write");
    await storage.dispose();
    for (const raw of [
      '{"version":2,',
      JSON.stringify({ version: 1, state: { issues: [issue, issue], timeline: [] } }),
      JSON.stringify({ version: 2, state: { issues: [issue], timeline: [], screenshots: [
        { ...validScreenshot, projectId: "other-project" },
      ] } }),
    ]) {
      await writeFile(path, raw);
      await expect(convertInspectionStorage({ ...input, destination })).rejects.toMatchObject({ code: "STORAGE_CORRUPT" });
      expect(await readFile(path, "utf8")).toBe(raw);
      expect(await readdir(root)).toEqual(["source"]);
    }
  } finally {
    await storage.dispose();
    await rm(root, { recursive: true, force: true });
  }
});

it("converts an older foundation file snapshot and keeps the original service history and locator", async () => {
  const root = await mkdtemp(join(tmpdir(), "inspection-offline-foundation-"));
  const source = join(root, "source"), destination = join(root, "destination"), path = join(source, filename);
  try {
    const fixture = await setupFoundation(createLocalRepositories({ directory: source }));
    const sessionId = fixture.binding.id, projectId = fixture.project.id;
    const bundle = issueBundle(projectId, sessionId);
    const locator = { reviewSessionId: fixture.review.id, runtimeSessionId: sessionId, issueId: bundle.issue.id };
    try {
      await fixture.app.issues.retain(fixture.context, locator, bundle, "retain-original");
    } finally {
      await fixture.app.dispose();
    }
    const saved = JSON.parse(await readFile(path, "utf8"));
    saved.version = 4;
    delete saved.state.records.retention;
    saved.state.evidence.issues[0] = bundle.issue;
    await writeFile(path, JSON.stringify(saved));
    async function readWithOptions(directory: string, migrateVersion4: boolean) {
      const app = createServerServiceFoundation({ operatorSecret: OPERATOR_SECRET, clock: { now: () => 1_000_000 },
        repositories: createLocalRepositories({ directory, migrateVersion4 }) });
      await app.open();
      try {
        const context = await app.authenticate(fixture.credential.token);
        return { history: await app.issues.listHistory(context, fixture.review.id), trace: await app.issues.traceHistory(context, locator) };
      } finally {
        await app.dispose();
      }
    }
    const before = await readWithOptions(source, true);
    expect(before.trace).toMatchObject({ status: "found", trace: { issue: bundle.issue } });
    const bytes = await readFile(path);
    const report = await convertInspectionStorage({ ...sourceOptions("file", source), destination });
    expect(report).toMatchObject({ format: "foundation-file", sourceVersion: 4, canonicalVersion: 5, legacyIssues: 1 });
    expect(await readWithOptions(destination, false)).toEqual(before);
    expect(await readFile(path)).toEqual(bytes);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("converts mixed SQLite rows and preserves related tables, raw receipts, BLOBs, and external asset reads", async () => {
  const root = await mkdtemp(join(tmpdir(), "inspection-offline-db-"));
  const source = join(root, "source.sqlite"), destination = join(root, "destination.sqlite");
  const options = { blobStore: createFilesystemBlobStore({ directory: join(root, "blobs") }) };
  const clock = { now: () => 1_000_000 };
  try {
    await migrateSqliteRepositories({ filename: source });
    const fixture = await setupFoundation(createSqliteRepositories({ filename: source }), clock, options);
    const { project, binding, review } = fixture;
    const bundle = issueBundle(project.id, binding.id);
    const screen = addScreenshot(bundle.issue);
    const locator = { reviewSessionId: review.id, runtimeSessionId: binding.id, issueId: bundle.issue.id };
    const other = await fixture.app.reviews.bindRuntime(fixture.context, { reviewSessionId: review.id });
    const nativeBundle = issueBundle(project.id, other.id, "native-issue");
    const native = nativeState(nativeBundle.issue);
    const assetId = await (async () => {
      try {
        await fixture.app.issues.retain(fixture.context, locator, bundle, "retain-original");
        const asset = await fixture.app.assets.store(fixture.context, locator, screen);
        await fixture.app.live.resolve(fixture.context, binding.id, receiptRequest);
        const live = await fixture.app.live.trace(fixture.context, binding.id, { issueId: bundle.issue.id });
        if (live.status !== "found") throw new Error("Expected original Issue");
        bundle.issue = live.trace.issue;
        await fixture.app.issues.retain(fixture.context, { reviewSessionId: review.id, runtimeSessionId: other.id },
          { ...nativeBundle, issue: { ...nativeBundle.issue, revision: native.revision }, annotation: native }, "retain-native");
        return asset.id;
      } finally {
        await fixture.app.dispose();
      }
    })();

    const edit = new Database(source);
    try {
      edit.prepare("UPDATE foundation_issues SET data=? WHERE id=?").run(JSON.stringify(bundle.issue), bundle.issue.id);
      edit.exec("CREATE TABLE associated_bytes (id TEXT PRIMARY KEY, bytes BLOB NOT NULL);");
      edit.prepare("INSERT INTO associated_bytes VALUES (?,?)").run("synthetic-bytes", Buffer.from(PNG, "base64"));
      edit.prepare("UPDATE foundation_meta SET import_digest=?,import_mapping_digest=? WHERE id=1").run("a".repeat(64), "b".repeat(64));
    } finally {
      edit.close();
    }

    async function readFromService(filename: string) {
      const repositories = createSqliteRepositories({ filename });
      const app = createServerServiceFoundation({ repositories, operatorSecret: OPERATOR_SECRET, clock, operations: options });
      await app.open();
      try {
        const context = await app.authenticate(fixture.credential.token);
        const history = await app.issues.listHistory(context, review.id);
        const timeline = await app.issues.recentHistory(context, review.id);
        const trace = await app.issues.traceHistory(context, locator);
        expect(trace).toMatchObject({ status: "found", trace: { issue: bundle.issue } });
        const annotation = await app.live.readAnnotation(context, other.id, native.annotation.address);
        expect(annotation).toEqual(native);
        const asset = await app.assets.read(context, assetId);
        expect(Buffer.from(asset.bytes).toString("base64")).toBe(PNG);
        const receipt = await app.live.resolve(context, binding.id, receiptRequest);
        expect(receipt).toMatchObject({ status: "updated", issue: bundle.issue });
        return { history, timeline, trace, annotation, asset, receipt };
      } finally {
        await app.dispose();
      }
    }

    const input = sourceOptions("sqlite", source);
    const before = await readFromService(source);
    const bytes = await readFile(source);
    const files = (await readdir(root)).sort();
    const report = await inspectInspectionStorage(input);
    expect(report).toMatchObject({ format: "foundation-sqlite", sourceVersion: 4, canonicalVersion: 4, issues: 2,
      legacyIssues: 1, assetRecords: 1, resolutionReceipts: 1, sourceDigest: digest(bytes) });
    expect(await readdir(root)).toEqual(files);
    expect(await convertInspectionStorage({ ...input, destination })).toEqual({ ...report, destination });
    expect(await readFile(source)).toEqual(bytes);
    expect((await inspectInspectionStorage(sourceOptions("sqlite", destination))).legacyIssues).toBe(0);
    function unrelatedRows(filename: string) {
      const db = new Database(filename, { readonly: true });
      try {
        const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name <> 'foundation_issues' ORDER BY name").all() as { name: string }[];
        return {
          tables: Object.fromEntries(tables.map(({ name }) => [name, db.prepare(`SELECT * FROM ${name}`).all()])),
          canonicalRow: db.prepare("SELECT data FROM foundation_issues WHERE id='native-issue'").get(),
        };
      } finally {
        db.close();
      }
    }
    expect(unrelatedRows(destination)).toEqual(unrelatedRows(source));
    expect(await readFromService(destination)).toEqual(before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("admits a closed SQLite schema 2 copy, but rejects an active WAL, ownership mismatch and wrong destination", async () => {
  const root = await mkdtemp(join(tmpdir(), "inspection-offline-sqlite-refusal-"));
  const source = join(root, "source.sqlite"), destination = join(root, "destination.sqlite");
  const input = sourceOptions("sqlite", source);
  try {
    await expect(inspectInspectionStorage({ ...input, closedCopy: false as never })).rejects.toThrow("closed copy");
    const db = new Database(source);
    try {
      db.pragma("journal_mode = WAL");
      db.exec(SQLITE_MIGRATION);
      await expect(convertInspectionStorage({ ...input, destination })).rejects.toThrow("journal files present");
    } finally {
      db.close();
    }
    const before = await readFile(source);
    expect(await convertInspectionStorage({ ...input, destination })).toMatchObject({ sourceVersion: 2, canonicalVersion: 4 });
    expect(await readFile(source)).toEqual(before);
    const runtime = createSqliteRepositories({ filename: destination });
    await runtime.open();
    await runtime.dispose();
    await expect(convertInspectionStorage({ ...input, destination })).rejects.toThrow("already exists");
    await expect(convertInspectionStorage({ ...input, destination: source })).rejects.toThrow("already exists");
    const corrupted = new Database(source);
    try {
      corrupted.prepare("INSERT INTO foundation_projects VALUES (?,?,?)").run("column-project", "column-project",
        JSON.stringify({ id: "column-project", projectId: "payload-project", name: "Mismatch", status: "active", revision: 1, createdAt: 1, allowedOrigins: [] }));
    } finally {
      corrupted.close();
    }
    await expect(convertInspectionStorage({ ...input, destination: join(root, "refused.sqlite") })).rejects.toThrow("ownership mismatch");
    expect(await readdir(root)).toEqual(["destination.sqlite", "source.sqlite"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("keeps native handling and reply state when the existing project-mapped legacy importer reads a file", async () => {
  const root = await mkdtemp(join(tmpdir(), "inspection-legacy-import-"));
  const repositories = createLocalRepositories();
  const app = createServerServiceFoundation({ repositories, operatorSecret: OPERATOR_SECRET });
  try {
    await app.open();
    const bundle = issueBundle(scope.projectId, scope.sessionId);
    const native = nativeState(bundle.issue);
    const file = join(root, filename);
    const bytes = JSON.stringify({ version: 2, state: { issues: [native], timeline: bundle.events, resolutionMutations: [] } });
    await writeFile(file, bytes);
    const operator = app.authenticateOperator(OPERATOR_SECRET);
    const mapping = [{ projectId: scope.projectId, name: "Original project", allowedOrigins: [] }];
    expect(await app.importLegacyFile(operator, file, mapping)).toMatchObject({ existing: false, issues: 1 });
    expect(await app.importLegacyFile(operator, file, mapping)).toMatchObject({ existing: true, issues: 1 });
    const owner = await app.forProject(operator, scope.projectId);
    const { records } = await app.reviews.list(owner);
    expect(records).toHaveLength(1);
    expect(await app.issues.traceHistory(owner, { reviewSessionId: records[0]!.id, runtimeSessionId: scope.sessionId, issueId: bundle.issue.id }))
      .toMatchObject({ status: "found", trace: { issue: { id: bundle.issue.id, scope, revision: native.revision } } });
    const original = await repositories.read(scope.projectId, async tx => {
      const { issues } = await tx.evidence(scope.projectId);
      return issues.readAnnotation!(scope, bundle.issue.id);
    });
    expect(original).toEqual(native);
    expect(await readFile(file, "utf8")).toBe(bytes);
  } finally {
    await app.dispose();
    await rm(root, { recursive: true, force: true });
  }
});

it("reads and copies native reply histories that exceed the Issue transport byte budget", async () => {
  const root = await mkdtemp(join(tmpdir(), "inspection-offline-long-history-"));
  const source = join(root, "source"), destination = join(root, "destination");
  const storage = new FileStorage({ directory: destination });
  try {
    const { issue, events } = issueBundle(scope.projectId, scope.sessionId);
    let annotation = retainedAnnotation(issue);
    for (let index = 0; index < 17; index++) {
      const result = new InspectionAnnotationAggregate(annotation).reply({
        id: "original-reply-" + index, expectedRevision: annotation.revision, content: "x".repeat(64 * 1024),
      });
      if (result.status !== "created") throw new Error("Expected original reply");
      annotation = result.value;
    }
    await mkdir(source);
    await writeFile(join(source, filename), JSON.stringify({ version: 2, state: { issues: [annotation], timeline: events } }));
    expect((await convertInspectionStorage({ ...sourceOptions("file", source), destination })).legacyIssues).toBe(0);
    await storage.open();
    expect(await storage.issues.readAnnotation!(scope, issue.id)).toEqual(annotation);
  } finally {
    await storage.dispose();
    await rm(root, { recursive: true, force: true });
  }
});
