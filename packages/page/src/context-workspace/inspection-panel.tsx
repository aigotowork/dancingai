import {usePageIds} from '../automation.js';
import {StudioTool as IconButton} from './studio-controls.js';
import {ToolPanelTools} from '../v2/layouts/studio-layout.js';
import type { PageDesignContextOptions } from "../design-context/contracts.js";
import {InspectionStudioPanel} from './studio-panel.js';
import {RuntimeValues} from './runtime-values.js';
import {createRuntimeInspectionProvider} from './provider.js';
import {captureRuntimeContext} from './capture.js';
import {captureStudioRuntimeScreenshot} from './studio-capture.js';
/** @aiPurpose Own Runtime picking, persistent exploration and lazily displayed selected-object details. */
import { Button,  Badge, Empty } from "@dancingai/ui";
import { bindAnchoredPopover } from "@dancingai/ui/dom";
import { Crosshair, Copy, ListTree, MousePointer2 } from "lucide-react";
import { COMPONENT_INVENTORY_OBSERVATION_CAPABILITY } from "@dancingai/inspection-contracts/protocol";
import { useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type Ref } from "react";
import type { PageInspectionController } from "../inspection-ui/control/index.js";
import type { PageControlSnapshotAdapter } from "../inspection-ui/presentation/index.js";
import { RuntimeWorkspace } from "../v2/investigation/presentation/workspace.js";
import type { PageComponentPresentation, PageV2Scope } from "../v2/contracts.js";
import { useComponentLayout } from "../v2/component-layout.js";
import { InspectionCopyActions, type InspectionActionHandle, type InspectionActionPorts } from "./copy-actions.js";
import { useCopyNotice, type InspectionPickCallbacks, type InspectionPickHandle } from "./interaction.js";
import { InventoryModeControl, type RuntimeInventoryMode } from "./inventory-observation/mode.js";
import { InventoryObservationDetails } from "./inventory-observation/details.js";

/** @aiPurpose Retain exploration across picking and compact transitions. @aiUsage External callbacks borrow the native picker without opening details. */
export function InspectionPanel({
  scope,
  document,
  open,
  compact = false,
  active = open,
  controller,
  adapter,
  onAddLocal,
  onComponentStructure,
  retain,
  onAddRetained,
  onBeforePick,
  onAddResource,
  onStudioActions,
  designContext,
  ref,
}: { designContext?: PageDesignContextOptions; scope: PageV2Scope | null; document: Document; open: boolean; controller: PageInspectionController; adapter: PageControlSnapshotAdapter; active?: boolean; compact?: boolean; onBeforePick?(): void; ref?: Ref<InspectionPickHandle>; onComponentStructure?(id: string): void } & InspectionActionPorts) {
  const container = useRef<HTMLDivElement>(null); const compactContainer = useRef<HTMLDivElement>(null), externalPick = useRef<InspectionPickCallbacks | undefined>(undefined); const snapshot = useSyncExternalStore(adapter.subscribe, adapter.getSnapshot, adapter.getSnapshot); const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [inventoryChoice, setInventoryChoice] = useState<{ scopeKey: string | null; mode: RuntimeInventoryMode }>({ scopeKey: scope?.key ?? null, mode: "fresh" }); const inventoryMode = inventoryChoice.scopeKey === (scope?.key ?? null) ? inventoryChoice.mode : "fresh";
  const observationAvailable = !!scope?.isCurrent() && scope.capabilities.includes(COMPONENT_INVENTORY_OBSERVATION_CAPABILITY); const actions = useRef<InspectionActionHandle>(null), referenceRequested = useRef<string | undefined>(undefined); const showCopied = useCopyNotice(); const selectionButton = useRef<HTMLButtonElement>(null);
  const pickFocusReturn = useRef<{ scope: PageV2Scope; pending: boolean } | undefined>(undefined); const previousSelection = useRef<{ scope: PageV2Scope; id: string | null } | null>(null);
  // Restoring readable selection after cancellation does not renew its painting intent.
  const restoredSelection = useRef<{ scope: PageV2Scope; id: string } | null>(null);
  const cancelledPick = useRef(false); const presentation = useRef<PageComponentPresentation | undefined>(undefined); const paintingSelection = useRef<{ scope: PageV2Scope; id: string } | null>(null); const presentationEpoch = useRef(0); const selectionRead = useRef<{ scope: PageV2Scope; id: string; cancelled: boolean } | null>(null);
  const [selectionIntent, setSelectionIntent] = useState(0); const wasSelecting = useRef(false); const ownedPick = useRef(false); const pickEpoch = useRef(0); const selectedId = snapshot.componentId ?? undefined; const picking = snapshot.task === "inspect-selecting";
  useEffect(()=>{if(!scope?.frameTarget)return;document.dispatchEvent(new document.defaultView!.CustomEvent('dancingai:pick-state',{detail:{active:picking,kind:'component'}}));return()=>{document.dispatchEvent(new document.defaultView!.CustomEvent('dancingai:pick-state',{detail:{active:false,kind:'component'}}));};},[document,scope?.frameTarget,picking]);
  function releasePresentation() { presentationEpoch.current++; presentation.current?.dispose(); presentation.current = undefined; }
  function dismissPresentation() {
    const painting = paintingSelection.current;
    if (scope && selectedId) restoredSelection.current = { scope, id: selectedId };
    else if (painting) restoredSelection.current = painting;
    paintingSelection.current = null;
    releasePresentation();
  }
  function cancelPick() {
    const current = controller.getSnapshot(); const read = selectionRead.current;
    if (!ownedPick.current && current.task !== "inspect-selecting" && !paintingSelection.current && !read) return;
    dismissPresentation();
    if (scope && current.componentId) restoredSelection.current = { scope, id: current.componentId };
    if (read) { read.cancelled = true; restoredSelection.current = { scope: read.scope, id: read.id }; }
    if (!ownedPick.current && current.task !== "inspect-selecting") return;
    pickEpoch.current++;
    cancelledPick.current = true;
    ownedPick.current = false;
    controller.cancelReview();
    if (!wasSelecting.current) { externalPick.current?.onFinish(); externalPick.current = undefined; }
  }
  useImperativeHandle(ref, () => ({ startPick: (callbacks) => { if ((callbacks || (active && open)) && !ownedPick.current && !picking && scope?.isCurrent()) void startPick(callbacks); }, cancelPick }));
  const provider = useMemo(() => scope ? createRuntimeInspectionProvider(scope, document) : undefined, [scope, document]);

  useEffect(() => {
    // Only a real picker confirmation renews intent; the later cancelled-summary
    // result arrives after wasSelecting has already been retired below.
    if (!picking && wasSelecting.current && !cancelledPick.current && snapshot.task === "inspect-result") restoredSelection.current = null;
    const restored = restoredSelection.current;
    if (restored && (restored.scope !== scope || (selectedId && restored.id !== selectedId))) restoredSelection.current = null;
    if (!open || !active || picking || !scope?.isCurrent()) {
      if (paintingSelection.current) dismissPresentation(); else releasePresentation();
      return;
    }
    if (!selectedId || selectionRead.current) return;
    if (restoredSelection.current?.scope === scope && restoredSelection.current.id === selectedId) return;
    void highlight(selectedId);
    return releasePresentation;
  }, [selectedId, scope, open, active, picking, selectionIntent]);
  useEffect(() => {
    if (!picking && (wasSelecting.current || (cancelledPick.current && !snapshot.busy))) {
      wasSelecting.current = false;
      const cancelled = cancelledPick.current;
      cancelledPick.current = false;
      ownedPick.current = false;
      const callbacks = externalPick.current;
      externalPick.current = undefined;
      const focus = pickFocusReturn.current;
      if (focus && !callbacks && open && active && focus.scope === scope) focus.pending = true; else pickFocusReturn.current = undefined;
      const restore = previousSelection.current;
      previousSelection.current = null;
      if (snapshot.task === "idle" && restore?.id && scope && restore.scope === scope && scope.isCurrent()) {
        restoredSelection.current = { scope, id: restore.id };
        const epoch = pickEpoch.current;
        void controller.selectComponent(restore.id, "inspect").catch((reason) => { if (epoch === pickEpoch.current && scope.isCurrent()) setError(reason instanceof Error ? reason.message : "无法恢复原选择。"); });
      }
      if (!cancelled && snapshot.task === "inspect-result" && snapshot.componentId) callbacks?.onSelect(snapshot.componentId);
      callbacks?.onFinish();
    } else if (picking) wasSelecting.current = true;
  }, [picking, snapshot.task, snapshot.busy, scope, open, active]);
  useEffect(() => {
    const intent = pickFocusReturn.current;
    if (!intent) return;
    if (!open || !active || intent.scope !== scope || !scope?.isCurrent()) { pickFocusReturn.current = undefined; return; }
    if (!intent.pending || picking) return;
    const button = selectionButton.current, current = controller.getSnapshot();
    // Cancellation above may just have started an asynchronous summary restore.
    // Check the latest controller as well as this commit's actual enabled button.
    if (button && !button.disabled && !current.busy && (current.canStartInspect || current.canRetryInspect)) { pickFocusReturn.current = undefined; button.focus(); return; }
    // A deliberate focus change while waiting supersedes automatic return.
    const moved = () => { if (pickFocusReturn.current === intent) pickFocusReturn.current = undefined; };
    document.addEventListener("focusin", moved, true);
    return () => document.removeEventListener("focusin", moved, true);
  }, [open, active, scope, picking, snapshot.task, snapshot.busy, snapshot.canStartInspect, snapshot.canRetryInspect, controller, document]);
  useEffect(() => { setNotice(""); }, [scope?.key, selectedId]);

  useEffect(() => {
    if (!picking && !ownedPick.current && (!open || !active)) return;
    const view = document.defaultView!;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229) return;
      if (!ownedPick.current && controller.getSnapshot().task !== "inspect-selecting") {
        // An idle Escape withdraws only this Page's paint. Editors/disclosures still
        // receive the key and retain their own Escape behavior.
        if (open && active) cancelPick();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      cancelPick();
    };
    view.addEventListener("keydown", escape, true);
    return () => view.removeEventListener("keydown", escape, true);
  }, [picking, snapshot.busy, selectedId, scope, open, active, controller, document]);
  useEffect(() => { if ((!open || !active) && !externalPick.current) cancelPick(); }, [open, active, controller]);
  useEffect(() => () => { pickFocusReturn.current = undefined; releasePresentation(); selectionRead.current = null; if (ownedPick.current || controller.getSnapshot().task === "inspect-selecting") controller.cancelReview(); externalPick.current?.onFinish(); externalPick.current = undefined; }, [controller]);

  const selected = snapshot.component;
  const taskProps = scope ? { scope, component: selected ?? null, target: null, onSelectComponent: async (id: string) => { await selectComponent(id); }, onOpenIssue: () => setNotice("检查记录已保存。") } : null;

  async function startPick(callbacks?: InspectionPickCallbacks) {
    if (!scope?.isCurrent() || (!snapshot.canStartInspect && !snapshot.canRetryInspect)) return;
    pickFocusReturn.current = !callbacks && scope ? { scope, pending: false } : undefined;
    onBeforePick?.();
    externalPick.current = callbacks;
    ownedPick.current = true;
    cancelledPick.current = false;
    dismissPresentation();
    selectionRead.current = null;
    const epoch = ++pickEpoch.current;
    previousSelection.current = { scope, id: snapshot.componentId };
    setError("");
    try { await controller.startInspect(); if (epoch !== pickEpoch.current) return; if (!wasSelecting.current && controller.getSnapshot().task !== "inspect-selecting") { ownedPick.current = false; externalPick.current?.onFinish(); externalPick.current = undefined; } } catch (reason) {
      if (epoch !== pickEpoch.current) return;
      ownedPick.current = false;
      setError(reason instanceof Error ? reason.message : "组件选择失败。");
      externalPick.current?.onFinish();
      externalPick.current = undefined;
    }
  }
  async function selectComponent(id: string) {
    if (!scope?.isCurrent()) return false;
    const intent = { scope, id, cancelled: false };
    selectionRead.current = intent;
    dismissPresentation();
    try {
      await controller.selectComponent(id, "inspect");
      if (selectionRead.current !== intent || !scope.isCurrent()) return false;
      if (intent.cancelled) { restoredSelection.current = { scope, id }; return false; }
      const result = controller.getSnapshot();
      if (result.task === "inspect-result" && result.componentId === id) { restoredSelection.current = null; setSelectionIntent((value) => value + 1); return true; }
      if (result.task === "command-error") throw Error(result.message ?? '无法读取所选组件。');
      return false;
    } catch (reason) { if (selectionRead.current === intent && !intent.cancelled && scope.isCurrent()) throw reason; return false; } finally { if (selectionRead.current === intent) selectionRead.current = null; }
  }
  async function highlight(id: string, announce = false) {
    if (!scope?.isCurrent()) return;
    releasePresentation();
    paintingSelection.current = { scope, id };
    const epoch = presentationEpoch.current;
    try {
      if (scope.acquireComponentPresentation) { const owned = scope.acquireComponentPresentation(); if (!owned) throw new Error("当前页面无法取得组件呈现权限。"); presentation.current = owned; await owned.highlightComponent(id); } else {
        // ID-only legacy RPC paints a shared pin that this Page cannot release.
        // Readable selection remains usable; painting requires an owned lifetime.
        throw new Error("当前 Runtime 不支持可撤销高亮，请更新 Runtime；组件资料仍可查看。");
      }
      if (announce && epoch === presentationEpoch.current && scope.isCurrent()) setNotice("高亮请求已处理；若未见框，请检查组件是否有当前可见范围。");
    } catch (reason) { if (epoch === presentationEpoch.current && scope.isCurrent()) setNotice(reason instanceof Error ? reason.message : "当前页面无法定位该组件。"); }
  }
  async function locate(id: string) { if (!open || !active || picking || !scope?.isCurrent()) return; restoredSelection.current = null; await highlight(id, true); }
  const ids = usePageIds();
  return <>
    <ToolPanelTools active={active}>
      <IconButton {...ids('runtime-pick')} ref={selectionButton} label={picking ? '取消组件选择' : '选择 Runtime 组件'} aria-pressed={picking} aria-keyshortcuts="Alt+Shift+C" disabled={!picking && !snapshot.canStartInspect && !snapshot.canRetryInspect} onClick={() => picking ? cancelPick() : void startPick()}><MousePointer2 size={14}/></IconButton>
      <InventoryModeControl value={inventoryMode} available={observationAvailable} active={open && active} disabled={picking || !scope?.isCurrent()} onChange={mode=>setInventoryChoice({scopeKey:scope?.key??null,mode})}/>
    </ToolPanelTools>
    {picking && <div {...ids('runtime-picking')} className="dv-inspection-picking" role="status">移动高亮 · 点击确认 · Esc 取消</div>}
    {(error || snapshot.task === 'command-error' && snapshot.retryMode === 'inspect' && snapshot.message) && <p className="dv-studio-error" role="alert">{error || snapshot.message}</p>}
    {notice && <p className="dv-studio-error" role="status">{notice}</p>}
    {provider && scope && inventoryMode==='observation' && <RuntimeObservationPanel scope={scope} document={document} open={open && active && !picking && !compact} selectedId={selectedId} onSelect={id=>{void selectComponent(id).catch(reason=>setError(String(reason)));}} onLocate={id=>{void locate(id);}}/>}
    {provider && scope && <div {...ids('runtime-content')} className="dv-studio-content-mount hui-tool-mount" hidden={picking || compact || inventoryMode==='observation'}><InspectionStudioPanel document={document} provider={provider} nodeId={selectedId} active={open && active && !picking && !compact && inventoryMode==='fresh'}
      onSelect={selectComponent}
      onHover={id => {if(selectionRead.current)return;if(id ?? selectedId) void highlight((id ?? selectedId)!);else releasePresentation();}}
      readSnapshot={(id,signal) => captureRuntimeContext(scope,document,id,signal)}
      {...(selected?.source ? {selectedSource:selected.source} : {})}
      runtimeValues={(id,visible,revision) => <RuntimeValues key={JSON.stringify([scope.key,id])} scope={scope} componentId={id} active={visible} revision={revision}/>}
      captureImage={(id,role,signal) => captureStudioRuntimeScreenshot(scope,document,{type:'component',componentId:id},role,signal)}
      onAddLocal={onAddLocal} onAddRetained={onAddRetained} {...(onAddResource ? {onAddResource} : {})} {...(onStudioActions ? {onStudioActions} : {})} {...(retain ? {retain} : {})}
      {...(selected && taskProps ? {advanced:<RuntimeWorkspace key={`details:${scope.key}:${selected.id}`} {...taskProps} includeValues={false} {...(designContext ? {designContext} : {})}/>} : {})}/></div>}
    {!scope && <div className="dv-studio-empty">等待当前页面关联…</div>}
  </>;
}


/** Temporal position evidence keeps its original collector and labels; it is never presented as current geometry. */
function RuntimeObservationPanel({scope,document,open,selectedId,onSelect,onLocate}:{scope:PageV2Scope;document:Document;open:boolean;selectedId:string|undefined;onSelect(id:string):void;onLocate(id:string):void}) {
 const ids = usePageIds();
 const container=useRef<HTMLDivElement>(null),compactContainer=useRef<HTMLDivElement>(null);
 const layout=useComponentLayout(scope,document,!open,{onSelect,onLocate},container,{inventoryMode:'observation',selectedId,compactContainer,compact:false});
 useEffect(()=>{if(open&&layout.available)layout.open();else layout.stop();},[open,scope,layout.available]);
 return <section {...ids('runtime-position-observation')} className="dv-studio-panel hui-tool-column" aria-label="位置诊断工作区"><div ref={compactContainer} hidden/><div {...ids('runtime-position-tree')} ref={container} className="dv-inspection-tree" aria-label="组件结构树"/>{layout.observation&&<div className="dv-studio-reader hui-tool-reader"><InventoryObservationDetails observation={layout.observation}/></div>}{!layout.available&&<p role="status">本轮位置观察不可用；可明确选择当前位置。</p>}</section>;
}
