/** @aiPurpose Small controlled selection patterns; callers own data, ranges and effects. */
import {useId, useRef, type ComponentProps, type CSSProperties, type ReactNode} from 'react';
import {Button, IconButton, classes} from './controls.js';

export interface Choice<T extends string> {value: T; label: ReactNode; count?: number; disabled?: boolean;}
export interface ChoiceGroupProps<T extends string> {
  label: string; value: T; onValueChange(value: T): void; choices: readonly Choice<T>[];
  disabled?: boolean; className?: string;
  /** filters presents collection choices with counts; selection retains the radio keyboard contract. */
  variant?: 'default' | 'filters';
}
/** One selected side, with native radio semantics and Arrow/Home/End selection. No panel lifetime policy. */
export function ChoiceGroup<T extends string>({label, value, onValueChange, choices, disabled, className, variant = 'default'}: ChoiceGroupProps<T>) {
  const root = useRef<HTMLDivElement>(null);
  return <div ref={root} role="radiogroup" data-variant={variant} aria-label={label} aria-disabled={disabled || undefined} className={classes('hui-choice-group', className)}
    onKeyDown={event => {
      if (disabled || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
      const items = choices.filter(choice => !choice.disabled);
      if (!items.length) return;
      const current = items.findIndex(choice => choice.value === value);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
      event.preventDefault(); onValueChange(items[next]!.value);
      root.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')[next]?.focus();
    }}>
    {choices.map(choice => <button key={choice.value} type="button" role="radio" aria-checked={value === choice.value} disabled={disabled || choice.disabled}
      tabIndex={value === choice.value || !choices.some(item => item.value === value && !item.disabled) && choices.find(item => !item.disabled) === choice ? 0 : -1}
      className={value === choice.value ? 'active' : undefined} onClick={() => onValueChange(choice.value)}>{choice.label}{choice.count !== undefined && <span className="hui-choice-count">{choice.count}</span>}</button>)}
  </div>;
}
export interface NumberStepperProps {
  label: string; value: number; onValueChange(value: number): void;
  min: number; max: number; step?: number; disabled?: boolean;
  /** Disable only direct entry when a domain-specific unlimited mode is selected. */
  inputDisabled?: boolean; displayValue?: string; decreaseLabel?: string; increaseLabel?: string; className?: string; children?: ReactNode;
}
export function NumberStepper({label, value, onValueChange, min, max, step = 1, disabled, inputDisabled, displayValue, decreaseLabel = '减少', increaseLabel = '增加', className, children}: NumberStepperProps) {
  const id = useId();
  const commit = (next: number) => {if (Number.isFinite(next) && next >= min && next <= max) onValueChange(next);};
  return <div className={classes('hui-number-stepper', className)} role="group" aria-label={`${label}控制`}>
    <IconButton label={decreaseLabel} disabled={disabled || value <= min} onClick={() => commit(Math.max(min, value - step))}>−</IconButton>
    <input id={id} type="number" inputMode="numeric" aria-label={label} value={displayValue ?? value} min={min} max={max} step={step} disabled={disabled || inputDisabled}
      onChange={event => {const next = event.currentTarget.valueAsNumber;if (Math.abs((next - min) / step - Math.round((next - min) / step)) < Number.EPSILON * 8) commit(next);}}/>
    <IconButton label={increaseLabel} disabled={disabled || value >= max} onClick={() => commit(Math.min(max, value + step))}>+</IconButton>{children}
  </div>;
}
export interface TreeRowProps extends Omit<ComponentProps<'button'>, 'children'> {
  label: ReactNode; level?: number; selected?: boolean; icon?: ReactNode; trailing?: ReactNode;
}
/** Hierarchical selection row, deliberately a button rather than an incomplete ARIA tree. */
export function TreeRow({label, level = 0, selected = false, icon, trailing, className, style, ...props}: TreeRowProps) {
  const depth = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
  return <Button {...props} variant="quiet" aria-pressed={selected} className={classes('hui-tree-row', className)} style={{...style, '--hui-tree-level': depth} as CSSProperties}>
    {icon && <span aria-hidden="true" className="hui-tree-icon">{icon}</span>}<span className="hui-tree-label">{label}</span>{trailing && <span className="hui-tree-trailing">{trailing}</span>}
  </Button>;
}
