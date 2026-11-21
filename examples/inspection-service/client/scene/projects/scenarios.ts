import model from './project.schema.json' with { type: 'json' };
export const scenarioIds = ['default', 'validation', 'submitting', 'request-failure', 'success'] as const;
export type ScenarioId = typeof scenarioIds[number];
export type RequestState = 'editing' | 'submitting' | 'request-error' | 'created';
export interface Project { id: string; name: string; owner: string; status: 'draft' | 'active' }
export const projectRules = model.properties.name;
export const projects: Project[] = [
  { id: 'p-design', name: '产品设计体系', owner: '设计团队', status: 'active' },
  { id: 'p-release', name: '十一月产品发布', owner: '产品团队', status: 'active' },
  { id: 'p-research', name: '用户体验研究', owner: '研究团队', status: 'draft' }
];
export const scenarios: Record<ScenarioId, { label: string; name: string; state: RequestState; failFirst: boolean; fixture: string }> = {
  default: { label: '正常输入', name: '', state: 'editing', failFirst: false, fixture: 'project-create/default@1' },
  validation: { label: '校验失败', name: 'A', state: 'editing', failFirst: false, fixture: 'project-create/validation@1' },
  submitting: { label: '提交中', name: '下一次产品发布', state: 'submitting', failFirst: false, fixture: 'project-create/pending@1' },
  'request-failure': { label: '服务失败与重试', name: '下一次产品发布', state: 'request-error', failFirst: false, fixture: 'project-create/error@1' },
  success: { label: '创建成功', name: '下一次产品发布', state: 'created', failFirst: false, fixture: 'project-create/created@1' }
};
export function validateName(name: string) {
  const n = name.trim().length;
  return n < projectRules.minLength || n > projectRules.maxLength ? `名称需为 ${projectRules.minLength}–${projectRules.maxLength} 个字符` : '';
}
/** Fixed-delay local service. No production or external network requests. */
export function createDemoService(failFirst = false) {
  let calls = 0;
  return async (name: string): Promise<Project> => {
    await new Promise(resolve => setTimeout(resolve, 450));
    calls += 1;
    if (failFirst && calls === 1) throw new Error('暂时无法创建，请重试。输入内容已保留。');
    return { id: `local-${++nextDemoId}`, name: name.trim(), owner: '我', status: 'draft' };
  };
}
let nextDemoId = 0;
