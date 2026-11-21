/** Product task blocks compose canonical primitives; callers retain data and effects. */
import type {ComponentProps,ReactNode} from 'react';
import {TaskPage,Panel,PanelBody,Empty,RelationLink,StatusIndicator} from '@dancingai/ui';
import {ArrowUpRight,ShieldCheck} from 'lucide-react';
export function ProductPage({title,description,actions,children,className=''}:{title:string;description?:string;actions?:ReactNode;children:ReactNode;className?:string}){
 return <TaskPage className={`product-task ${className}`} heading={<div className="product-page-heading"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{actions&&<div className="product-actions">{actions}</div>}</div>}>{children}</TaskPage>;
}
export function ProductPanel({children,...props}:ComponentProps<typeof Panel>){return <Panel {...props}><PanelBody>{children}</PanelBody></Panel>;}
export function CapabilityBoundary({title,description,profile,links}:{title:string;description:string;profile:string;links:{href:string;label:string;description?:string}[]}){
 return <ProductPanel title={title} meta={<StatusIndicator label={profile} icon={<ShieldCheck size={14}/>}/>}><Empty title="当前工作范围未提供此能力">{description}</Empty><div className="product-next-steps">{links.map(link=><RelationLink key={link.href} href={link.href} title={link.label} description={link.description} icon={<ArrowUpRight size={16}/>}/>)}</div></ProductPanel>;
}
