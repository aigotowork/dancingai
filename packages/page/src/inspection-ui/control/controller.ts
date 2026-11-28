/** @aiPurpose Own scoped selection, persistent scratch input, evidence planning and one frozen submission lane. */
import {isReferenceImageDrafts, referenceImageMetadata, isGetIssueReferenceImageResult, type ReferenceImageDraft} from "@dancingai/inspection-contracts/protocol";
import {
  type ComponentSelectedEventPayload,
  type ComponentSummary,
  type CreateReviewIssueParams,
  type GetReviewIssueCapturePlanResult,
  type IssueRecord,
  isComponentSelectedEvent,
  isCreateReviewIssueParams,
  isGetComponentSummaryResult,
  isGetComponentSummaryParams,
  isGetReviewIssueCapturePlanResult,
  isGetIssuesResult,
  isGetReviewContextResult,
  isReviewSelectionEvent,
  isSetInteractionControlResult,
  MAX_ISSUE_ANNOTATION_LENGTH,
  type ReviewSelectionEventPayload,
  type SetReviewModeParams,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import type {
  PageInspectionController,
  PageInspectionControllerOptions,
  PageInspectionControlState,
  PageInspectionDraft,
  PageInspectionFrozenInput,
  PageInspectionHostBridge,
  PageInspectionHostSnapshot,
  PageInspectionPhase,
  PageInspectionReadState,
  PageInspectionSelectionMode,
  PageInspectionSnapshot,
  PageInspectionTask,
  PageInspectionTransport,
} from "./contracts.js";
import {
  boundedFailureMessage,
  copyHostSnapshot,
  copyReviewSelection,
  createPageMutationId,
  type OwnedLease,
  readyIdentity,
  readyTaskMessage,
  reviewTargetLabel,
  type SessionIdentity,
  sameHostSnapshot,
  sameIdentity,
} from "./model.js";
import { setPageSelectionMode } from "./selection-mode.js";
import { preparePageControlSession } from "./session-preparation.js";
import { freezeReviewSubmission, isReviewSubmissionResult } from "./submission.js";

/**
 * @aiPurpose Own page-local selection, bounded target identity and Issue submission lifetimes.
 * @aiUsage Compose with the current Client bridge and transport; dispose when the page host closes.
 */
export function createPageInspectionController(
  bridge: PageInspectionHostBridge,
  transport: PageInspectionTransport,
  options: PageInspectionControllerOptions = {},
): PageInspectionController {
  const now = options.now ?? Date.now;
  const listeners = new Set<() => void>();
  let disposed = false;
  let hostSnapshot: PageInspectionHostSnapshot | null = null;
  let preparedIdentity: SessionIdentity | null = null;
  let preparingIdentity: SessionIdentity | null = null;
  let ownedLease: OwnedLease | null = null;
  let phase: PageInspectionPhase = "waiting";
  let sessionLabel: string | null = null;
  let target: ReviewSelectionEventPayload | null = null;
  let componentId: string | null = null;
  let targetSummary: ComponentSummary | null = null;
  let targetGeneration = 0;
  let capturePlan: GetReviewIssueCapturePlanResult | null = null;
  let capturePlanLoading = false;
  let capturePlanError: string | null = null;
  let capturePlanGeneration = 0;
  let suspendedDraft: {
    identity: SessionIdentity; selection: ReviewSelectionEventPayload; component: ComponentSummary | null;
  } | null = null;
  let annotation = "";
  let severity: PageInspectionSnapshot["severity"] = "bug";
  let message: string | undefined;
  let receipt: IssueRecord | null = null;
  let frozenInput: PageInspectionFrozenInput | null = null;
  let includeScreenshot = true;
  let referenceImages: readonly ReferenceImageDraft[] = [];
  let readState: PageInspectionReadState = { status: "idle" };
  let readGeneration = 0;
  let issueOutcome: "created" | "existing" | null = null;
  let issueMutationId: string | null = null;
  let task: PageInspectionTask = "idle";
  let control: PageInspectionControlState = "none";
  let activeMode: PageInspectionSelectionMode | null = null;
  let reviewSelectionMode: SetReviewModeParams["selectionMode"] = "component-or-region";
  let retryMode: PageInspectionSelectionMode | null = null;
  let inspectAvailable = false;
  let reviewAvailable = false;
  let summaryAvailable = false;
  let capabilities: readonly string[] = [];
  let starting = false;
  let completing = false;
  let submitting = false;
  let lifecycleGeneration = 0;
  let commandGeneration = 0;
  let pendingInspectSelection: number | undefined;
  let mutationSequence = 0;
  let reconciliation = Promise.resolve();
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let reconnectDelay = 500;

  const unsubscribeHost = bridge.subscribe((snapshot) => {
    void enqueueReconciliation(snapshot);
  });
  const unsubscribeConnection = transport.subscribeConnection(handleConnection);
  const unsubscribeEvents = transport.subscribeEvents(handleEvent);
  const ready = enqueueInitialHost();

  return {
    ready,
    getSnapshot,
    subscribe(listener) {
      if (disposed) return () => undefined;
      listeners.add(listener);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        listeners.delete(listener);
      };
    },
    startInspect() {
      return startSelection("inspect");
    },
    startReview(mode = "component-or-region") {
      return startSelection("review", mode);
    },
    startPageReview,
    selectComponent,
    refreshCapturePlan,
    reconnect,
    restoreDraft,
    cancelSubmissionWait,
    cancelReview,
    discardTask,
    updateAnnotation(nextAnnotation) {
      if (disposed || task !== "review-draft") return;
      annotation = nextAnnotation.slice(0, MAX_ISSUE_ANNOTATION_LENGTH);
      publish();
    },
    setSeverity(nextSeverity) {
      if (disposed || task !== "review-draft") return;
      severity = nextSeverity;
      publish();
    },
    setReferenceImages(images) {
      if (disposed || task !== "review-draft") return;
      if (!isReferenceImageDrafts(images)) throw new TypeError("Invalid user reference images");
      referenceImages = structuredClone(images);
      publish();
    },
    getReferenceImageDrafts() { return structuredClone(referenceImages); },
    async readReferenceImage(referenceId) {
      const identity = readyIdentity(hostSnapshot), original = receipt;
      if (disposed || !identity || !original || !bridgeStillMatches(identity) || original.scope.sessionId !== identity.sessionId) throw new Error("Original Issue is no longer bound to this page");
      const params = {issueId: original.id, referenceId, expectedRevision: original.revision};
      const value = await transport.request({method: RPC_METHODS.getIssueReferenceImage, sessionId: identity.sessionId, params});
      if (disposed || !bridgeStillMatches(identity) || receipt !== original || !isGetIssueReferenceImageResult(value, params, identity.sessionId) || value.projectId !== original.scope.projectId) throw new Error("Original reference image scope changed");
      return value;
    },
    setIncludeScreenshot(include) {
      if (disposed || task !== "review-draft") return;
      includeScreenshot = include;
      void refreshCapturePlan();
      publish();
    },
    submitReview,
    checkSubmission,
    readIssue,
    cancelRead,
    openDetails() {
      if (activeMode !== null || starting || completing || submitting) {
        cancelReview();
        return;
      }
      const sessionId =
        frozenInput?.sessionId ??
        receipt?.scope.sessionId ??
        readyIdentity(hostSnapshot)?.sessionId ??
        null;
      if (task === "inspect-result" && componentId !== null) {
        options.onNavigate?.({
          sessionId,
          componentId,
          issueId: null,
          view: "component",
        });
        return;
      }
      if (receipt !== null) {
        options.onNavigate?.({
          sessionId,
          componentId: null,
          issueId: receipt.id,
          view: "issue",
        });
        return;
      }
      options.onNavigate?.({
        sessionId,
        componentId: null,
        issueId: null,
        view: isUnknown() ? "issue" : retryMode === "inspect" ? "component" : "review",
      });
    },
    dispose,
  };

  function getSnapshot(): PageInspectionSnapshot {
    const currentIdentity = readyIdentity(hostSnapshot);
    const identityReady = currentIdentity !== null && sameIdentity(preparedIdentity, currentIdentity) &&
      bridgeStillMatches(currentIdentity) && transport.getConnectionSnapshot().status === "connected";
    const retained = currentIdentity !== null && suspendedDraft !== null &&
      sameIdentity(suspendedDraft.identity, currentIdentity) && bridgeStillMatches(currentIdentity) ? suspendedDraft : null;
    const visibleSelection = target ?? retained?.selection ?? null;
    const visibleComponent = targetSummary ?? retained?.component ?? null;
    const canStartTask =
      !starting &&
      !completing &&
      !submitting &&
      (task === "idle" ||
        task === "inspect-result" ||
        task === "review-draft" ||
        task === "submitted" ||
        task === "command-error");
    const canRetryPreparation =
      currentIdentity !== null && canStartTask && (phase === "unavailable" || identityReady);
    return Object.freeze({
      phase,
      sessionLabel,
      targetLabel:
        componentId !== null
          ? targetSummary?.id === componentId
            ? targetSummary.displayName
            : "Selected component"
          : reviewTargetLabel(visibleSelection, visibleComponent),
      annotation,
      severity,
      canSubmit:
        task === "review-draft" &&
        identityReady &&
        target !== null &&
        annotation.trim().length > 0 &&
        !submitting && !starting && !completing,
      busy: starting || completing || submitting,
      ...(message === undefined ? {} : { message }),
      task,
      control,
      componentId,
      selection: visibleSelection === null ? null : copyReviewSelection(visibleSelection),
      component: visibleComponent === null ? null : structuredClone(visibleComponent),
      capturePlan: capturePlan === null ? null : structuredClone(capturePlan),
      capturePlanLoading,
      capturePlanError,
      capabilities,
      issueId: receipt?.id ?? null,
      issueOutcome,
      receipt,
      includeScreenshot,
      frozenInput,
      readState,
      canRead: canReadSubmission(),
      retryMode,
      canStartInspect: identityReady && inspectAvailable && canStartTask,
      canStartReview: identityReady && reviewAvailable && canStartTask,
      canRetryInspect: canRetryPreparation && !inspectAvailable,
      canRetryReview: canRetryPreparation && !reviewAvailable,
      canDiscard:
        task === "inspect-result" ||
        task === "review-draft" ||
        task === "submitted" ||
        task === "submitted-read-error" ||
        task === "command-error",
    });
  }

  function enqueueReconciliation(snapshot: PageInspectionHostSnapshot): Promise<void> {
    const next = reconciliation.then(() => reconcileHost(snapshot));
    reconciliation = next.catch(() => undefined);
    return next;
  }

  async function enqueueInitialHost(): Promise<void> {
    try {
      await enqueueReconciliation(bridge.getSnapshot());
    } catch (error) {
      if (disposed) return;
      resetTask();
      phase = "unavailable";
      task = "command-error";
      message = boundedFailureMessage("DancingAI Control host is unavailable", error);
      publish();
    }
  }

  async function reconcileHost(rawSnapshot: PageInspectionHostSnapshot): Promise<void> {
    if (disposed) return;
    let next: PageInspectionHostSnapshot;
    try {
      next = copyHostSnapshot(rawSnapshot);
    } catch (error) {
      const recovery = preserveRecovery();
      suspendedDraft = null;
      invalidateHostWork();
      hostSnapshot = null;
      resetTask();
      phase = "unavailable";
      task = "command-error";
      recovery();
      message = boundedFailureMessage("DancingAI Control host returned an invalid snapshot", error);
      publish();
      return;
    }
    if (sameHostSnapshot(hostSnapshot, next)) return;

    const previousIdentity = readyIdentity(hostSnapshot);
    const nextIdentity = readyIdentity(next);
    const recovery = preserveRecovery();
    suspendedDraft = null;
    invalidateHostWork();
    hostSnapshot = next;
    sessionLabel = nextIdentity === null ? null : `Session ${nextIdentity.sessionId}`;
    resetTask();
    recovery();
    publish();

    if (!sameIdentity(previousIdentity, nextIdentity)) {
      await transport.disconnect().catch(() => undefined);
    }
    if (disposed || hostSnapshot !== next) return;
    if (next.status === "disposed") {
      phase = "disposed";
      message = "Review host has been disposed";
      publish();
      return;
    }
    if (nextIdentity === null) {
      phase = "waiting";
      message = "Waiting for a live runtime session";
      publish();
      return;
    }
    await prepareSession(nextIdentity);
  }

  async function prepareSession(identity: SessionIdentity): Promise<void> {
    const generation = ++lifecycleGeneration;
    preparingIdentity = identity;
    inspectAvailable = false;
    reviewAvailable = false;
    summaryAvailable = false;
    capabilities = [];
    if (!hasRecovery()) task = suspendedDraft === null ? "idle" : "review-draft";
    control = "none";
    retryMode = null;
    phase = "waiting";
    message = hasRecovery() ? recoveryMessage() : "Connecting DancingAI Control";
    publish();
    try {
      const prepared = await preparePageControlSession(transport, identity.sessionId, () =>
        isCurrentLifecycle(identity, generation) && transport.getConnectionSnapshot().status === "connected",
      );
      if (prepared === null) return;
      inspectAvailable = prepared.availability.inspect;
      reviewAvailable = prepared.availability.review;
      summaryAvailable = prepared.summaryAvailable;
      capabilities = prepared.capabilities;
      preparedIdentity = identity;
      sessionLabel = `${prepared.appName} - ${identity.sessionId}`;
      if (!inspectAvailable && !reviewAvailable) {
        phase = "unavailable";
        if (!hasRecovery()) task = "command-error";
        message = `Page tasks are unavailable: missing ${prepared.availability.missing.join(", ")}`;
        publish();
        return;
      }
      phase = "ready";
      message = hasRecovery()
        ? recoveryMessage()
        : readyTaskMessage(inspectAvailable, reviewAvailable);
      publish();
      await resumeDraft(identity, generation);
    } catch (error) {
      if (!isCurrentLifecycle(identity, generation)) return;
      preparedIdentity = null;
      inspectAvailable = false;
      reviewAvailable = false;
      phase = "unavailable";
      if (!hasRecovery()) task = "command-error";
      message = boundedFailureMessage("DancingAI Control is unavailable", error);
      publish();
    } finally {
      if (lifecycleGeneration === generation && sameIdentity(preparingIdentity, identity)) preparingIdentity = null;
    }
  }

  function handleConnection(
    snapshot: ReturnType<PageInspectionTransport["getConnectionSnapshot"]>,
  ) {
    if (disposed) return;
    const identity = readyIdentity(hostSnapshot);
    if (options.reconnectOnDisconnect) {
      if (snapshot.status === "connected") {clearTimeout(reconnectTimer); reconnectTimer = undefined; reconnectDelay = 500;}
      else if (snapshot.status === "disconnected" && identity !== null && reconnectTimer === undefined) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = undefined;
          if (!disposed && readyIdentity(hostSnapshot) !== null && transport.getConnectionSnapshot().status === "disconnected")
            void reconnect().catch(() => undefined);
        }, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 5000);
      }
    }
    if (snapshot.status === "connected") {
      if (
        identity !== null &&
        preparedIdentity === null &&
        !sameIdentity(preparingIdentity, identity)
      ) {
        void prepareSession(identity);
      }
      return;
    }
    if (preparedIdentity === null && ownedLease === null && !submitting &&
        (preparingIdentity === null || snapshot.status === "connecting")) return;
    const lease = ownedLease;
    const released = lease === null;
    if (lease !== null) void releaseLeaseIfCurrent(lease);
    const recovery = preserveRecovery();
    if (identity !== null && task === "review-draft" && target !== null) {
      suspendedDraft = { identity, selection: target, component: targetSummary };
    }
    invalidateHostWork();
    resetTaskData(true);
    task = suspendedDraft === null ? "idle" : "review-draft";
    recovery();
    control = released ? "none" : "lost";
    retryMode = null;
    phase = "waiting";
    message =
      snapshot.failure === null
        ? "DevTools connection lost; waiting to reconnect"
        : `DevTools connection lost: ${snapshot.failure.message.slice(0, 180)}`;
    publish();
  }

  async function startPageReview(anchor: string): Promise<void> {
    if (!anchor || anchor.trim() !== anchor || anchor.length > 512) return;
    const prepared = await prepareTargetChange("review");
    if (prepared === null) return;
    const { identity, generation } = prepared;
    if (!isCurrentCommand(identity, generation)) return;
    target = Object.freeze({ selectionId: createPageMutationId("issue", identity, now(), ++mutationSequence),
      target: Object.freeze({ type: "page", anchor }), selectedAt: now() });
    starting = false;
    task = "review-draft";
    phase = "controlling";
    control = "none";
    message = "Selection ready for annotation; interaction control released";
    publish();
    void refreshCapturePlan();
  }

  async function selectComponent(selectedId: string, mode: PageInspectionSelectionMode = "review"): Promise<void> {
    if (!isGetComponentSummaryParams({ componentId: selectedId }) || selectedId.trim() !== selectedId) return;
    const prepared = await prepareTargetChange(mode, mode === 'inspect');
    if (prepared === null) return;
    const { identity, generation } = prepared;
    if (!isCurrentCommand(identity, generation)) return;
    try {
      const summary = await readComponentSummary(identity, selectedId);
      if (!isCurrentCommand(identity, generation)) return;
      targetSummary = summary;
      if (mode === "inspect") {
        componentId = selectedId;
        starting = false;
        retryMode = null;
        task = "inspect-result";
        phase = "ready";
        control = "none";
        message = "Component selected";
        publish();
        return;
      }
      target = copyReviewSelection({
        selectionId: createPageMutationId("issue", identity, now(), ++mutationSequence),
        target: { type: "component", componentId: selectedId }, selectedAt: now(),
      });
      starting = false;
      task = "review-draft";
      phase = "controlling";
      control = "none";
      message = "Component ready for annotation";
      publish();
      void refreshCapturePlan();
    } catch (error) {
      if (!isCurrentCommand(identity, generation)) return;
      starting = false;
      task = "command-error";
      phase = "ready";
      retryMode = mode;
      message = boundedFailureMessage("The selected component is no longer available", error);
      publish();
    } finally {
      if (pendingInspectSelection === generation) pendingInspectSelection = undefined;
    }
  }

  async function readComponentSummary(identity: SessionIdentity, selectedId: string): Promise<ComponentSummary> {
    if (!summaryAvailable) throw new Error("Component index is unavailable");
    const params = { componentId: selectedId };
    const result = await transport.request({ method: RPC_METHODS.getComponentSummary, params, sessionId: identity.sessionId });
    if (!isGetComponentSummaryResult(result, params)) throw new TypeError("Invalid component summary");
    return structuredClone(result.component);
  }

  async function refreshCapturePlan(): Promise<void> {
    clearCapturePlan();
    const identity = readyIdentity(hostSnapshot);
    const selection = target;
    if (disposed || task !== "review-draft" || identity === null || selection === null ||
        !sameIdentity(preparedIdentity, identity) || !bridgeStillMatches(identity) ||
        transport.getConnectionSnapshot().status !== "connected") {
      if (!disposed) publish();
      return;
    }
    const generation = capturePlanGeneration;
    const lifecycle = lifecycleGeneration;
    const params = { selection, includeScreenshot };
    const current = () => generation === capturePlanGeneration && target === selection &&
      task === "review-draft" && params.includeScreenshot === includeScreenshot &&
      isCurrentLifecycle(identity, lifecycle) && sameIdentity(preparedIdentity, identity) &&
      transport.getConnectionSnapshot().status === "connected";
    capturePlanLoading = true;
    publish();
    try {
      const result = await transport.request({ method: RPC_METHODS.getReviewIssueCapturePlan, params, sessionId: identity.sessionId });
      if (!current()) return;
      if (!isGetReviewIssueCapturePlanResult(result, params)) throw new TypeError("Invalid evidence capture plan");
      capturePlan = structuredClone(result);
    } catch (error) {
      if (!current()) return;
      capturePlanError = boundedFailureMessage("Evidence plan unavailable", error);
    }
    if (!current()) return;
    capturePlanLoading = false;
    publish();
  }

  function clearCapturePlan(): void {
    capturePlanGeneration += 1;
    capturePlan = null;
    capturePlanLoading = false;
    capturePlanError = null;
  }

  function restoreDraft(draft: PageInspectionDraft): void {
    if (disposed || hasRecovery()) return;
    if (typeof draft.annotation !== "string" || !["bug", "suggestion", "question"].includes(draft.severity) ||
        typeof draft.includeScreenshot !== "boolean") throw new TypeError("Invalid scratch draft");
    annotation = draft.annotation.slice(0, MAX_ISSUE_ANNOTATION_LENGTH);
    severity = draft.severity;
    const screenshotChanged = includeScreenshot !== draft.includeScreenshot;
    includeScreenshot = draft.includeScreenshot;
    if (screenshotChanged) void refreshCapturePlan();
    publish();
  }

  async function reconnect(): Promise<void> {
    if (disposed || starting || completing || activeMode !== null) return;
    let snapshot: PageInspectionHostSnapshot;
    try { snapshot = copyHostSnapshot(bridge.getSnapshot()); }
    catch { await enqueueInitialHost(); return; }
    if (!sameHostSnapshot(hostSnapshot, snapshot)) {
      await enqueueReconciliation(snapshot);
      return;
    }
    const identity = readyIdentity(snapshot);
    if (identity === null) return;
    handleConnection({ status: "disconnected", failure: null });
    const generation = ++lifecycleGeneration;
    await transport.disconnect().catch(() => undefined);
    if (!isCurrentLifecycle(identity, generation)) return;
    await prepareSession(identity);
  }

  async function resumeDraft(identity: SessionIdentity, lifecycle: number): Promise<void> {
    const draft = suspendedDraft;
    if (draft === null || !sameIdentity(draft.identity, identity) || !reviewAvailable || hasRecovery()) return;
    const generation = targetGeneration;
    const current = () => suspendedDraft === draft && generation === targetGeneration &&
      isCurrentLifecycle(identity, lifecycle) && transport.getConnectionSnapshot().status === "connected";
    try {
      const selectedId = draft.selection.target.componentId;
      const summary = selectedId === undefined ? null : await readComponentSummary(identity, selectedId);
      if (!current()) return;
      suspendedDraft = null;
      target = draft.selection;
      targetSummary = summary;
      task = "review-draft";
      phase = "controlling";
      message = "Draft restored in the original page session";
      publish();
      void refreshCapturePlan();
    } catch (error) {
      if (!current()) return;
      suspendedDraft = null;
      task = "command-error";
      retryMode = "review";
      message = boundedFailureMessage("The selected component is no longer available", error);
      publish();
    }
  }

  async function prepareTargetChange(mode: PageInspectionSelectionMode, inspectSelection = false): Promise<{
    identity: SessionIdentity; generation: number;
  } | null> {
    if (disposed || (starting && !(inspectSelection && pendingInspectSelection === commandGeneration)) || completing || submitting || activeMode !== null ||
        !["idle", "inspect-result", "review-draft", "submitted", "command-error"].includes(task)) return null;
    const identity = readyIdentity(hostSnapshot);
    if (identity === null || !bridgeStillMatches(identity)) return null;
    const generation = ++commandGeneration;
    suspendedDraft = null;
    resetTaskData(receipt === null);
    starting = true;
    // Selecting another target in the admitted session does not reconnect it or
    // publish an empty selection while capability preparation is repeated.
    if (!sameIdentity(preparedIdentity, identity) || transport.getConnectionSnapshot().status !== "connected" ||
        !(mode === "inspect" ? inspectAvailable : reviewAvailable)) await prepareSession(identity);
    if (!isCurrentCommand(identity, generation)) {
      if (generation === commandGeneration) { starting = false; publish(); }
      return null;
    }
    const available = mode === "inspect" ? inspectAvailable : reviewAvailable;
    if (!available) {
      starting = false;
      task = "command-error";
      retryMode = mode;
      phase = "unavailable";
      message = `${mode === "inspect" ? "Pick" : "Review"} is unavailable for this runtime`;
      publish();
      return null;
    }
    if (inspectSelection) pendingInspectSelection = generation;
    return { identity, generation };
  }

  async function startSelection(
    mode: PageInspectionSelectionMode,
    selectionMode: SetReviewModeParams["selectionMode"] = "component-or-region",
  ): Promise<void> {
    const prepared = await prepareTargetChange(mode);
    if (prepared === null) return;
    const { identity, generation } = prepared;
    if (!isCurrentCommand(identity, generation)) return;
    const clientMutationId = createPageMutationId("control", identity, now(), ++mutationSequence);
    reviewSelectionMode = selectionMode;
    activeMode = mode;
    retryMode = mode;
    starting = true;
    control = "acquiring";
    phase = "ready";
    message = `Acquiring ${mode === "inspect" ? "Pick" : "Review"} control`;
    publish();
    try {
      const acquisition = await bridge.acquireInteractionControl(clientMutationId);
      if (!isSetInteractionControlResult(acquisition, { action: "acquire", clientMutationId })) {
        throw new TypeError("Invalid interaction-control result");
      }
      if (!isCurrentCommand(identity, generation)) {
        if (acquisition.status === "acquired") await bridge.releaseInteractionControl(acquisition.leaseId);
        return;
      }
      if (acquisition.status === "controlled-elsewhere") {
        starting = false;
        activeMode = null;
        control = "controlled-elsewhere";
        task = "command-error";
        phase = "controlled-elsewhere";
        message = `${mode === "inspect" ? "Pick" : "Review"} is controlled by another DevTools surface`;
        publish();
        return;
      }
      const lease: OwnedLease = { ...identity, leaseId: acquisition.leaseId };
      ownedLease = lease;
      control = "owned";
      await setPageSelectionMode(transport, mode, identity.sessionId, lease.leaseId, true, reviewSelectionMode);
      if (!isCurrentCommand(identity, generation) || ownedLease !== lease) {
        if (!completing) releaseLeaseIfCurrent(lease);
        return;
      }
      starting = false;
      phase = "controlling";
      task = mode === "inspect" ? "inspect-selecting" : "review-selecting";
      message =
        mode === "inspect"
          ? "Pick one component; selection blocks page activation"
          : "Select one component or region in the page";
      publish();
    } catch (error) {
      if (!isCurrentCommand(identity, generation)) return;
      const lease = ownedLease;
      if (lease !== null) releaseLeaseIfCurrent(lease);
      starting = false;
      activeMode = null;
      control = "none";
      task = "command-error";
      phase = "ready";
      message = boundedFailureMessage(
        `Unable to start ${mode === "inspect" ? "Pick" : "Review"}`,
        error,
      );
      publish();
    }
  }

  function handleEvent(
    event: Parameters<Parameters<PageInspectionTransport["subscribeEvents"]>[0]>[0],
  ) {
    if (disposed || completing || phase !== "controlling") return;
    const identity = readyIdentity(hostSnapshot);
    const lease = ownedLease;
    if (
      identity === null ||
      lease === null ||
      !sameIdentity(identity, lease) ||
      !bridgeStillMatches(identity)
    ) {
      return;
    }
    const generation = commandGeneration;
    if (
      activeMode === "inspect" &&
      task === "inspect-selecting" &&
      isComponentSelectedEvent(event) &&
      event.sessionId === identity.sessionId
    ) {
      void completeSelection("inspect", identity, lease, generation, event.payload);
    } else if (
      activeMode === "review" &&
      task === "review-selecting" &&
      isReviewSelectionEvent(event) &&
      event.sessionId === identity.sessionId
    ) {
      void completeSelection("review", identity, lease, generation, event.payload);
    }
  }

  async function completeSelection(
    mode: "inspect",
    identity: SessionIdentity,
    lease: OwnedLease,
    generation: number,
    selection: ComponentSelectedEventPayload,
  ): Promise<void>;
  async function completeSelection(
    mode: "review",
    identity: SessionIdentity,
    lease: OwnedLease,
    generation: number,
    selection: ReviewSelectionEventPayload,
  ): Promise<void>;
  async function completeSelection(
    mode: PageInspectionSelectionMode,
    identity: SessionIdentity,
    lease: OwnedLease,
    generation: number,
    selection: ComponentSelectedEventPayload | ReviewSelectionEventPayload,
  ): Promise<void> {
    completing = true;
    message = `Completing ${mode === "inspect" ? "Pick" : "Review"} selection`;
    publish();
    let completionError: unknown;
    try {
      await setPageSelectionMode(transport, mode, identity.sessionId, lease.leaseId, false, reviewSelectionMode);
    } catch (error) {
      completionError = error;
    }
    if (!isCurrentCommand(identity, generation) || ownedLease !== lease) return;
    const released = await releaseLeaseIfCurrent(lease);
    if (!isCurrentCommand(identity, generation)) return;
    completing = false;
    activeMode = null;
    control = released ? "none" : "lost";
    if (!released || completionError !== undefined) {
      task = "command-error";
      phase = "ready";
      message =
        completionError === undefined
          ? "Page control changed; start again"
          : boundedFailureMessage(
              `Unable to complete ${mode === "inspect" ? "Pick" : "Review"}`,
              completionError,
            );
      publish();
      return;
    }
    retryMode = null;
    phase = mode === "review" ? "controlling" : "ready";
    if (mode === "inspect" && "componentId" in selection) {
      componentId = selection.componentId;
      task = "inspect-result";
      message = "Component selected; interaction control released";
    } else if (mode === "review" && "selectionId" in selection) {
      target = copyReviewSelection(selection);
      task = "review-draft";
      message = "Selection ready for annotation; interaction control released";
    }
    publish();
    const selectedId = componentId ?? target?.target.componentId;
    if (summaryAvailable && selectedId) void loadTargetSummary(identity, selectedId);
    if (mode === "review") void refreshCapturePlan();
  }

  async function loadTargetSummary(identity: SessionIdentity, selectedId: string): Promise<void> {
    const generation = targetGeneration;
    const lifecycle = lifecycleGeneration;
    const current = () =>
      generation === targetGeneration &&
      isCurrentLifecycle(identity, lifecycle) &&
      transport.getConnectionSnapshot().status === "connected" &&
      (componentId ?? target?.target.componentId) === selectedId;
    try {
      const params = { componentId: selectedId };
      const result = await transport.request({
        method: RPC_METHODS.getComponentSummary,
        params,
        sessionId: identity.sessionId,
      });
      if (!current() || !isGetComponentSummaryResult(result, params)) return;
      targetSummary = structuredClone(result.component);
      publish();
    } catch {
      // The selected ID remains explicit; a failed optional name lookup never guesses an identity.
    }
  }

  async function submitReview(): Promise<void> {
    if (disposed || submitting || starting || completing) return;
    const identity = readyIdentity(hostSnapshot);
    const selection = target;
    const content = annotation.trim();
    if (
      task !== "review-draft" ||
      identity === null ||
      selection === null ||
      content.length === 0 ||
      !bridgeStillMatches(identity) || !sameIdentity(preparedIdentity, identity) ||
      transport.getConnectionSnapshot().status !== "connected"
    ) {
      return;
    }
    const generation = ++commandGeneration;
    issueMutationId ??= createPageMutationId("issue", identity, now(), ++mutationSequence);
    const params: CreateReviewIssueParams = {
      clientMutationId: issueMutationId,
      selection,
      annotation: { content, severity },
      includeScreenshot,
      ...(referenceImages.length ? {referenceImages: structuredClone(referenceImages)} : {}),
    };
    if (!isCreateReviewIssueParams(params)) {
      message = "Review annotation is outside the accepted bounds";
      publish();
      return;
    }

    const intent = freezeReviewSubmission(identity.sessionId, params);
    frozenInput = Object.freeze({
      sessionId: identity.sessionId,
      targetLabel: getSnapshot().targetLabel,
      referenceImages: referenceImages.map(referenceImageMetadata),
      annotation,
      severity,
      includeScreenshot,
    });
    submitting = true;
    capturePlanGeneration += 1;
    capturePlanLoading = false;
    task = "submitting";
    message = "Submitting Issue";
    publish();
    try {
      const result = await transport.request({
        method: RPC_METHODS.createReviewIssue,
        params: intent.params,
        sessionId: intent.sessionId,
      });
      if (!isCurrentCommand(identity, generation)) return;
      if (!isReviewSubmissionResult(result, intent)) {
        throw new TypeError("Invalid create Issue response");
      }
      submitting = false;
      if (result.status === "created" || result.status === "existing") {
        receipt = structuredClone(result.issue);
        issueOutcome = result.status;
        phase = "submitted";
        task = "submitted";
        message = result.status === "created" ? "Issue submitted" : "Existing Issue opened";
      } else if (result.status === "not-found") {
        phase = "ready";
        target = null;
        targetSummary = null;
        targetGeneration += 1;
        clearCapturePlan();
        frozenInput = null;
        issueMutationId = null;
        task = "command-error";
        retryMode = "review";
        message = "The selected component is no longer available";
      } else {
        phase = "controlling";
        task = "review-draft";
        frozenInput = null;
        issueMutationId = null;
        message = `Issue creation is unavailable: ${result.message}`;
      }
      publish();
      if (task === "review-draft") void refreshCapturePlan();
    } catch {
      if (!isCurrentCommand(identity, generation)) return;
      submitting = false;
      phase = "controlling";
      task = "outcome-unknown";
      message = "Result unknown · may have been created";
      publish();
    }
  }

  function isUnknown(): boolean {
    return task === "outcome-unknown" || task === "unbound-unknown";
  }

  function cancelSubmissionWait(): void {
    if (disposed || !submitting) return;
    commandGeneration += 1;
    submitting = false;
    task = "outcome-unknown";
    message = "Waiting cancelled · result unknown; the request may have created an Issue";
    publish();
  }

  function hasRecovery(): boolean {
    return submitting || isUnknown() || receipt !== null;
  }

  function recoveryMessage(): string {
    return receipt !== null ? "Issue saved" : "Result unknown · may have been created";
  }

  // Invalidation revokes selection/write authority, while a receipt remains a historical fact.
  function preserveRecovery(): () => void {
    if (!hasRecovery()) return () => undefined;
    const savedReceipt = receipt;
    const savedOutcome = issueOutcome;
    const savedInput = frozenInput === null ? null : { ...frozenInput, targetLabel: null };
    const savedText = annotation;
    const savedReferences = referenceImages;
    return () => {
      receipt = savedReceipt;
      issueOutcome = savedOutcome;
      frozenInput = savedInput;
      annotation = savedText;
      referenceImages = savedReferences;
      task = savedReceipt === null ? "unbound-unknown" : "submitted";
      message = recoveryMessage();
    };
  }

  function canReadSubmission(): boolean {
    const identity = readyIdentity(hostSnapshot);
    const origin = receipt?.scope.sessionId ?? frozenInput?.sessionId;
    return (
      !disposed &&
      !submitting &&
      (isUnknown() || receipt !== null) &&
      readState.status !== "loading" &&
      identity !== null &&
      identity.sessionId === origin &&
      sameIdentity(preparedIdentity, identity) &&
      transport.getConnectionSnapshot().status === "connected"
    );
  }

  async function checkSubmission(): Promise<void> {
    const sessionId = frozenInput?.sessionId;
    if (!isUnknown() || !canReadSubmission() || sessionId === undefined) return;
    await readSubmission(async () => {
      const params = { limit: 20 };
      const result = await transport.request({ method: RPC_METHODS.getIssues, params, sessionId });
      if (!isGetIssuesResult(result, params, sessionId)) throw new TypeError("Invalid Issue list");
      if (result.status === "unavailable") throw new Error(result.message);
      return { status: "checked", count: result.issues.length, truncated: result.truncated };
    });
  }

  async function readIssue(): Promise<void> {
    const issue = receipt;
    if (issue === null || !canReadSubmission()) return;
    await readSubmission(async () => {
      const params = { issueId: issue.id };
      const result = await transport.request({
        method: RPC_METHODS.getReviewContext,
        params,
        sessionId: issue.scope.sessionId,
      });
      const scope = { projectId: issue.scope.projectId, sessionId: issue.scope.sessionId };
      if (!isGetReviewContextResult(result, params, scope))
        throw new TypeError("Invalid Issue details");
      if (result.status === "not-found") throw new Error("Saved details not found");
      if (result.status === "unavailable") throw new Error(result.reason);
      return { status: "ready", context: result.context };
    });
  }

  async function readSubmission(read: () => Promise<PageInspectionReadState>): Promise<void> {
    const identity = readyIdentity(hostSnapshot);
    if (identity === null) return;
    const lifecycle = lifecycleGeneration;
    const generation = ++readGeneration;
    const current = () => generation === readGeneration && isCurrentLifecycle(identity, lifecycle);
    readState = { status: "loading" };
    publish();
    try {
      const result = await read();
      if (!current()) return;
      readState = result;
      if (receipt !== null) task = "submitted";
    } catch (error) {
      if (!current()) return;
      readState = { status: "error", message: boundedFailureMessage("Read failed", error) };
      if (receipt !== null) task = "submitted-read-error";
    }
    publish();
  }

  function cancelRead(): void {
    if (disposed || readState.status !== "loading") return;
    readGeneration += 1;
    readState = { status: "idle" };
    publish();
  }

  function cancelReview(): void {
    if (disposed || completing || (activeMode === null && !starting)) return;
    const mode = activeMode;
    const identity = readyIdentity(hostSnapshot);
    const lease = ownedLease;
    const generation = ++commandGeneration;
    starting = false;
    if (
      mode !== null &&
      identity !== null &&
      lease !== null &&
      sameIdentity(identity, lease) &&
      bridgeStillMatches(identity)
    ) {
      completing = true;
      message = `Cancelling ${mode === "inspect" ? "Pick" : "Review"} selection`;
      publish();
      void completeCancellation(mode, identity, lease, generation);
      return;
    }
    activeMode = null;
    const released = lease === null;
    if (lease !== null) void releaseLeaseIfCurrent(lease);
    finishCancellation(released, undefined);
  }

  async function completeCancellation(
    mode: PageInspectionSelectionMode,
    identity: SessionIdentity,
    lease: OwnedLease,
    generation: number,
  ): Promise<void> {
    let cancellationError: unknown;
    try {
      await setPageSelectionMode(transport, mode, identity.sessionId, lease.leaseId, false, reviewSelectionMode);
    } catch (error) {
      cancellationError = error;
    }
    if (!isCurrentCommand(identity, generation) || ownedLease !== lease) return;
    const released = await releaseLeaseIfCurrent(lease);
    if (!isCurrentCommand(identity, generation)) return;
    activeMode = null;
    finishCancellation(released, cancellationError);
  }

  function finishCancellation(released: boolean, cancellationError: unknown): void {
    completing = false;
    resetTaskData(true);
    retryMode = null;
    if (!released || cancellationError !== undefined) {
      task = "command-error";
      control = released ? "none" : "lost";
      phase = "ready";
      message =
        cancellationError === undefined
          ? "Page control changed; start again"
          : boundedFailureMessage("Unable to cancel page selection", cancellationError);
      publish();
      return;
    }
    task = "idle";
    control = "none";
    if (sameIdentity(preparedIdentity, readyIdentity(hostSnapshot))) {
      phase = "ready";
      message = `Selection cancelled. ${readyTaskMessage(inspectAvailable, reviewAvailable)}`;
    }
    publish();
  }

  function discardTask(): void {
    if (disposed || starting || completing || submitting || activeMode !== null) return;
    if (task === "idle" || isUnknown()) return;
    suspendedDraft = null;
    resetTaskData();
    task = "idle";
    control = "none";
    retryMode = null;
    const prepared = sameIdentity(preparedIdentity, readyIdentity(hostSnapshot));
    phase =
      prepared && (inspectAvailable || reviewAvailable)
        ? "ready"
        : prepared
          ? "unavailable"
          : "waiting";
    message =
      phase === "ready"
        ? readyTaskMessage(inspectAvailable, reviewAvailable)
        : phase === "unavailable"
          ? "Page tasks are unavailable for this runtime"
          : "Waiting for a live runtime session";
    publish();
  }

  function dispose(): void {
    if (disposed) return;
    const lease = ownedLease;
    if (lease !== null) releaseLeaseIfCurrent(lease);
    disposed = true;
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
    suspendedDraft = null;
    resetTaskData();
    lifecycleGeneration += 1;
    commandGeneration += 1;
    readGeneration += 1;
    preparedIdentity = null;
    capabilities = [];
    activeMode = null;
    control = "none";
    task = "idle";
    phase = "disposed";
    message = "DancingAI Control has been disposed";
    publish();
    unsubscribeHost();
    unsubscribeConnection();
    unsubscribeEvents();
    void transport.disconnect().catch(() => undefined);
    listeners.clear();
  }

  function invalidateHostWork(): void {
    lifecycleGeneration += 1;
    commandGeneration += 1;
    readGeneration += 1;
    preparedIdentity = null;
    preparingIdentity = null;
    ownedLease = null;
    activeMode = null;
    inspectAvailable = false;
    reviewAvailable = false;
    summaryAvailable = false;
    capabilities = [];
    clearCapturePlan();
    starting = false;
    completing = false;
    submitting = false;
  }

  function resetTask(): void {
    resetTaskData(true);
    task = "idle";
    control = "none";
    retryMode = null;
    inspectAvailable = false;
    reviewAvailable = false;
    phase = hostSnapshot?.status === "disposed" ? "disposed" : "waiting";
    message = undefined;
  }

  function resetTaskData(preserveDraft = false): void {
    targetGeneration += 1;
    clearCapturePlan();
    targetSummary = null;
    target = null;
    componentId = null;
    if (!preserveDraft) {
      annotation = "";
      severity = "bug";
      includeScreenshot = true;
      referenceImages = [];
    }
    receipt = null;
    frozenInput = null;
    readGeneration += 1;
    readState = { status: "idle" };
    issueOutcome = null;
    issueMutationId = null;
  }

  async function releaseLeaseIfCurrent(lease: OwnedLease): Promise<boolean> {
    if (ownedLease !== lease) return false;
    ownedLease = null;
    if (!bridgeStillMatches(lease)) return false;
    try {
      const result = await bridge.releaseInteractionControl(lease.leaseId);
      return (
        isSetInteractionControlResult(result, { action: "release", leaseId: lease.leaseId }) &&
        result.status === "released"
      );
    } catch {
      // Client remains authoritative for lease loss and Overlay reset.
      return false;
    }
  }

  function bridgeStillMatches(identity: SessionIdentity): boolean {
    try {
      return sameIdentity(readyIdentity(copyHostSnapshot(bridge.getSnapshot())), identity);
    } catch {
      return false;
    }
  }

  function isCurrentLifecycle(identity: SessionIdentity, generation: number): boolean {
    return (
      !disposed &&
      lifecycleGeneration === generation &&
      sameIdentity(readyIdentity(hostSnapshot), identity) &&
      bridgeStillMatches(identity)
    );
  }

  function isCurrentCommand(identity: SessionIdentity, generation: number): boolean {
    return (
      !disposed &&
      commandGeneration === generation &&
      sameIdentity(preparedIdentity, identity) &&
      sameIdentity(readyIdentity(hostSnapshot), identity) &&
      bridgeStillMatches(identity) &&
      transport.getConnectionSnapshot().status === "connected"
    );
  }

  function publish(): void {
    for (const listener of [...listeners]) listener();
  }
}
