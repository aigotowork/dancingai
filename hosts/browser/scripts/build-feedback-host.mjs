/** Explicit independent capture preview or current Native assemblies from public capabilities. */
import { build } from 'esbuild';
import { readFile, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const usage = 'Usage: node hosts/browser/scripts/build-feedback-host.mjs NEW_OUTPUT (--capture-preview | --native-current)';
const { values, positionals } = parseArgs({
  options: { 'capture-preview': { type: 'boolean' }, 'native-current': { type: 'boolean' }, native: { type: 'boolean' }, help: { type: 'boolean' } },
  allowPositionals: true,
});
if (values.help) { console.log(usage); process.exit(0); }
if (values.native) throw new Error('Legacy writable native profile retired; select --native-current and independent recovery v2.');
if (positionals.length !== 1 || Number(!!values['capture-preview']) + Number(!!values['native-current']) !== 1) {
  throw new Error(`Temporary Project/Review assembly retired. Select an explicit current Native or independent capture preview profile.\n${usage}`);
}
const output = resolve(positionals[0]);
const current = !!values['native-current'];
await mkdir(output, { recursive: false });
await mkdir(join(output, 'extension'));

const entryPoints = current ? {
  background: join(root, 'profiles/native/current-background.js'),
  'extension/current-view': join(root, 'feedback-host/current-view.ts'),
  'extension/legacy-recovery': join(root, 'feedback-host/legacy-recovery.ts'),
} : {
  'extension/review-view': join(root, 'feedback-host/review-view.ts'),
  'extension/project-capture': join(root, 'feedback-host/capture.ts'),
  'extension/content-script': join(root, 'feedback-host/content-script.ts'),
  'extension/background': join(root, 'feedback-host/background.ts'),
  'src/index': join(root, 'feedback-host/public.ts'),
};
const built = await build({
  absWorkingDir: root, entryPoints, outdir: output, bundle: true, format: 'esm', platform: 'browser', target: 'chrome114', metafile: true,
  ...(current ? { alias: { '@dancingai/feedback-native': fileURLToPath(import.meta.resolve('@dancingai/feedback-native')) } } : {}),
});
const manifest = JSON.parse(await readFile(join(root, current ? 'profiles/native/manifest.json' : 'feedback-host/manifest.json'), 'utf8'));
if (current) {
  for (const name of ['current-view.html', 'current-view.css', 'legacy-recovery.html', 'legacy-recovery.css']) {
    await copyFile(join(root, 'feedback-host', name), join(output, 'extension', name));
  }
  for (const name of ['current-config.template.json', 'current-launch.template', 'recovery-launch.template', 'recovery-config.template.json', 'native-manifest.template.json']) {
    await copyFile(join(root, 'profiles/native', name), join(output, name));
  }
  manifest.name = 'Feedback · Native Files';
  manifest.description = 'Explicit local file feedback with original native identity.';
  manifest.action.default_title = '打开本机文件反馈';
  manifest.permissions = ['nativeMessaging'];
} else {
  // Retain the existing isolated page capture permissions and native action; no Project UI or writer is assembled.
  manifest.web_accessible_resources = [{
    resources: ['extension/review-view.js', 'extension/project-capture.js', 'src/index.js'],
    matches: ['http://*/*', 'https://*/*'],
  }];
}
await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
await writeFile(join(output, 'host-build.json'), JSON.stringify({ profile: current ? 'native-current' : 'capture-preview', ...built.metafile }, null, 2) + '\n');
console.log(`Built explicit ${current ? 'current native' : 'capture preview'} profile at ${output}`);
