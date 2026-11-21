/** Application overview regions keep the prototype's attention, connection and next-task hierarchy. */
import type {ReactNode} from 'react';
import {RelationLink} from '@dancingai/ui';
import {ProductPanel} from './ProductPage';
export function OverviewLayout({metrics,coverage,attention,connection,path,retained}:{metrics:ReactNode;coverage?:ReactNode;attention:ReactNode;connection:ReactNode;path:ReactNode;retained:ReactNode}){
 return <div className="product-overview" data-ui-layout="overview-workspace"><div className="product-stat-grid">{metrics}</div>{coverage}<div className="product-overview-columns"><div className="product-overview-main">{attention}{path}</div><div className="product-overview-side">{connection}{retained}</div></div></div>;
}
export function WorkPath({steps}:{steps:{title:string;href:string;description:string}[]}){
 return <ProductPanel title="工作路径" meta="明确下一步" data-ui-block="overview-work-path"><ol className="product-work-path">{steps.map((step,index)=><li key={step.title}><span className="product-method-index">{String(index+1).padStart(2,'0')}</span><RelationLink href={step.href} title={step.title} description={step.description}/></li>)}</ol></ProductPanel>;
}
