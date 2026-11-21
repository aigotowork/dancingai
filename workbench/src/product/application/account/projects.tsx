import {useState} from 'react';
import {Dialog, Field, Input, Textarea} from '@dancingai/ui';
import {PROJECT_ID_FORMAT, PROJECT_ID_MAX_LENGTH, projectEndpoint} from '@dancingai/api/service';
import {Button, PageHeading, ProviderBoundary, Status} from '../../presentation';
import {accountWorkbenchHref, type AccountClient, type AccountProject, type IssuedTokens, type TokenRole} from './client';
import {AccountFormActions, accountField, CopyAccountValue, submitAccountForm, useAccountAction} from './forms';
import {useAccountList} from './records';

const tokenLabels: Record<TokenRole, string> = {submit: '提交 · submit', manage: '管理 · manage', publish: '源码发布 · publish'};
const tokenRoles: TokenRole[] = ['submit', 'manage', 'publish'];
const projectKey = (project: AccountProject) => project.id;
type ProjectDialog = {view: 'create'} | {view: 'settings'; project: AccountProject} | {view: 'issued'; project: AccountProject; tokens: IssuedTokens};

export function AccountProjects({base, client, admin}: {base: string; client: AccountClient; admin: boolean}) {
  const list = useAccountList(client.listProjects, projectKey);
  const [dialog, setDialog] = useState<ProjectDialog>();
  const [busy, setBusy] = useState(false);
  function saved(project: AccountProject, tokens?: IssuedTokens) {
    list.update(project);
    if (tokens) setDialog({view: 'issued', project, tokens});
    else setDialog({view: 'settings', project});
  }
  const label = dialog?.view === 'create' ? '创建项目' : dialog?.view === 'settings' ? '项目设置 · ' + dialog.project.name : '项目接入信息';
  return <div className="area-page account-page">
    <PageHeading title="项目" actions={<Button variant="primary" disabled={list.pending || !!list.error} onClick={() => setDialog({view: 'create'})}>创建项目</Button>}/>
    {list.pending ? <p role="status">正在读取项目…</p> : list.error
      ? <ProviderBoundary title="未能读取项目" description={list.error} actions={<Button onClick={list.reload}>重试</Button>}/>
      : list.items.length ? <ProjectTable base={base} projects={list.items} admin={admin} onSettings={project => setDialog({view: 'settings', project})}/>
      : <ProviderBoundary title="暂无项目"/>}
    {dialog && <Dialog open onOpenChange={open => {if (!open && !busy) setDialog(undefined);}} title={label} className="account-dialog">
      {dialog.view === 'create' && <ProjectForm onBusy={setBusy} save={async input => {
        const {project, tokens} = await client.createProject(input); saved(project, tokens);
      }}/>}
      {dialog.view === 'settings' && <ProjectSettings base={base} client={client} project={dialog.project} busy={busy} onBusy={setBusy} onSaved={saved}/>}
      {dialog.view === 'issued' && <IssuedProjectTokens base={base} project={dialog.project} tokens={dialog.tokens}/>}
    </Dialog>}
  </div>;
}

function ProjectTable({base, projects, admin, onSettings}: {
  base: string; projects: AccountProject[]; admin: boolean; onSettings(project: AccountProject): void;
}) {
  return <div className="account-table-scroll">
    <table className="account-table"><thead><tr><th scope="col">名称 / ID</th>{admin && <th scope="col">所有者</th>}
      <th scope="col">状态</th><th scope="col">操作</th></tr></thead>
      <tbody>{projects.map(project => <tr key={project.id}>
        <th scope="row"><strong>{project.name}</strong><code>{project.id}</code></th>
        {admin && <td>{project.ownerUserId}</td>}
        <td><Status label={project.status === 'active' ? '启用' : '已停用'} tone={project.status === 'active' ? 'success' : 'neutral'}/></td>
        <td><div className="account-row-actions">
          {project.status === 'active' && <a className="hui-button" data-variant="primary" href={accountWorkbenchHref(base, project.id)}>进入工作台</a>}
          <Button variant="quiet" aria-label={project.name + ' 设置'} onClick={() => onSettings(project)}>设置</Button>
        </div></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function ProjectForm({project, save, onBusy}: {
  project?: AccountProject; save(input: {id: string; name: string; allowedOrigins: string[]}): Promise<void>; onBusy(busy: boolean): void;
}) {
  const action = useAccountAction();
  const [fallbackId] = useState(() => 'project-' + crypto.getRandomValues(new Uint32Array(1))[0]!.toString(16).padStart(8, '0'));
  const [name, setName] = useState(project?.name ?? '');
  const [explicitId, setExplicitId] = useState<string>();
  const slug = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-').replace(/^[^a-z0-9]+|[-_]+$/g, '').slice(0, PROJECT_ID_MAX_LENGTH);
  const id = project?.id ?? explicitId ?? (name.trim() ? slug || fallbackId : '');
  return <form className="account-form" onSubmit={event => submitAccountForm(event, fields => void action.run(async () => {
    onBusy(true);
    try {await save({id, name: name.trim(), allowedOrigins: [...new Set(accountField(fields, 'origins').split(/\s+/).filter(Boolean))]});}
    finally {onBusy(false);}
  }))}>
    <Field label="名称">{props => <Input {...props} required maxLength={128} value={name} onChange={event => setName(event.target.value)}/>}</Field>
    {!project && <Field label="项目 ID" hint="保存后不可更改。">{props => <Input {...props} required pattern={PROJECT_ID_FORMAT} maxLength={PROJECT_ID_MAX_LENGTH}
      value={id} onChange={event => setExplicitId(event.target.value)} autoCapitalize="none" spellCheck={false}/>}</Field>}
    <Field label="允许的网页来源" hint="每行填写一个完整来源（例如 https://example.com），或仅填写 *。">{props =>
      <Textarea {...props} name="origins" rows={3} defaultValue={project?.allowedOrigins.join('\n')} spellCheck={false}/>}</Field>
    <AccountFormActions action={action} label={project ? '保存设置' : '创建项目'}/>
  </form>;
}

function ProjectSettings({base, client, project, busy, onBusy, onSaved}: {
  base: string; client: AccountClient; project: AccountProject; busy: boolean; onBusy(busy: boolean): void;
  onSaved(project: AccountProject, tokens?: IssuedTokens): void;
}) {
  const [confirm, setConfirm] = useState<TokenRole | 'status'>();
  const action = useAccountAction();
  const active = project.status === 'active';
  const statusAction = active ? '停用项目' : '恢复项目';
  const tokenLabel = confirm && confirm !== 'status' ? tokenLabels[confirm] : '';
  async function change() {
    onBusy(true);
    try {
      if (confirm === 'status') {
        const {project: updated} = await client.updateProject(project.id, {status: active ? 'disabled' : 'active'});
        setConfirm(undefined);
        onSaved(updated);
      } else if (confirm) {
        const {token} = await client.rotateToken(project.id, confirm);
        onSaved(project, {[confirm]: token});
      }
    } finally {onBusy(false);}
  }
  return <div className="account-dialog-sections">
    <CopyAccountValue label="项目地址" value={projectEndpoint(base, project.id)}/>
    <div hidden={!!confirm}><ProjectForm key={JSON.stringify([project.name, project.allowedOrigins])} project={project} onBusy={onBusy} save={async ({name, allowedOrigins}) => {
      const {project: updated} = await client.updateProject(project.id, {name, allowedOrigins}); onSaved(updated);
    }}/></div>
    <section className="account-dialog-section" aria-label="令牌">
      <h3>令牌</h3>
      <div className="account-actions">{tokenRoles.filter(role => role !== 'publish' || project.publish).map(role =>
        <Button key={role} disabled={busy || !!confirm} onClick={() => setConfirm(role)}>轮换 {tokenLabels[role]}</Button>)}</div>
    </section>
    <section className="account-dialog-section" aria-label="项目状态">
      <h3>项目状态</h3>
      <div className="account-actions"><Status label={active ? '启用' : '已停用'} tone={active ? 'success' : 'neutral'}/>
        <Button variant={active ? 'danger' : 'secondary'} disabled={busy || !!confirm} onClick={() => setConfirm('status')}>{statusAction}</Button></div>
    </section>
    {confirm && <form className="account-form" onSubmit={event => {event.preventDefault(); void action.run(change);}}>
      <p>{confirm === 'status' ? active ? '停用后客户端和工作台将无法访问，项目数据将保留。' : '恢复后可继续访问原有项目数据。'
        : `轮换 ${tokenLabel} 后，旧令牌立即失效。请为使用该令牌的客户端更新配置。`}</p>
      <AccountFormActions action={action} label={confirm === 'status' ? '确认' + statusAction : '确认轮换'}>
        <Button disabled={action.pending} onClick={() => setConfirm(undefined)}>取消</Button>
      </AccountFormActions>
    </form>}
  </div>;
}

function IssuedProjectTokens({base, project, tokens}: {base: string; project: AccountProject; tokens: IssuedTokens}) {
  return <div className="account-dialog-sections">
    <CopyAccountValue label="项目地址" value={projectEndpoint(base, project.id)}/>
    <p role="status">请复制并妥善保存令牌。关闭后无法再次查看。</p>
    {tokenRoles.map(role => tokens[role] && <CopyAccountValue key={role} label={tokenLabels[role]} value={tokens[role]}/>)}
    {project.status === 'active' && <div className="account-actions">
      <a className="hui-button" data-variant="primary" href={accountWorkbenchHref(base, project.id)}>进入工作台</a>
    </div>}
  </div>;
}
