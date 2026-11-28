import {useRef} from 'react';
import {Popover} from '@dancingai/ui';
import {Terminal} from 'lucide-react';
import {StudioTool} from '../../context-workspace/studio-controls.js';
import {usePageIds} from '../../automation.js';

/** Give a caller arriving with only this page a usable first Console command. */
export function AutomationHelp({guide}: {guide?: string}) {
  const ids = usePageIds(), trigger = useRef<HTMLButtonElement>(null);
  return <>
    <StudioTool {...ids('toolbar-automation-help')} ref={trigger} label="浏览器自动化" variant="quiet" aria-haspopup="dialog"><Terminal aria-hidden="true"/></StudioTool>
    <Popover {...ids('automation-help')} triggerRef={trigger} label="浏览器自动化" placement="bottom-end">
      <strong>浏览器自动化</strong>
      <p>在目标页面或 iframe 的 Console 中发现当前能力：</p>
      <code>window.dancingai?.discover?.()</code>
      <p>用 <code>page.describe({'{method}'})</code> 查看参数，用 <code>page.invoke({'{method, input}'})</code> 调用。支持 WebMCP 的浏览器可从 <code>dancingai_catalog</code> 开始。</p>
      {guide && <a {...ids('automation-guide')} href={guide} target="_blank" rel="noopener noreferrer">浏览器自动化指南</a>}
    </Popover>
  </>;
}
