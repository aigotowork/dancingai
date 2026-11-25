import {JSDOM} from 'jsdom';
import {afterEach,expect,it} from 'vitest';
import {publishPageCapabilityClient} from '../src/client/publication.js';
import type {PageCapabilityHost} from '../src/client/host.js';
const cleanups:(()=>void)[]=[];
afterEach(()=>{for(const cleanup of cleanups.splice(0).reverse())cleanup();});
function fixture(){const dom=new JSDOM('<main id="app">App</main>',{url:'http://localhost/'});cleanups.push(()=>dom.window.close());return dom.window.document;}
function host(label:string){return {apiVersion:'1',client:{objects:{describe:()=>({kind:label})}},describe:()=>[],invoke:async()=>undefined,getStatus:()=>({}),whenReady:async()=>({}),subscribe:()=>()=>{}} as unknown as PageCapabilityHost;}
it('publishes independent native and JSON object access and restores the previous Page on release',()=>{
 const document=fixture(),first=host('first'),second=host('second'),releaseFirst=publishPageCapabilityClient(document,first),namespace=document.defaultView!.dancingai!,facade=namespace.inspection!;
 expect(namespace.runtime).toBeUndefined();expect(namespace).not.toHaveProperty('objects');expect(namespace.page?.objects).toBe(first.client.objects);expect(facade.sources().map(source=>source.id)).toContain('dom');expect(facade.objects.describe().type).toBe('NativeObjectAccess');
 const releaseSecond=publishPageCapabilityClient(document,second);expect(namespace.page?.objects).toBe(second.client.objects);expect(namespace.inspection).toBe(facade);releaseSecond();expect(namespace.page?.objects).toBe(first.client.objects);expect(facade.sources().length).toBeGreaterThan(0);releaseFirst();expect(document.defaultView!.dancingai).toBeUndefined();
});
it('preserves external slots and rolls back Page aliases when the inspection namespace is occupied',()=>{
 const document=fixture(),objects={foreign:true},namespace={objects};Reflect.set(document.defaultView!,'dancingai',namespace);const release=publishPageCapabilityClient(document,host('owned'));expect(Reflect.get(namespace,'objects')).toBe(objects);expect(Reflect.get(namespace,'inspection')).toBeDefined();release();expect(namespace).toEqual({objects});
 Reflect.set(document.defaultView!,'dancingai',{inspection:{foreign:true}});expect(()=>publishPageCapabilityClient(document,host('failed'))).toThrow();expect(document.defaultView!.dancingai).toEqual({inspection:{foreign:true}});
});
