/** Separate service identity, scope grants and independent Native admission. */
import {Fact,StatusIndicator,RelationLink} from '@dancingai/ui';
import {Globe,ShieldCheck,Radio} from 'lucide-react';
import {ProductPanel} from '../experience/ProductPage';
import {SelfInspectionControl} from '../experience/SelfInspection';
import {ServiceConnection,type ServiceAdmission} from './admission';
import {serviceHref,type ServiceLocation} from './navigation';
const labels:Record<string,string>={create:'提出反馈',reply:'保存回复',setStatus:'普通状态',handling:'处理与独立复核',observeCurrent:'当前观察'};
export function ServiceConnections({admission,location}:{admission:ServiceAdmission;location:ServiceLocation}){
 const d=admission.client.discovery;
 return <div className="product-panels product-connections"><ProductPanel title="反馈服务" meta="HTTP / 当前身份"><div className="product-connection-heading"><Globe size={24}/><div><strong>{d.server.name}</strong><small>{d.actor.displayName??d.actor.id}</small></div><StatusIndicator label="已准入" tone="success"/></div><dl><Fact label="服务地址">{admission.endpoint}</Fact><Fact label="实例身份">{d.server.id}</Fact><Fact label="当前账户">{d.actor.id}</Fact><Fact label="访问方式">{d.access?.mode}</Fact></dl><div className="product-connection-actions"><ServiceConnection/></div></ProductPanel>
 <ProductPanel title="反馈范围与能力" meta={`${d.spaces.length}个已准入范围`}>{d.spaces.map(space=><section className="product-reading-section" key={space.id}><h3>{space.name}</h3><code>{space.id}</code><dl>{Object.entries(space.capabilities).map(([name,allowed])=><Fact key={name} label={labels[name]??name}><StatusIndicator label={allowed?'已授予':'未授予'} tone={allowed?'success':'neutral'}/></Fact>)}</dl></section>)}</ProductPanel>
 <ProductPanel title="在线项目" meta="Native / 独立准入"><div className="product-connection-heading"><Radio size={24}/><div><strong>{d.inspection?'原生检查已配置':'未配置原生检查'}</strong><small>{d.inspection?.mode??'当前不可用'}</small></div></div><p>反馈HTTP身份不替代Native项目凭据；在线页面的当前连接和保存的现场分别成立。</p></ProductPanel>
 <ProductPanel title="本地来源与辅助检查" meta={<ShieldCheck size={16}/>}><p>本地Source由本机配置提供，当前服务不推断用户目录或写权限。</p><RelationLink href={serviceHref(location,{area:'files'})} title="查看文件来源边界"/><SelfInspectionControl/></ProductPanel></div>;
}
