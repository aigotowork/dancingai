/** @aiPurpose Provide ordinary React state and native HTML targets for the real inspection panels. */
import {useState} from 'react';
import {Button, Input} from '@dancingai/ui';

/** @aiPurpose Exercise real props, Hooks, input state and long content. @aiUsage Reset by remounting the scene; no server data is written. */
export function ComponentSample({longContent}: {longContent: boolean}) {
  const [count, setCount] = useState(0), [name, setName] = useState('DancingAI');
  return <section className="sample-component"><h2>交互样例</h2><label>名称<Input aria-label="样例名称" value={name} onChange={event => setName(event.target.value)}/></label><p className="sample-greeting">你好，{name}</p><Button id="playground-counter" onClick={() => setCount(value => value + 1)}>计数 {count}</Button><details open={longContent}><summary>HTML 与长内容</summary><p>{longContent ? '这是一段用于检查换行、滚动和窄屏布局的长内容。'.repeat(16) : '可用 HTML、React 或 CSS 面板选取这里的元素。'}</p><a href="#sample-link" onClick={event => event.preventDefault()}>样例链接</a></details></section>;
}
