/** @aiPurpose Check the selected deployed document without sending a project token or submitting feedback. */
import {useEffect, useRef, useState} from 'react';
import {Button} from '@dancingai/ui';
import {PAGE_CHECK_REQUEST, PAGE_CHECK_REPLY} from '@dancingai/api/service';

export function PageCheck({page, endpoint}: {page: URL; endpoint: string}) {
  const [result,setResult] = useState(''), [pending,setPending] = useState(false);
  const cleanup = useRef<() => void>(()=>{});
  useEffect(()=>()=>cleanup.current(),[]);
  function check() {
    cleanup.current();
    // Drop the reverse opener before navigating to the target; keep only the window we opened.
    const child = window.open('about:blank','_blank');
    if (!child) {setResult('浏览器阻止了打开目标网页。请允许弹窗，或直接在目标页打开「反馈连接」。');return;}
    child.opener = null;
    const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
    const send = () => child.postMessage({type:PAGE_CHECK_REQUEST,id,endpoint,target:page.href},page.origin);
    const receive = (event: MessageEvent) => {
      if (event.origin !== page.origin || event.source !== child || event.data?.type !== PAGE_CHECK_REPLY || event.data.id !== id) return;
      finish(event.data.matches === true ? '已在目标网页检测到本项目的反馈入口。' : '检测到了反馈入口，但实际网页或项目与所选地址不符。');
    };
    setPending(true);setResult('');
    window.addEventListener('message',receive);
    const poll = window.setInterval(send,500);
    const limit = window.setTimeout(()=>finish('未收到网页回报。请确认最终网页地址、脚本是否加载、CSP 是否允许脚本；旧版入口或浏览器窗口隔离也可能阻止回报。'),12000);
    cleanup.current = () => {window.clearInterval(poll);window.clearTimeout(limit);window.removeEventListener('message',receive);};
    function finish(message: string) {cleanup.current();setPending(false);setResult(message);}
    child.location.replace(page.href);
  }
  return <div>
    <Button variant="quiet" disabled={pending} onClick={check}>{pending ? '等待目标网页…' : '检查接入'}</Button>
    {result && <p role="status">{result}</p>}
  </div>;
}
