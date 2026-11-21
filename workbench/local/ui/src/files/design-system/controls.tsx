/** @aiPurpose Adapt public Feedback controls and native fields to the scoped governance theme. */
import { useId, type ComponentProps, type ReactNode } from 'react';
import { Button as FeedbackButton, Textarea as FeedbackTextarea } from '@dancingai/inspection-page/feedback-ui/design-system';

export type ButtonProps = Omit<ComponentProps<typeof FeedbackButton>, 'variant' | 'size' | 'asChild'> & {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  pending?: boolean;
  pendingLabel?: string;
};

/** @aiPurpose Present an action with distinct unavailable and pending states.
 * @aiUsage Supply native button props; pending disables repeat activation and retains the supplied label.
 * @aiBehavior No request, retry or success is inferred from activation. */
export function Button({ variant = 'secondary', pending = false, pendingLabel, disabled, children, className = '', ...props }: ButtonProps) {
  return <FeedbackButton {...props} variant="ghost" className={`gw-button ${className}`} data-tone={variant} data-pending={pending || undefined} disabled={disabled || pending} aria-busy={pending || undefined}>
    {pending && <span className="gw-spinner" aria-hidden="true" />}{pending && pendingLabel ? pendingLabel : children}
  </FeedbackButton>;
}

export type TextFieldProps = ComponentProps<'input'> & { label: string; hint?: ReactNode; error?: string };
export type TextAreaProps = ComponentProps<'textarea'> & { label: string; hint?: ReactNode; error?: string };
export type SelectFieldProps = ComponentProps<'select'> & { label: string; hint?: ReactNode; error?: string };

function FieldShell({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return <div className="gw-field"><label className="gw-field-label" htmlFor={id}>{label}</label>{children}
    {hint && <div id={`${id}-hint`} className="gw-field-hint">{hint}</div>}
    {error && <div id={`${id}-error`} className="gw-field-error" role="alert">{error}</div>}
  </div>;
}
function describedBy(id: string, hint: ReactNode, error: string | undefined, supplied: string | undefined) {
  return [supplied, hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
}

/** @aiPurpose Associate a native text input with its visible label, help and error.
 * @aiUsage The caller owns value and validation; native input modes and events pass through. */
export function TextField({ label, hint, error, id: suppliedId, className = '', ...props }: TextFieldProps) {
  const generatedId = useId(); const id = suppliedId ?? generatedId;
  return <FieldShell {...{ id, label, hint, error }}><input {...props} id={id} className={`gw-input ${className}`} aria-invalid={error ? true : props['aria-invalid']} aria-describedby={describedBy(id, hint, error, props['aria-describedby'])} /></FieldShell>;
}

/** @aiPurpose Style the canonical Feedback textarea with a visible accessible field.
 * @aiUsage Parent owns draft identity, pending policy and persistence; all native textarea props pass through. */
export function TextArea({ label, hint, error, id: suppliedId, className = '', ...props }: TextAreaProps) {
  const generatedId = useId(); const id = suppliedId ?? generatedId;
  return <FieldShell {...{ id, label, hint, error }}><FeedbackTextarea {...props} id={id} className={`gw-input gw-textarea ${className}`} aria-invalid={error ? true : props['aria-invalid']} aria-describedby={describedBy(id, hint, error, props['aria-describedby'])} /></FieldShell>;
}

/** @aiPurpose Use the platform's native keyboard and touch selection behavior.
 * @aiUsage Supply option children and a controlled value for a small fixed choice. */
export function SelectField({ label, hint, error, id: suppliedId, className = '', ...props }: SelectFieldProps) {
  const generatedId = useId(); const id = suppliedId ?? generatedId;
  return <FieldShell {...{ id, label, hint, error }}><select {...props} id={id} className={`gw-input ${className}`} aria-invalid={error ? true : props['aria-invalid']} aria-describedby={describedBy(id, hint, error, props['aria-describedby'])} /></FieldShell>;
}

/** @aiPurpose Provide a theme-scoped native link.
 * @aiUsage Host supplies the original destination; this component does not resolve locators. */
export function Link({ className = '', ...props }: ComponentProps<'a'>) {
  return <a {...props} className={`gw-link ${className}`} />;
}

/** @aiPurpose Reveal supplementary information with native details keyboard behavior.
 * @aiUsage Place metadata in children; collapsing keeps children mounted and owns no business lifetime. */
export function Disclosure({ label, children, ...props }: Omit<ComponentProps<'details'>, 'children'> & { label: ReactNode; children: ReactNode }) {
  return <details {...props} className={`gw-disclosure ${props.className ?? ''}`}><summary>{label}</summary><div className="gw-disclosure-content">{children}</div></details>;
}
