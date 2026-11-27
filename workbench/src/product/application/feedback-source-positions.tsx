/** @aiPurpose Present resolved feedback coordinates without adding a source browser. */
import {feedbackSourceCaptureSchema, sourceBuildSchema, type FeedbackSourcePositions, type SourceBuild} from '@dancingai/api/feedback';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceHref, type ServiceLocation} from '../../service-feedback/navigation';
import {useServiceRead} from '../../service-feedback/use-service-read';
import type {FeedbackSubjectView} from '../model/feedback';

const agentMissing = {'no-position': 'No source coordinates captured', 'no-build': 'Build identity missing', 'unregistered-project': 'Source mapping not configured for this project',
  'missing-build': 'Waiting for this build’s source map', 'unknown-script': 'Script not in this build’s manifest', unmapped: 'No mapping at this position', unavailable: 'Source mapping unavailable'};

const missing = { 'no-position': '未采集到源码坐标', 'no-build': '缺少构建标识', 'unregistered-project': '项目未配置映射',
  'missing-build': '等待上传此构建的映射', 'unknown-script': '脚本不在此构建的清单中', unmapped: '此行列没有映射', unavailable: '映射暂不可用'};

/** @aiPurpose Load positions after the selected body is available. @aiUsage Give a new revision to refresh after publishing a missing build. */
export function useFeedbackSourcePositions(admission: ServiceAdmission, item: FeedbackSubjectView | undefined, revision: number) {
  const record = item?.source.record;
  const marker = record?.state === 'valid' ? record.record.metadata.feedbackService as {sourceCapture?: unknown; sourceBuild?: unknown} | undefined : undefined;
  const needed = feedbackSourceCaptureSchema.safeParse(marker?.sourceCapture).success;
  const build = sourceBuildSchema.safeParse(marker?.sourceBuild).data;
  const key = needed && item ? JSON.stringify([admission.generation, item.source.spaceId, item.address, revision]) : '';
  const read = useServiceRead(key, signal => key && item ? admission.client.readFeedbackSourcePositions({spaceId: item.source.spaceId, feedbackId: item.address}, {signal}) : Promise.resolve(undefined));
  return {needed, build, ...read};
}

/** @aiPurpose Use the same readable location in Workbench and copied Agent context. @aiUsage Omit the display section for legacy feedback with no source capture. */
export function describeSourcePosition({markerId, build, outcome}: FeedbackSourcePositions['positions'][number], language: 'ui' | 'agent' = 'ui') {
  const origin = build ? ` (${build.projectId} / ${build.buildId})` : '';
  if (outcome.state !== 'located') return `[#${markerId}] ${(language === 'agent' ? agentMissing : missing)[outcome.state]}${origin}`;
  const {file, line, column} = outcome.location;
  return `[#${markerId}] ${file}:${line}${column === undefined ? '' : `:${column + 1}`}${origin}`;
}

/** @aiPurpose Render compact per-marker positions and actionable missing-map feedback. @aiUsage Use alongside selected feedback contents. */
export function FeedbackSourcePositionsBlock({read,location}: {read: ReturnType<typeof useFeedbackSourcePositions>; location: ServiceLocation}) {
  if (!read.needed && !read.build) return null;
  const positions = read.value?.positions;
  function buildLink(build:SourceBuild) {
    return serviceHref(location,{area:'source-builds',sourceBuildId:build.buildId,sourceProjectId:build.projectId});
  }
  return <div className="feedback-source-positions" aria-label="源码定位">
    {read.build && <small><a className="source-build-link" href={buildLink(read.build)}>源码版本：{read.build.buildId}</a></small>}
    {positions?.length ? positions.map((position, index) => <small key={index}>{describeSourcePosition(position)}{position.build &&
      (!read.build || position.build.buildId !== read.build.buildId || position.build.projectId !== read.build.projectId) &&
      <> · <a className="source-build-link" href={buildLink(position.build)}>查看版本</a></>}</small>)
      : read.needed && <small role="status">{read.error ? '源码定位暂不可读取' : read.refreshing ? '正在定位源码…' : '未找到源码位置'}</small>}
    {read.needed && (read.error || positions?.some(item => item.outcome.state === 'missing-build' || item.outcome.state === 'unavailable')) && <button type="button" onClick={read.refresh}>重新定位</button>}
  </div>;
}
