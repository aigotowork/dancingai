/** @aiPurpose Admit one exact configured directory and fence replacement without stopping any original execution. */
import {useEffect, useState} from 'react';
import {openLocalFeedbackClient} from '@dancingai/api/local-feedback';
import type {LocalFeedbackClient, LocalFeedbackRoot} from '@dancingai/api/local-feedback';
import {createScopeSession, objectLocation, moduleLocation} from '../application/index.ts';
import type {ObjectLocation} from '../application/index.ts';
import {FeedbackWorkspace, feedbackModule} from '../features/feedback/index.ts';
import {Notice} from '../design-system/index.ts';
import {sourceScope} from './navigation.ts';
import type {HostEntry, ViewContext} from './navigation.ts';
import type {ConfiguredSource} from './configuration.ts';

type Admission = {key: string; client: LocalFeedbackClient; root: LocalFeedbackRoot};

/** @aiPurpose Render the original domain feature under one source admission. @aiUsage Changing source or directory unmounts this owner, revokes the original grant and fences late setup; domain recovery retains original drafts and receipts. */
export function SourceWorkspace({source, entry, open, href}: {source: ConfiguredSource; entry: HostEntry; href(location: ObjectLocation): string; open(location: ObjectLocation, context?: ViewContext): void}) {
  const object = entry.target.kind === 'object' ? entry.target.location : undefined;
  const feedback = object && moduleLocation(feedbackModule, object);
  const directory = feedback?.locator.directory ?? '.';
  const [admission, setAdmission] = useState<Admission>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let current = true;
    const scope = createScopeSession(sourceScope(source));
    const setup = async () => {
      try {
        const connection = await openLocalFeedbackClient({origin: location.origin});
        const root = connection.session.roots.find(root => root.workspace === source.directory);
        if (!root) throw new Error('原来源未被当前 Feedback host 准入，请重新打开来源。');
        const client = await connection.bind({rootId: root.rootId, directory});
        if (!current) {await client.revoke({}); return;}
        const lease = scope.admit({selection: {module: 'feedback', source: source.id}, ports: client, release: async () => {await client.revoke({});}});
        const guarded = new Proxy(client, {get(target, key) {
          const value = Reflect.get(target, key);
          return typeof value !== 'function' ? value : (...args: unknown[]) => {
            if (!lease.isCurrent()) return Promise.reject(new Error('原来源已撤回；请在原范围查看保留的意图。'));
            return Reflect.apply(value, target, args);
          };
        }});
        setAdmission({key: client.binding.bindingId, client: guarded, root});
      } catch (cause) {if (current) setError(cause instanceof Error ? cause.message : String(cause));}
    };
    void setup();
    return () => {current = false; void scope.close().then(failures => {if (failures.length) console.error('Original source release', failures);});};
  }, [source, directory]);
  if (error) return <Notice tone="danger" title="来源暂不可用">{error}</Notice>;
  if (!admission) return <Notice title="正在读取工作区" announcement="polite"/>;
  if (feedback) return <FeedbackWorkspace admissionKey={admission.key} client={admission.client} root={admission.root} selection={feedback.locator} onSelect={selection => open(objectLocation(feedbackModule, source.id, selection), entry.context)}
    href={selection => href(objectLocation(feedbackModule, source.id, selection))} />;
  return <Notice title="模块尚未接入">该位置仍可返回，未获得任何领域操作权限。</Notice>;
}
