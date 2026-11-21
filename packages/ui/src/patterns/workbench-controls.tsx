/** @aiPurpose Compact task presentation; callbacks express intent, never persistence. */
import { useId, type ComponentProps, type ReactNode } from 'react';
import { Button, Input, Textarea, classes, type Tone } from '../primitives/controls.js';

export interface PanelProps extends Omit<ComponentProps<'section'>, 'title'> { title: ReactNode; meta?: ReactNode; actions?: ReactNode; fit?: 'content' | 'container'; showHeading?: boolean; }
/** @aiPurpose Frame a named region without imposing padding on collections or tables.
 * @aiUsage Use PanelBody explicitly for padded content; fit=container fills a bounded region. */
export function Panel({ title, meta, actions, children, className, fit = 'content', showHeading = true, ...props }: PanelProps) {
  const id = useId();
  return <section {...props} data-fit={fit} aria-labelledby={props['aria-label'] ? undefined : id} className={classes('hui-panel', className)}>
    {showHeading && <header className="hui-panel-heading"><h2 id={id}>{title}{meta !== undefined && <span>{meta}</span>}</h2>{actions && <div className="hui-actions">{actions}</div>}</header>}{children}</section>;
}
export interface PanelBodyProps extends ComponentProps<'div'> { scroll?: boolean; }
/** @aiPurpose Give prose/facts explicit padding and optional owned scrolling.
 * @aiUsage Place inside Panel; omit for edge-to-edge rows or tables. */
export function PanelBody({ children, scroll = false, className, ...props }: PanelBodyProps) {
  return <div {...props} className={classes('hui-panel-body', className)} data-scroll={scroll}>{children}</div>;
}
export interface PanelGridProps extends ComponentProps<'div'> {}
/** @aiPurpose Arrange independent fact/capability panels at a useful reading width.
 * @aiUsage Supply Panels; the enclosing page owns overall scrolling. */
export function PanelGrid({ children, className, ...props }: PanelGridProps) {
  return <div {...props} className={classes('hui-panel-grid', className)}>{children}</div>;
}
type CollectionRowContent = {
  title: ReactNode; description?: ReactNode; leading?: ReactNode; meta?: ReactNode; trailing?: ReactNode; selected?: boolean; className?: string;
};
export type CollectionRowProps = CollectionRowContent & (
  | (Omit<ComponentProps<'a'>, 'title' | 'children'> & { href: string })
  | (Omit<ComponentProps<'button'>, 'title' | 'children'> & { href?: never })
);
/** @aiPurpose Present a compact directory/history/resource item with native link or button behavior.
 * @aiUsage Supply href for navigation, otherwise onClick for selection; slots contain non-interactive content.
 * @aiBehavior Caller owns selection; links expose aria-current and buttons aria-pressed. */
export function CollectionRow({ title, description, leading, meta, trailing, selected = false, className, ...props }: CollectionRowProps) {
  const content = <>{leading && <span className="hui-collection-row-leading" aria-hidden="true">{leading}</span>}<span className="hui-collection-row-content"><strong>{title}</strong>{description && <span className="hui-collection-row-description">{description}</span>}{meta && <small>{meta}</small>}</span>{trailing && <span className="hui-collection-row-trailing">{trailing}</span>}</>;
  const name = classes('hui-collection-row', className);
  return typeof props.href === 'string' ? <a {...props as ComponentProps<'a'>} aria-current={selected ? 'true' : (props as ComponentProps<'a'>)['aria-current']} data-selected={selected} className={name}>{content}</a>
    : <button {...props as ComponentProps<'button'>} type={(props as ComponentProps<'button'>).type ?? 'button'} aria-pressed={selected} data-selected={selected} className={name}>{content}</button>;
}
export interface NavigationItemProps extends ComponentProps<'a'> { selected?: boolean; icon?: ReactNode; children: ReactNode; }
export interface NavigationGroupProps { label: string; children: ReactNode; }
/** Named task groups within an existing navigation landmark; links keep native semantics. */
export function NavigationGroup({ label, children }: NavigationGroupProps) {
  const id = useId();
  return <div className="hui-navigation-group" role="group" aria-labelledby={id}><div className="hui-navigation-group-label" id={id}>{label}</div>{children}</div>;
}
export function NavigationItem({ selected, icon, children, className, ...props }: NavigationItemProps) {
  return <a {...props} aria-current={selected ? 'page' : props['aria-current']} className={classes('hui-navigation-item', className)}>
    {icon && <span aria-hidden="true" className="hui-control-icon">{icon}</span>}<span>{children}</span></a>;
}
export interface QueueItemProps extends Omit<ComponentProps<'button'>, 'title'> { selected: boolean; title: ReactNode; meta?: ReactNode; status?: ReactNode; description?: ReactNode; footer?: ReactNode; responsive?: boolean; }
/** Native Tab/Enter/Space; selection is aria-pressed, no incomplete listbox keyboard contract.
 * Slots contain non-interactive facts. responsive shows compact titles below the Surface queue breakpoint; parent owns scrolling. */
export function QueueItem({ selected, title, meta, status, description, footer, responsive = false, children, className, type = 'button', ...props }: QueueItemProps) {
  return <button {...props} type={type} aria-pressed={selected} data-responsive={responsive} className={classes('hui-queue-item', className)}>
    <span className="hui-queue-item-meta">{meta}{status}</span><strong>{title}</strong>{description && <span className="hui-queue-item-description">{description}</span>}{footer && <span className="hui-queue-item-footer">{footer}</span>}{children}</button>;
}
export interface StatusIndicatorProps extends Omit<ComponentProps<'span'>, 'children'> { tone?: Tone; label: string; icon?: ReactNode; }
export function StatusIndicator({ tone = 'neutral', label, icon, className, ...props }: StatusIndicatorProps) {
  return <span {...props} data-tone={tone} className={classes('hui-status-indicator', className)}><span aria-hidden="true" className="hui-status-mark">{icon}</span>{label}</span>;
}
type RelationContent = { title: ReactNode; description?: ReactNode; icon?: ReactNode; trailing?: ReactNode; className?: string; };
export type RelationLinkProps = RelationContent & (
  | (Omit<ComponentProps<'a'>, 'title' | 'children'> & { href: string; })
  | (Omit<ComponentProps<'button'>, 'title' | 'children'> & { href?: never; })
);
export function RelationLink({ title, description, icon, trailing = '›', className, ...props }: RelationLinkProps) {
  const content = <>{icon && <span aria-hidden="true" className="hui-relation-icon">{icon}</span>}<span className="hui-relation-content"><strong>{title}</strong>{description && <small>{description}</small>}</span><span aria-hidden="true">{trailing}</span></>;
  const name = classes('hui-relation-link', className);
  return typeof props.href === 'string' ? <a {...props as ComponentProps<'a'>} className={name}>{content}</a>
    : <button {...props as ComponentProps<'button'>} type={(props as ComponentProps<'button'>).type ?? 'button'} className={name}>{content}</button>;
}
export interface SearchFieldProps extends Omit<ComponentProps<'input'>, 'onChange' | 'type'> { label: string; onValueChange: (value: string) => void; icon?: ReactNode; trailing?: ReactNode; }
export function SearchField({ label, onValueChange, icon, trailing, className, ...props }: SearchFieldProps) {
  return <label className={classes('hui-search-field', className)}>{icon && <span aria-hidden="true" className="hui-control-icon">{icon}</span>}<Input {...props} type="search" aria-label={label} onChange={event => onValueChange(event.target.value)} />{trailing && <span aria-hidden="true" className="hui-search-trailing">{trailing}</span>}</label>;
}
export interface FactProps extends ComponentProps<'div'> { label: ReactNode; children: ReactNode; }
/** Place inside dl. Long native identities wrap. */
export function Fact({ label, children, className, ...props }: FactProps) { return <div {...props} className={classes('hui-fact', className)}><dt>{label}</dt><dd>{children}</dd></div>; }
export interface ReplyComposerProps {
  label: string; value: string; onValueChange: (value: string) => void;
  /** Accepted submit intent; caller owns authorization, request identity, result and clearing. */
  onSubmit: () => void; submitLabel: string; pending?: boolean; disabled?: boolean;
  readOnly?: boolean; hint?: ReactNode; actions?: ReactNode; placeholder?: string; className?: string;
}
export function ReplyComposer({ label, value, onValueChange, onSubmit, submitLabel, pending = false, disabled = false, readOnly = false, hint, actions, placeholder, className }: ReplyComposerProps) {
  const id = useId();
  const unavailable = disabled || readOnly || pending || !value.trim();
  return <form className={classes('hui-reply-composer', className)} aria-label={label} onSubmit={event => { event.preventDefault(); if (!unavailable) onSubmit(); }}>
    <label className="hui-composer-label" htmlFor={id}>{label}</label><Textarea id={id} value={value} readOnly={readOnly || pending} disabled={disabled} placeholder={placeholder}
      aria-describedby={hint ? `${id}-hint` : undefined} onChange={event => onValueChange(event.target.value)} />
    <div className="hui-composer-footer"><div className="hui-composer-context">{hint && <span id={`${id}-hint`}>{hint}</span>}{actions}</div>
      <Button type="submit" variant="primary" pending={pending} disabled={disabled || readOnly || !value.trim()}>{submitLabel}</Button></div></form>;
}
