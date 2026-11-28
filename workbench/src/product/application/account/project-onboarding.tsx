/** @aiPurpose Show the project's browser recipe and disclose optional client recipes. */
import {FEEDBACK_API_SUFFIX, PAGE_SCRIPT_SUFFIX, PROJECT_CLI_FILENAME, PROJECT_CLI_SUFFIX} from '@dancingai/api/service';
import {useState} from 'react';
import {Button, Field, Input} from '@dancingai/ui';
import {PageCheck} from './page-check';
import {AgentHandoff} from './agent-handoff';
import {CopyAccountValue, useAccountAction} from './forms';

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
  'printf \'Authorization: Bearer %s\\n\' "$DANCINGAI_TOKEN" |',
  'curl --fail-with-body --silent --show-error -H @-',
  "  -H 'Content-Type: application/json' --data-binary '{}'",
  '  "${DANCINGAI_ENDPOINT}' + FEEDBACK_API_SUFFIX + 'discovery"',
].join(' \\\n');

/** @aiPurpose Provide copyable project-specific recipes. @aiUsage Supply the current saved origin list; keep token issuance separate. */
export function ProjectOnboarding({project, endpoint, active, allowedOrigins, allowOrigin, busy, initialRole}: {
  project: {id: string; name: string}; endpoint: string; active: boolean; allowedOrigins: readonly string[]; allowOrigin(origin: string): Promise<void>; busy: boolean; initialRole?: 'submit' | 'manage';
}) {
  const [target, setTarget] = useState('');
  const action = useAccountAction();
  const page = targetPage(target);
  const mayConnect = !!page && (page.origin === new URL(endpoint).origin || allowedOrigins.includes(page.origin) || allowedOrigins.includes('*'));
  const targetHint = page ? (mayConnect ? `已允许 ${page.origin}。` : `连接前需允许 ${page.origin}。`) : '例如 https://app.example.com/。CLI 接入可留空。';
  const cliUrl = endpoint + PROJECT_CLI_SUFFIX;
  const guideUrl = endpoint + 'docs/guides/project-quickstart.md';
  return <section className="account-dialog-section" aria-label="项目接入">
    <h3>项目接入</h3>
    <CopyAccountValue label="项目地址" value={endpoint}/>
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
        <summary>网页脚本 · submit</summary>
        <div className="account-dialog-section">
          <CopyAccountValue label="网页脚本" value={`<script src="${endpoint + PAGE_SCRIPT_SUFFIX}"\n        data-endpoint="${endpoint}"></script>`} rows={3}/>
          <p>在目标网页打开「Inspection → 反馈 → 反馈连接」，输入 <code>submit</code> 令牌。跨源、CSP 和源码定位见<a href={guideUrl + '#submit'} target="_blank" rel="noreferrer">网页接入与验证</a>。</p>
        </div>
      </details>
      <AgentHandoff project={project} endpoint={endpoint} page={page} pageHref={target.trim()} mayConnect={mayConnect} initialRole={initialRole}/>
      <details className="account-disclosure">
        <summary>CLI / SDK / curl</summary>
        <div className="account-dialog-section">
          <div className="account-actions"><a className="hui-button" data-variant="secondary" href={cliUrl} download>下载 CLI</a></div>
          <p>将项目地址设为 <code>DANCINGAI_ENDPOINT</code>，从私有环境提供 <code>DANCINGAI_TOKEN</code>。用 <code>manage</code> 读取和处理反馈；<code>submit</code> 可以提交和核对自己的请求。</p>
          <p>下载后用 Node.js 24.21.0 至 24.x 执行 <code>node ./{PROJECT_CLI_FILENAME} discover</code>。SDK 示例保存到下载文件所在目录，以 Node.js 运行。</p>
          <CopyAccountValue label="SDK 示例" value={sdkExample} rows={3}/>
          <CopyAccountValue label="curl 示例" value={curlExample} rows={4}/>
        </div>
      </details>
    </>}
  </section>;
}
