/** @aiPurpose Defines the two built-in capture forms without changing canonical body or historical template semantics. */
import { asJsonObject } from '@dancingai/feedback/history-model';
import type { AnnotationBodyVersion } from '@dancingai/feedback/history-model';

/** @aiPurpose Reuses canonical template metadata. @aiUsage Retain this value together with the exact edited text. */
export type CaptureTemplate = NonNullable<AnnotationBodyVersion['template']>;
type Field = { readonly id: string; readonly label: string; readonly required?: boolean };
/** @aiPurpose Lists only the selected built-in schemas. @aiUsage Field values remain exact strings; labels are presentation only. */
export const CAPTURE_TEMPLATES: readonly { readonly id: string; readonly label: string; readonly fields: readonly Field[] }[] = [
  { id: 'design-review', label: '设计审查', fields: [
    { id: 'question', label: '疑问或建议', required: true }, { id: 'reason', label: '原因' },
    { id: 'alternatives', label: '备选方案' }, { id: 'decision', label: '待确认决定' },
  ] },
  { id: 'functional-issue', label: '功能问题', fields: [
    { id: 'actual', label: '实际问题', required: true }, { id: 'expected', label: '期望行为', required: true },
    { id: 'steps', label: '操作步骤' }, { id: 'frequency', label: '发生频率' },
  ] },
];
/** @aiPurpose Gives bounded field validation to native input and generation. @aiUsage An invalid working value stays editable and cannot generate a body. */
export function captureFieldError(field: Field, value: string): string | undefined {
  if (field.required && !value.trim()) return `请填写${field.label}。`;
  if (Buffer.byteLength(value) > 16 * 1024) return '单个字段不能超过 16 KiB；输入仍保留，请缩短后继续。';
  return undefined;
}
/** @aiPurpose Validates historical template structure without applying today's built-in schema. @aiUsage Returns a deep-frozen private copy and never regenerates text or changes an old version. */
export function retainCaptureTemplate(value: unknown): CaptureTemplate {
  const data = asJsonObject(value);
  if (Object.keys(data).length !== 3 || typeof data.templateId !== 'string' || !data.templateId.trim() || data.templateId.length > 256 || typeof data.templateVersion !== 'string' || !data.templateVersion.trim() || data.templateVersion.length > 256) throw new Error('模板标识或版本无效。');
  asJsonObject(data.fields);
  const serialized = JSON.stringify(data);
  if (Buffer.byteLength(serialized) > 64 * 1024) throw new Error('模板字段合计超过 64 KiB；输入仍保留。');
  const copy = JSON.parse(serialized) as CaptureTemplate;
  function freeze(value: unknown): void {
    if (value && typeof value === 'object') { Object.freeze(value); for (const child of Object.values(value)) freeze(child); }
  }
  freeze(copy);
  return copy;
}
/** @aiPurpose Generates a body from one selected built-in version. @aiUsage Use only for an explicit new draft generation; later text edits leave the returned fields unchanged. */
export function generateCaptureTemplate(id: string, values: Readonly<Record<string, string>>): { text: string; template: CaptureTemplate } {
  const schema = CAPTURE_TEMPLATES.find(template => template.id === id);
  if (!schema) throw new Error('未知的捕获模板。');
  const fields: Record<string, string> = {}, lines = [`${schema.label}`];
  for (const field of schema.fields) {
    const value = values[field.id] ?? '', error = captureFieldError(field, value);
    if (error) throw new Error(error);
    fields[field.id] = value;
    if (value) lines.push(`${field.label}：\n${value}`);
  }
  const template = retainCaptureTemplate({ templateId: id, templateVersion: '1', fields });
  const text = lines.join('\n\n');
  if (Buffer.byteLength(text) > 64 * 1024) throw new Error('生成正文超过 64 KiB；字段仍保留，请缩短后继续。');
  return { text, template };
}
