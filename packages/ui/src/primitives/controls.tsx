/** @aiPurpose Provide shared semantic controls and scoped theme, density and product appearance boundaries. */
import { useId, type ComponentProps, type ReactNode } from 'react';
import { Tooltip } from './tooltip.js';

export function classes(...values: (string | undefined)[]) { return values.filter(Boolean).join(' '); }

export type Theme = 'light' | 'dark' | 'system';
export type Density = 'standard' | 'compact';
export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/** Presentation boundary only. Changing theme/density never keys or remounts children. */
export function Surface({ theme = 'light', density = 'standard', palette = 'default', variant = 'default', className, ...props }:
  ComponentProps<'div'> & { theme?: Theme; density?: Density; palette?: 'default' | 'sage'; variant?: 'default' | 'workbench' | 'studio' }) {
  return <div {...props} className={classes('hui-root', className)} data-hui-theme={theme} data-hui-density={density} data-hui-palette={palette} data-hui-variant={variant} />;
}

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  /** Prevents activation but retains keyboard focus; the caller owns completion and the visible label. */
  pending?: boolean;
}
export function Button({ variant = 'secondary', pending = false, className, type = 'button', onClick, disabled, ...props }: ButtonProps) {
  const unavailable = pending || disabled || props['aria-disabled'] === true || props['aria-disabled'] === 'true';
  return <button {...props} type={type} disabled={disabled} aria-disabled={unavailable || undefined}
    aria-busy={pending || undefined} data-variant={variant} className={classes('hui-button', className)}
    onClick={event => { if (unavailable) { event.preventDefault(); event.stopPropagation(); } else { onClick?.(event); } }} />;
}

export function IconButton({ label, title, children, className, ...props }: Omit<ButtonProps, 'aria-label'> & { label: string }) {
  const button = <Button {...props} aria-label={label} title="" className={classes('hui-icon-button', className)}>
    <span aria-hidden="true">{children}</span>
  </Button>;
  return title === '' ? button : <Tooltip content={title ?? label}>{button}</Tooltip>;
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input {...props} className={classes('hui-input', className)} />;
}
export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea {...props} className={classes('hui-input', 'hui-textarea', className)} />;
}
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select {...props} className={classes('hui-input', 'hui-select', className)} />;
}

export interface FieldControlProps { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true; }
export interface FieldProps {
  id?: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  /** Spread these props onto the actual control; values and validation remain caller-owned. */
  children: (props: FieldControlProps) => ReactNode;
}
export function Field({ id, label, hint, error, className, children }: FieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hasError = error !== undefined && error !== null;
  const hasHint = hint !== undefined && hint !== null;
  const describedBy = [hasHint ? `${controlId}-hint` : '', hasError ? `${controlId}-error` : ''].filter(Boolean).join(' ') || undefined;
  return <div className={classes('hui-field', className)}>
    <label className="hui-label" htmlFor={controlId}>{label}</label>
    {children({ id: controlId, 'aria-describedby': describedBy, 'aria-invalid': hasError || undefined })}
    {hasHint && <div className="hui-hint" id={`${controlId}-hint`}>{hint}</div>}
    {hasError && <div className="hui-field-error" id={`${controlId}-error`}>{error}</div>}
  </div>;
}

export function Badge({ tone = 'neutral', className, ...props }: ComponentProps<'span'> & { tone?: Tone }) {
  return <span {...props} className={classes('hui-badge', className)} data-tone={tone} />;
}
export function Notice({ tone = 'info', title, children, actions, className, ...props }:
  Omit<ComponentProps<'div'>, 'title'> & { tone?: Tone; title: ReactNode; actions?: ReactNode }) {
  return <div {...props} className={classes('hui-notice', className)} data-tone={tone}>
    <div className="hui-notice-title">{title}</div>
    {children !== undefined && <div>{children}</div>}
    {actions !== undefined && <div className="hui-actions">{actions}</div>}
  </div>;
}
export function Empty({ title, children, actions, icon, className, ...props }: Omit<ComponentProps<'div'>, 'title'> & { title: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return <div {...props} className={classes('hui-empty', className)}>{icon && <span className="hui-empty-icon" aria-hidden="true">{icon}</span>}<div className="hui-empty-title">{title}</div>
    {children !== undefined && <div className="hui-muted">{children}</div>}{actions && <div className="hui-actions">{actions}</div>}
  </div>;
}
export function Skeleton({ label = '正在载入', className, ...props }: ComponentProps<'div'> & { label?: string }) {
  return <div {...props} role="status" aria-label={label} className={classes('hui-skeleton', className)} />;
}
export function Disclosure({ summary, children, className, variant = 'default', ...props }: ComponentProps<'details'> & { summary: ReactNode; variant?: 'default' | 'plain' }) {
  return <details {...props} data-variant={variant} className={classes('hui-disclosure', className)}><summary>{summary}</summary><div>{children}</div></details>;
}

/** Native icon link; preserves download/navigation semantics and shares short hint behavior. */
export function IconLink({label, title, children, className, ...props}: Omit<ComponentProps<'a'>, 'aria-label'> & {label: string}) {
  const link = <a {...props} aria-label={label} title="" className={classes('hui-button', 'hui-icon-button', className)}><span aria-hidden="true">{children}</span></a>;
  return title === '' ? link : <Tooltip content={title ?? label}>{link}</Tooltip>;
}
