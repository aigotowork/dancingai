import {usePageIds} from '../../automation.js';
import {StudioTool as IconButton} from '../studio-controls.js';
import {ToolPanelTools} from '../../v2/layouts/studio-layout.js';
import {isFrameHtml} from '../../frames/html-provider.js';
import {InspectionStudioPanel} from '../studio-panel.js';
import {captureStudioHtmlScreenshot} from '../studio-capture.js';
import type { PageDesignContextOptions } from "../../design-context/contracts.js";
import { DesignSubjectCatalog, HtmlDesignReading } from "../../design-context/reading.js";
/** @aiPurpose Compose HTML exploration and host-owned picking without replacing exploration state. */
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import {  Empty } from "@dancingai/ui";
import { MousePointer2 } from "lucide-react";
import {
  createBrowserHtmlInspectionDetails,
  createBrowserStructureExploration,
} from "@dancingai/inspection/overlay";
import { CONTEXT_MAX_NODES } from "@dancingai/inspection-contracts/context";
import {type HtmlInspectionProvider} from "@icomment/sources/browser/context";
import {readFeedbackElementContext} from '../../service-feedback/source-positions.js';
import {
  ProviderCopyActions,
  type InspectionActionHandle,
  type InspectionActionPorts,
} from "../copy-actions.js";
import { createHtmlHighlight, pickHtmlElement } from "./picker.js";
import { isHtmlTool } from "./provider.js";
import type { InspectionPickCallbacks, InspectionPickHandle } from "../interaction.js";

/** A local Page may retain its original picker/selection authority while borrowing
 * the same explorer/details. This port never creates a second input controller. */
export interface HtmlInspectionSelectionPort extends InspectionPickHandle {
  readonly selectedId: string | undefined;
  readonly picking: boolean;
  select(id: string): void;
  locate(id: string): void;
}

/** @aiPurpose Preserve one explorer across compact and picking transitions. @aiUsage External pick callbacks borrow selection without opening the inspector. */
export function HtmlInspectionPanel({
  provider,
  document,
  open,
  compact = false,
  active = open,
  onAddLocal,
  retain,
  onAddRetained,
  onPicking,
  onSelection,
  onBeforePick,
  onAddResource,
  onStudioActions,
  designContext,
  selectionPort,
  ref,
}: {
  designContext?: PageDesignContextOptions;
  provider: HtmlInspectionProvider;
  document: Document;
  open: boolean;
  active?: boolean;
  compact?: boolean;
  onBeforePick?(): void;
  onPicking(picking: boolean): void;
  onSelection?(nodeId: string): void;
  ref?: Ref<InspectionPickHandle>;
  selectionPort?: HtmlInspectionSelectionPort;
} & InspectionActionPorts) {
  const container = useRef<HTMLDivElement>(null);
  const compactContainer = useRef<HTMLDivElement>(null),
    externalPick = useRef<InspectionPickCallbacks | undefined>(undefined);
  const [ownSelectedId, setOwnSelectedId] = useState<string>();
  const [ownPicking, setPicking] = useState(false),
    [error, setError] = useState("");
  const selectedId = selectionPort ? selectionPort.selectedId : ownSelectedId;
  const picking = selectionPort ? selectionPort.picking : ownPicking;
  const delegated = useRef(selectionPort);
  delegated.current = selectionPort;
  const setSelectedId = (id: string) =>
    delegated.current ? delegated.current.select(id) : setOwnSelectedId(id);
  const latest = useRef({ onPicking });
  latest.current = { onPicking };
  const actions = useRef<InspectionActionHandle>(null),
    referenceRequested = useRef<string | undefined>(undefined);
  const highlight = useRef<ReturnType<typeof createHtmlHighlight> | undefined>(undefined);
  const explorer = useRef<ReturnType<typeof createBrowserStructureExploration> | undefined>(
    undefined,
  );
  const picker = useRef<ReturnType<typeof pickHtmlElement> | undefined>(undefined);
  const selectButton = useRef<HTMLButtonElement>(null);
  const selection = useRef(selectedId);
  selection.current = selectedId;
  const selectionCallback = useRef(onSelection);
  selectionCallback.current = onSelection;
  useEffect(() => {
    if (selectedId) selectionCallback.current?.(selectedId);
  }, [selectedId]);
  useEffect(()=>{if(!selectionPort)setOwnSelectedId(undefined);},[provider]);
  function finishPick(id?: string) {
    if (selectionPort) {
      selectionPort.cancelPick();
      return;
    }
    const callbacks = externalPick.current;
    externalPick.current = undefined;
    picker.current?.dispose();
    setPicking(false);
    if (id) callbacks?.onSelect(id);
    callbacks?.onFinish();
    if (open && !callbacks) selectButton.current?.focus();
  }
  function startPick(callbacks?: InspectionPickCallbacks) {
    if (selectionPort) {
      selectionPort.startPick(callbacks);
      return;
    }
    if (picking || !provider.isCurrent() || (!callbacks && (!active || !open))) return;
    onBeforePick?.();
    externalPick.current = callbacks;
    setPicking(true);
  }
  useImperativeHandle(ref, () => ({ startPick, cancelPick: () => finishPick(), select: id => {if (provider.isCurrent() && (isFrameHtml(provider) || provider.resolveElement(id))) setSelectedId(id);} }));
  useEffect(() => {
    if (
      selectedId &&
      referenceRequested.current === selectedId &&
      actions.current?.nodeId === selectedId
    ) {
      referenceRequested.current = undefined;
      void actions.current.addLocal();
    }
  }, [selectedId]);
  useEffect(() => {
    // A delegated panel does not own the host's pending input or foreground.
    // The real owner cancels it when its mode/scope/presentation is withdrawn.
    if (!selectionPort && (!open || !active) && !externalPick.current) finishPick();
  }, [open, active, !!selectionPort]);
  useEffect(() => {
    if (selectionPort) return;
    if (!open && !picking) return;
    if (isFrameHtml(provider)) return;
    const paint = createHtmlHighlight(document);
    highlight.current = paint;
    return () => {
      paint.dispose();
      if (highlight.current === paint) highlight.current = undefined;
    };
  }, [provider, open || picking, document, !!selectionPort]);
  useEffect(() => {
    latest.current.onPicking(picking);
    return () => latest.current.onPicking(false);
  }, [open, picking]);
  useEffect(() => {
    if (picking || !open || !active) {if(isFrameHtml(provider))provider.highlight();else highlight.current?.show();return;}

    if (selectionPort) return;
    if (isFrameHtml(provider)) provider.highlight(selectedId);
    else highlight.current?.show(selectedId ? provider.resolveElement(selectedId) : undefined);
  }, [provider, selectedId, picking, open, active]);
  useEffect(() => {
    if (selectionPort) return;
    if (!picking) return;
    if (isFrameHtml(provider)) {
      const abort = new AbortController();
      document.dispatchEvent(new document.defaultView!.CustomEvent('dancingai:pick-state',{detail:{active:true,kind:'html'}}));
      void provider.pick(abort.signal).then(id => {if (!abort.signal.aborted) {if(id)setSelectedId(id);finishPick(id);}}).catch(reason => {if(!abort.signal.aborted){setError(String(reason));finishPick();}});
      return () => {abort.abort();document.dispatchEvent(new document.defaultView!.CustomEvent('dancingai:pick-state',{detail:{active:false,kind:'html'}}));};
    }
    const input = pickHtmlElement(document, {
      onHover: (element) => highlight.current?.show(element),
      onSelect: (element) => {
        try {
          const id = provider.registerElement(element);
          setSelectedId(id);
          setError("");
          finishPick(id);
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "HTML 选择失败。");
          finishPick();
        }
      },
      onCancel: () => finishPick(),
    });
    picker.current = input;
    return () => {
      input.dispose();
      if (picker.current === input) picker.current = undefined;
    };
  }, [document, provider, picking, !!selectionPort]);
  useEffect(
    () => () => {
      externalPick.current?.onFinish();
      externalPick.current = undefined;
    },
    [],
  );
  const ids = usePageIds();
  return <>
    <ToolPanelTools><IconButton {...ids('html-pick')} ref={selectButton} label={picking ? '取消 HTML 选择' : '选择 HTML 元素'} aria-pressed={picking} aria-keyshortcuts={picking ? 'Escape' : 'Alt+Shift+C'} disabled={!provider.isCurrent()} onClick={() => picking ? finishPick() : startPick()}><MousePointer2 size={14}/></IconButton></ToolPanelTools>
    {picking && <div className="dv-inspection-picking" role="status">移动高亮 · 点击确认 · Esc 取消</div>}
    {error && <p className="dv-studio-error" role="alert">{error}</p>}
    <div {...ids('html-content')} className="dv-studio-content-mount hui-tool-mount" hidden={picking || compact}><InspectionStudioPanel document={document} provider={provider} nodeId={selectedId} active={open && active && !picking && !compact} onSelect={id => {setSelectedId(id);setError('');}}
      onHover={id => {if(isFrameHtml(provider)){provider.highlight(id ?? selectedId);return;}highlight.current?.show((id ?? selectedId) ? provider.resolveElement((id ?? selectedId)!) : undefined);}}
      readSnapshot={async (id,signal) => {signal.throwIfAborted();if(isFrameHtml(provider))return provider.readContext(id);const element=provider.resolveElement(id);if(!element)throw Error('所选元素已不可用。');return readFeedbackElementContext(element,{document,isPagePermitted:provider.isCurrent,isToolUiTarget:isHtmlTool});}}
      captureImage={(id,role,signal) => captureStudioHtmlScreenshot(provider,document,id,role,signal)}
      onAddLocal={onAddLocal} onAddRetained={onAddRetained} {...(onAddResource ? {onAddResource} : {})} {...(onStudioActions ? {onStudioActions} : {})} {...(retain ? {retain} : {})}
      {...(designContext ? {advanced:<><DesignSubjectCatalog source={designContext}/>{selectedId && <HtmlDesignReading source={designContext} element={provider.resolveElement(selectedId) ?? undefined}/>}</>} : {})}/></div>
  </>;
}
