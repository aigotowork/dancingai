import {readJSONInput} from './command.mjs';

/** Resolve public API composition options without importing a Provider or opening a connection. */
export async function connectionOptions(values, env = process.env, local) {
  const source = values['connection-config'] ?? env.DANCINGAI_CONNECTION_CONFIG;
  if (source !== undefined && (typeof source !== 'string' || !source.startsWith('@') || source.length < 2)) throw new TypeError('--connection-config requires @FILE');
  const config = source === undefined ? {} : await readJSONInput(source);
  const choice = values.connection ?? env.DANCINGAI_CONNECTION;
  if (choice !== undefined && !['local', 'remote'].includes(choice)) throw new TypeError('--connection must be local or remote');
  if (config.mode !== undefined && !['in-process', 'remote'].includes(config.mode)) throw new TypeError('Connection configuration mode must be in-process or remote');
  const explicitMode = choice === 'local' ? 'in-process' : choice;
  if (explicitMode && config.mode && explicitMode !== config.mode) throw new TypeError('Conflicting connection modes');
  // Older project handoffs used a pair of shell variables. Keep that pair together
  // so a leftover token cannot follow an explicit configuration to another host.
  const legacyPair = !local && source === undefined && explicitMode !== 'in-process' &&
    values.endpoint === undefined && values.origin === undefined &&
    env.DANCINGAI_ENDPOINT === undefined && env.DANCINGAI_ORIGIN === undefined && env.DANCINGAI_TOKEN === undefined &&
    Boolean(env.FEEDBACK_ENDPOINT && env.FEEDBACK_TOKEN);
  const layer = values.endpoint !== undefined || values.origin !== undefined ? values
    : env.DANCINGAI_ENDPOINT !== undefined || env.DANCINGAI_ORIGIN !== undefined ? {endpoint: env.DANCINGAI_ENDPOINT, origin: env.DANCINGAI_ORIGIN}
    : legacyPair ? {endpoint: env.FEEDBACK_ENDPOINT} : config;
  if (layer.endpoint !== undefined && layer.origin !== undefined) throw new TypeError('Select --endpoint or --origin, not both');
  const address = layer.endpoint !== undefined ? {endpoint: layer.endpoint} : layer.origin !== undefined ? {origin: layer.origin} : {};
  const mode = explicitMode ?? config.mode ?? (Object.keys(address).length ? 'remote' : local ? 'in-process' : undefined);
  if (!mode) throw new TypeError('Select --connection local with --connection-config @FILE, or --endpoint / DANCINGAI_ENDPOINT');
  if (mode === 'in-process') {
    if (values.origin !== undefined || values.endpoint !== undefined) throw new TypeError('--origin / --endpoint requires a remote connection');
    const defaults = typeof local === 'function' && config.feedback === undefined ? await local() : local;
    const selected = {...(typeof defaults === 'object' ? defaults : {}), ...config, mode};
    if (!selected.feedback) throw new TypeError('Local connection configuration requires feedback');
    return selected;
  }
  if (!Object.keys(address).length) throw new TypeError('Select --endpoint / DANCINGAI_ENDPOINT or --origin / DANCINGAI_ORIGIN');
  const token = values['token-env'] === undefined ? env.DANCINGAI_TOKEN ?? config.token ?? (legacyPair ? env.FEEDBACK_TOKEN : undefined) : env[values['token-env']];
  if (values['token-env'] !== undefined && !token) throw new TypeError('The environment variable selected by --token-env is empty or unset');
  const nativeCredential = values['native-token-env'] === undefined ? env.DANCINGAI_NATIVE_TOKEN ?? config.nativeCredential : env[values['native-token-env']];
  const clientOrigin = values['client-origin'] ?? env.DANCINGAI_CLIENT_ORIGIN ?? config.clientOrigin;
  const projectId = values.project ?? env.DANCINGAI_PROJECT ?? config.projectId;
  const selected = {...config}; delete selected.token; delete selected.nativeCredential; delete selected.origin; delete selected.endpoint;
  return {...selected, mode, ...address, ...(projectId === undefined ? {} : {projectId}),
    ...(token === undefined ? {} : {token}), ...(nativeCredential === undefined ? {} : {nativeCredential}),
    ...(clientOrigin === undefined ? {} : {clientOrigin}), ...(values.space === undefined ? {} : {spaceId: values.space})};
}
