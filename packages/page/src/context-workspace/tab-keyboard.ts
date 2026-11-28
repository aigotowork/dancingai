import type {KeyboardEvent} from 'react';

/** Activate and focus the next available tab within the current tab list. */
export function navigateInspectionTabs(event: KeyboardEvent<HTMLButtonElement>) {
  const {key, currentTarget} = event;
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
  const tabs = Array.from(currentTarget.closest('[role="tablist"]')?.querySelectorAll<HTMLButtonElement>('button[role="tab"]:not(:disabled)') ?? []);
  const index = tabs.indexOf(currentTarget);
  if (index < 0) return;
  event.preventDefault();
  const next = key === 'Home' ? tabs[0] : key === 'End' ? tabs.at(-1) : tabs[(index + (key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
  next?.focus();
  next?.click();
}
