import {readJSONInput} from './command.mjs';

/** Resolve public API composition options without importing a Provider or opening a connection. */
export async function connectionOptions(values, env = process.env, local) {
  const explicitConfig = values['connection-config'];
  const source = explicitConfig ?? env.DANCINGAI_CONNECTION_CONFIG;
  const path = typeof source === 'string' && source.startsWith('@') ? source.slice(1) : source;
  if (source !== undefined && (typeof path !== 'string' || !path.trim())) throw new TypeError('--connection-config requires FILE or @FILE');
  const config = source === undefined ? {} : await readJSONInput('@' + path);
  const choice = values.connection ?? env.DANCINGAI_CONNECTION;
  if (choice !== undefined && !['local', 'remote'].includes(choice)) throw new TypeError('--connection must be local or remote');
  if (config.mode !== undefined && !['in-process', 'remote'].includes(config.mode)) throw new TypeError('Connection configuration mode must be in-process or remote');
  const explicitMode = choice === 'local' ? 'in-process' : choice;
  if (explicitMode && config.mode && explicitMode !== config.mode) throw new TypeError('Conflicting connection modes');
  const layer = values.endpoint !== undefined || values.origin !== undefined ? values
    : explicitConfig !== undefined && (config.endpoint !== undefined || config.origin !== undefined) ? config
    : env.DANCINGAI_ENDPOINT !== undefined || env.DANCINGAI_ORIGIN !== undefined ? {endpoint: env.DANCINGAI_ENDPOINT, origin: env.DANCINGAI_ORIGIN}
    : config;
  if (layer.endpoint !== undefined && layer.origin !== undefined) throw new TypeError('Select --endpoint or --origin, not both');
  const address = layer.endpoint !== undefined ? {endpoint: layer.endpoint} : layer.origin !== undefined ? {origin: layer.origin} : {};
  const mode = explicitMode ?? config.mode ?? (Object.keys(address).length ? 'remote' : local ? 'in-process' : undefined);
  if (!mode) throw new TypeError('Select --connection local with --connection-config FILE, or --endpoint / DANCINGAI_ENDPOINT');
  if (mode === 'in-process') {
    if (values.origin !== undefined || values.endpoint !== undefined) throw new TypeError('--origin / --endpoint requires a remote connection');
    const defaults = typeof local === 'function' && config.feedback === undefined ? await local() : local;
    const selected = {...(typeof defaults === 'object' ? defaults : {}), ...config, mode};
    if (!selected.feedback) throw new TypeError('Local connection configuration requires feedback');
    return selected;
  }
  if (!Object.keys(address).length) throw new TypeError('Select --endpoint / DANCINGAI_ENDPOINT or --origin / DANCINGAI_ORIGIN');
  const tokenFlag = values['token-env'];
  if (tokenFlag === undefined && config.tokenEnv !== undefined &&
      (typeof config.tokenEnv !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(config.tokenEnv)))
    throw new TypeError('tokenEnv must name an environment variable');
  const tokenEnv = tokenFlag ?? config.tokenEnv;
  const token = tokenEnv === undefined ? env.DANCINGAI_TOKEN ?? config.token : env[tokenEnv];
  if (tokenEnv !== undefined && (typeof token !== 'string' || !token.trim()))
    throw Object.assign(new Error('No project credential supplied. Inject ' + tokenEnv + ' in the private environment of this CLI process.'), {code:'missing-project-token'});
  const nativeCredential = values['native-token-env'] === undefined ? env.DANCINGAI_NATIVE_TOKEN ?? config.nativeCredential : env[values['native-token-env']];
  const clientOrigin = values['client-origin'] ?? env.DANCINGAI_CLIENT_ORIGIN ?? config.clientOrigin;
  const projectId = values.project ?? (explicitConfig === undefined ? undefined : config.projectId) ?? env.DANCINGAI_PROJECT ?? config.projectId;
  const selected = {...config}; delete selected.token; delete selected.tokenEnv; delete selected.nativeCredential; delete selected.origin; delete selected.endpoint;
  return {...selected, mode, ...address, ...(projectId === undefined ? {} : {projectId}),
    ...(token === undefined ? {} : {token}), ...(nativeCredential === undefined ? {} : {nativeCredential}),
    ...(clientOrigin === undefined ? {} : {clientOrigin}), ...(values.space === undefined ? {} : {spaceId: values.space})};
}
