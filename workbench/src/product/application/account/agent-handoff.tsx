/** @aiPurpose Build a task handoff with the exact page and project, without copying credentials. */
import {useState} from 'react';
import {Field, Select} from '@dancingai/ui';
import {CopyAccountValue} from './forms';

/** @aiPurpose Copy a browser integration or feedback reading task. @aiUsage Supply the project's configured origins to check the target before copying. */
export function AgentHandoff({endpoint, page, mayConnect, initialRole = 'submit'}: {
  endpoint: string; page?: URL | undefined; mayConnect: boolean; initialRole?: 'submit' | 'manage';
}) {
  const [role, setRole] = useState(initialRole);
  const guide = endpoint + 'docs/guides/project-quickstart.md';
  const prompt = [
    role === 'submit' ? `请为 ${page?.href} 接入 DancingAI 网页反馈。只为目标网页所在的环境配置以下项目。` : '请用 manage 权限连接项目并列出待处理反馈。',
    'DANCINGAI_ENDPOINT=' + endpoint,
    '按 ' + guide + (role === 'submit' ? '#submit 安装不含令牌的网页脚本；打开实际网页的「反馈 → 反馈连接 → 检查接入」，核对页面入口和本环境的项目地址。' : '#cli 运行 discovery，核对项目和读权限，再列出待处理反馈。'),
    ...(role === 'submit' && page && !mayConnect ? [`跨源连接前，请项目所有者在「允许的网页来源」添加 ${page.origin}。`] : []),
    `从私有环境变量 DANCINGAI_TOKEN 读取该项目的 ${role} 令牌；只用于该项目 API，不要写进网页、仓库、对话或日志。`,
    ...(role === 'submit' ? ['有令牌时验证连接；没有令牌时继续安装并检查网页入口，明确标注认证待验证。需要端到端验证时，经授权发送一条测试反馈并核对原请求回执。']
      : ['若运行环境没有注入令牌，请通过其私有凭据入口提供；不要要求在对话里粘贴。']),
  ].join('\n');
  return <details className="account-disclosure">
    <summary>交给 Agent</summary>
    <div className="account-dialog-section">
      <Field label="选择任务">{props => <Select {...props} value={role} onChange={e => setRole(e.target.value === 'manage' ? 'manage' : 'submit')}>
        <option value="submit">在网页上收集反馈（submit）</option>
        <option value="manage">读取和处理项目反馈（manage）</option>
      </Select>}</Field>
      {role === 'submit' && !page && <p>先在上方填写目标网页 URL，即可复制接入指令。</p>}
      {(role === 'manage' || page) && <CopyAccountValue key={role} label="Agent 指令" value={prompt} rows={5}/>}
    </div>
  </details>;
}
