import {useRef, useState, type FormEvent, type ReactNode} from 'react';
import {Button, Field, IconButton, Input} from '@dancingai/ui';
import {Copy} from 'lucide-react';
import {accountMessage} from './client';

export function useAccountAction() {
  const running = useRef(false);
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setError('');
    setPending(true);
    try {await task();}
    catch (error) {setError(accountMessage(error));}
    finally {running.current = false; setPending(false);}
  }
  return {pending, error, run};
}

export function submitAccountForm(event: FormEvent<HTMLFormElement>, run: (fields: FormData) => void) {
  event.preventDefault();
  run(new FormData(event.currentTarget));
}
export const accountField = (data: FormData, name: string) => String(data.get(name) ?? '');
export function UsernameField() {
  return <Field label="用户名">{props => <Input {...props} name="username" required autoComplete="username"
    pattern="[a-z0-9][a-z0-9_\\-]{0,63}" maxLength={64} autoCapitalize="none" spellCheck={false}/>}</Field>;
}
export function PasswordField({name = 'password', label, existing = false}: {name?: string; label: string; existing?: boolean}) {
  return <Field label={label}>{props => <Input {...props} name={name} type="password" required
    minLength={existing ? undefined : 8} maxLength={256} autoComplete={existing ? 'current-password' : 'new-password'}/>}</Field>;
}
export function AccountFormActions({action, label, children}: {action: ReturnType<typeof useAccountAction>; label: ReactNode; children?: ReactNode}) {
  return <>
    {action.error && <p className="account-error" role="alert">{action.error}</p>}
    <div className="account-actions"><Button type="submit" variant="primary" pending={action.pending}>{label}</Button>{children}</div>
  </>;
}

export function CopyAccountValue({label, value}: {label: string; value: string}) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState('');
  async function copy() {
    try {await navigator.clipboard.writeText(value); setState('已复制');}
    catch {
      input.current?.focus();
      input.current?.select();
      setState('请复制已选中的内容');
    }
  }
  return <div>
    <Field label={label}>{props => <div className="account-copy">
      <Input {...props} readOnly value={value} ref={input} spellCheck={false}/>
      <IconButton label={'复制 ' + label} onClick={() => void copy()}><Copy/></IconButton>
    </div>}</Field>
    <span className="account-copy-status" role="status">{state}</span>
  </div>;
}
