import type { DesignReadResult } from '@dancingai/inspection-contracts/design-context';

export interface DesignGraphState { diagram: 'process' | 'relationships'; processId: string | null; stepId: string | null }

/** Graph coordinates describe authored topology only; no runtime state enters this renderer. */
export function createDesignGraph(document: Document, reading: DesignReadResult, state: DesignGraphState, selectSubject: (id: string) => void, selectScenario?: (id: string) => void): HTMLElement | null {
  if (!reading.processes.length && !reading.relationships.length) return null;
  const block = document.createElement('section'); block.className = 'design-graph';
  const toolbar = document.createElement('div'); toolbar.className = 'graph-toolbar';
  const graph = document.createElement('div'); graph.className = 'graph-scroll';
  const outcome = document.createElement('p'); outcome.className = 'graph-outcome';
  const button = (title: string, action: () => void) => {
    const node = document.createElement('button'); node.type = 'button'; node.className = 'reader-action'; node.textContent = title; node.addEventListener('click', action); toolbar.append(node); return node;
  };
  const processButton = button('声明流程', () => { state.diagram = 'process'; render(); });
  const relationButton = button('设计关系', () => { state.diagram = 'relationships'; render(); });
  const chooseProcess = document.createElement('select'); chooseProcess.className = 'reader-action'; chooseProcess.setAttribute('aria-label', '选择声明流程');
  for (const process of reading.processes) { const option = document.createElement('option'); option.value = process.id; option.textContent = process.title; chooseProcess.append(option); }
  chooseProcess.addEventListener('change', () => { state.processId = chooseProcess.value; state.stepId = null; render(); }); toolbar.append(chooseProcess);
  block.append(toolbar, graph, outcome);
  const svgNode = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value); return node;
  };
  function render() {
    if (!reading.processes.length) state.diagram = 'relationships';
    processButton.disabled = !reading.processes.length; relationButton.disabled = !reading.relationships.length;
    processButton.setAttribute('aria-pressed', String(state.diagram === 'process')); relationButton.setAttribute('aria-pressed', String(state.diagram === 'relationships'));
    chooseProcess.hidden = state.diagram !== 'process';
    const process = reading.processes.find(item => item.id === state.processId) ?? reading.processes[0];
    if (process) { state.processId = process.id; chooseProcess.value = process.id; }
    const relationIds = [...new Set(reading.relationships.flatMap(edge => [edge.from, edge.to]))];
    const nodes = state.diagram === 'process' ? (process?.steps ?? []).map(step => ({ id: step.id, title: step.title })) : relationIds.map(id => ({ id, title: reading.subjects.find(subject => subject.id === id)?.title ?? id }));
    const edges = state.diagram === 'process' ? (process?.steps ?? []).flatMap(step => (step.nextStepIds ?? []).map(to => ({ from: step.id, to, label: '' }))) : reading.relationships.map(edge => ({ from: edge.from, to: edge.to, label: edge.kind }));
    const cols = 2, cellW = 210, cellH = 80, margin = 12, width = cols * cellW, height = Math.max(1, Math.ceil(nodes.length / cols)) * cellH;
    const svg = svgNode('svg', { viewBox: `0 0 ${width} ${height}`, class: 'graph-svg', role: 'group', 'aria-label': state.diagram === 'process' ? '作者声明的流程' : '作者声明的设计关系' });
    const defs = svgNode('defs', {}), arrow = svgNode('marker', { id: 'design-flow-arrow', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '6', markerHeight: '6', orient: 'auto-start-reverse' });
    arrow.append(svgNode('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'graph-arrow' })); defs.append(arrow); svg.append(defs);
    const position = (id: string) => { const index = nodes.findIndex(node => node.id === id); return { x: (index % cols) * cellW + margin, y: Math.floor(index / cols) * cellH + margin }; };
    for (const edge of edges) {
      const a = position(edge.from), b = position(edge.to);
      const sameRow = a.y === b.y, forward = b.x > a.x;
      const from = sameRow ? { x: a.x + (forward ? 180 : 0), y: a.y + 23 } : { x: a.x + 85, y: a.y + (b.y > a.y ? 46 : 0) };
      const to = sameRow ? { x: b.x + (forward ? 0 : 180), y: b.y + 23 } : { x: b.x + 85, y: b.y + (b.y > a.y ? 0 : 46) };
      svg.append(svgNode('path', { d: `M ${from.x} ${from.y} L ${to.x} ${to.y}`, class: 'graph-edge', 'marker-end': 'url(#design-flow-arrow)' }));
      if (edge.label) { const label = svgNode('text', { x: String((a.x + b.x) / 2 + 20), y: String((a.y + b.y) / 2 + 15), class: 'graph-edge-label' }); label.textContent = edge.label; svg.append(label); }
    }
    for (const node of nodes) {
      const point = position(node.id);
      const selected = state.diagram === 'process' && node.id === state.stepId;
      const group = svgNode('g', { class: 'graph-node', tabindex: '0', role: 'button', 'aria-label': node.title, 'aria-pressed': String(selected), 'data-step': node.id, transform: `translate(${point.x},${point.y})` });
      group.append(svgNode('rect', { width: '180', height: '46', rx: '3' }));
      const label = svgNode('text', { x: '10', y: '28' }); label.textContent = node.title.length > 23 ? `${node.title.slice(0, 22)}…` : node.title; group.append(label);
      const activate = () => {
        if (state.diagram === 'relationships') selectSubject(node.id);
        else {
          state.stepId = node.id; render();
          [...graph.querySelectorAll<SVGGElement>('.graph-node')].find(item => item.getAttribute('data-step') === node.id)?.focus();
          const scenarioId = process?.steps.find(step => step.id === node.id)?.scenarioId;
          if (scenarioId) selectScenario?.(scenarioId);
        }
      };
      group.addEventListener('click', activate); group.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); } }); svg.append(group);
    }
    const step = process?.steps.find(item => item.id === state.stepId);
    outcome.textContent = state.diagram === 'process' ? step ? `${step.title} · ${step.outcome ?? '未声明 outcome'}${step.scenarioId ? ` · 场景 ${step.scenarioId}` : ''}` : '选择声明节点阅读预期，不表示流程已经执行。' : '关系由作者声明；选择节点阅读其设计。';
    graph.replaceChildren(svg);
  }
  render(); return block;
}
