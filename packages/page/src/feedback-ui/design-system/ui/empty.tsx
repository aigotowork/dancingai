/** Preserve compound public API while sharing the canonical empty presentation. */
import type {ComponentProps} from 'react';
import {EmptySurface,EmptyTitle as SharedTitle} from '@dancingai/ui';
export function Empty(props:ComponentProps<'div'>) {return <EmptySurface {...props} data-slot="empty"/>;}
export function EmptyHeader(props:ComponentProps<'div'>) {return <div {...props} data-slot="empty-header"/>;}
export function EmptyTitle(props:ComponentProps<'div'>) {return <SharedTitle {...props} data-slot="empty-title"/>;}
export function EmptyDescription({className='',...props}:ComponentProps<'p'>) {return <p {...props} className={`hui-muted ${className}`} data-slot="empty-description"/>;}
export function EmptyMedia({variant='default',...props}:ComponentProps<'div'>&{variant?:'default'|'icon'|null}) {return <div {...props} data-slot="empty-icon" data-variant={variant}/>;}
export function EmptyContent(props:ComponentProps<'div'>) {return <div {...props} data-slot="empty-content"/>;}
