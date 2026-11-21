/** Route complete product tasks without inventing service capabilities. */
import {ProductPage} from '../experience/ProductPage';
import {ResourceCatalogue} from '../experience/ResourceCatalogue';
import {ServiceOverview} from './ServiceOverview';
import {ProductServiceFiles} from '../product/application/files';
import {ServiceConnections} from './ServiceConnections';
import {ServiceRecovery} from './ServiceRecovery';
import {serviceResources} from './service-resources';
import type {ServiceAdmission} from './admission';
import type {ServiceLocation} from './navigation';
export function ServicePages({admission,location}:{admission:ServiceAdmission;location:ServiceLocation}){
 const titles={overview:['工作总览','从当前范围的真实记录继续任务。'],files:['文件评审','文件来源与反馈服务分别准入。'],recovery:['操作恢复','保留原请求和输入，只核对原回执。'],connections:['连接与权限','分别核对服务身份、反馈范围与原生项目准入。'],resources:['资源与能力','理解资源身份、关联关系与当前可用操作。']} as const;
 const info=titles[location.area as keyof typeof titles]??titles.resources;
 if (location.area==='files') return <ProductServiceFiles admission={admission} location={location}/>;
 return <ProductPage title={info[0]} description={info[1]} className={location.area==='resources'?'service-workbench product-catalogue-page':''}>
  {location.area==='overview'?<ServiceOverview admission={admission} location={location}/>:location.area==='recovery'?<ServiceRecovery admission={admission} location={location}/>:location.area==='connections'?<ServiceConnections admission={admission} location={location}/>:<ResourceCatalogue resources={serviceResources(admission,location)}/>}
 </ProductPage>;
}
