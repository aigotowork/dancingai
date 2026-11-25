import {openFeedbackClient, ServiceConnectionError} from '@dancingai/api/feedback';
import {projectEndpoint} from '@dancingai/api/service/fetch';

/** Confirm the live project and bearer before changing D1 or Worker traffic. */
export async function verifySourceRelease({endpoint, projectId, serverId, token, environment, bootstrapVersion, deployments}, open = openFeedbackClient) {
  if (!token?.trim()) throw Error('Source Map preflight: project manage credential is missing.');
  if (!projectId || !serverId || !endpoint) throw Error('Source Map preflight: service and project configuration are required.');
  const project = projectEndpoint(endpoint, projectId);
  let client;
  try {
    client = await open({endpoint: project, projectId, serverId, headers: {authorization: 'Bearer ' + token},
      credentials: 'omit', signal: AbortSignal.timeout(12_000)});
  } catch {
    throw Error('Source Map preflight: live project discovery did not admit the configured service and credential.');
  }
  if (client.discovery.project?.id !== projectId || client.discovery.server.id !== serverId ||
      client.discovery.endpoint !== project || client.discovery.project.capabilities.read !== true)
    throw Error('Source Map preflight: configured credential must be a manage bearer for the active project.');
  let catalogue;
  try {catalogue = await client.readSourceBuilds({limit: 1});}
  catch {throw Error('Source Map preflight: protected build catalogue read failed. Check the active project and its manage credential.');}
  if (catalogue.state === 'available') return {projectId, serverId, catalogue: 'available'};

  // The approved old Worker can admit a manager but has no R2 registry. Do not
  // generalize this to a missing route, bad status, or unknown live version.
  if (catalogue.state === 'unconfigured' && environment === 'production' && bootstrapVersion) {
    const versions = deployments?.reduce((latest, row) => !latest || row.created_on > latest.created_on ? row : latest, undefined)?.versions;
    if (versions?.length === 1 && versions[0].version_id === bootstrapVersion && versions[0].percentage === 100)
      return {projectId, serverId, catalogue: 'unconfigured', firstCutoverFrom: bootstrapVersion};
  }
  throw Error('Source Map preflight: protected build catalogue unavailable. First production cutover requires approval for the exact live old Worker; normal releases require a readable catalogue.');
}

/** Report the stage of a production refusal without emitting response bodies or credentials. */
export async function diagnoseProductionSource({endpoint, serverId, projectId, token, request = fetch}, open = openFeedbackClient) {
  const candidates = ['dancingai', 'xdancingai'];
  if (endpoint !== 'https://dancingai.aigotowork.work/' || serverId !== 'dancingai' || !candidates.includes(projectId))
    throw Error('Source Map preflight: production probe target is not approved.');
  if (!token?.trim()) return {credentialPresent: false, projects: []};
  const codes = new Set(['unsupported-service-protocol', 'service-endpoint-changed', 'service-identity-changed', 'project-identity-changed']);
  const reason = error => error instanceof ServiceConnectionError && codes.has(error.code) ? error.code : 'not-admitted';
  const projects = [];
  for (const id of [projectId, ...candidates.filter(id => id !== projectId)]) {
    const target = projectEndpoint(endpoint, id);
    const discoveryUrl = new URL('api/v1/feedback-service/discovery', target).href;
    const catalogueUrl = new URL('api/v1/feedback-service/source-builds', target).href;
    const probe = {projectId: id, discoveryHttp: null, catalogueHttp: null};
    projects.push(probe);
    let client;
    try {
      client = await open({endpoint: target, projectId: id, headers: {authorization: 'Bearer ' + token}, credentials: 'omit',
        signal: AbortSignal.timeout(12_000), fetch: async input => {
          if (input.method !== 'POST' || (input.url !== discoveryUrl && input.url !== catalogueUrl) || input.redirect !== 'error')
            throw Error('Unexpected production diagnosis request.');
          const response = await request(input);
          probe[input.url === discoveryUrl ? 'discoveryHttp' : 'catalogueHttp'] = response.status;
          return response;
        }});
    } catch (error) {
      probe.discovery = reason(error);
      continue;
    }
    const discovery = client.discovery;
    probe.identityMatches = discovery.endpoint === target && discovery.server.id === serverId && discovery.project?.id === id;
    if (!probe.identityMatches) continue;
    const read = discovery.project.capabilities.read === true;
    probe.role = read && discovery.actor.id === `service:${id}:manage` ? 'manage' :
      !read && discovery.actor.id === `service:${id}:submit` ? 'submit' : 'unexpected';
    if (probe.role !== 'manage') continue;
    try {
      const {state} = await client.readSourceBuilds({limit: 1});
      probe.catalogue = state === 'available' || state === 'unconfigured' ? state : 'unexpected';
    } catch (error) {probe.catalogue = reason(error);}
  }
  return {credentialPresent: true, projects};
}

if (import.meta.main) {
  const {DANCINGAI_WORKER_ENDPOINT: endpoint, DANCINGAI_VERIFY_SELF_PROJECT: projectId, SERVER_ID: serverId,
    DANCINGAI_SOURCE_BUILD_TOKEN: token, WRANGLER_ENV, DANCINGAI_SOURCE_MAP_BOOTSTRAP_VERSION: bootstrapVersion,
    DANCINGAI_CURRENT_WORKER_DEPLOYMENTS: currentDeployments} = process.env;
  try {
    const diagnosis = process.argv[2] === '--diagnose-production';
    if (diagnosis && WRANGLER_ENV !== '') throw Error('Source Map preflight: production probe requires the production environment.');
    const receipt = diagnosis ? await diagnoseProductionSource({endpoint, projectId, serverId, token}) :
      await verifySourceRelease({endpoint, projectId, serverId, token,
        environment: WRANGLER_ENV === 'dev' ? 'development' : 'production', bootstrapVersion,
        deployments: currentDeployments && JSON.parse(currentDeployments)});
    if (receipt.firstCutoverFrom)
      console.log('::notice::Approved first Source Map cutover from the exact old Worker; its catalogue is unconfigured. Post-deploy publication and readback are required.');
    console.log(JSON.stringify(receipt));
  } catch (error) {
    // Never emit transport errors, response bodies or environment values.
    console.error(error instanceof Error && error.message.startsWith('Source Map preflight:')
      ? error.message : 'Source Map preflight: invalid target or deployment metadata.');
    process.exitCode = 1;
  }
}
