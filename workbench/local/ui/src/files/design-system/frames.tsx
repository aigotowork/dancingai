/** @aiPurpose Compose stable, controlled workspaces without taking ownership of their domain sessions. */
import { useEffect, useId, useRef, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { Button } from './controls.js';

export interface AppFrameProps {
  brand: ReactNode;
  scope?: ReactNode;
  navigation: ReactNode;
  actions?: ReactNode;
  notice?: ReactNode;
  context?: ReactNode;
  children: ReactNode;
}
export type WorkspacePane = 'list' | 'main' | 'related';
export interface WorkspaceFrameProps {
  list?: ReactNode;
  listLabel?: string;
  main: ReactNode;
  mainLabel?: string;
  related?: ReactNode;
  relatedLabel?: string;
  activePane: WorkspacePane;
  onActivePaneChange: (pane: WorkspacePane) => void;
  relatedOpen?: boolean;
  onRelatedOpenChange?: (open: boolean) => void;
}

/** @aiPurpose Bound the theme to an explicit consumer root.
 * @aiUsage Wrap standalone scenes or portal content; AppFrame already supplies this root. */
export function WorkbenchRoot({ className = '', ...props }: ComponentProps<'div'>) {
  return <div {...props} className={`gw-root ${className}`} />;
}

/** @aiPurpose Arrange application identity, scope, navigation and one working surface.
 * @aiUsage Supply host-owned navigation, scope, optional context and actions; height follows the bounded parent.
 * @aiBehavior The skip link focuses the main region without changing the host's route hash.
 * @aiLayout The shell is compact on narrow screens and never remounts children for a viewport change. */
export function AppFrame({ brand, scope, navigation, actions, notice, context, children }: AppFrameProps) {
  const contentId = useId();
  const contentRef = useRef<HTMLElement>(null);
  return <WorkbenchRoot className="gw-app"><a className="gw-skip" href={`#${contentId}`} onClick={event => { event.preventDefault(); contentRef.current?.focus(); }}>跳到工作区</a>
    <aside className="gw-sidebar"><div className="gw-brand">{brand}</div><nav className="gw-navigation" aria-label="工作台模块">{navigation}</nav>{notice && <div className="gw-app-notice">{notice}</div>}</aside>
    <div className="gw-app-content">
      <header className="gw-app-header"><div className="gw-scope">{scope}</div>{context && <div className="gw-context">{context}</div>}<div className="gw-actions">{actions}</div></header>
      <main className="gw-app-main" ref={contentRef} id={contentId} tabIndex={-1}>{children}</main>
    </div>
  </WorkbenchRoot>;
}

function subscribeNarrow(listener: () => void) {
  const query = window.matchMedia('(max-width: 74.999rem)');
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}
function getNarrow() { return window.matchMedia('(max-width: 74.999rem)').matches; }

/** @aiPurpose Keep list, object and related surfaces mounted while arranging their visibility and focus.
 * @aiUsage Supply controlled activePane and optional relatedOpen; callbacks request presentation changes only.
 * @aiBehavior Hidden regions use native hidden, leave the accessibility tree, and restore remembered focus when reopened. No domain cleanup occurs on collapse. */
export function WorkspaceFrame({ list, listLabel = '对象列表', main, mainLabel = '对象详情', related, relatedLabel = '关联与资料', activePane, onActivePaneChange, relatedOpen = true, onRelatedOpenChange }: WorkspaceFrameProps) {
  const narrow = useSyncExternalStore(subscribeNarrow, getNarrow, () => false);
  const prefix = useId();
  const panes = useRef<Partial<Record<WorkspacePane, HTMLElement | null>>>({});
  const remembered = useRef<Partial<Record<WorkspacePane, HTMLElement>>>({});
  const previous = useRef<{ pane: WorkspacePane; narrow: boolean; relatedOpen: boolean } | null>(null);
  const hasList = list !== undefined && list !== null;
  const hasRelated = related !== undefined && related !== null;
  const effectivePane = activePane === 'list' && !hasList || activePane === 'related' && !hasRelated ? 'main' : activePane;
  const visible = { list: hasList && (!narrow || effectivePane === 'list'), main: !narrow || effectivePane === 'main', related: hasRelated && (narrow ? effectivePane === 'related' : relatedOpen) };

  useEffect(() => {
    const last = previous.current;
    previous.current = { pane: effectivePane, narrow, relatedOpen };
    if (!last) return;
    const hiddenFocus = Object.values(panes.current).some(pane => pane?.hidden && pane.contains(document.activeElement));
    if (last.pane === effectivePane && !hiddenFocus) return;
    const target = narrow ? effectivePane : effectivePane === 'related' && !relatedOpen ? 'main' : effectivePane;
    const pane = panes.current[target];
    if (!pane || pane.hidden) return;
    const rememberedTarget = remembered.current[target];
    if (rememberedTarget?.isConnected && pane.contains(rememberedTarget) && !rememberedTarget.matches(':disabled') && rememberedTarget.getClientRects().length) rememberedTarget.focus();
    else pane.focus();
  }, [effectivePane, narrow, relatedOpen]);

  function showRelated() { onRelatedOpenChange?.(true); onActivePaneChange('related'); }
  function hideRelated() { onRelatedOpenChange?.(false); if (effectivePane === 'related') onActivePaneChange('main'); }
  function paneProps(pane: WorkspacePane, label: string) {
    return {
      id: `${prefix}-${pane}`, 'aria-label': label, tabIndex: -1, hidden: !visible[pane],
      ref: (node: HTMLElement | null) => { panes.current[pane] = node; },
      onFocusCapture: (event: React.FocusEvent<HTMLElement>) => { if (event.target !== event.currentTarget) remembered.current[pane] = event.target as HTMLElement; },
    };
  }
  return <div className="gw-workspace" data-list={hasList || undefined} data-related={hasRelated && relatedOpen || undefined}>
    <div className="gw-pane-toolbar">
      <div className="gw-pane-mobile">
        {hasList && <Button variant="quiet" aria-pressed={effectivePane === 'list'} onClick={() => onActivePaneChange('list')} aria-controls={`${prefix}-list`}>{listLabel}</Button>}
        <Button variant="quiet" aria-pressed={effectivePane === 'main'} onClick={() => onActivePaneChange('main')} aria-controls={`${prefix}-main`}>{mainLabel}</Button>
        {hasRelated && <Button variant="quiet" aria-pressed={effectivePane === 'related'} onClick={showRelated} aria-controls={`${prefix}-related`}>{relatedLabel}</Button>}
      </div>
      {hasRelated && onRelatedOpenChange && <div className="gw-pane-desktop"><Button variant="quiet" aria-expanded={relatedOpen} aria-controls={`${prefix}-related`} onClick={relatedOpen ? hideRelated : showRelated}>{relatedOpen ? `收起${relatedLabel}` : `展开${relatedLabel}`}</Button></div>}
    </div>
    <div className="gw-workspace-panes">
      {hasList && <section {...paneProps('list', listLabel)} className="gw-pane gw-pane-list">{list}</section>}
      <section {...paneProps('main', mainLabel)} className="gw-pane gw-pane-main">{main}</section>
      {hasRelated && <aside {...paneProps('related', relatedLabel)} className="gw-pane gw-pane-related">{related}</aside>}
    </div>
  </div>;
}
