import {useState} from 'react';
import {Dialog} from '@dancingai/ui';
import {Button, PageHeading, ProviderBoundary} from '../../presentation';
import type {AccountClient, AccountUser} from './client';
import {AccountFormActions, accountField, PasswordField, submitAccountForm, useAccountAction, UsernameField} from './forms';
import {useAccountList} from './records';

const usernameKey = (user: AccountUser) => user.username;
type UserDialog = {kind: 'create'} | {kind: 'reset'; username: string};
export function AccountUsers({client}: {client: AccountClient}) {
  const list = useAccountList(client.listUsers, usernameKey);
  const [dialog, setDialog] = useState<UserDialog>();
  const [notice, setNotice] = useState('');
  function choose(next: UserDialog) {setNotice(''); setDialog(next);}
  return <div className="area-page account-page">
    <PageHeading title="用户" actions={<Button variant="primary" disabled={list.pending || !!list.error} onClick={() => choose({kind: 'create'})}>创建用户</Button>}/>
    {notice && <p role="status">{notice}</p>}
    {list.pending ? <p role="status">正在读取用户…</p> : list.error
      ? <ProviderBoundary title="未能读取用户" description={list.error} actions={<Button onClick={list.reload}>重试</Button>}/>
      : <div className="account-table-scroll"><table className="account-table">
        <thead><tr><th scope="col">用户名</th><th scope="col">账户类型</th><th scope="col">操作</th></tr></thead>
        <tbody>{list.items.map(user => <tr key={user.username}>
          <th scope="row">{user.username}</th>
          <td>{user.role === 'admin' ? '管理员' : '普通用户'}</td>
          <td>{user.role === 'user' && <Button variant="quiet" aria-label={user.username + ' 重置密码'}
            onClick={() => choose({kind: 'reset', username: user.username})}>重置密码</Button>}</td>
        </tr>)}</tbody>
      </table></div>}
    {dialog && <UserDialogForm dialog={dialog} close={() => setDialog(undefined)} save={async (username, password) => {
      if (dialog.kind === 'create') {
        const {user} = await client.createUser(username, password);
        list.update(user); setNotice('已创建用户 ' + user.username + '。');
      } else {
        await client.resetPassword(dialog.username, password);
        setNotice('已重置 ' + dialog.username + ' 的密码。');
      }
      setDialog(undefined);
    }}/>}
  </div>;
}

function UserDialogForm({dialog, close, save}: {dialog: UserDialog; close(): void; save(username: string, password: string): Promise<void>}) {
  const action = useAccountAction();
  const creating = dialog.kind === 'create';
  return <Dialog open onOpenChange={open => {if (!open && !action.pending) close();}} title={creating ? '创建用户' : '重置密码 · ' + dialog.username} className="account-dialog">
    <form className="account-form" onSubmit={event => submitAccountForm(event, fields => void action.run(() =>
      save(accountField(fields, 'username'), accountField(fields, 'password'))))}>
      {creating ? <UsernameField/> : <p>重置后，该用户需要使用新密码重新登录。</p>}
      <PasswordField label={creating ? '初始密码' : '新密码'}/>
      <AccountFormActions action={action} label={creating ? '创建用户' : '重置密码'}/>
    </form>
  </Dialog>;
}
