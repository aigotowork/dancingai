import {useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {Button, Dialog, Surface} from '@dancingai/ui';
import {ArrowLeft, Download, Layers} from 'lucide-react';
import {PageHeading, ProviderBoundary} from '../../presentation';
import {accountConsoleHref, accountMessage, createAccountClient, isAccountUnauthorized, type AccountClient, type AccountUser} from './client';
import {AccountFormActions, accountField, PasswordField, submitAccountForm, useAccountAction, UsernameField} from './forms';
import {AccountProjects} from './projects';
import {AccountUsers} from './users';
import './account.css';

type Session = {state: 'checking'} | {state: 'guest'; notice?: string} | {state: 'failed'; message: string} | {state: 'signed-in'; user: AccountUser};
export type ProjectAccount = {user: AccountUser; actions: ReactNode; recheck(): void};

export function AccountGate({base, project, server, extensionDownload, onSessionChange, children}: {
  base: string; project: boolean; server: string; extensionDownload?: string | undefined; onSessionChange?(identity: string | null): void; children(account: ProjectAccount): ReactNode;
}) {
  const [session, setSession] = useState<Session>({state: 'checking'});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (session.state !== 'checking') onSessionChange?.(session.state === 'signed-in' ? session.user.username : null);
  }, [session, onSessionChange]);
  useEffect(() => {
    const lifetime = new AbortController();
    void createAccountClient(base, lifetime.signal).me().then(user => setSession({state: 'signed-in', user}), error => {
      if (lifetime.signal.aborted) return;
      setSession(isAccountUnauthorized(error) ? {state: 'guest'} : {state: 'failed', message: accountMessage(error)});
    });
    return () => lifetime.abort();
  }, [base, attempt]);
  useEffect(() => {
    // A restored document must not reuse a revoked identity or a dismissed credential receipt.
    const restore = (event: PageTransitionEvent) => {if (event.persisted) window.location.reload();};
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);
  const recheck = useCallback(() => {
    setSession({state: 'checking'});
    setAttempt(value => value + 1);
  }, []);
  const finish = useCallback((notice?: string) => {
    setSession({state: 'guest', notice});
    if (project) window.location.replace(accountConsoleHref(base));
  }, [base, project]);
  if (session.state === 'signed-in') return <ActiveAccount key={session.user.username} base={base} project={project} server={server} extensionDownload={extensionDownload}
    user={session.user} finish={finish} recheck={recheck}>{children}</ActiveAccount>;
  return <AccountLayout base={base} server={server} extensionDownload={extensionDownload}>
    <main id="account-main" className="account-entry">
      {session.state === 'guest' ? <LoginForm base={base} notice={session.notice} onLogin={user => {
        if (project) window.location.replace(accountConsoleHref(base));
        else setSession({state: 'signed-in', user});
      }}/> : session.state === 'checking' ? <p role="status">正在检查登录…</p>
        : <ProviderBoundary title="未能读取登录状态" description={session.message} actions={<Button onClick={recheck}>重试</Button>}/>}
    </main>
  </AccountLayout>;
}

function ActiveAccount({base, project, server, extensionDownload, user, children, finish, recheck}: {
  base: string; project: boolean; server: string; extensionDownload?: string | undefined; user: AccountUser; children(account: ProjectAccount): ReactNode;
  finish(notice?: string): void; recheck(): void;
}) {
  const api = useMemo(() => {
    const lifetime = new AbortController();
    const end = (notice?: string) => {lifetime.abort(); finish(notice);};
    const client = createAccountClient(base, lifetime.signal, () => end('登录已失效，请重新登录。'));
    return {lifetime, end, client};
  }, [base, finish]);
  useEffect(() => () => api.lifetime.abort(), [api]);
  const verifying = useRef(false);
  const verify = useCallback(async () => {
    if (verifying.current || api.lifetime.signal.aborted) return;
    verifying.current = true;
    try {
      const current = await api.client.me();
      if (current.username !== user.username || current.role !== user.role) recheck();
    } catch { /* The client ends the account on a missing session. Network failures leave retry available. */ }
    finally {verifying.current = false;}
  }, [api, user, recheck]);
  useEffect(() => {
    const check = () => {if (document.visibilityState !== 'hidden') void verify();};
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [verify]);
  const logout = useAccountAction();
  const [area, setArea] = useState<'projects' | 'users'>('projects');
  const [password, setPassword] = useState(false);
  const admin = user.role === 'admin';
  const logoutButton = <Button variant="quiet" pending={logout.pending} onClick={() => void logout.run(async () => {
    await api.client.logout(); api.end();
  })}>退出登录</Button>;
  const logoutError = logout.error && <span className="account-error" role="alert">{logout.error}</span>;
  if (project) return children({user, recheck: verify, actions: <div className="account-actions account-workbench-actions">
    <a className="hui-button" data-variant="quiet" href={accountConsoleHref(base)}><ArrowLeft aria-hidden="true"/>返回项目</a>
    <ExtensionDownload href={extensionDownload}/>{logoutButton}{logoutError}
  </div>});
  return <AccountLayout base={base} server={server} extensionDownload={extensionDownload} actions={<>
    <span className="account-identity">{user.username}</span>
    <Button variant="quiet" onClick={() => setPassword(true)}>修改密码</Button>{logoutButton}{logoutError}
  </>}>
    {admin && <nav className="account-navigation" aria-label="账户管理">
      <Button variant={area === 'projects' ? 'secondary' : 'quiet'} aria-current={area === 'projects' ? 'page' : undefined} onClick={() => setArea('projects')}>项目</Button>
      <Button variant={area === 'users' ? 'secondary' : 'quiet'} aria-current={area === 'users' ? 'page' : undefined} onClick={() => setArea('users')}>用户</Button>
    </nav>}
    <main id="account-main" className="account-content">
      {admin && area === 'users' ? <AccountUsers client={api.client}/> : <AccountProjects base={base} client={api.client} admin={admin}/>}
    </main>
    {password && <ChangePasswordForm client={api.client} close={() => setPassword(false)} complete={() => api.end('密码已更新，请重新登录。')}/>}
  </AccountLayout>;
}

function ExtensionDownload({href}: {href: string | undefined}) {
  return href && <a className="hui-button" data-variant="quiet" href={href} download><Download aria-hidden="true"/>下载浏览器插件</a>;
}

function AccountLayout({base, server, extensionDownload, actions, children}: {
  base: string; server: string; extensionDownload?: string | undefined; actions?: ReactNode; children: ReactNode;
}) {
  return <Surface theme="light" density="compact" variant="workbench" className="product-presentation account-shell">
    <header className="account-header">
      <a className="account-brand" href={accountConsoleHref(base)}><Layers aria-hidden="true"/><strong>{server}</strong></a>
      {(extensionDownload || actions) && <div className="account-actions"><ExtensionDownload href={extensionDownload}/>{actions}</div>}
    </header>
    {children}
  </Surface>;
}
function LoginForm({base, notice, onLogin}: {base: string; notice?: string; onLogin(user: AccountUser): void}) {
  const action = useAccountAction();
  const lifetime = useMemo(() => new AbortController(), []);
  useEffect(() => () => lifetime.abort(), [lifetime]);
  return <section className="account-login">
    <PageHeading title="登录"/>
    {notice && <p role="status">{notice}</p>}
    <form className="account-form" onSubmit={event => submitAccountForm(event, fields => void action.run(async () => {
      const user = await createAccountClient(base, lifetime.signal).login(accountField(fields, 'username'), accountField(fields, 'password'));
      onLogin(user);
    }))}>
      <UsernameField/><PasswordField label="密码" existing/>
      <AccountFormActions action={action} label="登录"/>
    </form>
  </section>;
}
function ChangePasswordForm({client, close, complete}: {client: AccountClient; close(): void; complete(): void}) {
  const action = useAccountAction();
  return <Dialog open onOpenChange={open => {if (!open && !action.pending) close();}} title="修改密码" className="account-dialog">
    <form className="account-form" onSubmit={event => submitAccountForm(event, fields => void action.run(async () => {
      await client.changePassword(accountField(fields, 'currentPassword'), accountField(fields, 'password'));
      complete();
    }))}>
      <PasswordField label="当前密码" name="currentPassword" existing/><PasswordField label="新密码"/>
      <AccountFormActions action={action} label="保存密码"/>
    </form>
  </Dialog>;
}
