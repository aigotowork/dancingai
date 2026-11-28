/** Project addresses are shared by the host, SDK and Workbench. */
import {parseServiceEndpoint, serviceUrl} from './endpoint.js';

export const PROJECT_SESSION_SUFFIX = 'project-session';
export const REVOKE_PROJECT_SESSION_SUFFIX = 'project-session/revoke';
export const PROJECT_ROUTE_SEGMENT = 'projects';
export const PROJECT_ID_MAX_LENGTH = 64;
export const PROJECT_ID_FORMAT = `[a-z0-9][a-z0-9_\\-]{0,${PROJECT_ID_MAX_LENGTH - 1}}`;
export const projectIdPattern = new RegExp(`^${PROJECT_ID_FORMAT}$`);
const projectPrefix = PROJECT_ROUTE_SEGMENT + '/';
export function projectEndpoint(base: string, id: string): string {
  if (!projectIdPattern.test(id)) throw new TypeError('Invalid project ID');
  return serviceUrl(base, `${projectPrefix}${id}/`);
}

export function projectMount(base: string, pathname: string) {
  const prefix = parseServiceEndpoint(base).basePath + projectPrefix;
  if (!pathname.startsWith(prefix)) return;
  const [id, ...rest] = pathname.slice(prefix.length).split('/');
  if (!id || !rest.length || !projectIdPattern.test(id)) return;
  return {id, suffix: rest.join('/'), endpoint: projectEndpoint(base, id)};
}

export function addressedProject(endpoint: string): string | undefined {
  const parts = parseServiceEndpoint(endpoint).basePath.split('/');
  const id = parts.at(-2);
  return parts.at(-3) === PROJECT_ROUTE_SEGMENT && id && projectIdPattern.test(id) ? id : undefined;
}
