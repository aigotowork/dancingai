/** @aiPurpose Hand an Agent the exact project and its starting guide without exposing credentials. */
import {useState} from 'react';
import {Button} from '@dancingai/ui';
import {CopyAccountValue} from './forms';

export function AgentHandoff({project, endpoint}: {project: {id: string; name: string}; endpoint: string}) {
  const [status, setStatus] = useState<'copied' | 'manual'>();
  const guide = endpoint + 'docs/guides/agent-onboarding.md';
  const brief = [
    'DancingAI 项目接入',
    `项目：${JSON.stringify(project.name)}（${project.id}）`,
    `项目地址：${endpoint}`,
    `先读接入指引：${guide}`,
    `完整文档索引：${endpoint}llms.txt`,
    '先读指引，再按我交代的任务执行。不要在对话中索取明文令牌。',
  ].join('\n');
  async function copy() {
    try {await navigator.clipboard.writeText(brief); setStatus('copied');}
    catch {setStatus('manual');}
  }
  return <>
    <div className="account-actions">
      <Button variant="primary" onClick={() => void copy()}>复制接入信息给 Agent</Button>
      <a className="hui-button" data-variant="quiet" href={guide} target="_blank" rel="noreferrer">接入指南</a>
    </div>
    {status === 'copied' && <span className="account-copy-status" role="status">已复制，发给 Agent 时说明你要做什么。</span>}
    {status === 'manual' && <CopyAccountValue label="接入信息" value={brief} rows={6}/>}
  </>;
}
