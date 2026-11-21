/** @aiPurpose Declare the browser-safe connection projection supplied by a project development host. */
import { inspectionWebSocketBasePath, type RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { ComponentIdentityStatus } from "../identity/identity-lifecycle.js";

/** @aiPurpose Select one registered local project without granting filesystem authority.
 * @aiUsage Return this projection from a trusted Node registration adapter; never include local paths. */
export interface LocalProjectIdentity {
  readonly projectId: string;
  readonly appName: string;
}

/** @aiPurpose Add the acknowledged socket endpoint to the stable development-project identity.
 * @aiUsage Reacquire this projection after Server restart; session identity remains Server-issued. */
export interface LocalProjectConnection extends LocalProjectIdentity {
  readonly runtimeUrl: string;
  /** Explicit project/instance Client admission supplied by the Node host; never derived from Runtime URL. */
  readonly inspectionClientUrl?: string;
}

/** @aiPurpose Identify recoverable local development failures without exposing Node paths or raw errors.
 * @aiUsage A removed project requires explicit Node restore; polling only observes that decision. */
export type LocalProjectFailureCode =
  | "removed"
  | "conflict"
  | "unavailable"
  | "project-unavailable"
  | "forbidden"
  | "invalid-request"
  | "invalid-response"
  | "identity-changed"
  | "connection-failed"
  | "timeout";

/** @aiPurpose Provide a safe cause and an actionable recovery instruction.
 * @aiUsage Present both fields while offline and while retrying the same failed connection. */
export interface LocalProjectDiagnostic {
  readonly code: LocalProjectFailureCode;
  readonly message: string;
  readonly nextStep: string;
}

const diagnostics: Record<LocalProjectFailureCode, readonly [string, string]> = {
  removed: ["项目已移除", "请在 Node 接入端显式恢复此项目；自动重连不会恢复已移除项目。"],
  conflict: ["项目配置冲突", "请检查原项目描述、项目身份和数据目录绑定，修正后将自动重连。"],
  unavailable: ["本地 Server 暂不可用", "请启动或检查所选本地 Server；恢复后将自动重连。"],
  "project-unavailable": [
    "原项目数据不可用",
    "请恢复原数据目录及其访问权限；不会自动初始化替代数据。",
  ],
  forbidden: ["项目接入被拒绝", "请检查所选本地 Server 地址与开发页面的访问配置。"],
  "invalid-request": ["项目接入配置无效", "请检查 Node 端项目描述与接入配置，修正后重试。"],
  "invalid-response": ["项目登记响应无效", "请检查 Server 与开发接入插件版本及响应格式。"],
  "identity-changed": ["项目身份已变化", "请核对项目配置，再刷新页面以选择新的项目身份。"],
  "connection-failed": [
    "Runtime 连接未建立",
    "请检查 Runtime 地址和页面来源许可；恢复后将自动重连。",
  ],
  timeout: ["项目连接超时", "请检查本地 Server 与 Runtime 是否可达；将自动重试。"],
};

/** @aiPurpose Carry a finite failure code across a host callback without copying private error text.
 * @aiUsage Throw from localProject.connect; unknown wire codes become invalid-response. */
export class LocalProjectConnectionError extends Error {
  readonly code: LocalProjectFailureCode;
  constructor(code: unknown) {
    const selected =
      typeof code === "string" && Object.hasOwn(diagnostics, code)
        ? (code as LocalProjectFailureCode)
        : "invalid-response";
    super(diagnostics[selected][0]);
    this.name = "LocalProjectConnectionError";
    this.code = selected;
  }
}

/** @aiPurpose Normalize a host failure into a bounded browser-safe diagnostic.
 * @aiUsage Unknown transport errors use the selected stage fallback; raw messages are never projected. */
export function localProjectDiagnostic(
  error: unknown,
  fallback: LocalProjectFailureCode = "unavailable",
): LocalProjectDiagnostic {
  const value =
    typeof error === "object" && error !== null ? Reflect.get(error, "code") : undefined;
  const code =
    typeof value === "string" && Object.hasOwn(diagnostics, value)
      ? (value as LocalProjectFailureCode)
      : fallback;
  const [message, nextStep] = diagnostics[code];
  return Object.freeze({ code, message, nextStep });
}

/** @aiPurpose Distinguish actual Runtime registration from component readiness.
 * @aiUsage Only connected carries a Server-acknowledged session; offline retains no live scope. */
export type LocalProjectStatus =
  | {
      readonly state: "connecting" | "offline" | "disposed";
      readonly message?: string;
      readonly diagnostic?: LocalProjectDiagnostic;
    }
  | {
      readonly state: "connected";
      readonly project: LocalProjectConnection;
      readonly session: RuntimeSession;
      readonly components: ComponentIdentityStatus;
    };

/** @aiPurpose Acquire fresh endpoints after Server restart while preserving original project identity.
 * @aiUsage connect must honor AbortSignal; failures are retried with bounded backoff until disposal. */
export interface LocalProjectConnectionOptions extends LocalProjectIdentity {
  connect(signal: AbortSignal): Promise<LocalProjectConnection>;
  onStatus?(status: LocalProjectStatus): void;
}

/** @aiPurpose Validate the minimal development-host projection before opening a socket.
 * @aiUsage Invalid or changed project identity must remain offline rather than selecting another project. */
export function validateLocalProjectConnection(value: unknown): LocalProjectConnection {
  if (typeof value !== "object" || value === null)
    throw new TypeError("Project registration is unavailable");
  const projectId = Reflect.get(value, "projectId");
  const appName = Reflect.get(value, "appName");
  const runtimeUrl = Reflect.get(value, "runtimeUrl");
  for (const [name, text] of [
    ["projectId", projectId],
    ["appName", appName],
  ] as const) {
    if (
      typeof text !== "string" ||
      text.length === 0 ||
      text.length > 256 ||
      text.trim() !== text ||
      text.includes("\0")
    )
      throw new TypeError(`Invalid local project ${name}`);
  }
  if (typeof runtimeUrl !== "string") throw new TypeError("Invalid local project runtimeUrl");
  const url = new URL(runtimeUrl);
  if (!["ws:", "wss:"].includes(url.protocol) || url.username || url.password || url.hash)
    throw new TypeError("Invalid local project runtimeUrl");
  inspectionWebSocketBasePath(runtimeUrl, "runtime");
  const inspectionClientUrl = Reflect.get(value, "inspectionClientUrl");
  if (inspectionClientUrl !== undefined) {
    if (typeof inspectionClientUrl !== "string") throw new TypeError("Invalid local project inspectionClientUrl");
    const client = new URL(inspectionClientUrl);
    if (!["ws:", "wss:"].includes(client.protocol) || client.username || client.password || client.hash)
      throw new TypeError("Invalid local project inspectionClientUrl");
    inspectionWebSocketBasePath(inspectionClientUrl, "client");
  }
  return Object.freeze({ projectId, appName, runtimeUrl: url.href,
    ...(inspectionClientUrl === undefined ? {} : {inspectionClientUrl}) });
}
