import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {candidateReceipt, fingerprint, loadCandidate, writeReceipt} from './candidate.mjs';
import {withLocalFixture} from './local-fixture.mjs';
import {baseline, domains, requiredJourneys} from './registry.mjs';

const candidate = loadCandidate();
const target = process.argv[2] ?? 'all', full = target === 'all';
assert.ok(full || Object.hasOwn(domains, target), 'Expected all or a named journey domain');
assert.ok(process.env.CHROME_EXECUTABLE, 'Set CHROME_EXECUTABLE to a supported Google Chrome');
assert.ok(process.env.DISPLAY, 'Run the hosted journeys under xvfb-run (or a dedicated X display)');
const chrome = execFileSync(process.env.CHROME_EXECUTABLE, ['--version'], {encoding: 'utf8'}).trim();
const checks = Object.fromEntries((full ? requiredJourneys : domains[target]).map(id => [id, 'not-run']));
const output = process.env.DANCINGAI_HOSTED_RECEIPT;
const groupFailures = new Set();
assert.ok(!full || output, 'DANCINGAI_HOSTED_RECEIPT is mandatory for the full release gate');

test('Hosted candidate ' + target, {timeout: 15 * 60_000}, async t => {
  if (output) await rm(output, {force: true});
  const before = await fingerprint(candidate);
  t.diagnostic(JSON.stringify({sha: candidate.sha, tree: candidate.tree, buildId: candidate.buildId, chrome, digests: before}));
  try {
    if (full) {
      await t.test('Existing same-candidate Worker and external client trips', {timeout: 5 * 60_000}, async () => {
        const dir = await mkdtemp(join(tmpdir(), 'dancingai-baseline-proof-'));
        try {
          const proof = join(dir, 'checks.json'), cliProof = join(dir, 'project-cli.txt');
          execFileSync(process.execPath, ['--test',
            'packages/api/test/account-service.test.mjs', 'packages/api/test/hosted/project-agent-journey.test.mjs',
            'deploy/cloudflare/e2e.test.mjs'], {stdio: 'inherit', timeout: 4 * 60_000, env: {...process.env,
            DANCINGAI_WORKER_REQUIRE_SOURCE_MAPS: '1',
            DANCINGAI_WORKER_ASSETS: candidate.assetsDir,
            DANCINGAI_WORKBENCH_OUTPUT: candidate.privateWorkbenchDir,
            DANCINGAI_HOSTED_BASELINE_PROOF: proof,
            DANCINGAI_HOSTED_CLI_PROOF: cliProof,
            DANCINGAI_EXPECT_PROJECT_CLI: join(candidate.assetsDir, 'tools/dancingai-v5.mjs'),
          }});
          const verified = [...JSON.parse(await readFile(proof, 'utf8')), await readFile(cliProof, 'utf8')];
          assert.deepEqual(verified.sort(), [...baseline].sort(), 'Existing candidate tests did not prove every baseline leg');
          for (const id of baseline) checks[id] = 'pass';
        } finally {
          await rm(dir, {recursive: true, force: true});
        }
      });
    }
    for (const name of full ? Object.keys(domains) : [target]) {
      await t.test(name, {timeout: 4 * 60_000}, async domain => {
        try {
          const {default: run} = await import('./' + name + '.mjs');
          assert.equal(typeof run, 'function');
          async function check(id, runJourney) {
            assert.ok(domains[name].includes(id), 'Unexpected journey "' + id + '" in ' + name);
            assert.equal(checks[id], 'not-run', 'Duplicate journey ' + id);
            checks[id] = 'fail';
            try {
              await runJourney();
              checks[id] = 'pass';
              domain.diagnostic('Journey ' + id + ' passed');
            } catch (cause) {
              throw new Error('Journey ' + id + ' failed: ' + cause.message, {cause});
            }
          }
          await withLocalFixture(candidate, async fixture => {
            const cleanup = [];
            const context = {after(fn) {cleanup.push(fn);}, diagnostic: domain.diagnostic.bind(domain)};
            try { await run({t: context, check, fixture, candidate}); }
            finally {
              for (const close of cleanup.reverse()) await close();
            }
          });
          assert.deepEqual(domains[name].filter(id => checks[id] !== 'pass'), [], 'Domain omitted required journeys');
        } catch (error) {
          groupFailures.add(name);
          throw error;
        }
      });
    }
    assert.deepEqual([...groupFailures], [], 'At least one domain failed its required journey execution');
    assert.deepEqual(await fingerprint(candidate), before, 'Candidate changed while running journeys');
    assert.deepEqual(Object.keys(checks).filter(id => checks[id] !== 'pass'), [], 'Release journeys missing or failed');
  } catch (error) {
    t.diagnostic(JSON.stringify(checks));
    // Preserve diagnostic counts without storing exception text, project contents or tokens.
    if (output) await writeReceipt(output + '.failed', candidateReceipt(candidate, before, checks));
    throw error;
  }
  if (output) await writeReceipt(output, candidateReceipt(candidate, before, checks));
});
