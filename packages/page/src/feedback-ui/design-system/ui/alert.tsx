/** Compound compatibility API shares Notice presentation; caller retains announcement intent. */
import type {ComponentProps} from 'react';
import {NoticeSurface,NoticeTitle,NoticeDescription} from '@dancingai/ui';
export function Alert({variant='default',...props}:ComponentProps<'div'>&{variant?:'default'|'warning'|'success'|'destructive'|null}) {return <NoticeSurface role="alert" {...props} data-slot="alert" tone={variant==='destructive'?'danger':variant==='warning'?'warning':variant==='success'?'success':'neutral'}/>;}
export function AlertTitle(props:ComponentProps<'div'>) {return <NoticeTitle {...props} data-slot="alert-title"/>;}
export function AlertDescription(props:ComponentProps<'div'>) {return <NoticeDescription {...props} data-slot="alert-description"/>;}
export function AlertAction(props:ComponentProps<'div'>) {return <div {...props} data-slot="alert-action"/>;}
