/** Browse an admitted development source and attach the exact observed file to a feedback draft. */
import {useLayoutEffect, useRef, useState} from 'react';
import {ArrowLeft, FileCode2, RefreshCw} from 'lucide-react';
import {sourceSnapshotAttachment} from '@dancingai/api/local-source';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceHref,type ServiceLocation} from '../../service-feedback/navigation';
import {useServiceRead} from '../../service-feedback/use-service-read';
import {feedbackSubmissions,newSubmission,newConversation} from '../../service-feedback/conversations/drafts';
import {newAttachment} from '../../service-feedback/conversations/attachment-drafts';
import {useNotify} from '../presentation/notifications';
import {ProductSubmission} from './mutations';
import {sourceStatus,type ProjectSource} from './project-source';
import * as UI from '../presentation';

export function ProductServiceFiles({admission,location,provider}:{admission:ServiceAdmission;location:ServiceLocation;provider:ProjectSource}) {
  const [query,setQuery] = useState(''), [submission,setSubmission] = useState('');
  const heading = useRef<HTMLHeadingElement>(null), directory = useRef<HTMLDivElement>(null), returnPath = useRef('');
  const restoreDirectory = useRef(false), enterReader = useRef(false);
  const notify = useNotify();
  const availableProvider = provider.value?.state === 'available' && provider.value;
  const instance = availableProvider ? availableProvider.session.instanceId : '';
  const source = availableProvider ? availableProvider.source : undefined;
  const {sourceDirectory:folder,sourcePath:path} = location;
  const key = JSON.stringify([admission.namespace,admission.generation,instance,source?.id]);
  const listing = useServiceRead(JSON.stringify([key,folder]), async () => availableProvider
    ? availableProvider.client.list({sourceId:availableProvider.source.id,directory:folder}) : undefined);
  const file = useServiceRead(JSON.stringify([key,path]), async () => availableProvider && path
    ? availableProvider.client.read({sourceId:availableProvider.source.id,path}) : undefined);
  const available = file.value?.state === 'available' ? file.value : undefined;
  const capabilities = admission.client.discovery.spaces.find(item=>item.id===location.spaceId)?.capabilities;
  const allowed = capabilities?.create && capabilities.attachmentUpload;
  const go = (change:Partial<ServiceLocation>) => {window.location.hash=serviceHref(location,change);};
  const shown = listing.value?.state === 'available' ? listing.value.entries.filter(entry=>entry.name.toLowerCase().includes(query.trim().toLowerCase())) : [];

  function selectFile(path:string) {
    returnPath.current = path;
    enterReader.current = true;
    go({sourcePath:path});
  }

  function backToDirectory() {
    if (path) returnPath.current = path;
    restoreDirectory.current = true;
    go({sourcePath:''});
  }

  useLayoutEffect(()=>{
    if (path && enterReader.current) {
      enterReader.current = false;
      heading.current?.focus({preventScroll:true});
    } else if (!path && restoreDirectory.current) {
      restoreDirectory.current = false;
      const rows = directory.current?.querySelectorAll<HTMLButtonElement>('button.file-row');
      const original = [...rows ?? []].find(row=>row.dataset.sourcePath===returnPath.current);
      (original ?? directory.current?.querySelector<HTMLInputElement>('input'))?.focus({preventScroll:true});
    }
  },[path]);

  function feedback() {
    if (!available || !instance || !source || !allowed || !admission.isCurrent()) return;
    const draftKey = JSON.stringify([admission.namespace,location.spaceId,'']);
    const draft = feedbackSubmissions.get(draftKey) ?? newSubmission();
    if (draft.attempt || draft.pendingUploads) {notify('请先核对原提交或完成附件处理。',{tone:'error'});return;}
    const sourceKey = JSON.stringify([instance,source.id,path,available.version]);
    const previous = draft.conversations.find(item=>item.comments.some(comment=>comment.attachments.some(resource=>resource.sourceKey===sourceKey)));
    if (previous) {setSubmission(previous.id);return;}
    const conversation = newConversation();
    conversation.title = path;
    try {conversation.comments[0].attachments = [newAttachment({...sourceSnapshotAttachment({instanceId:instance,sourceId:source.id,path,...available}),sourceKey})];}
    catch (error) {notify(error instanceof Error ? error.message : '无法添加源码附件',{tone:'error'});return;}
    const empty = draft.conversations.length===1 && !draft.conversations[0].title && !draft.conversations[0].target
      && !draft.conversations[0].comments.some(c=>c.body||c.target||c.attachments.length||c.contextRefs.length);
    feedbackSubmissions.set(draftKey,{...draft,conversations:empty?[conversation]:[...draft.conversations,conversation]});
    setSubmission(conversation.id);
  }

  if (!availableProvider) return <div className="area-page"><UI.PageHeading title="项目源码"/>
    <UI.ProviderBoundary title={sourceStatus[provider.state]} actions={provider.state!=='checking' && <UI.Button onClick={provider.refresh}>重新发现</UI.Button>}/>
  </div>;

  return <div className="area-page project-source-page">
    <UI.PageHeading title="项目源码" actions={<UI.IconButton label="刷新目录和文件" onClick={()=>{listing.refresh();file.refresh();}}><RefreshCw/></UI.IconButton>}/>
    <div className="project-source-workspace" data-ui-layout="files-workspace" data-file-open={!!path}>
      <div className="project-source-directory" ref={directory}>
        <UI.FileDirectory source={null} query={query} onQueryChange={setQuery} caption={folder}>
          {folder!=='.' && <UI.FileRow name="上级目录" onSelect={()=>{setQuery('');go({sourceDirectory:folder.includes('/')?folder.slice(0,folder.lastIndexOf('/')):'.',sourcePath:''});}}/>}
          {listing.refreshing ? <p className="workbench-inline-state" role="status">正在读取目录…</p>
            : listing.error || listing.value?.state==='unavailable'
              ? <UI.ProviderBoundary title="目录读取失败" description={listing.error||(listing.value?.state==='unavailable'?listing.value.message:undefined)} actions={<UI.Button onClick={provider.refresh}>重新发现来源</UI.Button>}/>
              : shown.length ? shown.map(entry=><UI.FileRow key={entry.path} name={entry.name+(entry.kind==='directory'?'/':'')}
                selected={path===entry.path} sourcePath={entry.path} onSelect={()=>entry.kind==='directory'
                  ? (setQuery(''),go({sourceDirectory:entry.path,sourcePath:''})) : selectFile(entry.path)}/>)
              : <p className="workbench-inline-state">{query.trim()?'没有匹配的文件':'此目录为空'}</p>}
          {listing.value?.state==='available' && !listing.value.complete && <p className="workbench-inline-state" role="status">仅显示部分文件</p>}
        </UI.FileDirectory>
      </div>
      <section className="project-source-reader" aria-labelledby="project-source-title" data-ui-block="file-reader">
        <header>
          <UI.IconButton label="返回文件目录" className="project-source-back" onClick={backToDirectory}><ArrowLeft/></UI.IconButton>
          <h2 id="project-source-title" ref={heading} tabIndex={-1} title={path}>{path||'文件内容'}</h2>
          {available && allowed && <UI.Button variant="primary" onClick={feedback}>反馈此文件</UI.Button>}
        </header>
        {!path ? <div className="project-source-empty"><FileCode2 aria-hidden="true"/><p>选择文件</p></div>
          : file.refreshing ? <p className="workbench-inline-state" role="status">正在读取文件…</p>
          : file.error || file.value?.state==='unavailable' ? <UI.ProviderBoundary title="文件读取失败"
            description={file.error||(file.value?.state==='unavailable'?file.value.message:undefined)} actions={<UI.Button onClick={file.refresh}>重试</UI.Button>}/>
          : available && <><p className="project-source-version" title={available.version}>只读 · 当前磁盘版本</p>
            <pre className="project-source-code" tabIndex={0} aria-label="文件内容">{available.content}</pre></>}
      </section>
    </div>
    {submission && <ProductSubmission admission={admission} location={location} initialConversationId={submission} open onOpenChange={open=>{if(!open)setSubmission('');}} changed={()=>{}}/>}
  </div>;
}
