/** @aiPurpose Run the real local Page on the Reading Room canvas; the browser extension can explicitly connect feedback later. */
import {useEffect, useState} from 'react';
import {Tooltip} from 'radix-ui';
import {Surface, Notice} from '@dancingai/ui';
import {mountLocalInspectionPage} from '@dancingai/inspection-page/local';
import {getDancingaiPageClient} from '@dancingai/inspection-page/client';
import {PageCanvas} from './canvas';
import {initialCssValues} from './css-workspace';
import './live.css';

const ignore = () => {};
export function LiveStudio() {
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop'), [zoom, setZoom] = useState(100), [error, setError] = useState('');
  useEffect(() => {
    document.title = 'DancingAI · Reading Room';
    const mount = mountLocalInspectionPage({service: false, initiallyOpen: true});
    let active = true;
    void mount.ready.then(async () => {
      if (!active) return;
      const panel = new URLSearchParams(location.search).get('scene') === 'css' ? 'css' : 'html';
      await getDancingaiPageClient()?.panels.open({panel});
    }).catch(cause => {if (active) setError(String(cause));});
    return () => {active = false; mount.dispose();};
  }, []);
  return <Tooltip.Provider><Surface variant="workbench" density="compact" className="inspection-studio">
    <div className="studio-app studio-live-app" data-ui-layout="inspection-studio" data-live-tools="true">
      <header className="studio-header"><div className="studio-brand"><strong>DancingAI</strong><span className="brand-slash">/</span><span className="workspace-name">Reading Room</span><a className="prototype-doc-link" href="?scene=css&tools=prototype">原型对照</a></div></header>
      <main className="studio-workspace"><section className="canvas-slot" aria-label="页面现场">
        {error && <Notice tone="warning" title="检查工具未能打开">{error}</Notice>}
        <PageCanvas live structure={null} cssValues={initialCssValues} cssImpact={null} preview={null} selected="article" pick={null} onPreview={ignore} onPick={ignore} onSelect={ignore} onReference={ignore} onText={ignore} dockOpen={false} onDock={ignore} device={device} setDevice={setDevice} zoom={zoom} setZoom={setZoom} mode="html" setMode={ignore}/>
      </section></main>
    </div>
  </Surface></Tooltip.Provider>;
}
