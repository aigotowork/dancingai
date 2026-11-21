/** @aiPurpose Present owner-supplied object, relation, material and state information without a shared business DTO. */
import { useId, type ComponentProps, type ReactNode } from 'react';
import { Button } from './controls.js';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
export interface ObjectHeaderProps { eyebrow?: ReactNode; title: ReactNode; status?: ReactNode; description?: ReactNode; metadata?: ReactNode; actions?: ReactNode; back?: { label: string; onClick: () => void } }

/** @aiPurpose Give an object one readable identity and nearby original actions.
 * @aiUsage Domain supplies title, status text and metadata; back is an explicit host navigation callback. */
export function ObjectHeader({ eyebrow, title, status, description, metadata, actions, back }: ObjectHeaderProps) {
  return <header className="gw-object-header">{back && <div className="gw-object-back"><Button variant="quiet" onClick={back.onClick}>← {back.label}</Button></div>}
    <div className="gw-object-identity">{eyebrow && <div className="gw-eyebrow">{eyebrow}</div>}
      <div className="gw-object-heading"><h1 className="gw-object-title">{title}</h1>{status}</div>
      {description && <div className="gw-description">{description}</div>}
      {metadata && <div className="gw-metadata">{metadata}</div>}
    </div>
    {actions && <div className="gw-actions">{actions}</div>}
  </header>;
}

/** @aiPurpose Display a domain's explicit status text without defining business state.
 * @aiUsage Always supply a readable label; tone is visual emphasis only. */
export function StatusBadge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className="gw-badge" data-tone={tone}>{children}</span>;
}

/** @aiPurpose Place a bounded loading, partial, error or outcome explanation next to usable content.
 * @aiUsage Caller owns recovery actions; choose announcement explicitly for asynchronous updates.
 * @aiBehavior Tone never implies retry safety or maps one domain's success to another. */
export function Notice({ tone = 'info', title, children, actions, announcement = 'off' }: { tone?: Tone; title: ReactNode; children?: ReactNode; actions?: ReactNode; announcement?: 'off' | 'polite' | 'assertive' }) {
  return <div className="gw-notice" data-tone={tone} role={announcement === 'assertive' ? 'alert' : announcement === 'polite' ? 'status' : undefined}>
    <strong className="gw-notice-title">{title}</strong>{children && <div className="gw-notice-content">{children}</div>}{actions && <div className="gw-actions">{actions}</div>}
  </div>;
}

/** @aiPurpose Separate related reading sections with typography and rules instead of nested cards.
 * @aiUsage Supply a meaningful heading, optional actions and domain-owned content. */
export function Section({ title, actions, children }: { title: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const id = useId();
  return <section className="gw-section" aria-labelledby={id}><div className="gw-section-heading"><h2 id={id}>{title}</h2>{actions && <div className="gw-actions">{actions}</div>}</div>{children}</section>;
}

/** @aiPurpose Give a filterable collection its own header and bounded reading region.
 * @aiUsage Compose ObjectRow children, a controlled filter slot and owner-supplied query notices. */
export function ObjectList({ label, count, filter, notice, children, empty }: { label: string; count?: ReactNode; filter?: ReactNode; notice?: ReactNode; children?: ReactNode; empty?: ReactNode }) {
  return <div className="gw-object-list"><div className="gw-list-heading"><h2>{label}</h2>{count !== undefined && <span className="gw-list-count">{count}</span>}</div>
    {filter && <div className="gw-list-filter">{filter}</div>}{notice}<ul className="gw-list" aria-label={label}>{children}</ul>{empty}
  </div>;
}

export interface ObjectRowProps { title: ReactNode; description?: ReactNode; metadata?: ReactNode; leading?: ReactNode; trailing?: ReactNode; selected?: boolean; disabled?: boolean; onClick: () => void }

/** @aiPurpose Select one original object with a native full-row button.
 * @aiUsage Use inside ObjectList; slots contain noninteractive text/badges, selection and callbacks remain controlled. */
export function ObjectRow({ title, description, metadata, leading, trailing, selected = false, disabled, onClick }: ObjectRowProps) {
  return <li className="gw-list-item"><button type="button" className="gw-object-row" aria-current={selected ? 'true' : undefined} disabled={disabled} onClick={onClick}>
    {leading && <span className="gw-row-leading">{leading}</span>}<span className="gw-row-content"><span className="gw-row-title">{title}</span>{description && <span className="gw-row-description">{description}</span>}{metadata && <span className="gw-row-meta">{metadata}</span>}</span>{trailing && <span className="gw-row-trailing">{trailing}</span>}
  </button></li>;
}

export interface RelationItem { key: string; label: string; description?: ReactNode; status?: ReactNode; onOpen?: () => void; unavailableReason?: string }

/** @aiPurpose Read existing relations and open an exact owner-supplied target.
 * @aiUsage Keys are display keys only; callbacks retain original locators and query coverage is a separate notice. */
export function RelationList({ items, empty = '当前读取范围内没有关联' }: { items: readonly RelationItem[]; empty?: ReactNode }) {
  if (!items.length) return <p className="gw-empty">{empty}</p>;
  return <ul className="gw-relations">{items.map(item => <li key={item.key} className="gw-relation">
    <div className="gw-relation-heading">{item.onOpen && !item.unavailableReason ? <Button variant="quiet" onClick={item.onOpen}>{item.label} <span aria-hidden="true">↗</span></Button> : <strong>{item.label}</strong>}{item.status}</div>
    {item.description && <div className="gw-row-description">{item.description}</div>}{item.unavailableReason && <p className="gw-unavailable">{item.unavailableReason}</p>}
  </li>)}</ul>;
}

export interface MaterialItem { key: string; name: string; kind: string; detail?: ReactNode; state: 'available' | 'missing' | 'unavailable' | 'pending'; reason?: string; onOpen?: () => void }

/** @aiPurpose Display attachment availability without fetching bytes or replacing original references.
 * @aiUsage Supply a finite display projection; onOpen explicitly requests the original resource reader. */
export function MaterialList({ items }: { items: readonly MaterialItem[] }) {
  if (!items.length) return <p className="gw-empty">当前读取范围内没有资料</p>;
  return <ul className="gw-materials">{items.map(item => <li key={item.key} className="gw-material">
    <span className="gw-material-kind">{item.kind}</span><div className="gw-material-body"><strong>{item.name}</strong>{item.detail && <div className="gw-row-meta">{item.detail}</div>}
      {item.state !== 'available' && <div className="gw-unavailable">{item.reason ?? ({ missing: '原文件缺失', unavailable: '当前不可读取', pending: '正在读取' } as const)[item.state]}</div>}
    </div>{item.onOpen && <Button variant="quiet" disabled={item.state !== 'available'} pending={item.state === 'pending'} aria-label={`打开${item.name}`} onClick={item.onOpen}>打开</Button>}
  </li>)}</ul>;
}

/** @aiPurpose Make long paths readable without truncating their original value.
 * @aiUsage Pass plain owner-supplied text; this adds wrapping, no filesystem authority. */
export function PathText({ children, ...props }: ComponentProps<'code'>) { return <code {...props} className={`gw-path ${props.className ?? ''}`}>{children}</code>; }

/** @aiPurpose Keep prose at a readable measure and preserve long user text.
 * @aiUsage Render safe React children; this does not parse or sanitize HTML/Markdown. */
export function Reading({ children }: { children: ReactNode }) { return <div className="gw-reading">{children}</div>; }
