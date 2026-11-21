/** Draggable cubic-bezier geometry; every effect belongs to the editor's own DOM. */
const named: Record<string, readonly number[]> = {
  ease:[.25,.1,.25,1], linear:[0,0,1,1], 'ease-in':[.42,0,1,1], 'ease-out':[0,0,.58,1], 'ease-in-out':[.42,0,.58,1],
};
function coordinates(value: string): number[] | undefined {
  if (named[value]) return [...named[value]!];
  const match = /^cubic-bezier\(\s*([^()]+)\s*\)$/.exec(value);
  if (!match) return undefined;
  const parts = match[1]!.split(',').map(part=>part.trim());
  if (parts.length!==4 || parts.some(part=>!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(part))) return undefined;
  const result = parts.map(Number);
  return result.every(Number.isFinite) && result[0]!>=0 && result[0]!<=1 && result[2]!>=0 && result[2]!<=1 ? result : undefined;
}
const rounded = (value: number) => Number(value.toFixed(3));

export function createEasingControl(
  document: Document, property: string, value: string, options: readonly string[],
  change: (value: string) => void, registerCleanup?: (cleanup: () => void) => void,
): HTMLElement {
  const root = document.createElement('div'); root.className = 'css-visual-easing';
  const presets = document.createElement('select'); presets.className = 'hui-input hui-select css-visual-easing-preset'; presets.setAttribute('aria-label',property);
  for (const item of [...new Set([value,...options])]) {
    const option = document.createElement('option'); option.value = item; option.textContent = item; presets.append(option);
  }
  const custom = document.createElement('option'); custom.value = 'custom'; custom.textContent = '自定义 · cubic-bezier'; presets.append(custom); presets.value = value;
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.classList.add('css-visual-bezier'); svg.setAttribute('viewBox','0 0 280 180'); svg.setAttribute('role','group'); svg.setAttribute('aria-label',`${property} 缓动曲线`);
  const description = document.createElementNS(svg.namespaceURI,'title'); description.textContent = '拖动控制点；方向键微调，Shift 加速。也可使用下方数值。'; svg.append(description);
  function path(className: string) {
    const node = document.createElementNS('http://www.w3.org/2000/svg','path'); node.classList.add(className); svg.append(node); return node;
  }
  const axes = path('css-visual-bezier-axis'), guides = path('css-visual-bezier-guide'), curve = path('css-visual-bezier-path');
  const output = document.createElement('output'); output.className = 'css-visual-current'; output.textContent = value;
  const channels = document.createElement('div'); channels.className = 'css-visual-bezier-channels';
  const inputs: HTMLInputElement[] = [], handles: SVGGElement[] = [];
  let coords = coordinates(value), current = value, disposed = false, animation: Animation | undefined;
  let drag: {pointer: number; index: number; handle: SVGGElement; low: number; high: number} | undefined;
  const media = document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
  const demo = document.createElement('div'); demo.className = 'css-visual-motion';
  const ends = document.createElement('div'); ends.className = 'css-visual-motion-ends';
  for (const label of ['起点 · 0%','终点 · 100%']) {const text=document.createElement('span');text.textContent=label;ends.append(text);}
  const track = document.createElement('div'); track.className = 'css-visual-motion-track'; track.setAttribute('aria-hidden','true');
  const dot = document.createElement('span'); dot.className = 'css-visual-motion-dot'; track.append(dot);
  const actions = document.createElement('div'); actions.className = 'css-visual-motion-actions';
  const status = document.createElement('span'); status.className = 'css-visual-motion-status'; status.setAttribute('role','status'); status.textContent = '局部位移示意';

  function stop() {animation?.cancel();animation=undefined;}
  function position(end: boolean) {
    stop();dot.style.transform = `translateX(${end ? Math.max(0,track.clientWidth-dot.offsetWidth) : 0}px)`;
    root.dataset.motionState = end ? 'end' : 'start';
  }
  function button(label: string, action: () => void): HTMLButtonElement {
    const element = document.createElement('button');element.type='button';element.className='css-visual-demo-mode';element.textContent=label;element.setAttribute('aria-label',`${property} ${label}`);
    element.addEventListener('click',()=>{if(!disposed)action();});actions.append(element);return element;
  }
  button('起点',()=>{position(false);status.textContent='起点 · 0%';});
  const play = button('播放',()=>{
    position(false);
    const travel = Math.max(0,track.clientWidth-dot.offsetWidth);
    if (media?.matches) {position(true);root.dataset.motionState='reduced-motion';status.textContent='减少动态效果 · 已显示终点';return;}
    try {
      const running = dot.animate([{transform:'translateX(0px)'},{transform:`translateX(${travel}px)`}],{duration:1000,easing:current,fill:'forwards'});
      animation=running;root.dataset.motionState='playing';status.textContent='播放中 · 1s';
      void running.finished.then(()=>{if(!disposed&&animation===running){position(true);status.textContent='终点 · 100%';}},()=>{});
    } catch {status.textContent='当前表达式无法播放，请使用原值编辑';root.dataset.motionState='unavailable';}
  });
  button('终点',()=>{position(true);status.textContent='终点 · 100%';});
  demo.append(ends,track,actions,status);

  function bounds() {return {low:Math.min(0,coords?.[1]??0,coords?.[3]??0),high:Math.max(1,coords?.[1]??1,coords?.[3]??1)};}
  function render() {
    const available = !!coords;
    svg.toggleAttribute('hidden',!available); channels.hidden = !available;
    inputs.forEach((input,index)=>{input.disabled=!available;input.value=coords ? String(coords[index]) : '';});
    if (!coords) return;
    const {low,high} = drag ?? bounds(), x=(number:number)=>32+216*number, y=(number:number)=>152-124*(number-low)/(high-low);
    axes.setAttribute('d',`M32 ${y(0)} H248 M32 ${y(0)} V${y(1)} M248 ${y(1)} H32`);
    guides.setAttribute('d',`M32 ${y(0)} L${x(coords[0]!)} ${y(coords[1]!)} M248 ${y(1)} L${x(coords[2]!)} ${y(coords[3]!)}`);
    curve.setAttribute('d',`M32 ${y(0)} C${x(coords[0]!)} ${y(coords[1]!)} ${x(coords[2]!)} ${y(coords[3]!)} 248 ${y(1)}`);
    handles.forEach((handle,index)=>{
      handle.setAttribute('transform',`translate(${x(coords![index*2]!)} ${y(coords![index*2+1]!)})`);
      handle.setAttribute('aria-label',`${property} 控制点 ${index+1}，x ${coords![index*2]}，y ${coords![index*2+1]}。方向键微调，Shift 加速`);
    });
  }
  function write() {
    if (disposed || !coords) return;
    current=`cubic-bezier(${coords.join(', ')})`;presets.value='custom';output.textContent=current;
    position(false);status.textContent='局部位移示意';render();change(current);
  }
  function endDrag() {
    const active = drag; drag=undefined;
    if (active?.handle.hasPointerCapture(active.pointer)) active.handle.releasePointerCapture(active.pointer);
    if (!disposed) render();
  }
  for (let index=0; index<2; index++) {
    const handle=document.createElementNS('http://www.w3.org/2000/svg','g'); handle.classList.add('css-visual-bezier-handle');handle.setAttribute('role','button');handle.setAttribute('tabindex','0');handle.dataset.handle=String(index+1);
    const target=document.createElementNS(handle.namespaceURI,'circle');target.setAttribute('r','16');target.classList.add('css-visual-bezier-target');
    const point=document.createElementNS(handle.namespaceURI,'circle');point.setAttribute('r','6');point.classList.add('css-visual-bezier-point');handle.append(target,point);handles.push(handle);svg.append(handle);
    handle.addEventListener('pointerdown',event=>{
      if (disposed || !coords || drag || event.button!==0 || !event.isPrimary) return;
      event.preventDefault();handle.focus();drag={pointer:event.pointerId,index,handle,...bounds()};handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove',event=>{
      if (disposed || !coords || drag?.pointer!==event.pointerId || drag.index!==index) return;
      const matrix=svg.getScreenCTM();if(!matrix)return;
      const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;const local=point.matrixTransform(matrix.inverse());
      coords[index*2]=rounded(Math.max(0,Math.min(1,(local.x-32)/216)));
      coords[index*2+1]=rounded(drag.low+(152-local.y)/124*(drag.high-drag.low));
      event.preventDefault();write();
    });
    handle.addEventListener('pointerup',event=>{if(drag?.pointer===event.pointerId)endDrag();});
    handle.addEventListener('pointercancel',event=>{if(drag?.pointer===event.pointerId)endDrag();});
    handle.addEventListener('lostpointercapture',event=>{if(drag?.pointer===event.pointerId)endDrag();});
    handle.addEventListener('keydown',event=>{
      if(disposed||!coords)return;
      const step=event.shiftKey ? .1 : .01, axis=index*2;
      if(event.key==='ArrowLeft')coords[axis]=rounded(Math.max(0,coords[axis]!-step));
      else if(event.key==='ArrowRight')coords[axis]=rounded(Math.min(1,coords[axis]!+step));
      else if(event.key==='ArrowUp')coords[axis+1]=rounded(coords[axis+1]!+step);
      else if(event.key==='ArrowDown')coords[axis+1]=rounded(coords[axis+1]!-step);
      else if(event.key==='Home')coords[axis]=0;
      else if(event.key==='End')coords[axis]=1;
      else return;
      event.preventDefault();event.stopPropagation();write();
    });
  }
  for(const [index,name] of ['x1','y1','x2','y2'].entries()) {
    const label=document.createElement('label');label.className='css-visual-coordinate';const text=document.createElement('span');text.textContent=name;
    const input=document.createElement('input');input.className='hui-input';input.type='number';input.step='.01';input.setAttribute('aria-label',`${property} ${name}`);
    if(index%2===0){input.min='0';input.max='1';}
    input.addEventListener('input',()=>{
      if(disposed||!coords||!Number.isFinite(input.valueAsNumber)||input.validity.rangeUnderflow||input.validity.rangeOverflow)return;
      coords[index]=input.valueAsNumber;write();
    });inputs.push(input);label.append(text,input);channels.append(label);
  }
  presets.addEventListener('change',()=>{
    if(disposed)return;endDrag();
    current=presets.value==='custom' ? `cubic-bezier(${(coords??named.ease!).join(', ')})` : presets.value;
    coords=coordinates(current);output.textContent=current;position(false);status.textContent='局部位移示意';render();change(current);
  });
  root.append(presets,svg,channels,output,demo);render();
  if(registerCleanup) {
    const motionChange=()=>{if(media?.matches&&animation){position(true);root.dataset.motionState='reduced-motion';status.textContent='减少动态效果 · 已显示终点';}};
    media?.addEventListener('change',motionChange);
    registerCleanup(()=>{disposed=true;endDrag();stop();media?.removeEventListener('change',motionChange);play.disabled=true;});
  }
  return root;
}
