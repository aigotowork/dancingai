/** Independent supported composition: host owns supplier and transport, feature owns one history slice. */
import React, {useEffect, useState, useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {createBrowserDevtoolsTransport} from '@dancingai/inspection-client-transport';
import {createAuthenticatedHistoryReader} from '@dancingai/inspection-workspace/authenticated-history';
import {ReviewHistoryWorkspace, ISSUE_WORKSPACE_STYLES} from '@dancingai/inspection-workspace/react';
import {DAI_DESIGN_SYSTEM_STYLES, DAI_REACT_FOUNDATION_STYLES} from '@dancingai/inspection-page-ui/foundation';
import {createHostClientSupplier} from './supplier.mjs';
import input from './input.json';
const supplier=createHostClientSupplier(input), transport=createBrowserDevtoolsTransport(supplier);
const reader=createAuthenticatedHistoryReader({transport});
const requests=[];
const request=transport.request.bind(transport);
transport.request=async value=>{requests.push(value);return request(value);};
function App(){
 const {connection,history}=useSyncExternalStore(reader.subscribe,reader.getState);
 const [narrow,setNarrow]=useState(innerWidth<=760);
 useEffect(()=>{const resize=()=>setNarrow(innerWidth<=760);addEventListener('resize',resize);return()=>removeEventListener('resize',resize);},[]);
 return <div data-dai-surface="standalone"><style>{DAI_DESIGN_SYSTEM_STYLES+DAI_REACT_FOUNDATION_STYLES+ISSUE_WORKSPACE_STYLES}</style><div data-dai-portal-root=""/><ReviewHistoryWorkspace connection={connection} history={history} commands={reader.commands} narrow={narrow} active/></div>;
}
const root=createRoot(document.getElementById('root'));root.render(<App/>);
const dispose=()=>{root.unmount();reader.dispose();transport.dispose();supplier.dispose();};
addEventListener('pagehide',dispose,{once:true});
window.fixture={reader,transport,requests,documentId:supplier.documentId,dispose};
await transport.connect();
