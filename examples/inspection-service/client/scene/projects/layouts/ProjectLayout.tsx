/** @aiPurpose Keep the shared project scene's header and two task regions responsive. */
import type { ReactNode } from 'react';
/**
 * @aiPurpose Arrange product welcome, existing projects and creation without owning request state.
 * @aiUsage Pass the same product blocks in every renderer.
 */
export function ProjectLayout({ header, projects, create }: { header: ReactNode; projects: ReactNode; create: ReactNode }) {
  return <div className="project-workspace" data-review-id="project-page" data-design-id="page.projects">{header}<div className="project-layout">{projects}{create}</div></div>;
}
