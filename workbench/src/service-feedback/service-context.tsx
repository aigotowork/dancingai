/** Shared admitted authority; presentation and connection forms belong to their respective application. */
import {createContext,useContext,type ReactNode} from 'react';
import type {FeedbackClient} from '@dancingai/api/feedback';
export type ServiceAdmission={endpoint:string;namespace:string;client:FeedbackClient;generation:number;signal:AbortSignal;isCurrent():boolean;withdraw(message:string):void};
export const ServiceContext=createContext<ServiceAdmission|undefined>(undefined);
export function AdmittedServiceProvider({admission,children}:{admission:ServiceAdmission|undefined;children:ReactNode}){return <ServiceContext.Provider value={admission}>{children}</ServiceContext.Provider>;}
export const useService=()=>useContext(ServiceContext);
