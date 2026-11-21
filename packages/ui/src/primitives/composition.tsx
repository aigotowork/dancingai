/** @aiPurpose Compound presentation slots for compatibility consumers and custom compositions. */
import type {ComponentProps} from 'react';
import {classes, type Tone} from './controls.js';
export function NoticeSurface({tone='info',className,...props}:ComponentProps<'div'>&{tone?:Tone}) {return <div {...props} data-tone={tone} className={classes('hui-notice',className)}/>;}
export function NoticeTitle({className,...props}:ComponentProps<'div'>) {return <div {...props} className={classes('hui-notice-title',className)}/>;}
export function NoticeDescription(props:ComponentProps<'div'>) {return <div {...props}/>;}
export function EmptySurface({className,...props}:ComponentProps<'div'>) {return <div {...props} className={classes('hui-empty',className)}/>;}
export function EmptyTitle({className,...props}:ComponentProps<'div'>) {return <div {...props} className={classes('hui-empty-title',className)}/>;}
export function FieldGroup({className,...props}:ComponentProps<'div'>) {return <div {...props} className={classes('hui-field-group',className)}/>;}
export function FieldFrame({orientation='vertical',className,...props}:ComponentProps<'div'>&{orientation?:'vertical'|'horizontal'|'responsive'}) {return <div role="group" {...props} data-orientation={orientation} className={classes('hui-field',className)}/>;}
export function FieldLabel({className,...props}:ComponentProps<'label'>) {return <label {...props} className={classes('hui-label',className)}/>;}
export function FieldDescription({className,...props}:ComponentProps<'p'>) {return <p {...props} className={classes('hui-hint',className)}/>;}
export function FieldMessage({className,...props}:ComponentProps<'div'>) {return <div {...props} className={classes('hui-field-error',className)}/>;}
export function Separator({orientation='horizontal',decorative=true,className,...props}:ComponentProps<'div'>&{orientation?:'horizontal'|'vertical';decorative?:boolean}) {return <div {...props} role={decorative?'none':'separator'} aria-orientation={decorative?undefined:orientation} data-orientation={orientation} className={classes('hui-separator',className)}/>;}
export function Spinner({className,...props}:ComponentProps<'svg'>) {return <svg role="status" aria-label="处理中" viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props} className={classes('hui-spinner',className)}><circle cx="12" cy="12" r="9" opacity=".25"/><path d="M12 3a9 9 0 0 1 9 9"/></svg>;}
