import { randomUUID } from "node:crypto";
import { isAbsolute } from "node:path";
import { asClientMutationId, asResourceId, asReviewId } from "@dancingai/feedback/history-model";
import type { DomainResult } from "@dancingai/feedback/history-model";
import { callClientCommand, parseClientCommandRequest, parseClientCommandResult, parseClientReceiptLookup } from "@dancingai/feedback/clients";
import type { AttachmentStageReceipt, CommandReceipt, CommandRequest, ProjectClient, ResourceChoice } from "@dancingai/feedback/clients";
import { bindCaptureFacts } from "../../src/index.js";
import { hashBytes } from "../../src/node.js";
import type { SourceCliContext } from "./runner.js";
import { INPUT_VALUE_OPTIONS, parseArgs, rowsFromInput, externalFacts } from "./input.js";
import { CLI_MAPPING_VERSION, InputFailure } from "./native-input.js";
import { canonical, frozenBytes, jsonSnapshot, loadPlan, lockJournal, persistDelivery, persistPlan } from "./journal.js";
import type { DeliveryJournal, ImportPlan, PlanItem } from "./journal.js";

type Submit = CommandRequest<"submitCapture">;
type Receipt = CommandReceipt<"submitCapture">;
/** @aiPurpose Defines the Product-owned receipt proof injected at composition. @aiUsage Missing, thrown, rejected or incompatible verification cannot confirm a write. */
export type CaptureReceiptVerifier = (originalRequest: Submit, receipt: Receipt) => DomainResult<void>;
/** @aiPurpose Restricts apply/resume to the actual Client operations they require. @aiUsage This is an injected facade, not a second Client or a provider implementation. */
export type CliImportClient = Pick<ProjectClient, "projectId" | "actor" | "getProject" | "previewCapture" | "lookupExternalRecord" | "stageAttachment" | "getAttachmentStage" | "submitCapture" | "lookupReceipt">;
/** @aiPurpose Returns durable plan progress without counting unconfirmed work as saved. @aiUsage domainWrites counts attempted write calls in this invocation, not committed objects. */
export type CliImportReport = {
  readonly reportVersion: "icomment.cli-import-report/1";
  readonly command: "import";
  readonly mode: "prepare" | "apply" | "resume";
  readonly exitCode: 0 | 1 | 2 | 3 | 130;
  readonly domainWrites: number;
  readonly planDirectory?: string;
  readonly planDigest?: string;
  readonly scope?: Pick<ImportPlan, "projectId" | "actor" | "sourceBinding" | "mappingVersion" | "descriptor">;
  readonly items: readonly { readonly externalRecordId: string; readonly status: "ready" | "unknown" | "committed" | "rejected" | "unconfirmed"; readonly clientMutationId: string; readonly body: string; readonly resourceChoice: ResourceChoice; readonly target: Submit["graph"]["target"]; readonly gaps: Submit["graph"]["gaps"]; readonly acceptedMissingEvidenceKeys: readonly string[]; readonly attachments: PlanItem["attachments"]; readonly receipt?: Receipt; readonly reason?: string }[];
  readonly error?: { readonly code: string; readonly message: string };
};

const CONTROL_VALUES = ["--plan", "--apply-plan", "--resume", "--confirm", "--resource-choice", "--resource-id", "--review-id"];

/** @aiPurpose Detects delivery mode tokens without interpreting input text as flags. @aiUsage The public runner calls this before selecting the preview or delivery parser. */
export function hasImportControl(argv: readonly string[]): boolean {
  if (argv[0] !== "import") return false;
  for (let index = 1; index < argv.length; index++) {
    const arg = argv[index]!;
    if (["--prepare", "--apply-plan", "--resume"].includes(arg)) return true;
    if (INPUT_VALUE_OPTIONS.includes(arg) || CONTROL_VALUES.includes(arg)) index++;
  }
  return false;
}

function controls(argv: readonly string[]) {
  const values = new Map<string, string>(), flags = new Set<string>(), remaining = ["import"];
  const switches = ["--prepare", "--accept-gaps", "--accept-missing"];
  for (let index = 1; index < argv.length; index++) {
    const arg = argv[index]!;
    if (switches.includes(arg)) {
      if (flags.has(arg)) throw new InputFailure("invalid-arguments", `duplicate option ${arg}`);
      flags.add(arg);
    } else if (CONTROL_VALUES.includes(arg)) {
      if (values.has(arg) || argv[index + 1] === undefined) throw new InputFailure("invalid-arguments", `invalid option ${arg}`);
      values.set(arg, argv[++index]!);
    } else {
      remaining.push(arg);
      if (INPUT_VALUE_OPTIONS.includes(arg)) {
        if (argv[index + 1] === undefined) throw new InputFailure("invalid-arguments", `missing value for ${arg}`);
        remaining.push(argv[++index]!);
      }
    }
  }
  const modes = Number(flags.has("--prepare")) + Number(values.has("--apply-plan")) + Number(values.has("--resume"));
  if (modes !== 1) throw new InputFailure("invalid-arguments", "Choose exactly one of --prepare, --apply-plan, --resume");
  const mode = flags.has("--prepare") ? "prepare" : values.has("--apply-plan") ? "apply" : "resume";
  const directory = values.get(mode === "prepare" ? "--plan" : mode === "apply" ? "--apply-plan" : "--resume");
  if (!directory || !isAbsolute(directory)) throw new InputFailure("invalid-arguments", "An absolute explicit plan directory is required");
  const allowedValues = mode === "prepare" ? ["--plan", "--resource-choice", "--resource-id", "--review-id"] : mode === "apply" ? ["--apply-plan", "--confirm"] : ["--resume"];
  if ([...values.keys()].some(key => !allowedValues.includes(key)) || (mode !== "prepare" && flags.size)) throw new InputFailure("invalid-arguments", "Options from another import mode cannot change this plan");
  if (mode !== "prepare" && remaining.length !== 1) throw new InputFailure("invalid-arguments", "Apply/resume uses only frozen plan input; source/preview flags are not accepted");
  if (mode === "prepare") {
    for (let index = 1; index < remaining.length; index++) {
      const arg = remaining[index]!;
      if (["--offline", "--report", "--dry-run"].includes(arg)) throw new InputFailure("invalid-arguments", "Prepare requires application scope checks and writes only its explicit plan directory; choose dry-run separately");
      if (INPUT_VALUE_OPTIONS.includes(arg)) index++;
    }
  }
  return { mode, directory, values, flags, previewArgs: [...remaining, "--dry-run"] } as const;
}

function requireClient(context: SourceCliContext): CliImportClient {
  const client = context.client;
  if (!client || !client.actor?.actorId || !context.sourceBinding || typeof context.verifyCaptureReceipt !== "function") throw new InputFailure("application-required", "Apply/prepare/resume requires a bound Client, explicit sourceBinding and Product receipt verifier");
  for (const method of ["getProject", "previewCapture", "lookupExternalRecord", "stageAttachment", "getAttachmentStage", "submitCapture", "lookupReceipt"] as const) if (typeof client[method] !== "function") throw new InputFailure("application-required", `Client.${method} is required`);
  return client as CliImportClient;
}

async function checkProject(context: SourceCliContext, client: CliImportClient): Promise<void> {
  context.signal?.throwIfAborted();
  const result = await client.getProject(context.signal ? { signal: context.signal } : undefined);
  if (!result.ok || result.value.projectId !== client.projectId || !result.value.sourceIds.includes(context.sourceBinding!.sourceId)) throw new InputFailure("scope-unconfirmed", "Existing project/source binding could not be confirmed; initialization is never implicit");
}

function verifyReceipt(context: SourceCliContext, item: PlanItem, request: Submit, receipt: Receipt): boolean {
  try {
    const parsed = parseClientCommandResult(item.key, { status: "committed", receipt });
    if (!parsed.ok || parsed.value.status !== "committed") return false;
    const checked = context.verifyCaptureReceipt!(structuredClone(request), structuredClone(parsed.value.receipt));
    return checked?.ok === true && Object.hasOwn(checked, "value") && checked.value === undefined;
  } catch { return false; }
}

function validateAttachments(item: PlanItem, bytes: ReadonlyMap<string, Uint8Array>): void {
  const acquired = item.request.graph.evidence.filter(fact => fact.state === "acquired");
  if (acquired.length !== item.attachments.length || bytes.size !== acquired.length) throw new InputFailure("invalid-plan", "acquired evidence and frozen byte references disagree");
  for (const fact of acquired) {
    const saved = item.attachments.find(attachment => attachment.evidenceKey === fact.evidenceKey);
    const content = bytes.get(fact.evidenceKey);
    const manifest = { digest: `sha256:${fact.bytes.digest.value}`, mediaType: fact.mediaType, byteLength: fact.bytes.byteLength, representation: fact.bytes.representation };
    if (!saved || !content || canonical(saved.manifest) !== canonical(manifest) || hashBytes(content) !== manifest.digest || content.length !== manifest.byteLength) throw new InputFailure("invalid-plan", "frozen evidence manifest or actual bytes do not match the original graph");
  }
}

function receiptForStage(item: PlanItem, evidenceKey: string, state: Awaited<ReturnType<CliImportClient["getAttachmentStage"]>>): AttachmentStageReceipt | undefined {
  if (!state.ok || (state.value.status !== "staged" && state.value.status !== "bound")) return undefined;
  const receipt = state.value.receipt, attachment = item.attachments.find(value => value.evidenceKey === evidenceKey);
  const key = { mutation: item.key, captureId: item.request.graph.captureId, evidenceKey };
  if (!attachment || canonical(receipt.stageKey) !== canonical(key) || receipt.projectId !== item.key.projectId || receipt.captureId !== item.request.graph.captureId || receipt.evidenceKey !== evidenceKey || canonical(receipt.manifest) !== canonical(attachment.manifest) || !receipt.stageId || !Number.isFinite(Date.parse(receipt.expiresAt))) throw new InputFailure("invalid-stage-receipt", "authoritative stage receipt does not match the fixed command/manifest");
  if (state.value.status === "staged" && Date.parse(receipt.expiresAt) <= Date.now()) return undefined;
  return receipt;
}

async function prepare(control: ReturnType<typeof controls>, context: SourceCliContext, client: CliImportClient): Promise<{ plan: ImportPlan; digest: string; state: DeliveryJournal }> {
  await checkProject(context, client);
  const choiceName = control.values.get("--resource-choice"), resourceId = control.values.get("--resource-id");
  if ((choiceName === "create-new") === Boolean(resourceId) || (choiceName !== undefined && choiceName !== "create-new")) throw new InputFailure("resource-choice-required", "Choose --resource-choice create-new or one explicit --resource-id");
  const resourceChoice: ResourceChoice = resourceId ? { kind: "existing", resourceId: asResourceId(resourceId) } : { kind: "create-new" };
  const sourceBinding = context.sourceBinding!;
  if (sourceBinding.knownResourceId && (resourceChoice.kind !== "existing" || resourceChoice.resourceId !== sourceBinding.knownResourceId)) throw new InputFailure("scope-conflict", "resource choice conflicts with the explicit source binding");
  const args = parseArgs(control.previewArgs), rows = await rowsFromInput(args, context);
  if (resourceId && rows.length !== 1) throw new InputFailure("resource-choice-required", "one --resource-id is supported only for a single-record plan");
  const descriptor = await context.source.profile();
  const items: PlanItem[] = [], files = new Map<string, Uint8Array>();
  for (const row of rows) {
    context.signal?.throwIfAborted();
    const result = await context.source.capture({ selection: row.selection, policy: context.policy ?? { context: "full", maxInlineBytes: 262_144, maxCaptureBytes: 16_777_216 }, ...(context.signal ? { signal: context.signal } : {}) });
    if (!result.ok) throw new InputFailure(result.error.code, result.error.message);
    const facts = result.value;
    if (facts.source.sourceVersion !== descriptor.sourceVersion || facts.source.sourceType !== descriptor.profile.sourceType) throw new InputFailure("descriptor-changed", "capture runtime metadata differs from the prepared descriptor");
    const bound = bindCaptureFacts(facts, resourceId ? { ...sourceBinding, knownResourceId: asResourceId(resourceId) } : sourceBinding);
    if (!bound.ok) throw new InputFailure("invalid-capture", bound.error.message);
    const preview = await client.previewCapture(structuredClone(bound.value), context.signal ? { signal: context.signal } : undefined);
    if (!preview.ok) throw new InputFailure("preview-unavailable", "Application preview could not verify this fixed capture");
    const allGaps = [...bound.value.gaps, ...bound.value.evidence.flatMap(fact => fact.state === "missing" ? [fact.gap] : []), ...preview.value.gaps];
    const gaps = [...new Map(allGaps.map(gap => [canonical(gap), gap])).values()];
    if (gaps.some(gap => !gap.canContinue || gap.severity === "blocking") || (gaps.length > 0 && !control.flags.has("--accept-gaps"))) throw new InputFailure("gap-acceptance-required", "Capture gaps must be nonblocking and explicitly accepted");
    const missing = bound.value.evidence.filter(fact => fact.state === "missing").map(fact => fact.evidenceKey);
    if (missing.length > 0 && !control.flags.has("--accept-missing")) throw new InputFailure("gap-acceptance-required", "Missing evidence keys need explicit acceptance");
    const external = externalFacts(row, facts);
    const request: Submit = jsonSnapshot({ graph: bound.value, resourceChoice, body: { text: row.body }, ...(control.values.has("--review-id") ? { reviewId: asReviewId(control.values.get("--review-id")) } : {}), stages: [], acceptedMissingEvidenceKeys: missing, acceptedGaps: gaps, external: { ...external, key: { projectId: client.projectId, ...external.key } }, clientMutationId: asClientMutationId(randomUUID()) });
    const parsed = parseClientCommandRequest("submitCapture", request);
    if (!parsed.ok) throw new InputFailure("invalid-command", parsed.error.message);
    const attachments = facts.attachments.map((attachment, index) => {
      const filename = `bytes-${items.length}-${index}.bin`;
      files.set(filename, Uint8Array.from(attachment.bytes));
      return { evidenceKey: attachment.evidenceKey, filename, manifest: attachment.manifest };
    });
    const item: PlanItem = { externalRecordId: row.externalRecordId, key: { projectId: client.projectId, actorId: client.actor.actorId, operation: "submitCapture", clientMutationId: request.clientMutationId }, request, attachments };
    validateAttachments(item, new Map(attachments.map(attachment => [attachment.evidenceKey, files.get(attachment.filename)!])));
    items.push(item);
  }
  context.signal?.throwIfAborted();
  const plan: ImportPlan = jsonSnapshot({ version: "icomment.cli-import/1", planId: randomUUID(), projectId: client.projectId, actor: client.actor, sourceBinding, descriptor, mappingVersion: CLI_MAPPING_VERSION, items });
  const digest = await persistPlan(control.directory, plan, files);
  return { plan, digest, state: { version: "icomment.cli-delivery/1", planDigest: digest, approved: false, items: items.map(() => ({ phase: "ready" })) } };
}

/** @aiPurpose Executes local prepare or confirmed original-plan delivery. @aiUsage Product injects the bound Client/verifier; no Source/Client/provider implementation is synthesized here. */
export async function runImportControl(argv: readonly string[], context: SourceCliContext): Promise<CliImportReport> {
  let mode: CliImportReport["mode"] = "apply", directory: string | undefined, plan: ImportPlan | undefined, digest: string | undefined, state: DeliveryJournal | undefined;
  let domainWrites = 0, release: (() => Promise<void>) | undefined, error: CliImportReport["error"];
  const verified = new Set<number>();
  try {
    context.signal?.throwIfAborted();
    const control = controls(argv); mode = control.mode; directory = control.directory;
    const client = requireClient(context);
    if (mode === "prepare") ({ plan, digest, state } = await prepare(control, context, client));
    else {
      release = await lockJournal(directory);
      ({ plan, digest, state } = await loadPlan(directory));
      if (plan.projectId !== client.projectId || canonical(plan.actor) !== canonical(jsonSnapshot(client.actor)) || canonical(plan.sourceBinding) !== canonical(jsonSnapshot(context.sourceBinding!)) || plan.mappingVersion !== CLI_MAPPING_VERSION) throw new InputFailure("scope-conflict", "Current actor/project/source/mapping differs from the immutable plan");
      if (mode === "apply" && control.values.get("--confirm") !== digest) throw new InputFailure("confirmation-required", "--confirm must contain the exact prepared plan digest");
      if (mode === "resume" && !state.approved) throw new InputFailure("confirmation-required", "This plan has not been approved; apply it first with --confirm and its exact digest");
      for (let index = 0; index < plan.items.length; index++) {
        const item = plan.items[index]!, delivery = state.items[index]!;
        validateAttachments(item, await frozenBytes(directory, item));
        if (delivery.phase === "committed") {
          if (!verifyReceipt(context, item, delivery.request!, delivery.receipt!)) throw new InputFailure("invalid-journal", "stored receipt no longer validates against its original request");
          verified.add(index);
        }
      }
      await checkProject(context, client);
      if (!state.approved) {
        context.signal?.throwIfAborted();
        const approved: DeliveryJournal = { ...state, approved: true };
        await persistDelivery(directory, approved); state = approved;
      }
      for (let index = 0; index < plan.items.length; index++) {
        context.signal?.throwIfAborted();
        const item = plan.items[index]!;
        let delivery = state!.items[index]!;
        if (delivery.phase === "committed" || delivery.phase === "rejected") continue;
        const previouslyUnknown = delivery.phase === "unknown" || delivery.phase === "dispatching";
        let replaySafeUntil: string | undefined;
        if (previouslyUnknown) {
          let lookup;
          try {
            const response = await client.lookupReceipt(structuredClone(item.key), context.signal ? { signal: context.signal } : undefined);
            if (response.ok) { const parsed = parseClientReceiptLookup(item.key, response.value); if (parsed.ok) lookup = parsed.value; }
          } catch { /* Unavailable is inconclusive. */ }
          if (lookup?.status === "found" && verifyReceipt(context, item, delivery.request!, lookup.receipt)) {
            const next: DeliveryJournal = jsonSnapshot(state!);
            next.items[index] = { phase: "committed", request: delivery.request!, receipt: lookup.receipt };
            await persistDelivery(directory, next); state = next; verified.add(index); continue;
          }
          if (lookup?.status === "not-found" && lookup.replaySafeUntil && Date.parse(lookup.replaySafeUntil) > Date.now()) replaySafeUntil = lookup.replaySafeUntil;
          else {
            let reason = lookup?.status === "found" ? "Receipt failed scope/signature verification; original intent remains unknown." : "No verified receipt or safe replay guarantee; original intent remains unknown.";
            if (item.request.external) {
              try {
                const external = await client.lookupExternalRecord(structuredClone(item.request.external.key), context.signal ? { signal: context.signal } : undefined);
                if (external.ok && external.value.status === "found") reason += " External identity exists but requires Product semantic reconciliation; it is not a confirmation receipt.";
              } catch { /* Preserve the original unknown state. */ }
            }
            const next: DeliveryJournal = jsonSnapshot(state!); next.items[index] = { ...delivery, phase: "unknown", reason };
            await persistDelivery(directory, next); state = next; break;
          }
        }
        const preview = await client.previewCapture(structuredClone(item.request.graph), context.signal ? { signal: context.signal } : undefined);
        if (!preview.ok || preview.value.gaps.some(gap => !gap.canContinue || gap.severity === "blocking" || !item.request.acceptedGaps.some(accepted => canonical(accepted) === canonical(gap)))) {
          const next: DeliveryJournal = jsonSnapshot(state!); next.items[index] = { ...delivery, reason: "Application revalidation changed or failed; prepare a separate new intent only after resolving any unknown original." };
          await persistDelivery(directory, next); state = next; break;
        }
        const bytes = await frozenBytes(directory, item), stages: AttachmentStageReceipt[] = [];
        for (const attachment of item.attachments) {
          context.signal?.throwIfAborted();
          const stageKey = { mutation: structuredClone(item.key), captureId: item.request.graph.captureId, evidenceKey: attachment.evidenceKey };
          const previous = await client.getAttachmentStage(structuredClone(stageKey), context.signal ? { signal: context.signal } : undefined);
          let receipt = receiptForStage(item, attachment.evidenceKey, previous);
          if (!receipt) {
            const fact = item.request.graph.evidence.find(value => value.evidenceKey === attachment.evidenceKey);
            if (!fact || fact.state !== "acquired") throw new InputFailure("invalid-plan", "attachment has no matching acquired fact");
            domainWrites++;
            const staged = await client.stageAttachment({ stageKey, mediaType: fact.mediaType, representation: structuredClone(fact.bytes), bytes: Uint8Array.from(bytes.get(attachment.evidenceKey)!) }, context.signal ? { signal: context.signal } : undefined);
            receipt = receiptForStage(item, attachment.evidenceKey, staged);
          }
          if (!receipt) throw new InputFailure("stage-not-ready", "Required attachment is not verified and ready; submit was not dispatched");
          stages.push(receipt);
        }
        const request = jsonSnapshot({ ...item.request, stages });
        const parsed = parseClientCommandRequest("submitCapture", request);
        if (!parsed.ok) throw new InputFailure("invalid-command", parsed.error.message);
        context.signal?.throwIfAborted();
        if (replaySafeUntil && Date.parse(replaySafeUntil) <= Date.now()) throw new InputFailure("replay-window-expired", "Safe replay guarantee expired before dispatch; original intent remains unknown");
        const dispatching: DeliveryJournal = jsonSnapshot(state!); dispatching.items[index] = { phase: "dispatching", request };
        await persistDelivery(directory, dispatching); state = dispatching;
        context.signal?.throwIfAborted();
        if (replaySafeUntil && Date.parse(replaySafeUntil) <= Date.now()) throw new InputFailure("replay-window-expired", "Safe replay guarantee expired before dispatch; original intent remains unknown");
        domainWrites++;
        const result = await callClientCommand(item.key, () => client.submitCapture(structuredClone(request), context.signal ? { signal: context.signal } : undefined), context.signal ? { signal: context.signal } : undefined);
        const next: DeliveryJournal = jsonSnapshot(state!);
        if (result.status === "committed" && verifyReceipt(context, item, request, result.receipt)) next.items[index] = { phase: "committed", request, receipt: result.receipt };
        else if (result.status === "rejected" && !previouslyUnknown) next.items[index] = { phase: "rejected", request, reason: JSON.stringify(result.error) };
        else next.items[index] = { phase: "unknown", request, reason: result.status === "committed" ? "Receipt verification failed." : result.status === "rejected" ? "This retry was rejected; it does not prove the original unknown request failed." : `Delivery ${result.cause}.` };
        await persistDelivery(directory, next); state = next;
        delivery = next.items[index]!;
        if (delivery.phase === "committed") verified.add(index);
        if (delivery.phase === "unknown") break;
      }
    }
  } catch (cause) { error = { code: context.signal?.aborted ? "cancelled" : cause instanceof InputFailure ? cause.code : "local-or-application-failure", message: cause instanceof Error ? cause.message : String(cause) }; }
  finally {
    if (release) try { await release(); } catch (cause) { error = { code: "journal-locked", message: cause instanceof Error ? cause.message : "Could not release owned lock." }; }
  }
  const unknown = state?.items.some((item, index) => item.phase === "unknown" || item.phase === "dispatching" || (item.phase === "committed" && !verified.has(index))) ?? false;
  const incomplete = state?.items.some(item => item.phase !== "committed") ?? false;
  const report: CliImportReport = {
    reportVersion: "icomment.cli-import-report/1", command: "import", mode,
    exitCode: unknown ? 3 : context.signal?.aborted ? 130 : error ? 1 : mode === "prepare" ? 0 : incomplete ? 2 : 0,
    domainWrites, ...(directory ? { planDirectory: directory } : {}), ...(digest ? { planDigest: digest } : {}),
    ...(plan ? { scope: { projectId: plan.projectId, actor: plan.actor, sourceBinding: plan.sourceBinding, mappingVersion: plan.mappingVersion, descriptor: plan.descriptor } } : {}),
    items: plan?.items.map((item, index) => {
      const delivery = state?.items[index];
      const status = delivery?.phase === "dispatching" || (delivery?.phase === "committed" && !verified.has(index)) ? "unknown" : delivery?.phase ?? "unconfirmed";
      return { externalRecordId: item.externalRecordId, clientMutationId: item.key.clientMutationId, status, body: item.request.body.text, resourceChoice: item.request.resourceChoice, target: item.request.graph.target, gaps: item.request.acceptedGaps, acceptedMissingEvidenceKeys: item.request.acceptedMissingEvidenceKeys, attachments: item.attachments, ...(verified.has(index) && delivery?.receipt ? { receipt: delivery.receipt } : {}), ...(delivery?.reason ? { reason: delivery.reason } : {}) };
    }) ?? [],
    ...(error ? { error } : {}),
  };
  await context.output?.stdout?.(`${JSON.stringify(report)}\n`);
  if (error) await context.output?.stderr?.(`${error.code}: ${error.message}\n`);
  return report;
}
