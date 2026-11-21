/** Prototype-derived product entry; no reference fixtures enter the production closure. */
import {createRoot} from 'react-dom/client';
import '@dancingai/ui/styles.css';
import {NotificationProvider} from './product/presentation/notifications';
import {ProductApp} from './product/application/App';
import {lazy,Suspense} from 'react';
const ProductLocalApp=lazy(()=>import('./product/application/local').then(m=>({default:m.ProductLocalApp})));
createRoot(document.getElementById('root')!).render(new URLSearchParams(location.search).get('profile')==='local'?<Suspense fallback={<p role="status">正在加载本机工作台…</p>}><NotificationProvider><ProductLocalApp/></NotificationProvider></Suspense>:<ProductApp/>);
