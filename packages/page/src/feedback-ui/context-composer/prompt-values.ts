/** @aiPurpose Compact typed values for AI prompts while bounding large blobs. */
export const promptRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export function promptValue(value: unknown, depth = 0): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return value.startsWith('data:') ? '[内嵌资源]' : JSON.stringify(value.length > 600 ? value.slice(0, 590) + '…[已省略]' : value);
  if (typeof value !== 'object') return String(value);
  if (promptRecord(value) && promptRecord(value.$$typeof) && value.$$typeof.$type === 'symbol') {
    if (value.$$typeof.value === 'react.forward_ref') {
      const render = promptRecord(value.render) && typeof value.render.value === 'string' ? value.render.value : '';
      return `[React 组件${render ? ` ${render}` : ''}]`;
    }
    if (value.$$typeof.value === 'react.element' || value.$$typeof.value === 'react.transitional.element') return '[React 元素]';
  }
  if (promptRecord(value) && typeof value.$type === 'string') {
    if (value.$type === 'function') return `[函数${typeof value.value === 'string' ? ` ${value.value}` : ''}]`;
    if (value.$type === 'react-element') return '[React 元素]';
    if (value.$type === 'redacted') return '[已隐藏]';
    if (value.$type === 'unreadable') return '[不可读]';
    if (value.$type === 'truncated') return '…[已省略]';
    if (value.$type === 'undefined') return 'undefined';
  }
  if (depth >= 3) return '…[已省略]';
  if (Array.isArray(value)) return `[${value.slice(0, 8).map(item => promptValue(item, depth + 1)).join(', ')}${value.length > 8 ? ', …[已省略]' : ''}]`;
  return `{${promptFields(value, depth + 1)}}`;
}
export function promptFields(value: unknown, depth = 0): string {
  if (!promptRecord(value)) return promptValue(value, depth);
  const entries = Object.entries(value);
  if (!entries.length) return '（空）';
  return entries.slice(0, 8).map(([key, item]) => `${key}=${promptValue(item, depth)}`).join('; ') + (entries.length > 8 ? '; …[已省略]' : '');
}
