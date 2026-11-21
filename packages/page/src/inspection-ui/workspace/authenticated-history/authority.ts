/** @aiPurpose Compare secret-free current transport authority independently of retained record identity. */
import type { DevtoolsAuthenticatedAuthority } from "@dancingai/api/inspection/transport";

/** Compare current secret-free snapshots; matching record IDs never establish authority. */
export function sameHistoryAuthority(
  left: DevtoolsAuthenticatedAuthority | null | undefined,
  right: DevtoolsAuthenticatedAuthority | null | undefined,
): boolean {
  if (!left || !right) return left === right;
  return (
    left.generation === right.generation &&
    left.authenticatedAt === right.authenticatedAt &&
    left.expiresAt === right.expiresAt &&
    left.binding.projectId === right.binding.projectId &&
    left.binding.profile === right.binding.profile &&
    left.binding.origin === right.binding.origin &&
    left.binding.targetSessionId === right.binding.targetSessionId &&
    left.methods.length === right.methods.length &&
    left.methods.every((method) => right.methods.includes(method))
  );
}
