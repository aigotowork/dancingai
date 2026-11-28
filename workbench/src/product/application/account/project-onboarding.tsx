/** @aiPurpose Show the project's browser recipe and disclose optional client recipes. */
import {FEEDBACK_API_SUFFIX, PAGE_SCRIPT_SUFFIX, PROJECT_CLI_FILENAME, PROJECT_CLI_SUFFIX, REACT_VITE_SUFFIX} from '@dancingai/api/service';
import {useState} from 'react';
import {Button, Field, Input} from '@dancingai/ui';
import {PageCheck} from './page-check';
import {AgentHandoff} from './agent-handoff';
import {CopyAccountValue, useAccountAction} from './forms';
import {projectCliInstall} from './project-cli-install';

function targetPage(value: string) {
  try {
    const page = new URL(value.trim());
    if (['http:', 'https:'].includes(page.protocol) && !page.username && !page.password) return page;
  } catch { /* The target is incomplete while typing. */ }
}

const sdkExample = [
  `import {openProjectClient} from './${PROJECT_CLI_FILENAME}';`,
  'const client = await openProjectClient();',
  'console.log(client.discovery);',
].join('\n');
const curlExample = [
  'DANCINGAI_ENDPOINT="$(jq -er \'.endpoint\' dancingai.connection.json)" &&',
  [
    'printf \'Authorization: Bearer %s\\n\' "$DANCINGAI_TOKEN" |',
    'curl --fail-with-body --silent --show-error -H @-',
    "  -H 'Content-Type: application/json' --data-binary '{}'",
    '  "${DANCINGAI_ENDPOINT}' + FEEDBACK_API_SUFFIX + 'discovery"',
  ].join(' \\\n'),
].join('\n');

/** @aiPurpose Provide copyable project-specific recipes. @aiUsage Supply the current saved origin list; keep token issuance separate. */
export function ProjectOnboarding({project, endpoint, active, allowedOrigins, allowOrigin, busy, initialTask}: {
  project: {id: string; name: string}; endpoint: string; active: boolean; allowedOrigins: readonly string[]; allowOrigin(origin: string): Promise<void>; busy: boolean; initialTask?: 'integrate' | 'triage';
}) {
  const [target, setTarget] = useState('');
  const action = useAccountAction();
  const page = targetPage(target);
  const mayConnect = !!page && (page.origin === new URL(endpoint).origin || allowedOrigins.includes(page.origin) || allowedOrigins.includes('*'));
  const targetHint = page ? (mayConnect ? `已允许 ${page.origin}。` : `连接前需允许 ${page.origin}。`) : '例如 https://app.example.com/。CLI 接入可留空。';
  const cliUrl = endpoint + PROJECT_CLI_SUFFIX;
  const guideUrl = endpoint + 'docs/guides/project-quickstart.md';
  const projectConnection = JSON.stringify({endpoint, projectId: project.id, tokenEnv: 'DANCINGAI_TOKEN'}, null, 2);
  return <section className="account-dialog-section" aria-label="项目接入">
    <h3>项目接入</h3>
    <CopyAccountValue label="项目地址" value={endpoint}/>
    {active && <details className="account-disclosure">
      <summary>共享项目配置</summary>
      <div className="account-dialog-section">
        <p>保存到应用根目录。网页和官方 CLI 共用这份文件；令牌在连接时提供。</p>
        <CopyAccountValue label="dancingai.connection.json" value={projectConnection} rows={4}/>
      </div>
    </details>}
    {active && <>
      <Field label="目标网页 URL" hint={targetHint}>{props =>
        <Input {...props} type="url" value={target} onChange={event => setTarget(event.target.value)} disabled={busy} autoCapitalize="none" spellCheck={false} aria-invalid={!!target.trim() && !page}/>}</Field>
      {page && <PageCheck key={page.href + endpoint} page={page} endpoint={endpoint}/>}
      {page && !mayConnect && <div className="account-actions">
        <Button disabled={busy} pending={action.pending} onClick={() => void action.run(() => allowOrigin(page.origin))}>允许此网页来源</Button>
        {action.error && <p className="account-error" role="alert">{action.error}</p>}
      </div>}
      <div className="account-actions">
        <a className="hui-button" data-variant="quiet" href={guideUrl} target="_blank" rel="noreferrer">项目接入指南</a>
      </div>
      <details className="account-disclosure">
        <summary>网页反馈接入</summary>
        <div className="account-dialog-section">
          <p>React + Vite 下载 ZIP，解压到 <code>vendor/dancingai/</code>。在共享根布局挂载一次，在 Vite 中配置源码点选。<a href={guideUrl + '#react'} target="_blank" rel="noreferrer">查看 React 接入步骤</a></p>
          <div className="account-actions"><a className="hui-button" data-variant="secondary" href={endpoint + REACT_VITE_SUFFIX} download>下载 React / Vite 接入包</a></div>
          <CopyAccountValue label="React 组件" value={`import {DancingAI} from '../vendor/dancingai/DancingAI.mjs';\nimport connection from '../dancingai.connection.json';\n\n<DancingAI endpoint={connection.endpoint} />`} rows={4}/>
          <p>其他框架、静态页面或不方便放入组件文件时，使用下方脚本；两种入口选一种。</p>
          <CopyAccountValue label="网页脚本" value={`<script src="${endpoint + PAGE_SCRIPT_SUFFIX}"\n        data-endpoint="${endpoint}"></script>`} rows={3}/>
          <p>在目标网页打开「Inspection → 反馈 → 反馈连接」，输入项目令牌。跨源和 CSP 见<a href={guideUrl + '#submit'} target="_blank" rel="noreferrer">网页接入与验证</a>。</p>
          <p>接下来<a href={guideUrl + '#inspect-source'} target="_blank" rel="noreferrer">配置 Vite 源码点选</a>，并在发布 CI <a href={endpoint + 'docs/guides/source-maps.md'} target="_blank" rel="noreferrer">上传同版私有 Source Map</a>。</p>
        </div>
      </details>
      <AgentHandoff project={project} endpoint={endpoint} page={page} pageHref={target.trim()} mayConnect={mayConnect} initialTask={initialTask}/>
      <details className="account-disclosure">
        <summary>安装 dancingai 命令</summary>
        <div className="account-dialog-section">
          <p>Linux · Bash · curl · Node.js 24.21.0 至 24.x</p>
          <CopyAccountValue label="安装命令" value={projectCliInstall(endpoint)} rows={4}/>
          <div className="account-actions">
            <a className="hui-button" data-variant="secondary" href={guideUrl + '#cli'} target="_blank" rel="noreferrer">连接项目</a>
            <a className="hui-button" data-variant="quiet" href={cliUrl} download>下载 CLI 文件</a>
          </div>
        </div>
      </details>
      <details className="account-disclosure">
        <summary>脚本集成与排障</summary>
        <div className="account-dialog-section">
          <p>用 Node.js 运行与下载文件同目录的 <a href={guideUrl + '#sdk'} target="_blank" rel="noreferrer">SDK 示例</a>。</p>
          <CopyAccountValue label="SDK 示例" value={sdkExample} rows={3}/>
          <CopyAccountValue label="curl 示例" value={curlExample} rows={5}/>
        </div>
      </details>
    </>}
  </section>;
}
