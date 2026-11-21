import {useEffect, useState} from 'react';
import {accountMessage} from './client';

export function useAccountList<T>(load: () => Promise<T[]>, key: (item: T) => string) {
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<T[]>([]);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void load().then(values => {
      if (current) setItems(values);
    }, failure => {
      if (current) setError(accountMessage(failure));
    }).finally(() => {if (current) setPending(false);});
    return () => {current = false;};
  }, [load, attempt]);
  return {
    items, pending, error,
    reload() {setError(''); setPending(true); setAttempt(value => value + 1);},
    update(item: T) {
      setItems(values => [...values.filter(value => key(value) !== key(item)), item].sort((a, b) => key(a).localeCompare(key(b))));
    },
  };
}
