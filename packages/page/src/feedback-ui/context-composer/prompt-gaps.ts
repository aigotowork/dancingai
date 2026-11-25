/** @aiPurpose Render known producer limitations in English while preserving external diagnostics. */
const notes = new Map([
  ['状态响应无法验证。', 'The state response could not be validated.'],
  ['组件在采集过程中卸载', 'The component unmounted during capture'],
  ['读取失败', 'read failed'],
  ['状态读取失败。', 'State read failed.'],
  ['Runtime 未提供源码位置。', 'The runtime did not provide a source location.'],
  ['状态超过 48,000 字符，未收入引用。', 'State exceeded 48,000 characters and was not included.'],
  ['部分样式表不可读，影响匹配不包含其声明。', 'Some stylesheets could not be read; their declarations are excluded from match results.'],
  ['Runtime 声明不可读', 'Runtime declarations were unavailable'],
  ['本次未请求画布图片。', 'No canvas image was requested.'],
]);
const prefixes: readonly [string, string][] = [
  ['状态读取失败：', 'State read failed: '],
  ['组件状态不可用：', 'Component state unavailable: '],
  ['结构未收入：', 'Structure not included: '],
];

/** @aiPurpose Translate owned diagnostics at the prompt boundary. @aiUsage Preserve unrecognized text and supplied details verbatim. */
export function promptGap(gap: string): string {
  const note = notes.get(gap);
  if (note) return note;
  const prefix = prefixes.find(([from]) => gap.startsWith(from));
  return prefix ? prefix[1] + gap.slice(prefix[0].length) : gap;
}
