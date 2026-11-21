/** Preserve the file source's stable locations, drafts and return navigation in the unified Workbench. */
import {useEffect, useState} from 'react';
import {Notice} from '@dancingai/ui';
import {App} from '../../files/App';
import type {HostConfiguration} from '../../files/composition/configuration';
export function FilesWorkspace() {
  const [configuration, setConfiguration] = useState<HostConfiguration>(), [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/governance/config', {cache: 'no-store', signal: controller.signal}).then(async response => {
      if (!response.ok) throw new Error('文件来源不可用；原地址已保留。');
      return response.json() as Promise<HostConfiguration>;
    }).then(value => setConfiguration(value), cause => {if (!controller.signal.aborted) setError(String(cause));});
    return () => controller.abort();
  }, []);
  if (error) return <Notice title="文件工作区不可用" tone="warning">{error}</Notice>;
  if (!configuration) return <p role="status">正在读取文件来源…</p>;
  if (!configuration.sources.length) return <Notice title="尚未配置文件来源"/>;
  return <App configuration={configuration}/>;
}
