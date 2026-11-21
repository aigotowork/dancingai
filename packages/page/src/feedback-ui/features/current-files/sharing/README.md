# Current review and fixed sharing

`FeedbackSharingWorkspace` is exported from `@dancingai/feedback-ui`. [contracts.ts](contracts.ts) is the canonical React boundary. It consumes only public directory API operations and `@dancingai/ui`; it contains no transport owner, Node storage or host navigation.

```tsx
<Surface>
  <CurrentFilesProvider recovery={hostRecovery}>
    <FeedbackSharingWorkspace
      client={originalClient} root={originalRoot}
      location={location} candidates={loadedSummaries}
      allocateAddress={allocateOnceWithinSelectedDirectory}
      onNavigate={setLocation} onOpenFeedback={openOriginalFeedback}
      onChanged={refreshCandidates}
    />
  </CurrentFilesProvider>
</Surface>
```

Import `@dancingai/ui/styles.css`. Feature CSS is imported by its public implementation. The host admits and revokes its immutable binding, supplies actual candidate coverage/loading/error, preserves navigation/return context and unmounts on authority withdrawal. `root` must be the original client's root. New reviews use `{kind:'review',draftKey}`; existing reviews use address. `{kind:'compose',selection,draftKey,title?}` accepts a canonical review or ordered explicit addresses. Fixed reading uses `{kind:'fixed',address,digest?}`. Locations are not authorization. `onOpenFeedback` requests current reading; the fixed content remains separate.

`allocateAddress('review'|'share')` is a pure host path choice inside the selected directory. It is called when the user explicitly submits, retained before dispatch and reused after proven-no-effect preview conflicts. Unknown and partial outcomes never reallocate or re-execute. Only a confirmed saved result offers “准备下一次交接”; that explicit new intent clears the prior destination, rereads current content and allocates a new manifest. The earlier fixed manifest remains independent. Users see names/scope first and can disclose exact paths; there is no technical JSON input. New-review names and descriptions are creation fields; existing Review editing changes ordered members only, matching the supplied API.

`CurrentFilesProvider` supplies the existing recovery interface. A finite journal stores drafts, the original input/binding, preview, destination and result under workspace/directory/intent. A pending operation restored after navigation is unknown, never replayable. Storage read/write failures block new mutations. Read results are fenced on unmount; an original in-flight write retains its result in its original journal without navigating the new scope. Reopening an unresolved intent or independently reading its destination never clears it. Known business success and explicitly proven no-effect results permit new user work; partial steps remain locked and readable.

The review editor checks current membership before a member edit and retains a differing external version as a visible conflict. The canonical service still has ordinary single-writer semantics: the pre-read is not an atomic compare-and-set. A user can explicitly reread the original review and reconsider a retained draft. The explicit “刷新回复并重新预览” action uses the public `responses({address,refresh:"force"})` for the preview's original discussion owners, then replaces the preview and requires confirmation again. It updates maintained read observations only; any remaining coverage gaps are retained. Ordinary re-preview never silently performs this refresh. Fixed submission has the stronger public `expectedVersion` comparison: a changed preview is refused with effect none. Replies/material coverage and all submit asset/manifest steps remain visible. Review membership rejects duplicate references; direct sharing preserves duplicate slots. Missing members are never silently dropped.

Fixed reading first requests only the original manifest. A selected resource calls `readShareAsset({address,digest,asset})`; manifest/digest and bytes are verified by the actual reader. Asset failure does not hide the fixed body. Image formats PNG/JPEG/WebP/GIF render as images; text is escaped, other types have an explicit download. External URLs are displayed but never fetched, HTML is never executed. Object URLs are released on replacement/unmount. Preview is a sequential bounded observation, not a filesystem snapshot or a promise of whole-workspace search.

[Task and actual verification](../../../../../../../products/.controller/inspection-feedback-experience/tasks/sharing-experience.md) own the evidence and limits. Workbench/focused host adoption is separate. This feature does not import external response packets because no such HTTP operation is supplied in this scope.
