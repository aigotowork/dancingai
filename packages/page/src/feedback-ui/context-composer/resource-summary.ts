/** @aiPurpose Project captured files as task facts without changing their original bytes. */
import type {BrowserReactDetail} from '@dancingai/inspection/react';
import type {PromptResource} from './contracts.js';
import {resourceText} from './model.js';
import {promptFields, promptRecord, promptValue} from './prompt-values.js';
import {summarizeInspectionMaterial, cssPromptText} from './inspection-summary.js';
import {promptGap} from './prompt-gaps.js';
import {componentPropsSummary, sourceLocation, sourceSummary} from './component-summary.js';

const routineGaps = new Set([
  '未安装源码插桩：没有源码位置、Hook 变量名和稳定源码定位。',
  '当前组件没有构建提供的定义位置；只读 React 观察不提供 Hook 变量名或稳定源码定位。',
  '未取得 renderer 版本证据；当前仅通过 Fiber 结构探测，状态按槽位展示。',
  '本次未请求画布图片。',
]);
function reactDetail(value: unknown): value is BrowserReactDetail {
  return promptRecord(value) && promptRecord(value.component) && typeof value.component.displayName === 'string' && 'props' in value &&
    Array.isArray(value.slots) && value.slots.every(slot => promptRecord(slot) && Number.isSafeInteger(slot.index) && 'preview' in slot);
}
/** Project stored resources as facts; the original JSON and pixels remain untouched. */
export function summarizePromptResource(resource: PromptResource, limit: number) {
  let content = resourceText(resource, Math.max(80, limit)), label: string | undefined, image = false;
  let gaps: readonly string[] = resource.gaps ?? [];
  if (/application\/json(?:;|$)/i.test(resource.mediaType) || /\.json$/i.test(resource.name)) {
    try {
      const value: unknown = JSON.parse(resourceText(resource, 8 * 1024 * 1024) ?? '');
      const inspection = summarizeInspectionMaterial(value, resource.sourceEvidence);
      if (inspection) {
        ({label, content} = inspection);
        gaps = [];
      } else if (reactDetail(value)) {
        label = `React component ${value.component.displayName}`;
        content = [sourceSummary(sourceLocation(value.component.source), resource.sourceEvidence), componentPropsSummary(value.props), ...(value.state === undefined ? [] : [`State: ${promptFields(value.state)}`]),
          ...(value.slots.length ? [`State slots: ${value.slots.slice(0, 8).map(slot => `[${slot.index}]=${promptValue(slot.preview)}`).join('; ')}${value.slots.length > 8 ? '; …[omitted]' : ''}`] : [])].join('\n');
        gaps = [...gaps, ...(Array.isArray(value.gaps) ? value.gaps : [])];
      } else if (promptRecord(value) && value.kind === 'canvas-object' && promptRecord(value.node) && promptRecord(value.scene)) {
        label = `${String(value.scene.library ?? 'Canvas')} object ${String(value.node.label ?? value.node.type ?? '')}`;
        content = [`Canvas: ${String(value.scene.label ?? '')}`, `Properties: ${promptFields(value.properties)}`].join('\n');
        image = typeof value.screenshot === 'string';
        if (Array.isArray(value.gaps)) gaps = [...gaps, ...value.gaps.filter((gap): gap is string => typeof gap === 'string')];
      } else content = promptFields(value);
    } catch {
      // Invalid/user text is still useful as an excerpt; never rewrite stored bytes.
    }
  }
  if (resource.source === 'console' && content) {
    const metadata = new Set([`Page: ${resource.page?.url}`, `Captured: ${resource.capturedAt}`]);
    content = content.split(/\r?\n/).filter(line => !metadata.has(line)).join('\n').trim();
  }
  if (resource.name === 'inspection-css.txt' && content) {
    label = 'CSS styles';
    content = cssPromptText(content, gaps);
    gaps = [];
  }
  return {label, content, image, gaps: [...new Set(gaps.filter(gap => !routineGaps.has(gap)).map(promptGap))]};
}
