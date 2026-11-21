import {canonical, envelope, readRegular} from './journal-reading.js';
import type {ImportPlan, DeliveryJournal} from './journal-reading.js';
export {canonical, loadPlan, frozenBytes, jsonSnapshot} from './journal-reading.js';
export type {PlanItem, ImportPlan, DeliveryItem, DeliveryJournal} from './journal-reading.js';
/** @aiPurpose Persists and validates immutable CLI import plans and their recoverable delivery journals. */
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, rm, unlink } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { randomUUID } from "node:crypto";
import { hashBytes } from "../../src/node.js";
import { InputFailure } from "./native-input.js";

async function syncDirectory(directory: string): Promise<void> {
  const handle = await open(directory, constants.O_RDONLY);
  try { await handle.sync(); } finally { await handle.close(); }
}

async function writeSynced(path: string, contents: string | Uint8Array): Promise<void> {
  const handle = await open(path, "wx", 0o600);
  try { await handle.writeFile(contents); await handle.sync(); } finally { await handle.close(); }
}

/** @aiPurpose Persists frozen bytes and the complete plan before any dispatch. @aiUsage Directory creation is exclusive; failure cleans only this newly created unpublished directory. */
export async function persistPlan(directory: string, plan: ImportPlan, bytes: ReadonlyMap<string, Uint8Array>): Promise<string> {
  if (!isAbsolute(directory)) throw new InputFailure("explicit-plan-required", "plan directory must be absolute");
  await mkdir(directory, { mode: 0o700 });
  try {
    for (const [filename, content] of bytes) await writeSynced(join(directory, filename), content);
    const digest = hashBytes(new TextEncoder().encode(canonical(plan)));
    const state: DeliveryJournal = { version: "icomment.cli-delivery/1", planDigest: digest, approved: false, items: plan.items.map(() => ({ phase: "ready" })) };
    await writeSynced(join(directory, "delivery.json"), envelope(state));
    await writeSynced(join(directory, "plan.json"), envelope(plan));
    await syncDirectory(directory);
    await syncDirectory(dirname(directory));
    return digest;
  } catch (error) { await rm(directory, { recursive: true, force: true }); throw error; }
}

/** @aiPurpose Replaces only this plan's delivery state while its writer lock is held. @aiUsage Sync both file and directory before a confirmed status or subsequent dispatch. */
export async function persistDelivery(directory: string, state: DeliveryJournal): Promise<void> {
  const temporary = join(directory, `.delivery-${randomUUID()}.tmp`);
  try {
    await writeSynced(temporary, envelope(state));
    await rename(temporary, join(directory, "delivery.json"));
    await syncDirectory(directory);
  } finally { await rm(temporary, { force: true }); }
}

/** @aiPurpose Holds one local writer over all delivery transitions. @aiUsage A stale lock is a visible recovery block; it is never stolen or silently deleted by another process. */
export async function lockJournal(directory: string): Promise<() => Promise<void>> {
  if (!isAbsolute(directory) || !(await lstat(directory)).isDirectory()) throw new InputFailure("explicit-plan-required", "plan path must be an absolute real directory");
  const path = join(directory, "writer.lock"), token = randomUUID();
  let handle;
  try { handle = await open(path, "wx", 0o600); }
  catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "EEXIST") throw new InputFailure("journal-locked", "Another writer or interrupted owner holds writer.lock; verify that owner has stopped before explicit operator cleanup. Original plan and keys are retained.");
    throw error;
  }
  try {
    await handle.writeFile(JSON.stringify({ pid: process.pid, token }));
    await handle.sync();
  } catch (error) {
    await handle.close();
    await unlink(path);
    throw error;
  }
  await handle.close();
  return async () => {
    const stored = JSON.parse(new TextDecoder().decode(await readRegular(path, 4096)));
    if (stored.token !== token) throw new InputFailure("journal-locked", "journal lock ownership changed; refusing to remove another writer's lock");
    await unlink(path);
  };
}
