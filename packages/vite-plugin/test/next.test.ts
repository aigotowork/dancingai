/** Next adapter keeps the existing Webpack hook, RSC boundary and canonical Hook/definition instrumentation. */
import {expect,it} from 'vitest';
import {withDancingAI} from '../src/next/index.js';
import {transformNext} from '../src/next/transform.js';
it('instruments client entries and composes with user configuration without instrumenting RSC', async()=>{
 const user=withDancingAI({webpack(config: any){return {...config,userConfigured:true};}});
 const server=user.webpack({entry:{'main-app':['next-entry']},module:{rules:[]}},{isServer:true,dev:true,dir:'/workspace'});
 expect(server.userConfigured).toBe(true);expect(server.module.rules).toHaveLength(2);expect(server.entry).toEqual({'main-app':['next-entry']});
 const client=user.webpack({context:'/workspace',entry:async()=>({'main-app':['next-entry']}),module:{rules:[]}},{isServer:false,dev:true,dir:'/workspace'});
 const entries=await (client.entry as Function)();expect(entries['main-app'][0]).toMatch(/runtime-entry.js$/);expect(entries['main-app'][1]).toBe('next-entry');expect(client.module.rules).toHaveLength(2);
});
it('retains the client directive and names state using the same source analyzer',async()=>{
 const output=await transformNext(`'use client';import {useState} from 'react';export function Counter(){const [count,setCount]=useState(0);return <Panel count={count}/>;}`, '/workspace/app/page.tsx','/workspace','registry');
 expect(output.code.startsWith("'use client';")).toBe(true);expect(output.code).toContain('data-dancingai-use-site-id');expect(output.code).toContain('"name":"count"');expect(output.code).toContain('import.meta.webpackHot?.dispose');
});
