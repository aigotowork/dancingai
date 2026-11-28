import assert from 'node:assert/strict';
import {test} from 'node:test';
import {diagnoseProductionSource, verifySourceRelease} from './verify-source-release.mjs';

const endpoint = 'https://service.example.test/feedback/';
const projectId = 'release-project', serverId = 'release-test';
const project = endpoint + 'projects/' + projectId + '/';
const token = 'fixture-credential';
const params = {endpoint, projectId, serverId, token, environment: 'production'};
const old = 'approved-old-worker';
const at = (version_id, percentage) => ({version_id, percentage});
const deploy = (created_on, ...versions) => ({created_on, versions});
const admission = ({state = 'available', read = true, id = projectId} = {}) => async options => {
  assert.equal(options.endpoint, project);
  assert.equal(options.credentials, 'omit');
  return {discovery: {endpoint: project, server: {id: serverId}, project: {id, capabilities: {read}}},
    async readSourceBuilds(query) {assert.deepEqual(query, {limit: 1}); return {state};}};
};

test('ordinary releases admit only the configured project with a readable catalogue', async () => {
  assert.deepEqual(await verifySourceRelease(params, admission()), {projectId, serverId, catalogue: 'available'});
  await assert.rejects(verifySourceRelease({...params, projectId: ''}, admission()), /configuration are required/);
  await assert.rejects(verifySourceRelease({...params, token: ''}, admission()), /token is missing/);
  for (const wrong of [{read: false}, {id: 'different-project'}])
    await assert.rejects(verifySourceRelease(params, admission(wrong)), /must be the active project token/);
  await assert.rejects(verifySourceRelease(params, admission({state: 'unconfigured'})), /catalogue unavailable/);
  await assert.rejects(verifySourceRelease(params, async () => {throw Error(token);}),
    error => error.message.includes('did not admit') && !error.message.includes(token));
});

test('an unconfigured catalogue is accepted only for the explicitly approved production Worker at 100% traffic', async () => {
  const legacy = admission({state: 'unconfigured'});
  const approved = {...params, bootstrapVersion: old, deployments: [deploy('2026-11-23', at(old, 100))]};
  assert.deepEqual(await verifySourceRelease(approved, legacy), {projectId, serverId, catalogue: 'unconfigured', firstCutoverFrom: old});
  for (const mismatch of [
    {...approved, environment: 'development'},
    {...approved, deployments: [deploy('2026-11-23', at(old, 60), at('other', 40))]},
    {...approved, deployments: [...approved.deployments, deploy('2026-11-24', at('other', 100))]},
  ]) await assert.rejects(verifySourceRelease(mismatch, legacy), /catalogue unavailable/);
  await assert.rejects(verifySourceRelease(approved, admission({state: 'unavailable'})), /catalogue unavailable/);
  await assert.rejects(verifySourceRelease(approved, async input => {
    const client = await legacy(input);
    return {...client, async readSourceBuilds() {throw Error('404');}};
  }), /protected build catalogue read failed/);
});

test('production diagnosis separates HTTP refusal, lack of project access and legacy catalogue without exporting secrets', async () => {
  const endpoint = 'https://dancingai.aigotowork.work/';
  const params = {endpoint, projectId: 'dancingai', serverId: 'dancingai', token};
  const calls = [];
  const request = async input => {
    calls.push(new URL(input.url).pathname);
    assert.equal(input.headers.get('authorization'), 'Bearer ' + token);
    const deny = input.url.includes('/projects/dancingai/');
    return new Response(null, {status: deny ? 401 : 200});
  };
  const open = (role) => async ({endpoint, projectId, fetch, headers}) => {
    const go = route => fetch(new Request(endpoint + 'api/v1/feedback-service/' + route, {method: 'POST', redirect: 'error', headers}));
    if (!(await go('discovery')).ok) throw Error('sensitive response detail: ' + token);
    return {discovery: {endpoint, server: {id: 'dancingai'}, actor: {id: 'service:' + projectId + ':' + role},
      project: {id: projectId, capabilities: {read: role === 'manage'}}},
    async readSourceBuilds() {await go('source-builds'); return {state: 'unconfigured'};}};
  };
  const visited = await diagnoseProductionSource({...params, request}, open('manage'));
  assert.deepEqual(visited, {credentialPresent: true, projects: [
    {projectId: 'dancingai', discoveryHttp: 401, catalogueHttp: null, discovery: 'not-admitted'},
    {projectId: 'xdancingai', discoveryHttp: 200, catalogueHttp: 200, identityMatches: true, projectAccess: true, catalogue: 'unconfigured'}]});
  assert.ok(!JSON.stringify(visited).includes(token));
  const noRead = await diagnoseProductionSource({...params, request}, open('unexpected'));
  assert.equal(noRead.projects[1].projectAccess, false);
  assert.equal(noRead.projects[1].catalogueHttp, null);
  assert.equal(calls.filter(path => path.endsWith('/source-builds')).length, 1);
  assert.deepEqual(await diagnoseProductionSource({...params, token: ''}), {credentialPresent: false, projects: []});
  await assert.rejects(diagnoseProductionSource({...params, endpoint: 'https://different.example/'}), /target is not approved/);
});
