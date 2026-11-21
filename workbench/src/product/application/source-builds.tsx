/** @aiPurpose Read version publication status for the project attached to the admitted space. */
import {useState} from 'react';
import {Archive, GitBranch, RefreshCw, Search} from 'lucide-react';
import {Empty} from '@dancingai/ui';
import {ServiceConnectionError, sourceBuildSchema, type SourceBuildCursor, type SourceBuildSummary, type SourceBuildFeedbackProgress} from '@dancingai/api/feedback';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceHref, type ServiceLocation} from '../../service-feedback/navigation';
import {useServiceRead} from '../../service-feedback/use-service-read';
import {Button, IconButton, PageHeading, Status} from '../presentation/ui';
import {useSourceBuildClosure} from './source-build-closure';

const buildIdSchema = sourceBuildSchema.shape.buildId;
const date = new Intl.DateTimeFormat('zh-CN', {dateStyle:'medium', timeStyle:'short'});
function relatedFeedback(location: ServiceLocation, {projectId,buildId}: Pick<SourceBuildSummary,'projectId'|'buildId'>) {
  return serviceHref(location,{area:'feedback',collection:'annotations',sourceProjectId:projectId,sourceBuildId:buildId,
    feedbackId:'',conversationId:'',page:1,filter:{queue:'all',search:''}});
}

export function ProductSourceBuilds({admission,location}:{admission:ServiceAdmission; location:ServiceLocation}) {
  return <SourceBuildCatalogue key={JSON.stringify([location.spaceId,location.sourceBuildId,location.sourceProjectId])} admission={admission} location={location}/>;
}

function SourceBuildCatalogue({admission,location}:{admission:ServiceAdmission;location:ServiceLocation}) {
  const {spaceId,sourceBuildId:buildId,sourceProjectId:expectedProject} = location;
  const [query,setQuery] = useState(buildId), [pages,setPages] = useState<SourceBuildCursor[]>([]), [revision,setRevision] = useState(0);
  const closure=useSourceBuildClosure({admission,spaceId,changed:()=>setRevision(value=>value+1)});
  const cursor = pages.at(-1);
  const invalid = !!buildId && !buildIdSchema.safeParse(buildId).success;
  const key = JSON.stringify([admission.namespace,spaceId,buildId,cursor]);
  const read = useServiceRead(key, async signal => {
    if (invalid) return;
    try {
      return await admission.client.readSourceBuilds({spaceId, ...(buildId ? {buildId} : cursor ? {cursor} : {})}, {signal});
    } catch (error) {
      if (error instanceof ServiceConnectionError && error.status === 404) return 'unsupported' as const;
      throw error;
    }
  });
  const value = read.value;
  const available = typeof value === 'object' && value.state === 'available' ? value : undefined;
  const mismatch = !!available && !!expectedProject && expectedProject !== available.projectId;
  const ids=available?.items.map(item=>item.buildId)??[];
  const progress=useServiceRead(JSON.stringify([admission.namespace,spaceId,available?.projectId,ids,revision]),signal=>
    available&&!mismatch&&ids.length?admission.client.readSourceBuildFeedbackProgress({spaceId,projectId:available.projectId,buildIds:ids},{signal}):Promise.resolve(undefined));
  function search(value: string) {
    const next = value.trim();
    if (!next || buildIdSchema.safeParse(next).success) {
      setQuery(next);
      setPages([]);
      if (next === buildId && !expectedProject) read.refresh();
      else window.location.hash = serviceHref(location,{sourceBuildId:next,sourceProjectId:''});
    }
  }
  const actions = <>{closure.recovery}<IconButton label="刷新源码版本" disabled={read.refreshing || invalid} onClick={read.refresh}><RefreshCw/></IconButton></>;
  return <div className="area-page source-build-page">
    <PageHeading title="源码版本" description="Source Map 发布记录" actions={actions}/>
    <section className="source-build-catalogue" aria-label="Source Map 发布记录" data-ui-block="source-build-catalogue">
      <header className="source-build-toolbar">
        <span className="source-build-project"><GitBranch aria-hidden="true"/>{available ? <code>{available.projectId}</code> : '当前工作范围'}</span>
        <form className="source-build-search" data-ui-component="source-build-search" onSubmit={event=>{event.preventDefault();search(query);}}>
          <label className="source-build-input"><Search aria-hidden="true"/><input type="search" aria-label="Source Map 版本 ID" placeholder="按版本 ID 筛选" value={query} maxLength={128} pattern="[A-Za-z0-9_\-]+" onChange={event=>setQuery(event.target.value)}/></label>
          <Button type="submit">筛选</Button>
          {(buildId || expectedProject) && <Button variant="quiet" onClick={()=>search('')}>查看全部</Button>}
        </form>
      </header>
      {invalid ? <BuildState title="版本 ID 无效"/>
        : read.refreshing ? <p className="workbench-inline-state" role="status">正在读取发布记录…</p>
        : read.error ? <BuildState title="发布记录暂不可读" error/>
        : value === 'unsupported' ? <BuildState title="当前服务未提供源码版本查询"/>
        : value?.state === 'unconfigured' ? <BuildState title="当前范围未启用 Source Map 发布"/>
        : mismatch ? <BuildState title={`当前范围不对应项目 ${expectedProject}`}/>
        : available ? <>
          {!!available.unavailable && <p className="source-build-warning workbench-inline-state" role="alert">{buildId ? '此版本的发布记录暂不可读' : `${available.unavailable} 条发布记录暂不可读`}</p>}
          {available.items.length ? <VersionTable items={available.items} location={location}
            progress={progress.value} readingProgress={progress.refreshing} action={closure.select}/> : !available.unavailable &&
            <BuildState title={buildId ? `版本 ${buildId} 未上传` : cursor ? '此页没有发布记录' : '尚无已发布版本'}
              feedbackHref={buildId ? relatedFeedback(location,{projectId:available.projectId,buildId}) : undefined}/>}
          {(pages.length > 0 || available.nextCursor) && <footer className="source-build-pagination">
            <Button variant="quiet" disabled={!pages.length} onClick={()=>setPages(current=>current.slice(0,-1))}>上一页</Button>
            <span>第 {pages.length+1} 页</span>
            <Button variant="quiet" disabled={!available.nextCursor} onClick={()=>{if(available.nextCursor)setPages([...pages,available.nextCursor]);}}>下一页</Button>
          </footer>}
        </> : null}
    </section>
    {closure.dialog}
  </div>;
}
function BuildState({title,error=false,feedbackHref}:{title:string;error?:boolean;feedbackHref?:string}) {
  return <div className="source-build-empty" role={error ? 'alert' : undefined}><Empty title={title} icon={<GitBranch/>} actions={feedbackHref && <a className="source-build-link" href={feedbackHref}>查看此版本的反馈</a>}/></div>;
}
function VersionTable({items,location,progress,readingProgress,action}:{items:SourceBuildSummary[];location:ServiceLocation;
  progress:SourceBuildFeedbackProgress|undefined;readingProgress:boolean;action:ReturnType<typeof useSourceBuildClosure>['select']}) {
  const byBuild=new Map(progress?.items.map(item=>[item.buildId,item]));
  return <div className="source-build-table-scroll" role="region" aria-label="版本表格" tabIndex={0}><table className="source-build-table" aria-label="已发布版本" data-ui-component="source-build-table">
    <thead><tr><th scope="col">版本 ID</th><th scope="col">状态</th><th scope="col">发布时间</th><th scope="col">脚本数</th><th scope="col">Git 提交</th><th scope="col">反馈（已完成 / 未完成）</th>{action&&<th scope="col">操作</th>}</tr></thead>
    <tbody>{items.map(item=>{
      const counts=byBuild.get(item.buildId), basis=progress?.complete?counts?.basis:undefined;
      const label=counts?`已完成 ${counts.finished} 条，未完成 ${counts.unfinished} 条${progress?.complete?'':'（已读范围）'}`:readingProgress?'正在读取反馈进度':'反馈进度暂不可用';
      const closeLabel=counts?`批量关闭版本 ${item.buildId} 的 ${counts.closable} 条反馈`:'';
      return <tr key={item.buildId}>
        <th scope="row"><code>{item.buildId}</code></th>
        <td><Status label="已发布" tone="success"/></td>
        <td>{item.publishedAt ? <time dateTime={item.publishedAt}>{date.format(new Date(item.publishedAt))}</time> : '未记录'}</td>
        <td>{item.scripts}</td><td>{item.commit ? <code title={item.commit}>{item.commit.slice(0,8)}</code> : '—'}</td>
        <td><a className="source-build-link source-build-progress" href={relatedFeedback(location,item)} aria-label={`查看版本 ${item.buildId} 的反馈`} aria-description={label} title={label}>
          {counts?<>{counts.finished} / <strong>{counts.unfinished}</strong>{!progress?.complete&&'（已读）'}</>:readingProgress?'…':'查看反馈'}
        </a></td>
        {action&&<td>{basis&&counts&&counts.closable>0&&<IconButton variant="quiet" label={closeLabel} title={`关闭 ${counts.closable} 条反馈`}
          onClick={()=>action({build:{projectId:item.projectId,buildId:item.buildId},count:counts.closable,basis})}><Archive/></IconButton>}</td>}
      </tr>;
    })}</tbody>
  </table></div>;
}
