/** @aiPurpose Check project discovery in the actual page's origin and CSP without changing its active connection. */
import {addressedProject, parseServiceEndpoint, ServiceConnectionError} from '@dancingai/api/service';
import {discoverFeedbackService} from '@dancingai/api/feedback';

export async function checkProject(endpoint: string, headers: Headers, origin: string, signal: AbortSignal, credentials: RequestCredentials = 'omit') {
  endpoint = parseServiceEndpoint(endpoint).url;
  const project = addressedProject(endpoint);
  if (!project) throw Error('请选择完整的项目地址。');
  try {
    const found = await discoverFeedbackService({endpoint, headers, credentials, signal});
    return found.project?.capabilities.create && found.project.capabilities.read
      ? `入口已加载；已连接 ${found.server.name} / ${project}，有提交权限。尚未发送测试反馈。`
      : `已连接 ${project}，请使用有完整权限的项目令牌。`;
  } catch (error) {
    if (error instanceof ServiceConnectionError) {
      if (error.status === 401) return headers.has('authorization') ? '令牌未获接受。请核对项目和环境，或使用轮换后的令牌。' : credentials === 'same-origin' ? '当前会话未获接受。请重新登录后检查。' : '入口已加载，项目 API 可达。输入项目令牌后可核对权限。';
      if (error.status === 404) return '未找到项目。请核对项目地址、环境和启用状态。';
      if (error.status === 403) return `服务拒绝访问。请检查项目是否允许 ${origin} 以及令牌权限。`;
      if (error.status === 409) return '服务返回的项目、地址或协议不匹配。请重新复制本环境的项目地址。';
    }
    if (signal.aborted) throw error;
    return `页面未能读取项目 API。请检查网络、允许的网页来源 ${origin}，以及 CSP connect-src 是否允许 ${new URL(endpoint).origin}。`;
  }
}
