# Current files

`@dancingai/feedback-ui` owns the extracted directory-native discussion and attachment implementation. The original Workbench and governance host consume the same code; no Project, Review, Run or Document is required.

```tsx
import {CurrentFilesProvider, FileDiscussion, CurrentFileRecords} from '@dancingai/feedback-ui';

<CurrentFilesProvider recovery={hostRecovery} button={HostButton}>
  <FileDiscussion key={`${client.binding.bindingId}/${address}`}
    client={client} root={root} address={address}
    refresh={revision} onChanged={reread} footer={originalContinuation}/>
</CurrentFilesProvider>
```

The host opens and revokes the original `@dancingai/api/local-feedback` client. Bind the selected directory, key every discussion/composer by binding and complete address, and unmount it when authority is withdrawn. Components borrow the client and never close it. A navigation location contains no grant. `CurrentFileRecords` takes observed canonical summaries, `selected`, `href(address)` and optional `onSelect(address)`; the host owns directory/subtree/target queries and ancestor grouping.

Direct bodies and carrier replies render independently of the external response index. Current observations never clear an unknown operation. Reply and status remain separate writes. Canonical resources use `resources` and explicit `readResource`; import and association retain separate results, including partial byte persistence and unknown effects. No external URI is fetched, and detach never deletes shared bytes.

`CurrentFilesRecovery` is the original `getItem`/`setItem`/`removeItem` owner. Its default lazily uses `sessionStorage` with the established workspace/address/action keys. Host injection must survive unmount. Unsent reply text, resource-message text and selected existing Resource addresses survive return; temporary File bytes and object URLs are released on unmount. A reload never reconstructs or reuploads local files. Recovery storage failure prevents new writes.

`CurrentFilesProvider.button` selects presentation without changing domain actions. No new host or design-system dependency is imported. CSS is scoped to `.current-files` or the original `.file-workbench`; hosts supply their own layout and token values (`--border`, `--radius`, `--card`, `--muted-foreground`, `--ring`). Original consumers retain their existing theme. The optional `footer` contains host-specific continuation such as the official CLI read recipe.

`FileDiscussion.renderHeader({address, record})` optionally replaces only the default title, storage location, annotation target and status presentation. `record` is the currently validated direct read, absent while loading or for invalid/unavailable records; a list summary must not stand in for it. The host can present a readable heading and disclose the exact address/target separately. Errors, coverage, body, replies, attachments, forms and recovery remain in `FileDiscussion`. Omitting the callback preserves the original header. The callback renders borrowed values only and must not start reads or writes.

`FileDiscussion.layout="discussion"` gives body and replies priority. Coverage keeps a visible scope/limitation summary, while its diagnostics and attachment controls use native disclosures; attachment-only messages open their resource section initially. Collapsing retains the same mounted readers, forms and attempt state. The default `expanded` layout preserves previous consumers. This is presentation selection, not a different data or recovery mode.

The browser SDK is an optional `@dancingai/api` peer required only for this subpath. Prepare public API and Feedback dependencies, then build this package before consumers. The entry browser-bundles without Node or legacy Journey execution imports. Pure recovery/attachment helper subpaths preserve original focused tests; application shells and providers remain private to their owners.

Actual extraction regression: [directory/discussion](../../../../../../apps/workbench/.docs/evidence/governance-current-files-fome/discussion/result.json), [attachments](../../../../../../apps/workbench/.docs/evidence/governance-current-files-fome/attachments/result.json). Governance cross-domain composition belongs to its host's separate acceptance.

## Domain workspace

For the redesigned experience compose `FeedbackCollection`, `FeedbackWorkspace` and `FeedbackComposer` beneath a host-owned `@dancingai/ui` `Surface` and load `@dancingai/ui/styles.css`. Their canonical props live in `experience-contracts.ts`; `client-contract.ts` borrows a finite subset of the existing LocalFeedback operations. The host owns binding, routes, admission and revocation. No new Project, Actor or Runtime is required.

Collection filters and counts cover only supplied Annotation summaries. Optional `pagination` is 1-based local paging, not service pagination; preserve it with the controlled filter when returning from detail. Unknown status words remain visible under unclassified. Summary omissions and coverage are always retained.

Workspace remounts reads and editing state by immutable binding/workspace/address, while durable drafts and attempts retain the original workspace/address keys. A target is distinct from the save directory. `onOpenTarget` asks the host to recheck current availability; `originalScene` is a pure presentation slot for retained provenance. Materials and original text remain adjacent on wide screens and consecutive on narrow screens. Current status editing does not create a processing statement or a historical human decision.

Composer requires an explicit `CurrentTarget` and actual `createAnnotation` support. Text or user material can create a feedback; target-specific drafts stay separated. Imported Resources and final message creation retain independent outcomes. Missing extension create/detach operations are not simulated; page capture still uses the host's original `save` flow.

[Current implementation and evidence](../../../../../../products/.controller/inspection-feedback-experience/handoffs/feedback.md) records exact consumer scope, real-provider checks and service gaps.

`FeedbackWorkspace.handling` optionally enables `FeedbackDecisionPanel` using the actual canonical LocalFeedback `observeDecision`/`readHandling`/`compareDecision`/`reportHandling`/`decideHandling` operations and a pure host `allocateAddress` callback (the SDK supplies `localFeedbackHandlingAddress`). It replaces the basic status form with observed original requirements, an explicitly selected processing statement, descriptive author, explanation and separate human confirmation. No option means the basic independent status operation remains. The panel retains the original input before dispatch, exposes each canonical record/status effect, and blocks replay after partial/unknown outcomes, including lost HTTP replies after successful writes. Stored handling records are validated with the Core public parser; ordinary replies never become invented decisions.

`renderObservation(saved)` can present the already-read original `LocalFeedbackSavedPage`, for example through Inspection's public observation viewer. It performs no additional material read or capture. This keeps cross-domain presentation composition in the host and preserves a single domain data reader.
