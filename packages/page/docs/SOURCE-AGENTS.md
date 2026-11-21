# Inspection page application

Read [applications](../AGENTS.md), [usage/lifetime](README.md), [Inspection](../../capabilities/inspection/AGENTS.md), and the [bound Task](../../.controller/tasks/v1-migration/inspection-page-host.md).

`src/index.ts` owns public options/default mount, local endpoint selection and ordered application cleanup. It composes public page-control, page-ui and client-transport packages. UI/controller/Protocol semantics remain with those owners. Do not import private V1 sources, install another Client, infer authority from a URL or add a second React runtime.

Preserve Client-owned exact activation and interaction leases. Navigation is an optional semantic host callback; hide unsupported controls. Dispose only the owned controller/root/styles/portal/connection/sibling and leave business Runtime usable. Use focused type/build and the existing actual browser fixture for lifecycle changes. Root app maps remain controller-owned during coordinated migration.

For direct Agent handoff, the page offers a pure context formatter and an explicit preview-copy action. It never saves or requires CLI access; image bytes remain separate attachments and missing source/visual facts are shown explicitly.

For the current quiet page experience, read [host composition](.docs/inspection-feedback-experience.md) and [actual evidence](../../products/.controller/inspection-feedback-experience/evidence/runtime/README.md). The app installs shared UI styles inside its original closed ShadowRoot and consumes public target presentation. Preserve the Window-capture cancellation of its owned picker, tool-scoped shortcuts, recoverable drafts and exact-address continuation. Dependency preparation and formal examples adoption remain integration-owned.

For native file feedback, read [the owned flow](.docs/file-feedback.md) and [public mount options](src/file-feedback/contracts.ts). `fileFeedback` selects the actual C3/C4 client; `capture_review_preview` supplies evidence without creating an Issue. Keep directory reads separate from live Runtime scope, retain unknown-save recovery, and use the formal CLI recipe. `test/file-feedback-browser.mjs` owns its disposable real file/API/Chrome scene; integration owns installs, locks and examples adoption.

For generic attachment consumption and image-only file comments, follow [the resource Task](../../products/.controller/dancingai-file-feedback/tasks/resources-page.md) and [actual resource evidence](.docs/file-resources-evidence/README.md). Annotation.resources/Response.outputs own attachment relationships; page metadata supplies observation facts only. User reference images are content; automatic evidence never admits an empty draft. Preserve lazy bytes, canonical owner checks, scope fences and object URL release.

For authored design reading, use the native [design model](../../capabilities/inspection/docs/design-context.md) and `src/design-context/contracts.ts`. Public Page mounts borrow `designContext` reader/context and capture the resource base; HTML marker association, Runtime use-site mapping and catalog selection remain distinct. No design loader, Runtime producer or store belongs in this reading block.
