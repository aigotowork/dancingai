/** @aiPurpose Compose complete finite source imports with explicit preview, original destinations and honest partial effects. */
import {checkCurrentRecord} from '../../model/model/index.js';
import type {CurrentDocument, CurrentFailure, CurrentResult} from '../../model/model/index.js';
import type {CurrentImporting, CurrentImportPreview, CurrentImportDelivery, CurrentImportDeliveryItem, CurrentImportStep} from '../../model/model/importing/index.js';
import {CURRENT_IMPORT_LIMITS} from '../../model/model/importing/index.js';
import type {CurrentImportPorts} from './placement.js';
import {equal, fingerprint, hashBytes, planImport} from './model.js';
import type {ImportPlan, ImportPlanItem} from './model.js';
export type * from '../../model/model/importing/index.js';
export {CURRENT_IMPORT_LIMITS} from '../../model/model/importing/index.js';

type Seen = {kind: 'absent'} | {kind: 'document'; value: CurrentDocument} | {kind: 'bytes'; digest: string; byteLength: number} | {kind: 'error'; error: CurrentFailure};
type Inspection = {plan: ImportPlan; preview: CurrentImportPreview; seen: Map<string, Seen>};
const issue = (message: string, code: CurrentFailure['code'] = 'invalid_input', address?: string): CurrentFailure => ({code, message, ...(address ? {address} : {})});
const failure = (cause: unknown) => issue(cause instanceof Error ? cause.message : String(cause));
const present = (value: Seen) => value.kind !== 'absent';

/** One batch policy for every selected repository and byte store. */
export function composeCurrentImporting(ports: CurrentImportPorts): CurrentImporting {
  type Budget = {remaining: number};
  async function observe(address: string, bytes: boolean, budget: Budget): Promise<Seen> {
    try {
      if (budget.remaining <= 0) return {kind: 'error', error: issue('Complete destination-read budget exhausted.', 'invalid_document', address)};
      if (bytes) {
        const result = await ports.bytes.readBytes(address, Math.min(budget.remaining, CURRENT_IMPORT_LIMITS.attachmentBytes));
        if (result.ok) budget.remaining -= result.value.byteLength;
        return result.ok ? {kind: 'bytes', digest: await hashBytes(result.value), byteLength: result.value.byteLength} :
          result.error.code === 'not_found' ? {kind: 'absent'} : {kind: 'error', error: result.error};
      }
      const result = await ports.reader.read(address);
      if (result.ok) {
        budget.remaining -= new TextEncoder().encode(JSON.stringify(result.value)).byteLength;
        if (budget.remaining < 0) return {kind: 'error', error: issue('Complete destination-read budget exhausted.', 'invalid_document', address)};
      }
      return result.ok ? {kind: 'document', value: result.value} : result.error.code === 'not_found' ? {kind: 'absent'} : {kind: 'error', error: result.error};
    } catch (cause) {return {kind: 'error', error: issue(String(cause), 'io_error', address)};}
  }
  async function inspect(input: Parameters<CurrentImporting['preview']>[0]): Promise<Inspection> {
    const plan = await planImport(ports.placement, input.directory, input.batch), seen = new Map<string, Seen>();
    const budget = {remaining: CURRENT_IMPORT_LIMITS.totalBytes + CURRENT_IMPORT_LIMITS.metadataBytes};
    const read = async (address: string, bytes = false) => {
      if (!seen.has(address)) seen.set(address, await observe(address, bytes, budget));
      return seen.get(address)!;
    };
    for (const row of plan.items) {
      const annotation = await read(row.item.address), resource = await read(row.item.resource), bytes = await read(row.item.file, true);
      const block = (state: typeof row.item.state, reason: string) => {row.item.state = state; row.item.reason = reason;};
      if (!row.bytes) continue;
      if ([annotation, resource, bytes].some(value => value.kind === 'error')) {
        const error = [annotation, resource, bytes].find(value => value.kind === 'error') as Extract<Seen, {kind: 'error'}>;
        block('conflict', error.error.message); continue;
      }
      if (annotation.kind === 'document') {
        const current = annotation.value;
        if (!checkCurrentRecord(current).valid || current.metadata.schema !== 'feedback-annotation') {block('conflict', 'Original feedback destination contains another or invalid record.'); continue;}
        if (!equal(current.metadata.imported, row.feedback.metadata.imported)) {block('source_changed', 'The source record key now describes different input, or the original source declaration changed.'); continue;}
        if (!equal(current.metadata.target, row.feedback.metadata.target) || !Array.isArray(current.metadata.resources) || !current.metadata.resources.includes((row.feedback.metadata.resources as string[])[0]!)) {
          block('conflict', 'The current feedback no longer references the original target/material.'); continue;
        }
      }
      if (resource.kind === 'document' && !equal(resource.value, row.resource)) {block('conflict', 'This resource/version destination describes different material.'); continue;}
      if (bytes.kind === 'bytes' && (bytes.digest !== row.resource.metadata.digest || bytes.byteLength !== row.resource.metadata.byteLength)) {block('conflict', 'Original bytes differ from this source version.'); continue;}
      if (present(annotation) && (resource.kind === 'absent' || bytes.kind === 'absent') || present(resource) !== present(bytes)) {
        row.item.material = 'unavailable'; block('missing', 'Original material is missing or only partly present; import will not repair or resume it.'); continue;
      }
      row.item.material = resource.kind === 'document' ? 'existing' : 'new';
      row.item.state = annotation.kind === 'document' ? 'existing' : 'new';
    }
    const items = plan.items.map(row => row.item);
    return {plan, seen, preview: {version: await fingerprint({input: plan.inputVersion, seen: [...seen]}), directory: input.directory,
      source: {...input.batch.source}, items, canSubmit: items.every(item => item.state === 'new' || item.state === 'existing')}};
  }
  async function preview(input: Parameters<CurrentImporting['preview']>[0]): Promise<CurrentResult<CurrentImportPreview>> {
    try {return {ok: true, value: (await inspect(structuredClone(input))).preview};}
    catch (cause) {return {ok: false, error: failure(cause)};}
  }
  async function submit(input: Parameters<CurrentImporting['submit']>[0]): Promise<CurrentImportDelivery> {
    const report: CurrentImportDelivery = {ok: false, effect: 'none', version: '', items: []};
    let attempted: CurrentImportStep | undefined;
    const stop = (error: CurrentFailure) => {report.error = error; report.effect = report.items.some(item => item.steps.some(step => step.effect === 'unknown')) ? 'unknown' :
      report.items.some(item => item.steps.some(step => step.effect === 'saved')) ? 'partial' : 'none'; return report;};
    try {
      const selected = structuredClone(input);
      const checked = await inspect(selected);
      report.version = checked.preview.version;
      report.items = checked.plan.items.map(({item}) => ({...item, steps: [
        {kind: 'bytes', address: item.file, effect: 'not_attempted'}, {kind: 'resource', address: item.resource, effect: 'not_attempted'},
        {kind: 'feedback', address: item.address, effect: 'not_attempted'}]}));
      if (selected.expectedVersion !== checked.preview.version) return stop(issue('Import input, original configuration or current destinations changed after preview. Preview and confirm again.'));
      if (!checked.preview.canSubmit) return stop(issue('The complete batch has source changes, conflicts or missing material. No item was imported.'));
      // At most three complete row rechecks; duplicate material bytes are already counted per input row.
      const budget = {remaining: 3 * (CURRENT_IMPORT_LIMITS.totalBytes + CURRENT_IMPORT_LIMITS.metadataBytes)};
      async function recheck(row: ImportPlanItem): Promise<CurrentFailure | undefined> {
        for (const [address, bytes] of [[row.item.address, false], [row.item.resource, false], [row.item.file, true]] as const) {
          if (!equal(await observe(address, bytes, budget), checked.seen.get(address))) return issue('Original import destination changed or exceeded its finite read budget during confirmation.', 'invalid_document', address);
        }
      }
      for (let index = 0; index < checked.plan.items.length; index++) {
        const row = checked.plan.items[index]!, item: CurrentImportDeliveryItem = report.items[index]!;
        for (const step of item.steps) {
          const changed = await recheck(row); if (changed) return stop(changed);
          if (checked.seen.get(step.address)?.kind !== 'absent') {step.effect = 'none'; continue;}
          attempted = step;
          const result = step.kind === 'bytes' ? await ports.bytes.createBytes(step.address, row.bytes!, CURRENT_IMPORT_LIMITS.attachmentBytes) :
            await ports.writer.create(step.kind === 'resource' ? row.resource : row.feedback);
          step.effect = result.ok ? 'saved' : result.effect;
          attempted = undefined;
          if (!result.ok) {step.error = result.error; return stop(result.error);}
          checked.seen.set(step.address, step.kind === 'bytes' ? {kind: 'bytes', digest: await hashBytes(row.bytes!), byteLength: row.bytes!.byteLength} :
            {kind: 'document', value: step.kind === 'resource' ? row.resource : row.feedback});
        }
      }
      report.ok = true;
      report.effect = report.items.some(item => item.steps.some(step => step.effect === 'saved')) ? 'saved' : 'none';
      return report;
    } catch (cause) {
      const error = attempted ? issue(String(cause), 'io_error', attempted.address) : failure(cause);
      if (attempted) {attempted.effect = 'unknown'; attempted.error = error;}
      return stop(error);
    }
  }
  return {preview, submit};
}
