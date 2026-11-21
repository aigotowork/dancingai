/** @aiPurpose Compose the shared project-creation scene with a welcoming, reference-led product interface. */
import { useState } from 'react';
import { ArrowUpRight, Component, FolderOpen, Layers2, Plus, Rocket, Sparkles, Telescope } from 'lucide-react';
import { Badge, Panel } from '../ui';
import { CreateProjectForm } from './CreateProjectForm';
import { ProjectLayout } from './layouts/ProjectLayout';
import { projects, type Project, type ScenarioId } from './scenarios';
import './projects.css';

function ProductWelcome() {
  return <header className="product-welcome">
    <div className="product-topbar"><span className="product-wordmark"><Layers2 aria-hidden="true" />构想<span>.</span></span><span className="product-topbar__label">我的产品空间</span><div className="member-stack" aria-label="示例团队：设计、产品、研究"><span>设</span><span>产</span><span>研</span></div></div>
    <div className="product-hero"><div className="product-hero__copy"><p className="eyebrow">A LITTLE SPACE FOR BIG IDEAS</p><h1>把想法变成下一步<span>。</span></h1><p>从一个念头，到下一个值得被体验的产品。</p><span className="hero-caption"><Sparkles aria-hidden="true" />先看见，再一起想清楚。</span></div><div className="idea-art" aria-hidden="true"><div className="idea-sheet idea-sheet--back"><span className="idea-sheet__label"><Sparkles />一个小小的想法</span><i /><i /><div className="idea-sheet__blocks"><b /><b /></div></div><div className="idea-sheet idea-sheet--front"><span className="idea-sheet__label"><Layers2 />可以体验的产品</span><i /><div className="idea-sheet__blocks"><b /><b /><b /></div><span className="idea-sheet__action" /></div><span className="idea-art__spark">✦</span></div></div>
  </header>;
}

function ProjectList({ items }: { items: Project[] }) {
  return <div className="project-list" data-review-id="project-list">{items.map(project => {
    const Icon = project.id === 'p-design' ? Component : project.id === 'p-release' ? Rocket : project.id === 'p-research' ? Telescope : FolderOpen;
    const variant = project.id === 'p-release' ? 'peach' : project.id === 'p-research' ? 'blue' : 'sage';
    return <article className="project-row" key={project.id} data-project-id={project.id}><span className={`project-glyph project-glyph--${variant}`}><Icon aria-hidden="true" /><span /><span /></span><div className="project-row__name"><strong>{project.name}</strong><div className="project-row__meta"><span>{project.owner}</span><Badge tone={project.status === 'active' ? 'success' : 'neutral'}>{project.status === 'active' ? '进行中' : '待规划'}</Badge></div></div><ArrowUpRight className="project-row__arrow" aria-hidden="true" /></article>;
  })}</div>;
}

/**
 * @aiPurpose Share the authoritative product composition across app, Storybook and React artboards.
 * @aiUsage Select a named scenario; changing scenario remounts the private scene.
 */
export function ProjectWorkspace({ scenario = 'default', failFirst = false }: { scenario?: ScenarioId; failFirst?: boolean }) {
  return <ProjectScene key={`${scenario}-${failFirst}`} scenario={scenario} failFirst={failFirst} />;
}

function ProjectScene({ scenario, failFirst }: { scenario: ScenarioId; failFirst: boolean }) {
  const [items, setItems] = useState(projects);
  return <ProjectLayout data-design-id="page.projects" header={<ProductWelcome />} projects={<Panel title="团队项目" action={<span className="project-count">{items.length} 个项目</span>}><ProjectList items={items} /><p className="project-list__note"><FolderOpen aria-hidden="true" />让每个想法，都有一个继续生长的地方。</p></Panel>} create={<Panel title="创建项目" action={<span className="create-panel-icon"><Plus aria-hidden="true" /></span>}><CreateProjectForm data-design-id="block.create" scenario={scenario} failFirst={failFirst} onCreated={item => setItems(previous => [item, ...previous])} /></Panel>} />;
}
