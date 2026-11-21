/** @aiPurpose Preserve default transport refusal while allowing explicit private HTTP development admission. */
import {expect,it} from 'vitest';
import {captureAuthentication} from '../src/inspection/transport/authentication/validation.js';
import {isServiceOrigin} from '../src/service/origin.js';
const binding={role:'client',profile:'durable-v1',projectId:'project',origin:'http://192.168.2.178:5432'} as const;
const acquireTicket=async()=>{const issuedAt=Date.now();return {binding,ticket:'00000000-0000-4000-8000-000000000000',issuedAt,expiresAt:issuedAt+30000}};
it('requires explicit LAN mode for native clients and rejects public cleartext endpoints',()=>{
 expect(()=>captureAuthentication({binding,acquireTicket},'ws://192.168.2.178:8823/client')).toThrow();
 expect(()=>captureAuthentication({binding,acquireTicket,allowLanHttp:true},'ws://192.168.2.178:8823/client')).not.toThrow();
 expect(()=>captureAuthentication({binding,acquireTicket,allowLanHttp:true},'ws://public.example/client')).toThrow();
 expect(isServiceOrigin('http://192.168.2.178:8823')).toBe(true);
 expect(isServiceOrigin('http://public.example')).toBe(false);
 expect(isServiceOrigin('https://public.example')).toBe(true);
});
