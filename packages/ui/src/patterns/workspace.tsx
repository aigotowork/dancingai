/** @aiPurpose Reusable object headings, collection/detail geometry and effect presentation. */
import { useRef, type ComponentProps, type ReactNode, type Ref } from 'react';
import { useCompact } from './use-compact.js';
import { classes, Notice } from '../primitives/controls.js';

export interface ObjectHeaderProps {
  title: ReactNode; eyebrow?: ReactNode; description?: ReactNode; status?: ReactNode; actions?: ReactNode; className?: string;
  /** Focus after an explicit selection; the caller owns when focus moves. */
  headingRef?: Ref<HTMLHeadingElement>;
  'data-ui-component'?: string;
  headingLevel?: 1 | 2 | 3;
  /** panel owns its inset inside Panel; subject separates identity, metadata and actions into rows. */
  variant?: 'default' | 'panel' | 'subject';
  /** Attribution/facts below the title; never domain fetching. */
  metadata?: ReactNode;
  /** Secondary local actions beside the identity, separate from primary actions. */
  menu?: ReactNode;
}
/** @aiPurpose Identify the working object and its local actions.
 * @aiUsage Supply identity/status; use panel directly within Panel, and focus headingRef only after explicit navigation. */
export function ObjectHeader({ title, eyebrow, description, status, actions, className, headingRef, headingLevel = 2, variant = 'default', metadata, menu, 'data-ui-component': uiComponent }: ObjectHeaderProps) {
  const Heading = headingLevel === 1 ? 'h1' : headingLevel === 3 ? 'h3' : 'h2';
  return <header data-ui-component={uiComponent} data-variant={variant} className={classes('hui-object-header', className)}><div className="hui-object-heading">
    {menu ? <div className="hui-object-identity"><div className="hui-eyebrow">{eyebrow}</div>{menu}</div> : eyebrow && <div className="hui-eyebrow">{eyebrow}</div>}
    <div className="hui-object-title"><Heading ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</Heading>{status}</div>
    {metadata && <div className="hui-object-metadata">{metadata}</div>}{description && <div className="hui-muted">{description}</div>}
  </div>{actions && <div className="hui-actions">{actions}</div>}</header>;
}
export function CollectionToolbar({ children, className, ...props }: ComponentProps<'div'>) {
  return <div {...props} className={classes('hui-collection-toolbar', className)}>{children}</div>;
}
export interface ListDetailProps {
  list: ReactNode;
  detail: ReactNode;
  listLabel: string;
  detailLabel: string;
  /** Both panes are mounted. Host owns selection, navigation, back action and focus return. */
  activePane: 'list' | 'detail';
  /** Separate framed directory/reader regions; default retains continuous geometry. */
  variant?: 'continuous' | 'panels';
  className?: string;
  /** Optional observation markers supplied by the consumer; no layout or domain semantics. */
  'data-ui-layout'?: string;
  'data-ui-block'?: string;
}
/** @aiPurpose Keep a collection and its reader in one continuous task.
 * @aiUsage Pass persistent pane nodes and controlled activePane; provide directory/back actions and restore their focus in the caller.
 * @aiLayout panels fills a bounded parent; narrow disclosure measures this layout, never the viewport. */
export function ListDetail({ list, detail, listLabel, detailLabel, activePane, variant = 'continuous', className, 'data-ui-layout': uiLayout, 'data-ui-block': uiBlock }: ListDetailProps) {
  const root = useRef<HTMLDivElement>(null);
  const compact = useCompact(root, '--hui-list-detail-breakpoint');
  return <div ref={root} className={classes('hui-list-detail', className)} data-ui-layout={uiLayout} data-ui-block={uiBlock} data-variant={variant} data-compact={compact} data-active-pane={activePane}>
    <section className="hui-list-pane" aria-label={listLabel}>{list}</section>
    <section className="hui-detail-pane" aria-label={detailLabel}>{detail}</section>
  </div>;
}
export function EvidenceLayout({ children, evidence, evidenceLabel, className }:
  { children: ReactNode; evidence: ReactNode; evidenceLabel: string; className?: string }) {
  return <div className={classes('hui-evidence-layout', className)}><div>{children}</div>
    <aside aria-label={evidenceLabel}>{evidence}</aside></div>;
}

export type AsyncPhase = 'idle' | 'pending' | 'success' | 'error' | 'partial' | 'unknown';
/** Presentation only: message/actions come from the effect owner. Unknown has no implied retry. */
export function AsyncResult({ phase, title, children, actions }: {
  phase: AsyncPhase; title: ReactNode; children?: ReactNode; actions?: ReactNode;
}) {
  if (phase === 'idle') return null;
  const tone = phase === 'error' ? 'danger' : phase === 'success' ? 'success' : phase === 'unknown' || phase === 'partial' ? 'warning' : 'info';
  return <Notice tone={tone} title={title} actions={actions} role="status" aria-live="polite" aria-atomic="true" data-phase={phase}>{children}</Notice>;
}

export interface PageHeadingProps extends Omit<ComponentProps<'header'>, 'title'> {
  title: ReactNode; eyebrow?: ReactNode; description?: ReactNode; actions?: ReactNode;
}
/** Task-level heading. ObjectHeader identifies an item within a task. */
export function PageHeading({title, eyebrow, description, actions, className, ...props}: PageHeadingProps) {
  return <header {...props} className={classes('hui-page-heading', className)}><div>
    {eyebrow && <div className="hui-eyebrow">{eyebrow}</div>}<h1>{title}</h1>
    {description && <p>{description}</p>}</div>{actions && <div className="hui-heading-actions">{actions}</div>}</header>;
}
