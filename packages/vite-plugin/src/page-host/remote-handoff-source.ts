import { normalizeInspectionBasePath } from "@dancingai/inspection-contracts/protocol";
/** @aiPurpose Compose saved Issue text and a credential-free unified Server locator. */

/** @aiPurpose Generate the existing Page formatter callback. @aiUsage Supply only trusted public origin/project/Review metadata; original Runtime identity comes from the saved Issue. */
export function createRemoteIssueHandoffSource(serverOrigin: string, projectId: string, reviewSessionId: string, basePath: string = "/"): string {
  const recordsBase = normalizeInspectionBasePath(basePath) + "records/inspection/";
  return `(issue) => {
    const serverOrigin = ${JSON.stringify(serverOrigin)};
    const projectId = ${JSON.stringify(projectId)};
    const reviewSessionId = ${JSON.stringify(reviewSessionId)};
    const identifiers = [projectId, reviewSessionId, issue?.scope?.sessionId, issue?.id];
    if (issue?.scope?.projectId !== projectId || identifiers.some(value => typeof value !== 'string' || !value || value === '.' || value === '..'))
      throw new Error('无法生成交接：反馈单原始范围与当前 Server 项目不匹配，或缺少原始标识。');
    const link = serverOrigin + ${JSON.stringify(recordsBase)} + identifiers.map(encodeURIComponent).join('/');
    const target = issue.component?.displayName ?? (issue.target.type === 'page' ? '整个页面' : issue.target.type === 'region' ? '页面区域' : '组件');
    const evidence = ['state', 'visual', 'screenshot', 'operation', 'browser', 'anomaly', 'diff', 'timeline']
      .map(lane => lane + ': ' + issue.evidence[lane].status + (issue.evidence[lane].partial ? ' (partial)' : '')).join(', ');
    return [
      'Inspection 反馈单 ' + issue.id + ' · 修订 ' + issue.revision,
      issue.annotation?.content ?? '此反馈单没有人工原文。',
      '对象：' + target,
      '类型：' + issue.type + (issue.annotation ? ' · ' + issue.annotation.severity : ''),
      '状态：' + issue.resolution.status,
      '保存于：' + new Date(issue.createdAt).toISOString(),
      '原始项目：' + projectId,
      'Review：' + reviewSessionId,
      '原始 Runtime：' + issue.scope.sessionId,
      '证据：' + evidence,
      '读取原始记录：' + link,
      '以上文字可独立使用；链接仅定位记录，读取需另行取得 Server 访问权限。',
      '此摘要不包含图片字节或尚未读取的详情；证据引用不保证 Server 已保存图片。复制不会通知 Agent 或改变记录。',
    ].join('\\n');
  }`;
}
