/** @aiPurpose Hand off project integration and keep origin checks available to project owners. */
import {useState} from 'react';
import {Button, Field, Input} from '@dancingai/ui';
import {AgentHandoff} from './agent-handoff';
import {CopyAccountValue, useAccountAction} from './forms';
import {PageCheck} from './page-check';

function targetPage(value: string) {
  try {
    const page = new URL(value.trim());
    if (['http:', 'https:'].includes(page.protocol) && !page.username && !page.password) return page;
  } catch { /* The target is incomplete while typing. */ }
}

export function ProjectOnboarding({project, endpoint, active, allowedOrigins, allowOrigin, busy}: {
  project: {id: string; name: string}; endpoint: string; active: boolean; allowedOrigins: readonly string[]; allowOrigin(origin: string): Promise<void>; busy: boolean;
}) {
  const [target, setTarget] = useState('');
  const action = useAccountAction();
  const page = targetPage(target);
  const mayConnect = !!page && (page.origin === new URL(endpoint).origin || allowedOrigins.includes(page.origin) || allowedOrigins.includes('*'));
  return <section className="account-dialog-section" aria-label="项目接入">
    <h3>项目接入</h3>
    <CopyAccountValue label="项目地址" value={endpoint}/>
    {active && <>
      <AgentHandoff project={project} endpoint={endpoint}/>
      <details className="account-disclosure">
        <summary>检查网页连接</summary>
        <div className="account-dialog-section">
          <Field label="目标网页 URL">{props =>
            <Input {...props} type="url" value={target} onChange={event => setTarget(event.target.value)} disabled={busy}
              placeholder="https://app.example.com/" autoCapitalize="none" spellCheck={false} aria-invalid={!!target.trim() && !page}/>}</Field>
          {page && <PageCheck key={page.href + endpoint} page={page} endpoint={endpoint}/>}
          {page && !mayConnect && <div className="account-actions">
            <Button disabled={busy} pending={action.pending} onClick={() => void action.run(() => allowOrigin(page.origin))}>允许此网页来源</Button>
            {action.error && <p className="account-error" role="alert">{action.error}</p>}
          </div>}
        </div>
      </details>
    </>}
  </section>;
}
