import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp, mkdir, readFile, readdir, realpath, rename, rm, stat, symlink, writeFile, chmod} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {fileFeedbackAddress, fileFeedbackPath, fileFeedbackSiblingAddress, isFileFeedbackCandidate, openFileFeedbackStore, resolveFileFeedbackWorkspace} from "@dancingai/feedback/storage/files";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "feedback-current-files-"));
  t.after(() => rm(root, {recursive: true, force: true}));
  return root;
}
const annotation = (address, content = "A useful opinion.\n") => ({address, metadata: {schema: "feedback-annotation", target: {kind: "file", ref: "report.md"}, status: "open", extension: {custom: true}}, content});
const workspace = (root, extra = {}) => resolveFileFeedbackWorkspace({cwd: root, workspaceRoot: root, ...extra});
function value(result) {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;}

test("all three layouts use real single-file CRUD and external edits remain authoritative", async t => {
  const root = await fixture(t);
  await mkdir(join(root, "research/papers"), {recursive: true});
  await writeFile(join(root, ".icomment.yaml"), "schema: icomment-workspace\nrules:\n  - scope: ./research\n    placement: {base: scope-directory}\n");
  const near = await workspace(root, {configFile: false});
  const central = await workspace(root);
  const hidden = await workspace(root, {placement: {base: "target-directory", directory: ".", filename_prefix: ".icomment-", format: "yaml"}});
  const cases = [[near, "research/papers/.icomments/note.yaml"], [central, "research/.icomments/note.yaml"], [hidden, "research/papers/.icomment-note.yaml"]];
  for (const [selected, expected] of cases) {
    const address = fileFeedbackAddress(selected, {directory: "research/papers", name: "note"});
    assert.equal(address, expected);
    const store = openFileFeedbackStore(selected);
    assert.equal("close" in store, false);
    value(await store.create(annotation(address)));
    assert.deepEqual(value(await store.read(address)), annotation(address));
    const collision = await store.create(annotation(address, "overwritten"));
    assert.equal(collision.error.code, "already_exists"); assert.equal(collision.effect, "none");
    value(await store.update(address, {metadata: {set: {status: "addressed"}}}));
    assert.equal(value(await store.read(address)).metadata.status, "addressed");
    const disk = await readFile(join(root, address), "utf8");
    await writeFile(join(root, address), disk.replace("addressed", "resolved"));
    assert.equal(value(await store.read(address)).metadata.status, "resolved");
    const newAddress = address.replace("note", "renamed");
    await rename(join(root, address), join(root, newAddress));
    assert.equal((await store.read(address)).error.code, "not_found");
    assert.equal(value(await store.read(newAddress)).address, newAddress);
    value(await store.remove(newAddress));
    assert.equal((await store.read(newAddress)).error.code, "not_found");
    assert.equal((await store.remove(newAddress)).effect, "none");
  }
});

test("Markdown and YAML preserve identical logical content, unknown metadata and Unicode", async t => {
  const root = await fixture(t), selected = await workspace(root), store = openFileFeedbackStore(selected);
  for (const [index, content] of ["", "no final newline", "\n正文🙂\r\nsecond line\r\n", "---\nbody\n\n"].entries()) {
    for (const ext of ["md", "markdown", "yaml", "yml"]) {
      const document = {...annotation(`notes/${index}.${ext}`, content), metadata: {schema: "feedback-review", members: [], unknown: ["quoted", {n: 42}]}};
      value(await store.create(document));
      assert.deepEqual(value(await store.read(document.address)), document);
      value(await store.update(document.address, {metadata: {set: {description: "updated"}}}));
      assert.equal(value(await store.read(document.address)).content, content);
    }
  }
});

test("AST updates retain comments, unknown fields, mode and exact untouched Markdown body", async t => {
  const root = await fixture(t), store = openFileFeedbackStore(await workspace(root));
  const source = '\uFEFF---\r\n# Owner note\r\nschema: feedback-annotation\r\nstatus: "open" # state note\r\ntarget: {kind: file, ref: report.md}\r\nextension: {x: 1} # private note\r\n---\r\n\r\n# Body🙂\r\nlast';
  await writeFile(join(root, "note.md"), source);
  await chmod(join(root, "note.md"), 0o640);
  value(await store.update("note.md", {metadata: {set: {status: "addressed"}}}));
  const changed = await readFile(join(root, "note.md"), "utf8");
  assert(changed.startsWith("\uFEFF---\r\n"));
  assert(changed.includes('# Owner note\r\n'));
  assert(changed.includes('status: "addressed" # state note'));
  assert(changed.includes("# private note"));
  assert(changed.endsWith("\r\n\r\n# Body🙂\r\nlast"));
  assert.equal(value(await store.read("note.md")).metadata.extension.x, 1);
  assert.equal((await stat(join(root, "note.md"))).mode & 0o777, 0o640);
  value(await store.update("note.md", {content: "only replacement"}));
  assert.equal(await readFile(join(root, "note.md"), "utf8"), changed.slice(0, -"\r\n# Body🙂\r\nlast".length) + "only replacement");
  const beforeNoop = await readFile(join(root, "note.md"));
  value(await store.update("note.md", {metadata: {set: {status: "addressed"}}}));
  assert.deepEqual(await readFile(join(root, "note.md")), beforeNoop);
  assert(!(await readdir(root)).some(name => name.endsWith(".tmp")));
  await writeFile(join(root, "eof.md"), "---\nschema: feedback-review\nmembers: []\n---");
  value(await store.update("eof.md", {content: "new body"}));
  assert.equal(value(await store.read("eof.md")).content, "new body");
});

test("invalid files remain intact and healthy files remain readable", async t => {
  const root = await fixture(t), store = openFileFeedbackStore(await workspace(root));
  const malformed = {
    "duplicate.yaml": "schema: feedback-review\nschema: feedback-review\n",
    "tag.yaml": "schema: !custom feedback-review\n",
    "sequence.yaml": "- not-a-mapping\n",
    "number-key.yaml": "1: value\n",
    "unsafe.yaml": "n: 9007199254740993\n",
    "infinite.yaml": "n: .inf\n",
    "cycle.yaml": "x: &x {child: *x}\n",
    "content.yaml": "schema: feedback-review\ncontent: 42\n",
    "content.md": "---\nschema: feedback-review\ncontent: duplicate\n---\nbody",
    "unclosed.md": "---\nschema: feedback-review\nbody",
  };
  for (const [path, source] of Object.entries(malformed)) {
    await writeFile(join(root, path), source);
    const read = await store.read(path);
    assert.equal(read.ok, false, path); assert.equal(read.error.code, "invalid_document", JSON.stringify(read));
    const edit = await store.update(path, {content: "repair must not clobber"});
    assert.equal(edit.ok, false); assert.equal(edit.effect, "none");
    assert.equal(await readFile(join(root, path), "utf8"), source);
  }
  await writeFile(join(root, "binary.yaml"), Buffer.from([0xff, 0xfe, 0x00]));
  assert.equal((await store.read("binary.yaml")).error.code, "invalid_document");
  value(await store.create(annotation("healthy.md")));
  assert.equal(value(await store.read("healthy.md")).content, "A useful opinion.\n");
  value(await store.remove("duplicate.yaml"));
  await writeFile(join(root, "unknown.yaml"), "schema: another-schema\ncustom: yes\n");
  assert.equal(value(await store.read("unknown.yaml")).metadata.schema, "another-schema");
});

test("bounded alias reads and explicit alias/anchor update refusal do not lose data", async t => {
  const root = await fixture(t), store = openFileFeedbackStore(await workspace(root));
  const text = "schema: feedback-review\nmembers: []\nextension: &item {hello: world}\nsecond: *item\ncontent: original\n";
  await writeFile(join(root, "alias.yaml"), text);
  const parsed = value(await store.read("alias.yaml"));
  assert.deepEqual(parsed.metadata.extension, parsed.metadata.second);
  const result = await store.update("alias.yaml", {content: "changed"});
  assert.equal(result.error.diagnostics[0].code, "unsupported_yaml_edit");
  assert.equal(result.effect, "none");
  assert.equal(await readFile(join(root, "alias.yaml"), "utf8"), text);
});

test("paths reject escape, symlink parents/leaves and special files without modifying destinations", async t => {
  const root = await fixture(t), outside = await fixture(t), selected = await workspace(root), store = openFileFeedbackStore(selected);
  await writeFile(join(outside, "other.md"), "outside");
  await symlink(outside, join(root, "linked"));
  await symlink(join(outside, "other.md"), join(root, "leaf.md"));
  await mkdir(join(root, "directory.md"));
  for (const address of ["../other.md", "/tmp/other.md", "linked/other.md", "leaf.md", "directory.md", "https://example.com/file.md", "bad\\path.md"]) {
    assert.equal((await store.read(address)).ok, false, address);
    assert.equal((await store.create(annotation(address))).ok, false, address);
    assert.equal((await store.update(address, {content: "bad"})).ok, false, address);
    assert.equal((await store.remove(address)).ok, false, address);
  }
  if (process.platform !== "win32") {
    execFileSync("mkfifo", [join(root, "pipe.yaml")]);
    assert.equal((await store.read("pipe.yaml")).error.diagnostics[0].code, "wrong_kind");
  }
  assert.equal(await readFile(join(outside, "other.md"), "utf8"), "outside");
  assert.throws(() => fileFeedbackPath(selected, join(outside, "other.md")), /outside/);
  assert.equal(fileFeedbackPath(selected, root), ".");
  assert.equal(fileFeedbackPath(selected, join(root, "research/paper.md")), "research/paper.md");
});

test("configuration is one nearest file, explicit root bounds discovery, runtime wins after rules", async t => {
  const root = await fixture(t);
  await mkdir(join(root, "research/papers"), {recursive: true});
  await writeFile(join(root, ".icomment.yaml"), "schema: icomment-workspace\nplacement: {format: yaml}\nrules:\n  - scope: ./research\n    placement: {base: scope-directory}\n  - scope: ./research/papers\n    placement: {directory: reviews}\nscan: {include: [./research], exclude: [./research/ignored], ignore: none}\n");
  const nearest = await resolveFileFeedbackWorkspace({cwd: join(root, "research/papers")});
  assert.equal(nearest.root, await realpath(root));
  assert.equal(fileFeedbackAddress(nearest, {directory: "research/papers", name: "new"}), "research/papers/reviews/new.yaml");
  assert.equal(fileFeedbackAddress(nearest, {directory: "research/another", name: "new"}), "research/.icomments/new.yaml");
  assert.equal(fileFeedbackAddress(nearest, {directory: "research-old", name: "new"}), "research-old/.icomments/new.yaml");
  assert.deepEqual(nearest.scan, {include: ["research"], exclude: ["research/ignored"], ignore: "none"});
  const overridden = await workspace(root, {placement: {directory: ".", filename_prefix: ".review-", format: "markdown"}, scan: {include: ["."], exclude: []}});
  assert.equal(fileFeedbackAddress(overridden, {directory: "research/papers", name: "new"}), "research/papers/.review-new.md");
  assert.deepEqual(overridden.scan, {include: ["."], exclude: [], ignore: "standard"});
  const bounded = await resolveFileFeedbackWorkspace({cwd: root, workspaceRoot: join(root, "research")});
  assert.equal(bounded.configFile, undefined);
  assert.equal(bounded.root, await realpath(join(root, "research")));
  const disabled = await resolveFileFeedbackWorkspace({cwd: join(root, "research"), configFile: false});
  assert.equal(disabled.root, await realpath(join(root, "research")));
  await writeFile(join(root, ".icomment.yaml"), "schema: icomment-workspace\nplacement: {format: markdown}\n");
  assert.equal((await workspace(root)).placement.format, "markdown");
});

test("nested explicit config resolves its scopes and rejects invalid/duplicate config or hidden-file rules", async t => {
  const root = await fixture(t);
  await mkdir(join(root, "config"));
  const configFile = join(root, "config/workspace.yaml");
  await writeFile(configFile, "schema: icomment-workspace\nrules: [{scope: ../research, placement: {base: scope-directory}}]\nscan: {include: [../], exclude: []}\n");
  const selected = await workspace(root, {configFile});
  assert.equal(selected.rules[0].scope, "research"); assert.deepEqual(selected.scan.include, ["."]);
  for (const config of [
    "schema: icomment-workspace\nrules: [{scope: ./research}, {scope: research}]\n",
    "schema: icomment-workspace\nplacement: {directory: .}\n",
    "schema: icomment-workspace\nplacement: {directory: ../escape}\n",
    "schema: icomment-workspace\nplacement: {formt: markdown}\n",
    "schema: icomment-workspace\nscan: {include: [../../], exclude: []}\n",
    "schema: icomment-workspace\nschema: icomment-workspace\n",
  ]) {
    await writeFile(configFile, config);
    await assert.rejects(workspace(root, {configFile}));
  }
  await assert.rejects(workspace(root, {configFile: join(root, "missing.yaml")}));
});

test("sibling placement preserves actual parent/carrier and candidate naming is separate from schema reads", async t => {
  const root = await fixture(t), selected = await workspace(root), store = openFileFeedbackStore(selected);
  assert.equal(fileFeedbackSiblingAddress(selected, {sibling: "research/.icomments/a.markdown", name: "reply"}), "research/.icomments/reply.markdown");
  assert.equal(fileFeedbackSiblingAddress(selected, {sibling: "notes/.icomment-a.yml", name: "reply"}), "notes/.icomment-reply.yml");
  assert.equal(fileFeedbackSiblingAddress(selected, {sibling: "reviews/round.md", name: "reply", format: "yaml"}), "reviews/reply.yaml");
  assert.equal(isFileFeedbackCandidate(selected, "research/.icomments/broken.md"), true);
  assert.equal(isFileFeedbackCandidate(selected, "notes/.icomment-broken.yaml"), true);
  assert.equal(isFileFeedbackCandidate(selected, "reviews/round.md"), false);
  const review = {address: "reviews/round.md", metadata: {schema: "feedback-review", members: []}, content: "Current round"};
  value(await store.create(review));
  assert.deepEqual(value(await store.read(review.address)), review);
});

test("partial multi-file work keeps a saved reply when a separate status update fails", async t => {
  const root = await fixture(t), store = openFileFeedbackStore(await workspace(root));
  const reply = {address: ".icomments/reply.md", metadata: {schema: "feedback-response", reply_to: "../missing.md"}, content: "Work completed."};
  value(await store.create(reply));
  const second = await store.update("missing.md", {metadata: {set: {status: "addressed"}}});
  assert.equal(second.ok, false); assert.equal(second.effect, "none");
  assert.deepEqual(value(await store.read(reply.address)), reply);
  const forbidden = await store.update(reply.address, {metadata: {set: {content: "duplicate"}}});
  assert.equal(forbidden.error.code, "invalid_input");
  assert.deepEqual(value(await store.read(reply.address)), reply);
});
