/** Public variant compatibility for the canonical badge surface. */
import type {ComponentProps} from 'react';
import {Slot} from 'radix-ui';
import {Badge as SharedBadge} from '@dancingai/ui';
type Variant='warning'|'success'|'default'|'secondary'|'destructive'|'outline'|'ghost'|'link';
export function Badge({variant='default',asChild=false,className='',...props}:ComponentProps<'span'>&{variant?:Variant|null;asChild?:boolean}) {
 const tone=variant==='warning'?'warning':variant==='success'?'success':variant==='destructive'?'danger':variant==='default'||variant==='link'?'info':'neutral';
 return asChild?<Slot.Root {...props} data-slot="badge" data-tone={tone} data-compat-variant={variant} className={`hui-badge ${className}`}/>:<SharedBadge {...props} tone={tone} data-slot="badge" data-compat-variant={variant} className={className}/>;
}
