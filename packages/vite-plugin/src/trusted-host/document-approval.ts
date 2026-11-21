/** @aiPurpose Keep explicit local operator approval separate from browser Document selectors. */
import { createServer, createConnection, type Server } from "node:net";
import { chmod, lstat, mkdir } from "node:fs/promises";
import { dirname, isAbsolute } from "node:path";
import type { SaasBinding } from "@dancingai/inspection-contracts/protocol";

type Role = "runtime" | "client";
export interface PendingDevelopmentDocument {
  readonly documentId: string;
  readonly binding: SaasBinding;
  readonly expiresAt: number;
  readonly approved: boolean;
}
interface Entry extends PendingDevelopmentDocument {
  approved: boolean;
  expiresAt: number;
  readonly waiters: Set<(approved: boolean) => void>;
}

/** @aiPurpose Own bounded per-role approvals. @aiUsage Only trusted Node/OS controls call approve; browser requests create pending candidates. */
export function createDocumentApproval(options: { lifetimeMs: number; onPending?: (pending: PendingDevelopmentDocument) => void }) {
  const entries = new Map<string, Entry>();
  const expiresAt = Date.now() + options.lifetimeMs;
  let disposed = false;
  const key = (role: Role, id: string) => `${role}:${id}`;
  const clean = () => {
    for (const [id, entry] of entries) if (entry.expiresAt <= Date.now() || disposed) {
      for (const finish of entry.waiters) finish(false);
      entries.delete(id);
    }
  };
  const list = () => { clean(); return [...entries.values()].map(({waiters, ...entry}) => entry); };
  return {
    list,
    approve(role: Role, documentId: string) {
      clean();
      const entry = entries.get(key(role, documentId));
      if (disposed || !entry || Date.now() >= expiresAt || (!entry.approved && !entry.waiters.size)) return false;
      entry.approved = true;
      entry.expiresAt = expiresAt;
      for (const finish of [...entry.waiters]) finish(true);
      return true;
    },
    async authorizeDocument({documentId, binding, signal}: {documentId: string; binding: SaasBinding; signal: AbortSignal}) {
      clean();
      if (disposed || signal.aborted || Date.now() >= expiresAt) return false;
      const id = key(binding.role, documentId);
      let entry = entries.get(id);
      if (!entry) {
        if (entries.size >= 64) return false;
        entry = {documentId, binding: Object.freeze({...binding}), expiresAt: Math.min(expiresAt, Date.now() + 15_000), approved: false, waiters: new Set()};
        entries.set(id, entry);
      }
      if (JSON.stringify(entry.binding) !== JSON.stringify(binding)) return false;
      if (entry.approved) return true;
      const pending = entry;
      return new Promise<boolean>(resolve => {
        const finish = (approved: boolean) => {
          clearTimeout(timer);
          signal.removeEventListener("abort", abort);
          pending.waiters.delete(finish);
          resolve(approved && !disposed && Date.now() < expiresAt && !signal.aborted);
        };
        const abort = () => finish(false);
        const timer = setTimeout(abort, Math.max(0, pending.expiresAt - Date.now()));
        pending.waiters.add(finish);
        signal.addEventListener("abort", abort, {once: true});
        if (signal.aborted) abort();
        else options.onPending?.({documentId, binding: pending.binding, expiresAt: pending.expiresAt, approved: false});
      });
    },
    dispose() { disposed = true; clean(); },
  };
}

/** @aiPurpose Expose approval only to the local OS owner. @aiUsage Supply an absolute socket in a private directory outside the served project. */
export async function listenForDocumentApproval(socketPath: string, authority: ReturnType<typeof createDocumentApproval>): Promise<Server> {
  if (!isAbsolute(socketPath)) throw new TypeError("Approval socket must be absolute");
  const parent = dirname(socketPath);
  await mkdir(parent, {recursive: true, mode: 0o700});
  const directory = await lstat(parent);
  if (!directory.isDirectory() || (directory.mode & 0o077) || (process.getuid && directory.uid !== process.getuid()))
    throw new Error("Approval directory must be private and owned by the current user");
  const server = createServer(socket => {
    socket.setTimeout(2000, () => socket.destroy());
    socket.on("error", () => socket.destroy());
    let input = "";
    socket.on("data", chunk => {
      input += chunk.toString("utf8");
      if (input.length > 512) { socket.destroy(); return; }
      if (!input.includes("\n")) return;
      socket.removeAllListeners("data");
      try {
        const request = JSON.parse(input);
        if (request.action === "list") socket.end(JSON.stringify({documents: authority.list()}) + "\n");
        else if (request.action === "approve" && ["runtime", "client"].includes(request.role) && typeof request.documentId === "string")
          socket.end(JSON.stringify({approved: authority.approve(request.role, request.documentId)}) + "\n");
        else if (request.action === "revoke") { authority.dispose(); socket.end('{"revoked":true}\n'); }
        else socket.end('{"error":"Invalid approval command"}\n');
      } catch { socket.end('{"error":"Invalid approval command"}\n'); }
    });
  });
  server.maxConnections = 8;
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(socketPath, () => {server.removeListener("error", reject); resolve();}); });
  await chmod(socketPath, 0o600);
  return server;
}

/** @aiPurpose Send a finite local approval command. @aiUsage Compare exact pending Document/role/binding before approving; never auto-approve list results. */
export function requestRemoteDevelopmentApproval(options: {socketPath: string; action: "list" | "approve" | "revoke"; role?: Role; documentId?: string}): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(options.socketPath);
    let body = "";
    const fail = () => {socket.destroy(); reject(new Error("Local development approval unavailable"));};
    socket.setTimeout(3000, fail);
    socket.on("error", fail);
    socket.on("connect", () => socket.write(JSON.stringify({action: options.action, role: options.role, documentId: options.documentId}) + "\n"));
    socket.on("data", chunk => {body += chunk.toString("utf8"); if (body.length > 65536) fail();});
    socket.on("end", () => { socket.destroy(); try {resolve(JSON.parse(body));} catch {fail();} });
  });
}

/** @aiPurpose Approve one independently inspected pending Document. @aiUsage A runtime approval never approves its page Client. */
export function approveRemoteDevelopmentDocument(options: {socketPath: string; role: Role; documentId: string}): Promise<unknown> {
  return requestRemoteDevelopmentApproval({...options, action: "approve"});
}
