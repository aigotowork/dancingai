/** Publish immutable run results plus a small history index for the scenario reader. */
import {readFile, writeFile, rename} from 'node:fs/promises';
import {resolve} from 'node:path';
export default class ScenarioReporter {
  async onBegin() {this.directory = process.env.E2E_RUN_DIRECTORY; this.report = JSON.parse(await readFile(resolve(this.directory, 'report.json'), 'utf8'));}
  async onTestEnd(test, result) {
    const item = this.report.scenarios.find(s => test.title.startsWith(s.id + ' '));
    if (!item) return;
    const attachment = result.attachments.find(a => a.name === 'journey');
    if (attachment) Object.assign(item, JSON.parse(attachment.body?.toString() ?? await readFile(attachment.path, 'utf8')));
    item.status = result.status; item.duration = result.duration;
    item.failures = result.errors.map(e => e.message);
    await this.save();
  }
  async onEnd(result) {
    this.report.status = result.status; this.report.finishedAt = new Date().toISOString();
    await this.save();
    const indexPath = resolve(process.env.E2E_REPORTS, 'index.json');
    let index = {runs: []};
    try {index = JSON.parse(await readFile(indexPath, 'utf8'));} catch (e) {if (e.code !== 'ENOENT') throw e;}
    index.runs.unshift({id: this.report.id, status: result.status, startedAt: this.report.startedAt, baseURL: this.report.baseURL});
    await writeFile(indexPath + '.new', JSON.stringify(index, null, 2)); await rename(indexPath + '.new', indexPath);
  }
  async save() {const path = resolve(this.directory, 'report.json'); await writeFile(path + '.new', JSON.stringify(this.report, null, 2)); await rename(path + '.new', path);}
}
