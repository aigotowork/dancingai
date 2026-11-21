/** Compatibility names map to the canonical Button; no independent visual primitive. */
import type {ComponentProps} from 'react';
import {Slot} from 'radix-ui';
import {Button as SharedButton} from '@dancingai/ui';
type Variant='row'|'default'|'outline'|'secondary'|'ghost'|'destructive'|'link';
type Size='row'|'default'|'xs'|'sm'|'lg'|'icon'|'icon-xs'|'icon-sm'|'icon-lg';
export function Button({variant='default',size='default',asChild=false,className='',...props}:ComponentProps<'button'>&{variant?:Variant|null;size?:Size|null;asChild?:boolean}) {
 const mapped=variant==='default'?'primary':variant==='destructive'?'danger':variant==='ghost'||variant==='link'||variant==='row'?'quiet':'secondary';
 const classes=`hui-compat-button ${className}`;
 return asChild?<Slot.Root {...props} data-slot="button" data-variant={mapped} data-compat-variant={variant} data-size={size} className={`hui-button ${classes}`}/>:<SharedButton {...props} data-slot="button" variant={mapped} data-compat-variant={variant} data-size={size} className={classes}/>;
}
