/** @aiPurpose Present retained read states in host-selected language without changing recovery meaning. */
import {useInspectionText} from "../language.js";
import type { DevtoolsResource } from "../../model.js";

/**
 * @aiPurpose Distinguish local retrieval state from canonical retained-recovery outcomes.
 * @aiUsage Render beside the matching explicit retry control; never translate absence to success.
 */
export function HistoryResource<R extends { status: string }>({
  resource,
  label,
}: {
  readonly resource: DevtoolsResource<R>;
  readonly label: string;
}) {
  const text = useInspectionText();
  const chinese = text('History') !== 'History';
  const name = ({'retained scopes': '页面历史', 'retained Issues': '评论列表', 'retained trace': '原记录'})[label] ?? label;
  if (chinese) {
    let message = '';
    if (resource.status === 'loading') message = `正在读取${name}…`;
    else if (resource.status === 'idle') message = `尚未读取${name}`;
    else if (resource.status === 'disconnected') message = '当前连接不可用，请重新核对原项目。';
    else if (resource.status === 'error') message = `${name}读取失败：${resource.failure.message}`;
    else if (resource.data.status === 'found') return null;
    else if (resource.data.status === 'empty') message = `此范围没有${name}`;
    else if (resource.data.status === 'not-found') message = '原记录已不可读取，请返回列表刷新并核对原范围。';
    else if (resource.data.status === 'unavailable') message = '历史读取当前不可用。' + ('message' in resource.data ? String(resource.data.message) : '');
    else message = `${name}：${resource.data.status}`;
    return <output aria-live="polite">{message}</output>;
  }
  let message: string;
  if (resource.status === "loading") message = `Loading ${label}…`;
  else if (resource.status === "idle") message = `${label} not requested.`;
  else if (resource.status === "disconnected")
    message = "Connect to access retained Issues in this configuration.";
  else if (resource.status === "error")
    message = `${label} recovery failed: ${resource.failure.message}`;
  else {
    const result = resource.data;
    if (result.status === "unavailable") {
      message =
        "code" in result && result.code === "persistent-storage-disabled"
          ? "Retained storage is not configured."
          : "Retained recovery unavailable.";
      if ("message" in result && typeof result.message === "string")
        message += ` ${result.message}`;
    } else if (result.status === "not-found")
      message =
        "reason" in result && result.reason === "issue-not-found"
          ? "Retained Issue not found. Return to retained Issues or retry."
          : "Retained scope not found. Return to scopes and refresh.";
    else if (result.status === "empty") message = `No ${label} returned.`;
    else message = `${label}: ${result.status}.`;
  }
  return <output aria-live="polite">{message}</output>;
}
