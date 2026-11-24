/** Publish a finite, relocatable documentation set; never expose repository paths at runtime. */
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {posix} from 'node:path';

const root = new URL('../', import.meta.url);
const entries = new Map([
  ['docs/llms.txt', 'llms.txt'],
  ...['guides/project-quickstart.md', 'guides/source-maps.md', 'guides/custom-adapters.md', 'guides/global-inspection.md', 'guides/feedback-workflow.md', 'api/feedback.md', 'api/feedback-operations.md', 'api/feedback.openapi.json'].map(path => ['docs/' + path, 'docs/' + path]),
  ...['README.md', 'object-handles.md', 'capturing-images.md', 'exploring-pages.md', 'state-and-layout.md', 'component-operations.md', 'automation-and-recovery.md', 'verification.md', 'exploration-report.md'].map(path => ['packages/page/docs/agents/' + path, 'docs/page/' + path]),
  ['packages/page/docs/client.md', 'docs/page/client.md'],
  ['packages/page/schema/page-capabilities.md', 'docs/page/page-capabilities.md'],
  ['packages/page/schema/page-capabilities.json', 'docs/page/page-capabilities.json'],
  ['packages/api/protocol/feedback-service-schema.json', 'docs/api/feedback.schema.json'],
  ['packages/api/docs/feedback-service.md', 'docs/api/feedback-service.md'],
  ['packages/api/docs/context.md', 'docs/api/context.md'],
]);
// Old documentation entry paths still link to the same canonical published guide.
const destinations = new Map([...entries,
  ['packages/page/docs/agents/global-inspection.md', 'docs/guides/global-inspection.md'],
  ['packages/api/docs/agents/feedback-workflow.md', 'docs/guides/feedback-workflow.md'],
  ['packages/api/protocol/feedback-service.json', 'docs/api/feedback.openapi.json'],
]);
const files = [];
for (const [source, path] of entries) {
  let body = await readFile(new URL(source, root), 'utf8');
  if (!source.endsWith('.json')) {
    body = body.replace(/\[([^\]]*)\]\(([^)]+)\)/g, (original, label, target) => {
      if (/^(?:[a-z][a-z\d+.-]*:|#)/i.test(target)) return original;
      const [name, anchor] = target.split('#', 2);
      const repositoryPath = posix.normalize(posix.join(posix.dirname(source), name));
      const destination = destinations.get(repositoryPath);
      // Source, design and development-only links remain named repository references,
      // not URLs that would escape the service mount or disclose arbitrary files.
      if (!destination) return `${label} (repository reference: \`${repositoryPath}\`)`;
      return `[${label}](${posix.relative(posix.dirname(path), destination)}${anchor ? '#' + anchor : ''})`;
    });
  }
  files.push({path, contentType: source.endsWith('.json') ? 'application/json; charset=utf-8' : source.endsWith('.txt') ? 'text/plain; charset=utf-8' : 'text/markdown; charset=utf-8', body});
}
const content = JSON.stringify({format: 'dancingai.agent-docs/v1', files}) + '\n';
const target = new URL('packages/api/assets/agent-docs/manifest.json', root);
if (process.argv.includes('--check')) {
  if (await readFile(target, 'utf8') !== content) throw Error('Stale packaged Agent docs; run pnpm generate');
} else {
  await mkdir(new URL('./', target), {recursive: true});
  await writeFile(target, content);
}
console.log(`Agent documentation bundle: ${files.length} finite public files`);
