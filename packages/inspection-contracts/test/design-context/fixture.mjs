import {readFileSync} from 'node:fs';
const source = JSON.parse(readFileSync(new URL('../../design-context/examples/manifest.json', import.meta.url), 'utf8'));
export const context = {projectId: 'portable-checkout', revision: 'preview-42', documentId: 'checkout-preview', pageId: 'checkout'};
export function fixture() {
  const manifest = structuredClone(source);
  const binding = (id, kind, targetId, documentId = context.documentId, subjectIds = ['component.confirm']) => ({
    id, documentId, pageId: context.pageId, target: {kind, id: targetId}, subjectIds,
  });
  return {manifest, bindings: {
    schemaVersion: 1, projectId: context.projectId, revision: context.revision,
    bindings: [
      binding('header', 'use-site', 'confirm-header'),
      binding('footer', 'use-site', 'confirm-footer'),
      binding('header-instance', 'instance', 'instance-header'),
      binding('footer-instance', 'instance', 'instance-footer'),
      binding('other-document', 'use-site', 'confirm-header', 'other-document'),
      binding('whole-page', 'page', 'checkout', context.documentId, ['site.shop', 'page.checkout']),
    ],
  }};
}
