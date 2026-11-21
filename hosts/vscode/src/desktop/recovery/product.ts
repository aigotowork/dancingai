/** @aiPurpose Discover Editor-owned Product layout while public readers validate original plans and receipts. */
import {lstat, opendir, realpath} from 'node:fs/promises';
import {join, isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {canonicalJson} from '@dancingai/feedback/history-model';
import {inspectProductPlan} from '@dancingai/feedback/intent-history/node';
import type {ProductPlanHistory} from '@dancingai/feedback/intent-history';

export const PRODUCT_LIMITS = {maxEntries: 512, maxFileBytes: 4 * 1024 * 1024, maxTotalBytes: 16 * 1024 * 1024};
export type ProductRecoveryEntry = {id: string; label: string; problem?: string; record?: ProductPlanHistory};
const extensions: Record<string, '.registration.json' | '.review.json' | '.native.json'> = {registration: '.registration.json', review: '.review.json', native: '.native.json', workflow: '.native.json'};

/** @aiPurpose Pin one explicit existing product-actions/v1 root without creating or repairing it. @aiUsage Unknown files and invalid plans remain visible; a copied path never replaces original provider identity. */
export async function readProductActions(root: string): Promise<{directory: string; entries: ProductRecoveryEntry[]}> {
  if (!isAbsolute(root)) throw new Error('请选择原 product-actions/v1 的绝对路径。');
  const directory = await realpath(root), entries: ProductRecoveryEntry[] = [];
  let count = 0, bytes = 0;
  async function children(path: string) {
    const result: {name: string; directory: boolean}[] = [];
    for await (const entry of await opendir(path)) {
      if (++count > PRODUCT_LIMITS.maxEntries) throw new Error('原操作目录超过 512 项读取上限。请选择更小的完整副本。');
      if (entry.isSymbolicLink() || !entry.isFile() && !entry.isDirectory()) throw new Error(`不支持的原目录项：${entry.name}`);
      if (entry.isFile()) {bytes += (await lstat(join(path, entry.name))).size; if (bytes > PRODUCT_LIMITS.maxTotalBytes) throw new Error('原操作目录超过 16 MiB 读取上限。');}
      result.push({name: entry.name, directory: entry.isDirectory()});
    }
    return result.sort((a,b) => a.name.localeCompare(b.name));
  }
  for (const target of await children(directory)) {
    if (!target.directory || !/^[0-9a-f]{64}$/.test(target.name)) {entries.push({id: target.name, label: target.name, problem: '不是已识别的原目标目录，未解释其内容。'}); continue;}
    for (const family of await children(join(directory, target.name))) {
      const extension = extensions[family.name], prefix = `${target.name}/${family.name}`;
      if (!family.directory || !extension) {entries.push({id: prefix, label: family.name, problem: '未知原操作类别，未解释其内容。'}); continue;}
      const files = await children(join(directory, prefix)), plans = new Set(files.filter(f => !f.directory && f.name.endsWith(extension)).map(f => f.name));
      for (const file of files) {
        if (!file.directory && ['.dispatch.json', '.receipt.json', '.rejected.json'].some(suffix => file.name.endsWith(suffix) && plans.has(file.name.slice(0,-suffix.length)))) continue;
        const id = `${prefix}/${file.name}`;
        if (file.directory || !plans.has(file.name)) {entries.push({id, label: file.name, problem: '原计划缺失或存在未知条目；执行结果仍未知。'}); continue;}
        const result = await inspectProductPlan({path: join(directory, id), limits: PRODUCT_LIMITS});
        if (result.status !== 'available') {entries.push({id, label: file.name, problem: result.message}); continue;}
        const record = result.value;
        if (file.name.slice(0,-extension.length) !== record.key.clientMutationId) {entries.push({id, label: file.name, problem: '原 opaque reference 与计划 mutation key 不匹配。'}); continue;}
        if (!record.target || createHash('sha256').update(canonicalJson(record.target)).digest('hex') !== target.name) {entries.push({id, label: file.name, problem: '原完整目标与私有目录标识不匹配。'}); continue;}
        entries.push({id, label: `${record.key.operation} · ${record.key.clientMutationId}`, record});
      }
    }
  }
  return {directory, entries};
}
