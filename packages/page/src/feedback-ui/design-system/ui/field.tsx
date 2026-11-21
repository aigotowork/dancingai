/** Compound compatibility fields share semantic UI slots; input ids and validation stay caller-owned. */
import type {ComponentProps} from 'react';
import {FieldFrame,FieldGroup,FieldLabel,FieldDescription,FieldMessage,Separator} from '@dancingai/ui';
export {FieldGroup,FieldLabel,FieldDescription};
export function Field(props:ComponentProps<typeof FieldFrame>) {return <FieldFrame {...props} data-slot="field"/>;}
export function FieldSet(props:ComponentProps<'fieldset'>) {return <fieldset {...props} className={`hui-field-set ${props.className??''}`} data-slot="field-set"/>;}
export function FieldLegend({variant='legend',...props}:ComponentProps<'legend'>&{variant?:'legend'|'label'}) {return <legend {...props} data-slot="field-legend" data-variant={variant}/>;}
export function FieldContent(props:ComponentProps<'div'>) {return <div {...props} className={`hui-field-content ${props.className??''}`} data-slot="field-content"/>;}
export function FieldTitle(props:ComponentProps<'div'>) {return <div {...props} className={`hui-label ${props.className??''}`} data-slot="field-label"/>;}
export function FieldSeparator({children,...props}:ComponentProps<'div'>) {return <div {...props} data-slot="field-separator"><Separator/>{children}</div>;}
export function FieldError({children,errors,...props}:ComponentProps<'div'>&{errors?:Array<{message?:string}|undefined>}) {
 const messages=[...new Set(errors?.flatMap(error=>error?.message?[error.message]:[])??[])];
 const content=children??(messages.length===1?messages[0]:messages.length?<ul>{messages.map(message=><li key={message}>{message}</li>)}</ul>:null);
 return content?<FieldMessage role="alert" {...props} data-slot="field-error">{content}</FieldMessage>:null;
}
