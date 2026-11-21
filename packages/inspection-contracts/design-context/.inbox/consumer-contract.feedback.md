# Consumer contract feedback

Owning contract: [current design context model](../../docs/design-context.md). Execution context: [model task](../../../../.controller/inspection-design-context/tasks/model.md).

## Relative resource identity — resolved; scoped composition verified by integration

Controller/browser review identified that resolving against each business document would send the same fetched manifest's relative resource to different destinations under `/a/page`, `/b/page` or another origin. The initial resource contract left its base unspecified.

Owner disposition: publication-relative semantics with public `resolveDesignResourceUrl(resourceUrl, publicationBaseUrl)`. URL loads capture final response URL; inline/engineering hosts use explicit base or a document-base snapshot at admission. Host lifecycle state owns this location; the manifest stays transport-neutral. Browser and Page consumers were notified, and focused resolver/cross-directory cases were assigned. See the [current location rule](../../docs/design-context.md#resource-location-admission), not this feedback record, for the full contract.

## Author-only catalog identity — resolved; scoped composition verified by integration

Browser review found that a publication catalog should not need a fabricated document ID when no DOM metadata/bindings exists. The first reader offered only document-scoped association.

Owner disposition: publication-scoped `DesignReader.readSubjects({projectId,revision,subjectIds})`. It returns native knowledge with no bindings or claim of document association; document `.read` fences remain unchanged. Browser and Page consumers were notified. See [catalog semantics](../../docs/design-context.md#catalog-reading-without-document-metadata).

Integration subsequently reported final model build plus all 37 authored cases passed, and actual Chrome consumers passed resource navigation and catalog-without-document-metadata checks. [Recorded browser results](../../../../.controller/inspection-design-context/evidence/browser-results.json) retain the concrete scenarios; [model task](../../../../.controller/inspection-design-context/tasks/model.md#executed-integration-outcome) distinguishes reported execution and remaining support limits. No open contract correction remains from these two findings.
