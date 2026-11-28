import {serviceUrl} from '@dancingai/api/service';
import {AutomationHelp} from './lightweight/automation-help.js';
import {usePageIds} from '../automation.js';
import {captureStudioHtmlScreenshot,captureStudioRuntimeScreenshot} from '../context-workspace/studio-capture.js';
import {ObjectInspectionPanel,type ObjectPanelActions} from '../context-workspace/objects/panel.js';
import {frameTargetStore,useFrameTarget} from '../frames/target.js';
import {useFrameRuntime} from '../frames/runtime.js';
import {createFrameHtmlProvider,isFrameHtml} from '../frames/html-provider.js';
import {useFrameSources} from '../frames/sources.js';
import {useFrameCanvas} from '../frames/canvas.js';
import {FrameReactPanel} from '../frames/react.js';
import {InspectionPanel} from '../context-workspace/inspection-panel.js';
import {canvasScenes, subscribeCanvasScenes} from '@dancingai/inspection/browser';
import {CanvasRuntime} from '../canvas/panel.js';
import {useObjectRuntimeSources} from '../canvas/object-sources.js';
import {addCanvasFeedback} from '../canvas/feedback.js';
import {useInspectionSources} from '../canvas/sources.js';
import {addImageResource} from '../context-workspace/image-resource.js';
/** @aiPurpose Compose persistent compact tools and exclusive picking over the original Document and controller. */
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type Ref, type ReactNode } from "react";
import { Button, IconButton, Disclosure, Textarea } from "@dancingai/ui";
import { createPanelPreferences } from "@dancingai/ui/dom";
import { MapPin, X } from "lucide-react";
import {StudioTool} from '../context-workspace/studio-controls.js';
import {PageFeedbackMarkers} from "../service-feedback/page-markers.js";
import {pageFeedbackActivated} from '../service-feedback/page-marker-events.js';
import type {FeedbackEditorBinding} from '../context-workspace/composer.js';
import type {FeedbackConnectionControls} from '../service-feedback/connection.js';
import type { CssWorkspaceTarget } from "@dancingai/inspection/overlay";
import type { ContextComposer, ContextComposerOptions } from "../feedback-ui/context-composer/index.js";
import type { PageInspectionController } from "../inspection-ui/control/index.js";
import type { PageControlSnapshotAdapter } from "../inspection-ui/presentation/index.js";
import type { PageSession } from "./session.js";
import type { PageV2RootOptions } from "./contracts.js";
import { readPreferences, savePreferences, type PageMode, type SavedDraft } from "./preferences.js";
import { CollapsedLauncher, StandardLauncher, ManagementLink, InlineSubject, type InlineTarget } from "./lightweight/controls.js";
import { type CommentAnchor } from "./lightweight/placement.js";
import {readFeedbackElementContext} from '../service-feedback/source-positions.js';
import { isHtmlTool } from "../context-workspace/html/provider.js";
import { captureRuntimeContext } from "../context-workspace/capture.js";
import type { PageFileFeedbackController } from "../file-feedback/controller.js";
import { FeedbackPanel } from "../context-workspace/feedback-panel.js";

import type { InspectionActionPorts } from "../context-workspace/copy-actions.js";
import { captureRuntimeComponentStructureContext, captureRuntimePageContext } from "../context-workspace/capture.js";
import { createPageHtmlProvider, captureHtmlPageContext } from "../context-workspace/html/provider.js";
import { HtmlInspectionPanel } from "../context-workspace/html/panel.js";
import { useInspectionShortcut, type InspectionPickHandle } from "../context-workspace/interaction.js";
import { capturePageConsoleErrors } from "../context-workspace/console.js";
import { createConsoleContextReader } from "@dancingai/inspection/client";
import type { PageFeedbackSession } from "../feedback-session/adapter.js";
import type { FeedbackSessionReply } from "../feedback-ui/feedback-session/index.js";
import { ToolPanel, TwoPanelLayout, type ToolSurface } from "./layouts/two-panel-layout.js";
import { CssPanel } from "../context-workspace/css/panel.js";
import { htmlCssTarget, runtimeCssTarget } from "../context-workspace/css/observations.js";
import {createPageCapabilityHost} from '../client/host.js';
import {publishPageCapabilityClient} from '../client/publication.js';

const noSubscription = () => () => {};
const noRuntimeConnection = { scope: null, connection: 'disconnected', binding: 'waiting', message: '此页面未接入 Runtime。' } as const; const noRuntimeSelection = { component: null, componentId: null, task: "idle", message: "", canStartInspect: false, canRetryInspect: false };

export interface WorkspacePresentation { htmlTarget(element: Element): import('../client/contract.js').PageTarget; reveal(): void; suspend(): void; open(library?: boolean): Promise<void>; pick(): void; closeFeedback(): void; hide(): void; }

export function Workspace({
  host,
  hostHtmlProvider,
  session: hostSession,
  controller: hostController,
  adapter: hostAdapter,
  options,
  fileFeedback,
  openRequest,
  revealRequest = 0,
  saved,
  feedbackSession,
  presentation,
  local,
  renderRuntimePanel: hostRenderRuntimePanel,
  localReact: hostLocalReact,
}: {
  localReact?: {render(options: {active: boolean;open: boolean;compact: boolean}): ReactNode};
  renderRuntimePanel?: (props: { picker: Ref<InspectionPickHandle>; open: boolean; compact: boolean; active: boolean; onBeforePick(): void; actions: InspectionActionPorts; onComponentStructure(id: string): void }) => ReactNode;
  /** Local capability adapter. The Workspace still owns all UI and interaction state. */
  local?: { feedback?(): import('@dancingai/api/feedback').FeedbackClient | undefined; feedbackSpace?: string; readonly managementUrl?: string; readonly editor: ContextComposer | undefined; ensureEditor(): ContextComposer; closeEditor?(): boolean; editorBinding: FeedbackEditorBinding; connection?: FeedbackConnectionControls; provider?: ReturnType<typeof createPageHtmlProvider> };
  feedbackSession: PageFeedbackSession;
  host?: HTMLElement;
  hostHtmlProvider?: ReturnType<typeof createPageHtmlProvider>;
  adapter?: PageControlSnapshotAdapter;
  session?: PageSession;
  controller?: PageInspectionController;
  options: PageV2RootOptions;
  fileFeedback: PageFileFeedbackController | undefined;
  openRequest: number;
  revealRequest?: number;
  saved: SavedDraft | null;
  presentation?: Ref<WorkspacePresentation>;
}) {
  const {target:frameTarget,selection:frameSelection}=useFrameTarget(options.document);
  const remoteRuntime=useFrameRuntime(frameTarget), remoteSources=useFrameSources(frameTarget);
  const session=frameTarget?remoteRuntime?.session:hostSession, controller=frameTarget?remoteRuntime?.controller:hostController, adapter=frameTarget?remoteRuntime?.adapter:hostAdapter;
  const localReact=frameTarget?(remoteSources.some(item=>item.source.kind==='local-component')&&!frameTarget.runtime?{render:(props:{active:boolean;open:boolean;compact:boolean})=><FrameReactPanel target={frameTarget} document={options.document} session={feedbackSession} {...props}/>} : undefined):hostLocalReact;
  const renderRuntimePanel:typeof hostRenderRuntimePanel=frameTarget?props=>controller&&adapter?<InspectionPanel ref={props.picker} controller={controller} adapter={adapter} scope={session?.getSnapshot().scope??null} document={options.document} open={props.open} compact={props.compact} active={props.active} onBeforePick={props.onBeforePick} {...props.actions} onComponentStructure={props.onComponentStructure}/>:null:hostRenderRuntimePanel;
  const remoteCanvases=useFrameCanvas(frameTarget,remoteSources,options.document);
  const scenes = useSyncExternalStore(listener => subscribeCanvasScenes(options.document, listener), () => canvasScenes(options.document));
  const localSources = useInspectionSources(options.document, scenes, !!(hostLocalReact || hostController && hostAdapter));
  const availableSources=frameTarget?{react:!!(localReact||frameTarget.runtime),scenes:[]}:localSources;
  const customSources=useObjectRuntimeSources(options.document,scenes,!frameTarget);
  const runtimeObjectSources=useMemo(()=>[...customSources,...remoteCanvases],[customSources,remoteCanvases]);
  const hasRuntime=availableSources.scenes.length>0||runtimeObjectSources.length>0;
  const originalAvailable = availableSources.react && !!(localReact || controller && adapter);
  const runtimeAvailable = originalAvailable || hasRuntime;
  const [mode, updateMode] = useState<PageMode>(() => (options.role === "subject" ? "standard" : readPreferences(options.document).mode));
  const lightweight = mode === "lightweight"; const [lightExpanded, setLightExpanded] = useState(false), [lightDetails, setLightDetails] = useState(false); const [inlineTarget, setInlineTarget] = useState<InlineTarget>(), [commentAnchor, setCommentAnchor] = useState<CommentAnchor>();
  const ring = useRef<HTMLButtonElement>(null), pickPoint = useRef<CommentAnchor | undefined>(undefined); const inlineAttempt = useRef(0), inlinePick = useRef<"html" | "runtime" | undefined>(undefined);
  const connection = useSyncExternalStore(session?.subscribe ?? noSubscription, () => session?.getSnapshot() ?? noRuntimeConnection);
  const inspectionSnapshot = useSyncExternalStore(adapter?.subscribe ?? noSubscription, () => adapter?.getSnapshot() ?? noRuntimeSelection);
  const preferences = useMemo(() => (options.role === "subject" ? undefined : createPanelPreferences(options.document, "page")), [options.document, options.role]);
  const initialPanels = useMemo(() => ({ html: preferences?.read("html"), runtime: preferences?.read("runtime"), css: preferences?.read("css"), feedback: preferences?.read("feedback") }), [preferences]);
  const [feedbackOpen, updateFeedbackOpen] = useState(false);
  const setFeedbackOpen = (open: boolean) => { updateFeedbackOpen(open); preferences?.save("feedback", { open }); };
  const [feedbackMounted, setFeedbackMounted] = useState(feedbackOpen); const [unknownRequest, setUnknownRequest] = useState<string>();
  function showFeedback() { if (local) { composer.current = local.ensureEditor(); } setFeedbackMounted(true); setFeedbackOpen(true); setLightExpanded(true); setLightDetails(false); activate("feedback"); }
  useLayoutEffect(() => { feedbackSession.mount.setOpen(showFeedback); }, [feedbackSession]);
  async function report(reply: FeedbackSessionReply) {
    if (reply.state === "unknown") { setUnknownRequest(reply.requestId); setNotice(reply.message); } else { setUnknownRequest(undefined); setNotice(reply.state === "accepted" ? "" : reply.message); await feedbackSession.acknowledge(reply.requestId); }
  }
  useLayoutEffect(() => { local?.editor?.setPresentation?.("standard"); local?.editor?.setQuickActions(quickActions); });
  async function openFeedback(library = false) { await feedbackSession.show().then(async (reply) => { await report(reply); if (library && reply.state === "accepted") await composer.current?.showLibrary?.(); }); }
  const [requestedForeground, setForeground] = useState<ToolSurface>(options.initialTask ?? "feedback");
  const [htmlOpen, updateHtmlOpen] = useState(options.initialTask === "html" || (initialPanels.html?.open ?? false));
  const [runtimeRequested, updateRuntimeOpen] = useState(options.initialTask === "runtime" || (initialPanels.runtime?.open ?? false));
  const [notice, setNotice] = useState("");
  // A saved preference may come from another page on this origin.
  const runtimeOpen = runtimeAvailable && runtimeRequested;
  const [reconnecting, setReconnecting] = useState(false);
  const runtimeReady = !!connection.scope?.isCurrent();
  const runtimeStatus = localReact ? '本地' : runtimeReady ? undefined : connection.connection === 'connecting' || connection.binding === 'checking' || reconnecting ? '连接中' : connection.binding === 'unavailable' ? '关联失败' : '未连接';
  async function reconnectRuntime() {
    if (!controller || !session || reconnecting) return;
    setReconnecting(true);
    try { await controller.reconnect(); session.refresh(); }
    catch (error) {setNotice(error instanceof Error ? error.message : 'React / Runtime 重新连接失败。');}
    finally {setReconnecting(false);}
  }
  const setHtmlOpen = (open: boolean) => { updateHtmlOpen(open); preferences?.save("html", { open }); };
  const setRuntimeOpen = (open: boolean) => { updateRuntimeOpen(open); preferences?.save("runtime", { open }); };
  const [cssSubject,setCssSubject]=useState<{kind:'html'|'runtime';id:string}>();
  const [cssOpen, updateCssOpen] = useState(options.initialTask === "css" || (initialPanels.css?.open ?? false)), [cssTarget, setCssTarget] = useState<CssWorkspaceTarget>(); const [objectsOpen,setObjectsOpen] = useState(false); const [inspectionSurface,setInspectionSurface] = useState<ToolSurface>(options.initialTask && options.initialTask !== "feedback" ? options.initialTask : "html"); const visibleSurfaces = { feedback: feedbackOpen, html: htmlOpen, runtime: runtimeOpen, css: cssOpen, objects: objectsOpen };
  const foreground: ToolSurface = visibleSurfaces[requestedForeground] ? requestedForeground : objectsOpen ? "objects" : cssOpen ? "css" : runtimeOpen ? "runtime" : htmlOpen ? "html" : "feedback";
  const setCssOpen = (open: boolean) => { updateCssOpen(open); preferences?.save("css", { open }); };
  const [htmlCompact, updateHtmlCompact] = useState(false), [runtimeCompact, updateRuntimeCompact] = useState(false), [cssCompact, updateCssCompact] = useState(false);
  const setHtmlCompact = (compact: boolean) => { updateHtmlCompact(compact); preferences?.save("html", { compact }); };
  const setRuntimeCompact = (compact: boolean) => { updateRuntimeCompact(compact); preferences?.save("runtime", { compact }); };
  const setCssCompact = (compact: boolean) => { updateCssCompact(compact); preferences?.save("css", { compact }); };
  const [cssPicking, setCssPicking] = useState<"html" | "runtime">(), [cssActivation, setCssActivation] = useState(0); const cssPick = useRef<"html" | "runtime" | undefined>(undefined); const cssPickEpoch = useRef(0), previousCssPicking = useRef<"html" | "runtime" | undefined>(undefined); const lastInspection = useRef<"html" | "runtime" | "objects">("html");
  const tools = useRef<HTMLDivElement>(null), htmlPicker = useRef<InspectionPickHandle>(null), runtimePicker = useRef<InspectionPickHandle>(null); const [htmlPicking, setHtmlPicking] = useState(false); const [inlinePending, setInlinePending] = useState(false);
  const suppliedHtmlProvider = local?.provider ?? hostHtmlProvider;
  const rootHtmlProvider = useMemo(() => suppliedHtmlProvider ?? createPageHtmlProvider(options.document, options.role === 'subject' ? host : undefined), [options.document, options.role, host, suppliedHtmlProvider]);
  const htmlProvider=useMemo(()=>frameTarget?createFrameHtmlProvider(frameTarget):rootHtmlProvider,[frameTarget,rootHtmlProvider]);
  useEffect(()=>()=>{if(htmlProvider!==rootHtmlProvider)htmlProvider.dispose();},[htmlProvider,rootHtmlProvider]);
  const consoleReader = useMemo(() => createConsoleContextReader(options.document, () => options.document.defaultView?.document === options.document), [options.document]);
  useEffect(() => {if (!suppliedHtmlProvider) return () => rootHtmlProvider.dispose();}, [rootHtmlProvider, suppliedHtmlProvider]);
  useEffect(() => { const dispose = () => consoleReader.dispose(); options.document.defaultView!.addEventListener("pagehide", dispose, { once: true }); return () => { options.document.defaultView!.removeEventListener("pagehide", dispose); dispose(); }; }, [consoleReader, options.document]);
  const composer = useRef<ContextComposer | null>(local?.editor ?? options.editorPresentation?.composer ?? null), capture = useRef<AbortController | null>(null); const scope = connection.scope; const lastRuntimeSelection = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!scope?.isCurrent() || !inspectionSnapshot.component || cssPick.current === "runtime") return;
    const identity = `${scope.key}:${inspectionSnapshot.component.id}:${inspectionSnapshot.component.displayName}`;
    if (lastRuntimeSelection.current === identity) return;
    lastRuntimeSelection.current = identity;
    setCssTarget(runtimeCssTarget(scope, inspectionSnapshot.component.id, inspectionSnapshot.component.displayName));setCssSubject({kind:'runtime',id:inspectionSnapshot.component.id});
  }, [scope, inspectionSnapshot.componentId, inspectionSnapshot.component?.id, inspectionSnapshot.component?.displayName]);
  const [textPicking,setTextPicking]=useState(false), [canvasPicking,setCanvasPicking]=useState(false);
  useEffect(()=>{if(!textPicking)return;const window=options.document.defaultView!;
    const cancel=(event:KeyboardEvent)=>{if(event.key==='Escape'){setTextPicking(false);setNotice('');}};
    const selected=()=>{const selection=window.getSelection();if(!selection||selection.isCollapsed||!selection.toString().trim())return;const element=selection.anchorNode?.parentElement;if(!element||isHtmlTool(element))return;const text=selection.toString().slice(0,64000),bytes=new TextEncoder().encode(text);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);setTextPicking(false);void addImageResource(feedbackSession,{source:'clipboard',name:'selected-text.txt',mediaType:'text/plain',base64:window.btoa(binary),page:{url:options.document.location.href,title:options.document.title},capturedAt:new Date().toISOString()}).catch(error=>setNotice(String(error)));};
    window.addEventListener('pointerup',selected);window.addEventListener('keydown',cancel,true);setNotice('选择页面文字 · Esc 取消');return()=>{window.removeEventListener('pointerup',selected);window.removeEventListener('keydown',cancel,true);};
  },[textPicking,options.document,feedbackSession]);
  const picking = inlinePending || inspectionSnapshot.task === "inspect-selecting" || htmlPicking || !!cssPicking || textPicking || canvasPicking;
  useInspectionShortcut(tools, (mode === "standard" || lightExpanded) && !picking && !cssPicking, () => {
    if (!lightweight) changeMode("lightweight");
    pickInline();
  });
  const activeInspection = foreground !== 'feedback' ? foreground : inspectionSurface !== 'feedback' && visibleSurfaces[inspectionSurface] ? inspectionSurface : objectsOpen ? 'objects' : cssOpen ? 'css' : runtimeOpen ? 'runtime' : 'html';
  const studioActions = useRef<Partial<Record<'html'|'runtime', NonNullable<Parameters<NonNullable<InspectionActionPorts['onStudioActions']>>[0]>>>>({});
  const bindHtmlStudio = useCallback((actions: Parameters<NonNullable<InspectionActionPorts['onStudioActions']>>[0]) => {studioActions.current.html = actions;}, []);
  const bindRuntimeStudio = useCallback((actions: Parameters<NonNullable<InspectionActionPorts['onStudioActions']>>[0]) => {studioActions.current.runtime = actions;}, []);
  const [objectActions,setObjectActions]=useState<Partial<Record<'runtime'|'objects',ObjectPanelActions>>>({});
  const bindCanvasStudio=useCallback((actions:ObjectPanelActions|undefined)=>setObjectActions(previous=>({...previous,runtime:actions})),[]);
  const bindObjectStudio=useCallback((actions:ObjectPanelActions|undefined)=>setObjectActions(previous=>({...previous,objects:actions})),[]);
  const objectActionsRef=useRef(objectActions);objectActionsRef.current=objectActions;
  const currentStudio = () => lastInspection.current==='objects'?objectActionsRef.current.objects:lastInspection.current==='runtime'&&objectActionsRef.current.runtime?objectActionsRef.current.runtime:studioActions.current[lastInspection.current];
  const quickActions: NonNullable<ContextComposerOptions["quickActions"]> = {
    pageStructure: (signal) => isFrameHtml(htmlProvider)?htmlProvider.capturePage("structure",signal):captureHtmlPageContext(htmlProvider, options.document, "structure", signal),
    subject:lastInspection.current==='objects'||lastInspection.current==='runtime'&&objectActions.runtime?'object':'component',
    componentStructure: signal => currentStudio()?.structure(signal) ?? Promise.resolve(undefined),
    componentScreenshot: signal => currentStudio()?.screenshot(signal) ?? Promise.resolve(undefined),
    pageScreenshot: (signal) => isFrameHtml(htmlProvider)?htmlProvider.capturePage("screenshot",signal):captureHtmlPageContext(htmlProvider, options.document, "screenshot", signal),
    consoleErrors: async (signal) => {if(frameTarget){signal.throwIfAborted();const resource=await frameTarget.invoke<import('../feedback-ui/context-composer/contracts.js').PromptResourceInput>('resources.captureConsole');signal.throwIfAborted();return resource;}return capturePageConsoleErrors(options.document, signal, consoleReader);},
  };
  function browseFeedback() {
    if (lightweight) pickInline(); else openInspection(scope?.isCurrent() ? "runtime" : "html");
  }
  function closeFeedback() {
    if (local?.closeEditor?.()) return;
    void composer.current?.flush();
    if (lightweight) closeInlineComment(); else { setFeedbackOpen(false); activate(remainingInspection()); }
  }
  const borrowedCallbacks = useRef({ onShow: showFeedback, onBrowse: browseFeedback, onClose: closeFeedback });
  borrowedCallbacks.current = { onShow: showFeedback, onBrowse: browseFeedback, onClose: closeFeedback };
  useLayoutEffect(() => options.editorPresentation?.bind({ onShow: () => borrowedCallbacks.current.onShow(), onBrowse: () => borrowedCallbacks.current.onBrowse(), onClose: () => borrowedCallbacks.current.onClose() }), [options.editorPresentation]);
  useEffect(() => { if (openRequest) openFeedback(); }, [openRequest]);
  useEffect(() => { if (revealRequest) setLightExpanded(true); }, [revealRequest]);
  useEffect(() => () => capture.current?.abort(), [scope]);
  useEffect(() => { if (!local && (!options.initialTask || options.initialTask === "feedback") && (options.initiallyOpen || initialPanels.feedback?.open)) void openFeedback(); }, []);
  function activate(surface: ToolSurface) { if (surface === "html" || surface === "runtime" || surface === "objects") lastInspection.current = surface; if (surface !== "feedback") setInspectionSurface(surface); setForeground(surface); }
  function remainingInspection() { return lastInspection.current === "objects" && objectsOpen ? "objects" : lastInspection.current === "runtime" && runtimeOpen ? "runtime" : htmlOpen ? "html" : runtimeOpen ? "runtime" : "feedback"; }
  function openInspection(mode: "html" | "runtime") {
    if (mode === "html") setHtmlOpen(true); else { setRuntimeCompact(false); setRuntimeOpen(true); }
    activate(mode);
  }
  function closeInspection(mode: "html" | "runtime") {
    if (mode === "html") { htmlPicker.current?.cancelPick(); setHtmlOpen(false); }
    else { runtimePicker.current?.cancelPick(); setRuntimeOpen(false); }
    setLightDetails(false);
    activate(lightweight ? "feedback" : mode === "html" && runtimeOpen ? "runtime" : mode === "runtime" && htmlOpen ? "html" : "feedback");
  }
  function closeCss() { cancelCssPick(); setCssOpen(false); activate(remainingInspection()); }
  function closeObjects() {setObjectsOpen(false); activate(cssOpen ? 'css' : runtimeOpen ? 'runtime' : htmlOpen ? 'html' : 'feedback');}
  function cancelCssPick() {
    const mode = cssPick.current;
    cssPickEpoch.current++;
    cssPick.current = undefined;
    setCssPicking(undefined);
    if (mode === "html") htmlPicker.current?.cancelPick();
    else if (mode === "runtime") runtimePicker.current?.cancelPick();
  }
  function beforePick(mode: "html" | "runtime") {
    if (mode === "html") runtimePicker.current?.cancelPick(); else htmlPicker.current?.cancelPick();
  }
  function pickCss(mode: "html" | "runtime") {
    if (!htmlProvider.isCurrent() || (mode === "runtime" && (!scope?.isCurrent() || !(inspectionSnapshot.canStartInspect || inspectionSnapshot.canRetryInspect)))) return;
    cancelCssPick();
    beforePick(mode);
    const epoch = cssPickEpoch.current;
    cssPick.current = mode;
    setCssPicking(mode);
    activate("css");
    const handle = mode === "html" ? htmlPicker.current : runtimePicker.current;
    handle?.startPick({
      onSelect: (id) => {
        if (epoch !== cssPickEpoch.current || cssPick.current !== mode || !htmlProvider.isCurrent()) return;
        const target = mode === "html" ? htmlCssTarget(htmlProvider, options.document, id) : scope?.isCurrent() ? runtimeCssTarget(scope, id, controller?.getSnapshot().component?.displayName ?? "正在读取对象…") : undefined;
        if (target) { setCssSubject({kind:mode,id});setCssTarget(target); setCssActivation((value) => value + 1); }
      },
      onFinish: () => { if (epoch === cssPickEpoch.current && cssPick.current === mode) { cssPick.current = undefined; setCssPicking(undefined); } },
    });
  }
  useEffect(() => { if (!scope?.isCurrent() && cssPick.current === "runtime") cancelCssPick(); }, [scope]);
  useEffect(() => { const previous = previousCssPicking.current; previousCssPicking.current = cssPicking; if (!cssPicking && previous && cssOpen) tools.current?.querySelector<HTMLButtonElement>(`[data-surface="css"] button[aria-label="${previous === "html" ? "选择 HTML 元素" : "选择 Runtime 组件"}"]`)?.focus(); }, [cssPicking, cssOpen]);
  function changeMode(next: PageMode) {
    cancelInlinePick();
    cancelCssPick();
    htmlPicker.current?.cancelPick();
    runtimePicker.current?.cancelPick();
    updateMode(next);
    if (next === "lightweight") { setHtmlOpen(false); setRuntimeOpen(false); setCssOpen(false); }
    setLightExpanded(true);
    setLightDetails(false);
    if (options.role !== "subject") savePreferences(options.document, { ...readPreferences(options.document), mode: next });
    if (feedbackOpen) activate("feedback");
  }
  function focusLightControl() { options.document.defaultView!.requestAnimationFrame(() => tools.current?.querySelector<HTMLButtonElement>(".dv-light-pick")?.focus()); }
  function cancelInlinePick() {
    const original = inlinePick.current;
    if (!original) return;
    inlineAttempt.current++;
    inlinePick.current = undefined;
    setInlinePending(false);
    if (original === "html") htmlPicker.current?.cancelPick();
    else if (original) runtimePicker.current?.cancelPick();
  }
  function closeStudio() {
    setTextPicking(false);
    suspend();
    setHtmlOpen(false); setRuntimeOpen(false); setCssOpen(false); setObjectsOpen(false);
    closeInlineComment();
    activate("feedback");
    options.document.defaultView!.requestAnimationFrame(() => (ring.current ?? tools.current?.querySelector<HTMLButtonElement>('.dv-tool-launcher [aria-label="反馈"]'))?.focus());
  }
  function collapseLight() {
    closeStudio();
    changeMode("lightweight");
    setLightExpanded(false);
  }
  function closeInlineComment() { cancelInlinePick(); setFeedbackOpen(false); setLightDetails(false); void composer.current?.flush(); }
  function pickInline() {
    if (inlinePick.current) { cancelInlinePick(); focusLightControl(); return; }
    const kind = scope?.isCurrent() ? "runtime" : "html";
    if (!htmlProvider.isCurrent() || (kind === "runtime" && !(inspectionSnapshot.canStartInspect || inspectionSnapshot.canRetryInspect))) { setNotice(inspectionSnapshot.message || "当前选择不可用，请稍后重试。"); return; }
    cancelCssPick();
    beforePick(kind);
    capture.current?.abort();
    const attempt = ++inlineAttempt.current, originalScope = scope;
    inlinePick.current = kind;
    setInlinePending(true);
    pickPoint.current = undefined;
    setLightExpanded(true);
    setLightDetails(false);
    const view = options.document.defaultView!;
    const point = (event: MouseEvent) => { if (event.composedPath().some((node) => node instanceof view.Element && isHtmlTool(node))) return; pickPoint.current = { x: event.clientX, y: event.clientY }; };
    void feedbackSession
      .show()
      .then(async (reply) => {
        if (attempt !== inlineAttempt.current) return;
        await report(reply);
        if (attempt !== inlineAttempt.current || reply.state !== "accepted") { cancelInlinePick(); return; }
        setInlinePending(false);
        const handle = kind === "runtime" ? runtimePicker.current : htmlPicker.current;
        if (!handle) { setNotice("检查面板正在准备，请再次选择。"); inlinePick.current = undefined; return; }
        view.addEventListener("pointerup", point, true);
        view.addEventListener("click", point, true);
        handle.startPick({
          onSelect: (id) => {
            if (attempt !== inlineAttempt.current) return;
            const component = controller?.getSnapshot().component; const element = kind === "html" ? htmlProvider.resolveElement(id) : undefined;
            setInlineTarget({ id, basis: kind, label: kind === "runtime" ? (component?.displayName ?? "正在读取对象…") : element?.textContent?.trim().slice(0, 60) || element?.localName || id, ...(kind === "runtime" && originalScope ? { scopeKey: originalScope.key } : {}) });
            setCommentAnchor(frameTarget?undefined:pickPoint.current);
            setNotice("");
            const abort = new AbortController();
            capture.current = abort;
            void (async () => {
              try {
                const snapshot = kind === "html" && isFrameHtml(htmlProvider) ? await htmlProvider.readContext(id) : kind === "runtime" && originalScope ? await captureRuntimeContext(originalScope, options.document, id, abort.signal) : element ? readFeedbackElementContext(element, { document: options.document, isPagePermitted: htmlProvider.isCurrent, isToolUiTarget: isHtmlTool }) : undefined;
                await Promise.resolve();
                if (attempt !== inlineAttempt.current || abort.signal.aborted || !htmlProvider.isCurrent() || !snapshot) return;
                setInlineTarget((current) => (current?.id === id ? { ...current, label: snapshot.kind === "component" ? snapshot.component.displayName : snapshot.element.text?.trim().slice(0, 60) || snapshot.element.tag } : current));
                await feedbackSession.addLocal({ snapshot });
              } catch (error) { if (attempt === inlineAttempt.current && !abort.signal.aborted) { setNotice(error instanceof Error ? error.message : "对象引用未添加，请重选。"); openFeedback(); } }
            })();
          },
          onFinish: () => { view.removeEventListener("pointerup", point, true); view.removeEventListener("click", point, true); if (attempt === inlineAttempt.current) { inlinePick.current = undefined; focusLightControl(); } },
        });
      })
      .catch((error) => { if (attempt === inlineAttempt.current) { cancelInlinePick(); setNotice(String(error)); } });
  }
  useEffect(() => {
    const view = options.document.defaultView!;
    const cancel = (event: KeyboardEvent) => { if (!inlinePick.current || event.key !== "Escape" || event.isComposing || event.keyCode === 229) return; event.preventDefault(); event.stopImmediatePropagation(); cancelInlinePick(); };
    view.addEventListener("keydown", cancel, true);
    return () => view.removeEventListener("keydown", cancel, true);
  }, []);
  useEffect(() => () => { inlineAttempt.current++; capture.current?.abort(); }, []);
  function targetIsCurrent() { return !!inlineTarget && (inlineTarget.basis === "runtime" ? !!scope?.isCurrent() && inlineTarget.scopeKey === scope.key : isFrameHtml(htmlProvider)?htmlProvider.isCurrent():!!htmlProvider.resolveElement(inlineTarget.id)); }
  const targetStale = !!inlineTarget && !targetIsCurrent();
  function suspend() { setShowPageFeedback(false); cancelInlinePick(); capture.current?.abort(); cancelCssPick(); htmlPicker.current?.cancelPick(); runtimePicker.current?.cancelPick(); controller?.cancelRead(); setHtmlPicking(false); }
  useImperativeHandle(presentation, () => ({ htmlTarget: element => ({kind:'html',id:rootHtmlProvider.registerElement(element),scopeId:rootHtmlProvider.scopeId}), reveal: () => setLightExpanded(true), suspend, open: openFeedback, pick: pickInline, closeFeedback, hide: collapseLight }));
  const controls = {scope, controller, runtimeAvailable, local, options, visibleSurfaces, htmlCompact, runtimeCompact, cssCompact, foreground, openInspection, closeFeedback, closeObjects, openFeedback, setCssOpen, setObjectsOpen, changeMode, setHtmlCompact, setRuntimeCompact, setCssCompact, activate, suspend, setTextPicking, beforePick};
  const capabilityPorts = useRef(controls);
  capabilityPorts.current = controls;
  const capabilityHost = useRef<ReturnType<typeof createPageCapabilityHost> | undefined>(undefined);
  useLayoutEffect(() => {
    if (options.role === 'subject') return;
    const nextRender = () => new Promise<void>(resolve => options.document.defaultView!.requestAnimationFrame(() => resolve()));
    const openPanel = async (panel: 'html' | 'runtime' | 'css' | 'objects' | 'notes') => {
      const value = capabilityPorts.current;
      if (panel === 'runtime' && !value.runtimeAvailable) return {accepted: false};
      value.setTextPicking(false);
      value.changeMode('standard');
      if (panel === 'notes') await value.openFeedback();
      else if (panel === 'css') {value.setCssCompact(false); value.setCssOpen(true); value.activate('css');}
      else if (panel === 'objects') {value.setObjectsOpen(true); value.activate('objects');}
      else {if (panel === 'html') value.setHtmlCompact(false); value.openInspection(panel);}
      const deadline = Date.now() + 2000;
      while (Date.now() < deadline && options.document.defaultView?.document === options.document) {
        await nextRender();
        const state = capabilityPorts.current, surface = panel === 'notes' ? 'feedback' : panel;
        const compact = panel === 'html' ? state.htmlCompact : panel === 'runtime' ? state.runtimeCompact : panel === 'css' ? state.cssCompact : false;
        if (state.visibleSurfaces[surface] && !compact && state.foreground === surface) {
          const panel = tools.current?.querySelector(`[data-surface="${surface}"]`);
          if (panel && panel.getClientRects().length && panel.ownerDocument.defaultView!.getComputedStyle(panel).visibility === 'visible') return {accepted: true};
        }
      }
      return {accepted: false};
    };
    const original = createPageCapabilityHost({document: options.document, html: () => rootHtmlProvider, runtime: () => hostSession?.getSnapshot().scope??null, notes: feedbackSession,
      localReact: () => !!hostLocalReact,
      console: () => consoleReader,
      feedback: () => {const value = capabilityPorts.current; return value.local?.feedback?.() ?? (value.options.feedbackService?.isCurrent() ? value.options.feedbackService.client : undefined);},
      panels: {
        list: async () => {const value = capabilityPorts.current; return {items: (['html', 'runtime', 'css', 'objects', 'notes'] as const).map(panel => ({panel, open: value.visibleSurfaces[panel === 'notes' ? 'feedback' : panel], compact: panel === 'html' ? value.htmlCompact : panel === 'runtime' ? value.runtimeCompact : panel === 'css' ? value.cssCompact : false, active: value.foreground === (panel === 'notes' ? 'feedback' : panel)}))};},
        open: ({panel}) => openPanel(panel),
        focus: async ({panel}) => {const result = await openPanel(panel); if (!result.accepted) return result; const shell = tools.current?.querySelector<HTMLElement>(`[data-surface="${panel === 'notes' ? 'feedback' : panel}"]`); const control = shell?.querySelector<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex="0"]'); control?.focus(); return {accepted: !!control};},
        select: async ({target}) => {const value = capabilityPorts.current; const result = await openPanel(target.kind === 'html' ? 'html' : 'runtime'); if (!result.accepted) return result; if (target.kind === 'html') {if (!htmlPicker.current?.select) return {accepted: false}; htmlPicker.current.select(target.id);} else {if (!value.controller) return {accepted: false}; await value.controller.selectComponent(target.id, 'inspect');} return {accepted: true};},
        collapse: async ({panel}) => {const value = capabilityPorts.current; if (panel === 'notes') value.closeFeedback(); else if (panel === 'html') value.setHtmlCompact(true); else if (panel === 'runtime') value.setRuntimeCompact(true); else if (panel === 'css') value.setCssCompact(true); else value.closeObjects(); await nextRender(); return {accepted: true};},
        startPicking: async ({panel}) => {if (!await openPanel(panel).then(result => result.accepted)) return {accepted: false}; const value = capabilityPorts.current; if (panel === 'runtime' && !value.scope?.isCurrent()) return {accepted: false}; const picker = (panel === 'html' ? htmlPicker : runtimePicker).current; if (!picker) return {accepted: false}; value.beforePick(panel); picker.startPick(); return {accepted: true};},
        cancelPicking: async () => {capabilityPorts.current.suspend(); return {accepted: true};},
      },
    });
    capabilityHost.current = original;
    const unpublish = publishPageCapabilityClient(options.document, original);
    return () => {unpublish(); original.dispose(); if (capabilityHost.current === original) capabilityHost.current = undefined;};
  }, [options.document, options.role, rootHtmlProvider, hostSession, feedbackSession, consoleReader]);
  useEffect(() => {capabilityHost.current?.emit('panels.changed', {htmlOpen, runtimeOpen, cssOpen, objectsOpen, feedbackOpen, htmlCompact, runtimeCompact, cssCompact, foreground, picking});}, [htmlOpen, runtimeOpen, cssOpen, objectsOpen, feedbackOpen, htmlCompact, runtimeCompact, cssCompact, foreground, picking]);
  useEffect(()=>{setCssTarget(undefined);setCssSubject(undefined);setInlineTarget(undefined);setCommentAnchor(undefined);return()=>{inlineAttempt.current++;capture.current?.abort();};},[frameTarget]);
  useEffect(()=>{
    if(!frameSelection)return;
    if(frameSelection.open){
      cancelInlinePick();cancelCssPick();runtimePicker.current?.cancelPick();
      if(lightweight||!htmlOpen||htmlCompact||foreground!=='html'){changeMode('standard');setHtmlCompact(false);openInspection('html');return;}
    }
    frameTargetStore(options.document).update({selection:undefined});
    const wasInline=inlinePick.current==='html',wasCss=cssPick.current==='html';
    htmlPicker.current?.cancelPick();
    if(frameSelection.kind==='cancel')return;
    const id=frameSelection.id;if(frameSelection.kind!=='html'){runtimePicker.current?.cancelPick();return;}htmlPicker.current?.select?.(id);
    if(wasCss){setCssTarget(htmlCssTarget(htmlProvider,options.document,id));setCssSubject({kind:'html',id});setCssActivation(value=>value+1);cancelCssPick();}
    if(wasInline){
      setInlineTarget({id,basis:'html',label:'正在读取对象…'});setCommentAnchor(undefined);
      const abort=new AbortController();capture.current=abort;
      void (async()=>{try{const element=htmlProvider.resolveElement(id),snapshot=isFrameHtml(htmlProvider)?await htmlProvider.readContext(id):element?readFeedbackElementContext(element,{document:options.document,isPagePermitted:htmlProvider.isCurrent,isToolUiTarget:isHtmlTool}):undefined;
        if(abort.signal.aborted||!htmlProvider.isCurrent()||!snapshot)return;
        setInlineTarget({id,basis:'html',label:snapshot.element.text?.trim().slice(0,60)||snapshot.element.tag});await feedbackSession.addLocal({snapshot});
      }catch(error){if(!abort.signal.aborted)setNotice(String(error));}})();
    }
  },[frameSelection,lightweight,htmlOpen,htmlCompact,foreground]);
  const selectionState=useFrameTarget(options.document);
  useEffect(()=>{if(selectionState.selectedKind==='component'&&selectionState.selectedId&&scope?.isCurrent())void controller?.selectComponent(selectionState.selectedId,'inspect').catch(error=>setNotice(String(error)));},[scope,controller,selectionState.selectedId,selectionState.selectedKind]);
  const markerService = options.feedbackService;
  const [, markerRevision] = useState(0);
  useEffect(() => markerService?.subscribe(() => markerRevision(value => value + 1)), [markerService]);
  const [runtimeFeedbackSpace, setRuntimeFeedbackSpace] = useState('');
  const [showPageFeedback, setShowPageFeedback] = useState(false);
  const [markerNotice, setMarkerNotice] = useState('');
  const markerOwner = useRef(Symbol());
  const document = options.document;
  useEffect(() => {
    const replace = (event: Event) => {if ((event as CustomEvent).detail !== markerOwner.current) setShowPageFeedback(false);};
    document.addEventListener(pageFeedbackActivated, replace);
    return () => document.removeEventListener(pageFeedbackActivated, replace);
  }, [document]);
  function togglePageFeedback() {
    if (!showPageFeedback) document.dispatchEvent(new document.defaultView!.CustomEvent(pageFeedbackActivated, {detail: markerOwner.current}));
    setShowPageFeedback(!showPageFeedback);
  }
  const markerClient = local?.feedback?.() ?? (markerService?.isCurrent() ? markerService.client : undefined);
  const markerSpace = local ? local.feedbackSpace : runtimeFeedbackSpace || (markerClient?.discovery.spaces.length === 1 ? markerClient.discovery.spaces[0]?.id : undefined);
  const markerAvailable = !frameTarget && document.defaultView?.top === document.defaultView
    && markerClient?.discovery.project?.capabilities.read !== false && !!markerClient?.discovery.spaces.some(space => space.id === markerSpace);
  const referencePending = useRef(false);
  const inspectionActions: InspectionActionPorts = { onAddResource: async resource => {await addImageResource(feedbackSession, resource);return true;}, onAddLocal: (value) => feedbackSession.addLocal(value), ...(options.contextRetention ? { retain: options.contextRetention } : {}), onAddRetained: async (value, result) => { await report(await feedbackSession.addRetained(value, result)); } };
  async function referenceStructure(id: string) {
    if (!scope?.isCurrent() || referencePending.current) return;
    referencePending.current = true;
    capture.current?.abort();
    const abort = new AbortController();
    capture.current = abort;
    try { const value = await captureRuntimeComponentStructureContext(scope, options.document, id, abort.signal); if (!abort.signal.aborted && scope.isCurrent() && !(await feedbackSession.addLocal(value))) throw new Error("当前反馈草稿未接纳组件结构，请核对后重试。"); } catch (error) {
      if (!abort.signal.aborted) setNotice(error instanceof Error ? error.message : "组件结构读取失败。");
    } finally { referencePending.current = false; }
  }
  const ids = usePageIds();
  const feedbackConnection = local?.connection?.getSnapshot().connection;
  const managementUrl = local?.managementUrl ?? options.feedbackService?.managementUrl;
  const automationGuide = (() => {
    try {
      if (feedbackConnection?.status === 'connected') return serviceUrl(feedbackConnection.endpoint, 'docs/guides/browser-automation.md');
      const url = managementUrl && new URL(managementUrl, options.document.URL);
      if (url && /^https?:$/.test(url.protocol) && url.pathname.endsWith('/ui/')) return new URL('../docs/guides/browser-automation.md', url).href;
    } catch { /* Standalone mode has the inline Console help. */ }
    return undefined;
  })();
  return (
    <TwoPanelLayout
      mode={mode}
      inspectionSurface={activeInspection}
      inspectionOpen={htmlOpen || runtimeOpen || cssOpen || objectsOpen}
      feedbackOpen={feedbackOpen}
      lightExpanded={lightExpanded}
      lightDetails={lightDetails}
      onKeyDown={(event) => {
        if (!lightweight || event.key !== "Escape" || event.nativeEvent.isComposing || event.keyCode === 229 || event.defaultPrevented || htmlPicking || inspectionSnapshot.task === "inspect-selecting") return;
        event.preventDefault();
        event.stopPropagation();
        if (lightDetails) { setLightDetails(false); activate("feedback"); } else if (feedbackOpen) closeInlineComment(); else collapseLight();
      }}
      rootRef={tools}
      foreground={foreground}
      picking={picking}
      subject={options.role === "subject"}
      overlays={markerAvailable && showPageFeedback && !picking && markerClient && markerSpace &&
        <PageFeedbackMarkers key={markerSpace} document={options.document} client={markerClient} spaceId={markerSpace}
          managementUrl={local?.managementUrl ?? markerService?.managementUrl} onNotice={setMarkerNotice} contained={options.role === 'subject'}/>}
      launcher={
        <>
          {lightweight && !lightExpanded ? (
            <CollapsedLauncher
              runtime={runtimeReady}
              notice={!!notice || !!unknownRequest || !!saved}
              launcherRef={ring}
              onExpand={() => setLightExpanded(true)}
            />
          ) : (
            <StandardLauncher
              picking={picking}
              runtime={runtimeReady}
              feedbackOpen={feedbackOpen && !picking && (!lightweight || !lightDetails)}
              htmlOpen={!lightweight && htmlOpen && activeInspection === "html"}
              runtimeOpen={!lightweight && runtimeOpen && activeInspection === "runtime" && !runtimeCompact}
              runtimeStatus={runtimeStatus}
              cssOpen={!lightweight && cssOpen && activeInspection === "css"}
              feedbackDisabled={!!unknownRequest}
              onPick={() => {if(picking){suspend();return;}changeMode('standard');const mode=scope?.isCurrent()?'runtime':'html';openInspection(mode);options.document.defaultView!.requestAnimationFrame(()=>{beforePick(mode);(mode==='runtime'?runtimePicker:htmlPicker).current?.startPick();});}}
              onTextPick={() => setTextPicking(value=>!value)}
              textPicking={textPicking}
              onCollapse={collapseLight}
              onIdeas={() => { if (feedbackOpen && !lightDetails && !picking) closeFeedback(); else { cancelInlinePick(); setInlineTarget(undefined); setLightDetails(false); void openFeedback(); } }}
              onHtml={() => { if (!lightweight && htmlOpen && activeInspection === "html") closeInspection("html"); else { changeMode("standard"); openInspection("html"); } }}
              {...(runtimeAvailable ? { onRuntime: () => { if (!lightweight && runtimeOpen && !runtimeCompact && foreground === "runtime") closeInspection("runtime"); else { changeMode("standard"); openInspection("runtime"); } } } : {})}
              onObjects={() => {changeMode("standard");if(objectsOpen && activeInspection === "objects") closeObjects();else {setObjectsOpen(true);activate("objects");}}}
              objectsOpen={objectsOpen && activeInspection === "objects"}
              onCss={() => { if (!lightweight && cssOpen && activeInspection === "css") closeCss(); else { changeMode("standard"); setCssOpen(true); activate("css"); } }}
            />
          )}
          {(mode === "standard" || lightExpanded) && managementUrl && <ManagementLink url={managementUrl} />}
          {options.role !== 'subject' && (mode === "standard" || lightExpanded) && <AutomationHelp guide={automationGuide}/>}
        </>
      }
      status={
        saved || notice || unknownRequest ? (
          <>
            {saved && <Disclosure summary="原站点草稿"><Textarea readOnly aria-label="原站点草稿" value={saved.annotation} />{saved.uncertain && <p>原提交结果待核对；草稿未迁移。</p>}</Disclosure>}
            {notice && <span role="status">{notice}</span>}
            {unknownRequest && <Button {...ids('feedback-verify-original')} onClick={() => void feedbackSession.outcome(unknownRequest).then(report)}>核对原添加结果</Button>}
          </>
        ) :
        undefined
      }
      feedback={
        <ToolPanel
          surface="feedback"
          document={options.document}
          subject={options.role === "subject"}
          name="反馈"
          open={feedbackOpen}
          commentPlacement={{ mode, active: feedbackOpen && (!lightweight || (lightExpanded && !lightDetails && !picking)), ...(commentAnchor ? { anchor: commentAnchor } : {}) }}
          onActivate={() => activate("feedback")}
          onClose={closeFeedback}
        >
          {lightweight && <InlineSubject {...(inlineTarget ? { target: inlineTarget } : {})} stale={targetStale} details={lightDetails} onDetails={() => { if (!inlineTarget || !targetIsCurrent()) { setNotice("原对象已失效；可查看已留存引用或重新选择。"); return; } setLightDetails(true); openInspection(inlineTarget.basis); }} />}
          {feedbackMounted && <FeedbackPanel presentation="standard" options={options} controller={hostController} adapter={hostAdapter} fileFeedback={fileFeedback} composer={composer} open={feedbackOpen} saved={saved} quickActions={quickActions}
            {...(local ? {editor: local.editorBinding, connection: local.connection} : {})}
            toolbarAccessory={markerAvailable && <>
              <StudioTool {...ids('feedback-page-markers')} label="定位本页反馈" title={markerNotice || '定位本页待处理反馈'} variant="quiet" aria-pressed={showPageFeedback} onClick={togglePageFeedback}><MapPin aria-hidden="true"/></StudioTool>
              <span className="reference-announcement" role="status">{markerNotice}</span>
            </>}
            onFeedbackSpace={setRuntimeFeedbackSpace} onMounted={feedbackSession.mount.attach} onBrowse={browseFeedback} onClose={closeFeedback} />}
        </ToolPanel>
      }
      inspection={
        <>
          <ToolPanel
            surface="html"
            document={options.document}
            subject={options.role === "subject"}
            name="HTML Inspection"
            open={htmlOpen}
            compact={htmlCompact}
            onCompactChange={setHtmlCompact}
            onActivate={() => activate("html")}
            picking={htmlPicking && !cssPicking}
            onClose={closeStudio}
          >
            <HtmlInspectionPanel
              {...(options.designContext ? { designContext: options.designContext } : {})}
              ref={htmlPicker}
              provider={htmlProvider}
              document={options.document}
              open={htmlOpen}
              compact={htmlCompact}
              active={htmlOpen && activeInspection === "html"}
              onBeforePick={() => beforePick("html")}
              onPicking={setHtmlPicking}
              onSelection={(nodeId) => {setCssTarget(htmlCssTarget(htmlProvider, options.document, nodeId));setCssSubject({kind:'html',id:nodeId});}}
              {...inspectionActions}
              onStudioActions={bindHtmlStudio}
            />
          </ToolPanel>
          {runtimeAvailable && (
            <ToolPanel
              surface="runtime"
              document={options.document}
              subject={options.role === "subject"}
              name="React / Runtime Inspection"
              open={runtimeOpen}
              compact={runtimeCompact}
              onCompactChange={setRuntimeCompact}
              onActivate={() => activate("runtime")}
              picking={canvasPicking || inspectionSnapshot.task === "inspect-selecting" && !cssPicking}
              onClose={closeStudio}
            >
              <CanvasRuntime onPicking={setCanvasPicking} onStudioActions={bindCanvasStudio} scenes={availableSources.scenes} remoteSources={runtimeObjectSources} document={options.document} active={runtimeOpen && activeInspection === 'runtime'} open={runtimeOpen} compact={runtimeCompact}
                add={(scene, id) => addCanvasFeedback(feedbackSession, scene, id)}
                addImage={image => addImageResource(feedbackSession, image)}
                onBeforePick={() => {cancelInlinePick(); cancelCssPick(); htmlPicker.current?.cancelPick(); runtimePicker.current?.cancelPick();}}
                {...(originalAvailable ? {renderOriginal: (active: boolean) => localReact ? localReact.render({active,open:runtimeOpen,compact:runtimeCompact}) : runtimeReady ? renderRuntimePanel?.({picker:runtimePicker,open:runtimeOpen,compact:runtimeCompact,active,onBeforePick:()=>beforePick('runtime'),actions:{...inspectionActions,onStudioActions:bindRuntimeStudio},onComponentStructure:id=>{void referenceStructure(id);}}) : <section {...ids('runtime-connection')} className="dv-section" aria-label="React / Runtime 连接"><p role="status">React / Runtime · {runtimeStatus}</p><p>{connection.message}</p><Button {...ids('runtime-reconnect')} disabled={reconnecting || connection.connection === 'connecting' || connection.binding === 'checking'} onClick={() => void reconnectRuntime()}>重新连接 React / Runtime</Button></section>} : {})}/>
            </ToolPanel>
          )}
        </>
      }
      objects={<ToolPanel surface="objects" name="对象与数据" document={options.document} subject={options.role === 'subject'} open={objectsOpen} onActivate={() => activate('objects')} onClose={closeStudio}><ObjectInspectionPanel onStudioActions={bindObjectStudio} document={options.document} active={objectsOpen && activeInspection === 'objects'} onAddResource={inspectionActions.onAddResource!}/></ToolPanel>}
      css={
        <ToolPanel surface="css" document={options.document} subject={options.role === "subject"} name="CSS" open={cssOpen} compact={cssCompact || !!cssPicking} onCompactChange={setCssCompact} picking={!!cssPicking} onActivate={() => activate("css")} onClose={closeStudio}>
          {cssPicking && <div className="dv-inspection-toolbar"><IconButton {...ids('css-cancel-pick')} label="取消 CSS 选择" aria-keyshortcuts="Escape" onClick={cancelCssPick}><X size={16} /></IconButton><span role="status">选择 {cssPicking === "html" ? "HTML 元素" : "Runtime 组件"}</span></div>}
          <CssPanel document={options.document} provider={htmlProvider} open={cssOpen && activeInspection === "css"} compact={cssCompact || !!cssPicking} target={cssTarget} activation={cssActivation} {...(cssSubject&&cssTarget?.isCurrent()&&(cssSubject.kind==='html'||scope?.isCurrent())?{captureImage:(role:import('@dancingai/inspection-contracts/context').ContextVisualRole,signal:AbortSignal)=>cssSubject.kind==='html'?captureStudioHtmlScreenshot(htmlProvider,options.document,cssSubject.id,role,signal):captureStudioRuntimeScreenshot(scope!,options.document,{type:'component',componentId:cssSubject.id},role,signal)}:{})} onAddResource={inspectionActions.onAddResource} pickHtml={() => pickCss("html")} {...(scope?.isCurrent() ? { pickRuntime: () => pickCss("runtime") } : {})} />
        </ToolPanel>
      }
    />
  );
}
