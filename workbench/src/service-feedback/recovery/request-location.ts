/** Window-local return context for an original operation; no records or authority are cached. */
import type {ServiceLocation} from '../navigation';
const locations=new Map<string,ServiceLocation>();
const key=(namespace:string,requestId:string)=>JSON.stringify([namespace,requestId]);
export function rememberRequestLocation(namespace:string,requestId:string,location:ServiceLocation){locations.set(key(namespace,requestId),structuredClone(location));}
export function requestReturnLocation(namespace:string,requestId:string){return locations.get(key(namespace,requestId));}
