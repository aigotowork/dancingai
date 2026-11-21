/** @aiPurpose Contain tool readers, persistent actions and long value summaries within narrow workspaces. */
import type {ComponentProps, ReactNode} from 'react';
import {classes} from '../primitives/controls.js';

export interface ToolPanelLayoutProps extends ComponentProps<'section'> {
  /** The caller supplies the named heading and its controls; the layout preserves its allocation. */
  heading: ReactNode;
  actions?: ReactNode;
  /** Nested readers own scrolling when a panel contains tabs or an editor. */
  scroll?: 'body' | 'nested';
  contentClassName?: string;
}

/** @aiPurpose Keep a tool's heading/actions reachable while its content shrinks and scrolls. @aiUsage Use inside Surface; supply semantic heading, content and optional actions without changing their identity. @aiLayout Body scrolling is default; nested delegates scrolling to contained readers. */
export function ToolPanelLayout({heading, actions, scroll = 'body', contentClassName, className, children, ...props}: ToolPanelLayoutProps) {
  return <section {...props} className={classes('hui-tool-panel', className)}>
    {heading}
    <div className={classes('hui-tool-content', contentClassName)} data-scroll={scroll}>{children}</div>
    {actions !== undefined && <footer className="hui-tool-actions">{actions}</footer>}
  </section>;
}

export interface ValueSummaryItem {
  name: string;
  summary: string;
  actionLabel: string;
  kind?: 'string' | 'number' | 'boolean' | 'other';
}
export interface ValueSummaryListProps {
  items: readonly ValueSummaryItem[];
  onSelect(item: ValueSummaryItem, trigger: HTMLButtonElement): void;
  variant?: 'columns' | 'compact';
}

/** @aiPurpose Bound long property names and single-line summaries without discarding their full value. @aiUsage Callers format values and open their own detail surface on selection; summaries retain accessible names and keyboard activation. */
export function ValueSummaryList({items, onSelect, variant = 'columns'}: ValueSummaryListProps) {
  return <div className="hui-value-list" data-variant={variant}>{items.map(item => <div key={item.name}>
    <code>{item.name}</code>
    <button type="button" className="hui-value-summary" data-type={item.kind} aria-label={item.actionLabel} onClick={event => onSelect(item, event.currentTarget)}>{item.summary}</button>
  </div>)}</div>;
}
