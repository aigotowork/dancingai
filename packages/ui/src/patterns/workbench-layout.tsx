/** @aiPurpose Canonical container geometry without domain objects, routes or service effects. */
import { useRef, useState, type ReactNode } from 'react';
import { Button, classes } from '../primitives/controls.js';
import { useCompact } from './use-compact.js';
import { Dialog } from '../primitives/dialog.js';

export interface WorkbenchShellProps {
  navigation: ReactNode; header: ReactNode; children: ReactNode; footer?: ReactNode;
  /** Use container inside a host with its own bounded remaining-height region. */
  fit?: 'viewport' | 'container';
  navigationLabel?: string; menuLabel?: string; className?: string;
  'data-ui-layout'?: string;
}
/** Navigation and work remain mounted across narrow local disclosure. */
export function WorkbenchShell({ navigation, header, children, footer, fit = 'viewport', navigationLabel = '工作导航', menuLabel = '工作区菜单', className, 'data-ui-layout': uiLayout }: WorkbenchShellProps) {
  const root = useRef<HTMLDivElement>(null);
  const compact = useCompact(root, '--hui-shell-breakpoint');
  const [menuOpen, setMenuOpen] = useState(false);
  return <div ref={root} className={classes('hui-workbench-shell', className)} data-ui-layout={uiLayout} data-fit={fit} data-compact={compact}>
    <div className="hui-shell-navigation"><Dialog open={!compact || menuOpen} mode={compact ? 'modal' : 'inline'} showClose={compact}
      onOpenChange={setMenuOpen} title={navigationLabel} className="hui-navigation-dialog">
      <nav aria-label={navigationLabel} onClick={event => { if ((event.target as Element).closest('a,button')) setMenuOpen(false); }}>{navigation}</nav>
    </Dialog></div>
    <header className="hui-shell-header">{compact && <Button variant="quiet" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>{menuLabel}</Button>}
      <div className="hui-shell-header-content">{header}</div></header>
    <main className="hui-shell-main">{children}</main>
    {footer !== undefined && <footer className="hui-shell-footer">{footer}</footer>}
  </div>;
}

export interface WorkspaceLayoutProps {
  queue: ReactNode; queueLabel: string; children: ReactNode; detailLabel: string; toolbar?: ReactNode;
  'data-ui-layout'?: string;
  evidence?: ReactNode; evidenceLabel?: string;
  /** Controls narrow disclosure only. Wide evidence remains visible. */
  evidenceOpen?: boolean; onEvidenceOpenChange?: (open: boolean) => void; evidenceTriggerLabel?: string; className?: string;
}
/** ONE mounted evidence reader: non-modal wide, native modal narrow. Queue becomes a horizontal selector.
 * SubjectLayout owns fixed editor/body scrolling; host owns selection, drafts and effects. */
export function WorkspaceLayout({ queue, queueLabel, children, detailLabel, toolbar, evidence, evidenceLabel = '现场与关联', evidenceOpen = false, onEvidenceOpenChange, evidenceTriggerLabel = '现场材料', className, 'data-ui-layout': uiLayout }: WorkspaceLayoutProps) {
  const root = useRef<HTMLDivElement>(null);
  const compact = useCompact(root, '--hui-evidence-breakpoint');
  const queueCompact = useCompact(root, '--hui-queue-breakpoint');
  const hasEvidence = evidence !== undefined && evidence !== null;
  return <div ref={root} className={classes('hui-workspace', className)} data-ui-layout={uiLayout} data-evidence-compact={compact} data-queue-compact={queueCompact} data-has-evidence={hasEvidence}>
    {(toolbar !== undefined || (hasEvidence && compact)) && <div className="hui-workspace-toolbar"><div className="hui-workspace-toolbar-content">{toolbar}</div>
      {hasEvidence && compact && <Button aria-haspopup="dialog" aria-expanded={evidenceOpen} onClick={() => onEvidenceOpenChange?.(true)}>{evidenceTriggerLabel}</Button>}</div>}
    <div className="hui-workspace-columns"><section className="hui-workspace-queue" aria-label={queueLabel}>{queue}</section>
      <section className="hui-workspace-detail" aria-label={detailLabel}>{children}</section>
      {hasEvidence && <div className="hui-workspace-evidence"><Dialog open={!compact || evidenceOpen} mode={compact ? 'modal' : 'inline'} showClose={compact}
        onOpenChange={open => onEvidenceOpenChange?.(open)} title={evidenceLabel} className="hui-evidence-dialog">{evidence}</Dialog></div>}
    </div>
  </div>;
}

export interface SubjectLayoutProps { header: ReactNode; children: ReactNode; editor?: ReactNode; className?: string; 'data-ui-block'?: string; }
export function SubjectLayout({ header, children, editor, className, 'data-ui-block': uiBlock }: SubjectLayoutProps) {
  const root = useRef<HTMLDivElement>(null);
  const short = useCompact(root, '--hui-subject-scroll-breakpoint', 'block');
  return <div ref={root} className={classes('hui-subject-layout', className)} data-ui-block={uiBlock} data-short={short}><div className="hui-subject-reading"><div className="hui-subject-header">{header}</div><div className="hui-subject-body">{children}</div></div>
    {editor !== undefined && <div className="hui-subject-editor">{editor}</div>}</div>;
}
export interface TaskPageProps { heading: ReactNode; children: ReactNode; className?: string; 'data-ui-layout'?: string; }
export function TaskPage({ heading, children, className, 'data-ui-layout': uiLayout }: TaskPageProps) {
  return <div className={classes('hui-task-page', className)} data-ui-layout={uiLayout}><div className="hui-task-heading">{heading}</div><div className="hui-task-content">{children}</div></div>;
}
