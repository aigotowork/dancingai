/** @aiPurpose Probe host-selected standalone Node without loading the historical desktop composition. */
import { execFile } from "node:child_process";
import { access, realpath, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { isJsonObject } from "@dancingai/feedback/history-model";
/** @aiPurpose Prevents inherited Node flags from loading scripts in a trusted desktop child. @aiUsage Use this environment for both probe and fork, with explicit execArgv and no shell or PATH lookup. */
export function desktopProcessEnvironment(): NodeJS.ProcessEnv {
  const environment = { ...process.env };
  delete environment.NODE_OPTIONS; delete environment.NODE_PATH; delete environment.ELECTRON_RUN_AS_NODE;
  return environment;
}

/** @aiPurpose Confirms the explicit executable is supported standalone Node before storage access. @aiUsage Bound the probe by the acquisition deadline and abort signal; unsupported or missing executables never fall back to another runtime. */
export async function probeDesktopRuntime(executable: string, timeoutMs: number, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted();
  const path = await realpath(executable);
  if (!(await stat(path)).isFile()) throw new TypeError("runtimeExecutable must identify a regular executable file");
  await access(path, constants.X_OK);
  signal?.throwIfAborted();
  const output = await new Promise<string>((resolveOutput, reject) => {
    execFile(path, ["--eval", "process.stdout.write(JSON.stringify({node:process.versions.node,electron:!!process.versions.electron}))"],
      { env: desktopProcessEnvironment(), timeout: timer(timeoutMs, "runtime probe timeout"), killSignal: "SIGKILL", maxBuffer: 4096, encoding: "utf8", signal },
      (error, stdout) => error ? reject(error) : resolveOutput(stdout));
  });
  const version: unknown = JSON.parse(output);
  if (!isJsonObject(version) || version.electron !== false || typeof version.node !== "string" || !/^24\.(?:2[1-9]|[3-9]\d|\d{3,})\.\d+$/.test(version.node)) {
    throw new TypeError("Desktop sessions require standalone Node >=24.21.0 <25");
  }
  signal?.throwIfAborted();
  return path;
}

function timer(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > 2_147_483_647) throw new TypeError(`${name} must be a finite positive timer`);
  return value;
}
