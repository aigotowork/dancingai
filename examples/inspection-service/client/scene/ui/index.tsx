import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Primary advances the main task. Quiet is for local secondary actions. */
  tone?: 'primary' | 'secondary' | 'quiet';
  /** A pending action is disabled to prevent duplicate submissions. */
  busy?: boolean;
}

/** Product action primitive. Use native disabled for unavailable actions; busy also conveys pending state. */
export function Button({ tone = 'secondary', busy = false, disabled, children, className = '', type = 'button', ...props }: ButtonProps) {
  return <button {...props} type={type} className={`button button--${tone} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined}>{busy && <LoaderCircle className="spinner" size={16} aria-hidden="true" />}{children}</button>;
}

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> { label: string; hint?: string; error?: string }
/** A named product field with associated hint and validation feedback. */
export function Field({ label, hint, error, id, ...props }: FieldProps) {
  return <div className="field"><label htmlFor={id}>{label}</label><input {...props} id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} />{error ? <p className="field__error" id={`${id}-error`}>{error}</p> : hint && <p className="field__hint" id={`${id}-hint`}>{hint}</p>}</div>;
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'success' }) { return <span className={`badge badge--${tone}`}>{children}</span>; }
export function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) { return <section className="panel"><header className="panel__header"><h2>{title}</h2>{action}</header>{children}</section>; }
