import {useVisibleToolRegions} from '../layouts/studio-layout.js';
import {usePageIds} from '../../automation.js';
/** @aiPurpose Global presentation controls; all editing and effects stay in the native owners. */
import { Button } from "@dancingai/ui";
import {StudioTool as IconButton, StudioLink} from "../../context-workspace/studio-controls.js";
import { CircleDot, ExternalLink, MousePointer2, MessageSquare, ChevronDown, ChevronRight, Code, Layers, Paintbrush, Boxes, Type } from "lucide-react";
import type { Ref } from "react";
/** The standard launcher is shared by local and Runtime hosts; optional actions
 * describe actual host capabilities rather than supplying synthetic authority. */
/** @aiPurpose Expose available inspection tools by subject. @aiUsage Callbacks open host-owned panels and never install providers. */
export function StandardLauncher({
  feedbackOpen,
  htmlOpen,
  runtimeOpen,
  runtimeStatus,
  cssOpen,
  feedbackDisabled,
  picking,
  runtime,
  onPick,
  onCollapse,
  onIdeas,
  onHtml,
  onRuntime,
  onCss,
  onObjects, objectsOpen, onTextPick, textPicking,
}: {
  feedbackOpen: boolean;
  htmlOpen: boolean;
  runtimeOpen?: boolean;
  runtimeStatus?: string | undefined;
  cssOpen?: boolean;
  feedbackDisabled?: boolean;
  picking: boolean;
  runtime: boolean;
  onPick(): void;
  onCollapse(): void;
  onIdeas(): void;
  onHtml(): void;
  onRuntime?(): void;
  onCss?(): void;
  onObjects?(): void; objectsOpen?: boolean; onTextPick?():void; textPicking?:boolean;
}) {
  const ids = usePageIds();
  const {inspect, compose} = useVisibleToolRegions();
  return (
    <>
      <div {...ids('toolbar-selection')} className="dv-picker-split" role="group" aria-label="选择方式"><IconButton {...ids('toolbar-pick')} className="dv-light-pick" label={picking ? "取消选择" : runtime ? "选择组件" : "选择 HTML 元素"} title={runtime ? "选择组件并反馈" : "选择 HTML 元素并反馈"} variant="quiet" aria-pressed={picking} aria-keyshortcuts="Alt+Shift+C" onClick={onPick}><MousePointer2 size={16} aria-hidden="true" /></IconButton>{onTextPick&&<IconButton {...ids('toolbar-pick-text')} label="选择页面文字" title="选择页面文字加入反馈" aria-pressed={textPicking} onClick={onTextPick}><Type size={13}/></IconButton>}</div>
      <IconButton {...ids('toolbar-feedback')} label="反馈" disabled={feedbackDisabled} variant="quiet" aria-controls={ids("panel-feedback").id} aria-pressed={feedbackOpen} aria-expanded={compose && feedbackOpen} onClick={onIdeas}><MessageSquare size={16} aria-hidden="true" /></IconButton>
      <IconButton {...ids('toolbar-html')} label="HTML Inspection" variant="quiet" aria-controls={ids("panel-html").id} aria-pressed={htmlOpen} aria-expanded={inspect && htmlOpen} onClick={onHtml}><Code size={16} aria-hidden="true" /></IconButton>
      {onRuntime && <IconButton {...ids('toolbar-runtime')} label="React / Runtime Inspection" title={`React / Runtime Inspection${runtimeStatus ? ` · ${runtimeStatus}` : ""}`} variant="quiet" aria-controls={ids("panel-runtime").id} aria-pressed={runtimeOpen} aria-expanded={inspect && runtimeOpen} onClick={onRuntime}><Layers size={16} aria-hidden="true" /></IconButton>}
      {onCss && <IconButton {...ids('toolbar-css')} label="CSS" variant="quiet" aria-controls={ids("panel-css").id} aria-pressed={cssOpen} aria-expanded={inspect && cssOpen} onClick={onCss}><Paintbrush size={16} aria-hidden="true" /></IconButton>}
      {onObjects&&<IconButton {...ids('toolbar-objects')} label="对象与数据" variant="quiet" aria-controls={ids("panel-objects").id} aria-pressed={objectsOpen} aria-expanded={inspect && objectsOpen} onClick={onObjects}><Boxes size={16}/></IconButton>}
      <IconButton {...ids('toolbar-collapse')} label="收起 Inspection" variant="quiet" onClick={onCollapse}><ChevronDown size={16} aria-hidden="true" /></IconButton>
    </>
  );
}
/** @aiPurpose Reveal the single toolbar without opening panels or starting a picker. @aiUsage Render only while the page tools are collapsed. */
export function CollapsedLauncher({ runtime, notice, launcherRef, onExpand }: { runtime: boolean; notice: boolean; launcherRef: Ref<HTMLButtonElement>; onExpand(): void }) {
  const ids = usePageIds();
  return <IconButton {...ids('toolbar-expand')} ref={launcherRef} className="dv-light-ring" label="展开 Inspection" title="展开 DancingAI 工具栏" data-picker={runtime ? "runtime" : "html"} aria-expanded={false} data-has-notice={notice} onClick={onExpand}><CircleDot aria-hidden="true" /></IconButton>;
}
export interface InlineTarget { label: string; basis: "runtime" | "html"; id: string; scopeKey?: string; }
export function InlineSubject({ target, stale, details, onDetails }: { target?: InlineTarget; stale: boolean; details: boolean; onDetails(): void }) {
  const ids = usePageIds();
  return (
    <header {...ids('feedback-inline-subject')} className="dv-inline-subject">
      {target ? <Button {...ids('feedback-inline-details')} variant="quiet" className="dv-inline-target" aria-label="对象资料" aria-expanded={details} onClick={onDetails}><ChevronRight aria-hidden="true" /><strong title={target.label}>{target.label}</strong><small>{target.basis === "runtime" ? "Runtime" : "HTML"}</small></Button> : <strong>意见</strong>}
      {stale && <small role="status">原对象已失效 · 引用保留</small>}
    </header>
  );
}

/** One management action shared by SDK and Runtime presentations. */
export function ManagementLink({ url }: { url: string }) { const ids = usePageIds();
  return <StudioLink {...ids('toolbar-manage-feedback')} className="hui-button hui-icon-button" label="打开反馈管理页" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" /></StudioLink>; }
