/** Explicit central opt-in. Keep deployment tokens in process environment, never hosted.json. */
export function deploymentPortable(portable, token) {
  if (!portable) {
    if (token) throw new TypeError('Service access requires an explicit portable mapping');
    return undefined;
  }
  const {serviceActor, ...binding} = portable;
  if ('access' in binding) throw new TypeError('Service access belongs to deployment environment');
  if (serviceActor === undefined) {
    if (token) throw new TypeError('Service access requires an explicit service actor');
    return binding;
  }
  if (!serviceActor || !/^service:[A-Za-z0-9_-]{1,128}$/.test(serviceActor.id) ||
      Object.keys(serviceActor).some(key => !['id', 'displayName'].includes(key)) ||
      serviceActor.displayName !== undefined && (typeof serviceActor.displayName !== 'string' || !serviceActor.displayName.trim() || serviceActor.displayName.length > 256) ||
      token !== undefined && (typeof token !== 'string' || token !== '' && !/^[!-~]{1,4096}$/.test(token))) throw new TypeError('Invalid deployment service access');
  return {...binding, access: token ? {mode: 'token', actor: {...serviceActor}, token} : {mode: 'public', actor: {...serviceActor}}};
}
