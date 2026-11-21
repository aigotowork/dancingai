import {useEffect, useRef, useState} from 'react';
import {Application, Container, Graphics, Rectangle, Text} from 'pixi.js';
import {inspectPixi} from '@dancingai/inspection/canvas';

export function PixiExample() {
  const container = useRef<HTMLDivElement>(null), controls = useRef<{zoom(): void; update(): void; remove(): void; unregister(): void} | undefined>(undefined);
  const [clicks, setClicks] = useState(0), [registered, setRegistered] = useState(true), [error, setError] = useState('');
  useEffect(() => {
    const app = new Application(); let active = true, cleanup: (() => void) | undefined;
    void (async () => {
      await app.init({width: 440, height: 270, background: '#f8f5fc', preference: 'webgl', resolution: 1});
      if (!active) {app.destroy(true, {children: true}); return;}
      container.current!.append(app.canvas);
      const group = new Container({label: 'Pixi 分组', x: 25, y: 25});
      const background = new Graphics({label: 'Pixi 底层图形'}).roundRect(0, 0, 260, 160, 12).fill('#e4dff1'); background.eventMode = 'static';
      const rectangle = new Graphics({label: 'Pixi 前景图形'}).rect(0, 0, 150, 85).fill('#8664ad');
      rectangle.position.set(50, 45); rectangle.rotation = .14; rectangle.eventMode = 'static'; rectangle.hitArea = new Rectangle(0, 0, 150, 85);
      const passive = new Text({text: '只读的非交互文字', style: {fontSize: 21, fill: '#503b65'}, x: 45, y: 215, label: 'Pixi 非交互文字'}); passive.eventMode = 'none';
      rectangle.on('pointerdown', () => setClicks(value => value + 1));
      group.addChild(background, rectangle); app.stage.addChild(group, passive); app.render();
      const lease = inspectPixi(app, {label: 'Pixi 画布'}); let zoomed = false;
      controls.current = {zoom() {zoomed = !zoomed; app.stage.scale.set(zoomed ? 1.2 : 1); app.stage.position.set(zoomed ? 15 : 0, zoomed ? 8 : 0); app.render();},
        update() {rectangle.tint = '#a9575b'; app.render();}, remove() {rectangle.removeFromParent(); app.render();}, unregister() {lease.dispose(); setRegistered(false);}};
      Reflect.set(window, '__pixiExample', {app, rectangle, passive, group, lease});
      cleanup = () => {lease.dispose(); app.destroy(true, {children: true}); Reflect.deleteProperty(window, '__pixiExample');};
    })().catch(cause => {if (active) setError(String(cause));});
    return () => {active = false; cleanup?.();};
  }, []);
  return <section><h2>PixiJS</h2><p>场景、hitArea、非交互文字。业务点击：<output data-testid="pixi-clicks">{clicks}</output></p>
    <div className="canvas-host" ref={container} data-testid="pixi-host"/>{error && <p role="alert">{error}</p>}
    <div className="actions"><button onClick={() => controls.current?.zoom()}>缩放 Pixi</button><button onClick={() => controls.current?.update()}>修改 Pixi 属性</button><button onClick={() => controls.current?.remove()}>删除 Pixi 对象</button><button disabled={!registered} onClick={() => controls.current?.unregister()}>注销 Pixi</button></div>
  </section>;
}
