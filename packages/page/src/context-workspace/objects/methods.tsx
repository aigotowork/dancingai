/** Method discovery produces JavaScript for the original object, never guessed RPC operations. */
import {useRef,useState} from 'react';
import {Dialog} from '@dancingai/ui';
import {Code2,Copy} from 'lucide-react';
import type {ObjectWorkspaceObject} from './adapter.js';
import {StudioTool} from '../studio-controls.js';
import {StudioValues} from '../studio-panel.js';
import {copyText} from '../../feedback-ui/copy-text.js';
import {nativeMethodCode} from './method-code.js';
import {useCopyNotice} from '../interaction.js';
export function NativeObjectMethods({object,document}:{object:ObjectWorkspaceObject;document:Document}) {
 const [search,setSearch]=useState(''),[method,setMethod]=useState<NonNullable<ObjectWorkspaceObject['description']>['methods'][number]>(),[error,setError]=useState('');
 const anchor=useRef<HTMLButtonElement|null>(null),notice=useCopyNotice(),methods=object.description?.methods??[];
 const visible=methods.filter(method=>(!!search||!method.name.startsWith('_'))&&method.name.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name));
 const code=method?nativeMethodCode(object.handle,method.name):'';
 if(!methods.length)return null;
 return <section className="dv-object-methods"><h3>原生方法<span>{visible.length} / {methods.length}</span></h3><input className="dv-object-source" aria-label="搜索对象方法" placeholder="搜索全部方法…" value={search} onChange={event=>setSearch(event.currentTarget.value)}/><div className="dv-object-method-list">{visible.map(method=><div key={method.name}><code>{method.name}()</code><small>{method.effect==='read'?'读取':method.effect==='write'?'修改':'原生'}</small><StudioTool label={`查看 ${method.name} 调用代码`} onClick={event=>{anchor.current=event.currentTarget;setError('');setMethod(method);}}><Code2/></StudioTool></div>)}</div><Dialog floating open={!!method} onOpenChange={open=>{if(!open)setMethod(undefined);}} title={method?`${method.name} · JavaScript`:''} returnFocus={anchor.current}><div className="dv-object-method-detail"><small>在对象所属页面的 DevTools Console 运行；先填写 args，模板默认不会调用方法。</small>{method?.description&&<p>{method.description}</p>}{method&&method.parameters===undefined&&<p>未提供参数说明，请查阅原生方法定义；对象参数需使用所属页面中的真实实例。</p>}<pre className="dv-studio-value-detail">{code}</pre>{method?.parameters!==undefined&&<StudioValues value={method.parameters}/>}<StudioTool label="复制对象调用代码" onClick={event=>{const button=event.currentTarget;void copyText(document,code,button).then(()=>notice(button,'已复制调用代码')).catch(reason=>setError(String(reason)));}}><Copy/></StudioTool>{error&&<p role="alert">{error}</p>}</div></Dialog></section>;
}
