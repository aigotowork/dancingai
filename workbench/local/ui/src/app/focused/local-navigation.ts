import {parsePath, useLocation, useNavigate} from 'react-router';

const localPaths = new Set(['/', '/overview', '/files', '/feedback', '/reviews', '/current', '/history', '/recovery', '/resources', '/connections']);
export function isLocalPath(path: string) {
  return localPaths.has(path) || path.startsWith('/projects/');
}
export function useLocalLocation() {
  const location = useLocation();
  if (!location.hash.startsWith('#/')) return location;
  const route = parsePath(location.hash.slice(1));
  return {...location, pathname: route.pathname ?? '/', search: route.search ?? '', hash: route.hash ?? ''};
}
export function localHref(path: string) {
  return new URLSearchParams(window.location.search).get('profile') === 'local' && path.startsWith('/') ? '#' + path : path;
}
export function sourceFileHref(sourceId: string, path: string) {
  const directory = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.';
  return localHref('/files?' + new URLSearchParams({source: sourceId, directory, path}));
}
export function useLocalNavigate() {
  const navigate = useNavigate();
  return (path: string) => navigate(localHref(path));
}
