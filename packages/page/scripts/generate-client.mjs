/** @aiPurpose Publish the same native Page contracts as a machine-readable discovery artifact. */
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {describeContract, assertContractProjection} from '@dancingai/service-contract';
import {pageCapabilityContract} from '../dist/client/contract.js';
const description = describeContract(pageCapabilityContract);
assertContractProjection(description);
const escape = value => String(value ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const listing = '# 页面能力方法表\n\n由原生 oRPC + Zod 合同生成；请修改源合同后运行根 `pnpm generate`。运行中的可用性由 `window.dancingai.page.describe()` 返回。字段、参数和结果见同目录 JSON。\n\n| 方法 | 效果 | 含义 |\n| --- | --- | --- |\n' + description.operations.map(operation => `| \`${operation.id}\` | ${escape(operation.metadata.effects?.join(', ') ?? operation.metadata.effect)} | ${escape(operation.metadata.description ?? operation.metadata.title)} |`).join('\n') + '\n';
const assets = {'page-capabilities.json': JSON.stringify({format: 'dancingai.page-capabilities', apiVersion: '1', ...description}, null, 2) + '\n', 'page-capabilities.md': listing};
for (const [name, content] of Object.entries(assets)) {
  const target = new URL('../schema/' + name, import.meta.url);
  if (process.argv.includes('--check')) {
    if (await readFile(target, 'utf8') !== content) throw Error('Stale Page capability projection; build Page and run pnpm generate');
  } else {await mkdir(new URL('../schema/', import.meta.url), {recursive: true}); await writeFile(target, content);}
}
console.log(`Page capability projection: ${description.operations.length} native methods`);
