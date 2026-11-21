/** @aiPurpose Perform bounded-root ordinary file access without following symlink or special-file components. */
import {constants} from "node:fs";
import {lstat, mkdir, open, realpath} from "node:fs/promises";
import {join, posix} from "node:path";
import {FileFeedbackError} from "./contracts.js";
import {checkedAddress} from "./paths.js";

/** @aiPurpose Extract a normal filesystem error code. @aiUsage Unknown exceptions remain ordinary io_error at the public I/O boundary. */
export const fileErrorCode = (error: unknown): string | undefined => typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : undefined;

/** @aiPurpose Check the selected root and every parent before file access. @aiUsage Optional parent creation is sequential and never traverses an existing symlink. */
export async function checkedFile(root: string, address: string, createParents = false): Promise<string> {
  checkedAddress(address);
  const rootStat = await lstat(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || await realpath(root) !== root) throw new FileFeedbackError("outside_workspace", "Workspace root is no longer its selected regular directory.", root);
  let parent = root;
  const parts = posix.dirname(address) === "." ? [] : posix.dirname(address).split("/");
  for (const part of parts) {
    parent = join(parent, part);
    if (createParents) await mkdir(parent).catch(error => {if (fileErrorCode(error) !== "EEXIST") throw error;});
    const stat = await lstat(parent);
    if (stat.isSymbolicLink()) throw new FileFeedbackError("symlink", "A parent directory is a symbolic link.", address);
    if (!stat.isDirectory()) throw new FileFeedbackError("wrong_kind", "A parent path is not a directory.", address);
  }
  return join(root, ...address.split("/"));
}

/** @aiPurpose Refuse symlinks and nonregular files, including FIFOs. @aiUsage Missing is returned only when allowMissing is explicitly selected. */
export async function regularFile(path: string, allowMissing = false) {
  const stat = await lstat(path).catch(error => {if (allowMissing && fileErrorCode(error) === "ENOENT") return undefined; throw error;});
  if (stat?.isSymbolicLink()) throw new FileFeedbackError("symlink", "Symbolic links are not followed.", path);
  if (stat && !stat.isFile()) throw new FileFeedbackError("wrong_kind", "Expected a regular file.", path);
  return stat;
}

/** @aiPurpose Read current UTF-8 bytes and close the handle before returning. @aiUsage Caller checks parent containment; O_NOFOLLOW and O_NONBLOCK also protect the leaf open. */
export async function readCurrentText(path: string): Promise<string> {
  await regularFile(path);
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (!(await handle.stat()).isFile()) throw new FileFeedbackError("wrong_kind", "Expected a regular file.", path);
    const bytes = await handle.readFile();
    try {return new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes);}
    catch {throw new FileFeedbackError("invalid_encoding", "Expected valid UTF-8 text.", path);}
  } finally {await handle.close();}
}
