/** @aiPurpose Select existing canonical Resource addresses without copying their bytes. */
import {useState} from 'react';
import {Button} from '../presentation.js';

/** @aiPurpose Hold explicit reference choices until submission. @aiUsage The public provider validates address, type and scope; this component grants no filesystem access. */
export function ResourceReferences({values, onChange, disabled = false}: {values: readonly string[]; onChange: (values: string[]) => void; disabled?: boolean}) {
  const [input, setInput] = useState('');
  function add() {const value = input.trim(); if (value && !values.includes(value)) onChange([...values, value]); setInput('');}
  return <fieldset className="resource-references" disabled={disabled}><legend>引用已有 Resource</legend>
    <label>资源地址<input aria-label="已有 Resource 地址" placeholder="相对路径基准的 Resource 文件地址" value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => {if (event.key === 'Enter') {event.preventDefault(); add();}}}/></label>
    <Button type="button" variant="outline" disabled={disabled || !input.trim()} onClick={add}>加入已有资源</Button>
    {values.length > 0 && <ul>{values.map(value => <li key={value}><span>{value}</span><Button type="button" variant="outline" disabled={disabled} onClick={() => onChange(values.filter(item => item !== value))}>取消引用：{value}</Button></li>)}</ul>}
    <p>引用已有资源不会复制文件。提交前这里只是本地选择。</p>
  </fieldset>;
}
