/** Visual enum choices and real, tool-local layout demonstrations. */
const meanings: Record<string, string> = {
  block:'块级', inline:'行内', 'inline-block':'行内块', flex:'弹性', 'inline-flex':'行内弹性', grid:'网格', 'inline-grid':'行内网格', contents:'仅子项', none:'无', hidden:'隐藏',
  row:'横向', 'row-reverse':'横向反序', column:'纵向', 'column-reverse':'纵向反序', wrap:'换行', nowrap:'不换行', 'wrap-reverse':'反向换行',
  normal:'默认', start:'起点', end:'终点', 'flex-start':'弹性起点', 'flex-end':'弹性终点', center:'居中', stretch:'拉伸', baseline:'基线',
  'space-between':'两端分布', 'space-around':'周围分布', 'space-evenly':'均匀分布',
  static:'静态', relative:'相对', absolute:'绝对', fixed:'固定', sticky:'粘滞', visible:'可见', collapse:'折叠', clip:'裁切', scroll:'滚动', auto:'自动',
  'content-box':'内容盒', 'border-box':'边框盒', solid:'实线', dashed:'虚线', dotted:'点线', double:'双线', groove:'凹槽', ridge:'凸脊', inset:'内嵌', outset:'外凸',
};

function isVisual(property: string): boolean {
  return /^(?:display|position|visibility|box-sizing|overflow-[xy]|flex-direction|flex-wrap|justify-content|align-items|align-content|border-(?:top|right|bottom|left)-style)$/.test(property);
}

/** Values are applied exclusively to the miniature owned by this control. */
type Context = () => readonly {name: string; value: string}[];
function demonstration(document: Document, property: string, value: string, mode: string, small = false, context?: Context): HTMLElement {
  const stage = document.createElement('div');
  stage.className = `css-visual-stage${small ? ' css-visual-stage-mini' : ''}`;
  stage.setAttribute('aria-hidden','true');
  const subject = document.createElement('div'); subject.className = 'css-visual-layout-subject'; stage.append(subject);
  const border = /^border-.*-style$/.test(property);
  stage.dataset.kind = border ? 'border' : property;
  stage.dataset.value = value;
  for (let index=0; index<(border ? 1 : 4); index++) {
    const child = document.createElement('span'); child.className = 'css-visual-layout-item'; child.textContent = String(index+1); subject.append(child);
  }
  if (border) {
    // All four edges make each style legible, including double/groove at small sizes.
    subject.style.borderStyle = value;
  } else if (property === 'display') subject.style.display = value;
  else if (property === 'position') {
    const child = subject.firstElementChild as HTMLElement;
    child.style.position = value; child.classList.add('css-visual-position-item');
  } else if (property === 'visibility') (subject.firstElementChild as HTMLElement).style.visibility = value;
  else if (property === 'box-sizing') subject.style.boxSizing = value;
  else {
    subject.style.display = mode;
    for (const row of context?.()??[]) {
      if (row.name!==property && /^(?:flex-direction|flex-wrap|justify-content|align-items|align-content|grid-template-columns|grid-template-rows|grid-auto-flow)$/.test(row.name)) subject.style.setProperty(row.name,row.value);
    }
    subject.style.setProperty(property,value);
  }
  return stage;
}

export function createLayoutControl(
  document: Document, property: string, values: readonly string[], value: string,
  change: (value: string) => void, registerCleanup?: (cleanup: () => void) => void, context?: Context,
): HTMLElement | undefined {
  if (!isVisual(property)) return undefined;
  const root = document.createElement('div'); root.className = 'css-visual-layout';
  const group = document.createElement('div'); group.className = 'css-visual-options'; group.setAttribute('role','radiogroup'); group.setAttribute('aria-label',property);
  const buttons: HTMLButtonElement[] = [];
  const options = [...new Set([...values, ...(values.includes(value) ? [] : [value])])];
  const contextual = /^(?:justify-content|align-items|align-content)$/.test(property);
  let current = value, mode = context?.().find(row=>row.name==='display')?.value.includes('grid') ? 'grid' : 'flex', disposed = false;
  if (/^flex-/.test(property)) mode='flex';
  let animations: Animation[] = [];
  const media = document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
  const caption = document.createElement('div'); caption.className = 'css-visual-caption';
  const title = document.createElement('span'); title.textContent = contextual ? `局部示意 · ${mode}` : '局部示意'; caption.append(title);
  const output = document.createElement('output'); output.className = 'css-visual-current'; output.textContent = current;
  const demo = demonstration(document,property,current,mode,false,context); demo.setAttribute('aria-label',`${property} 局部布局示意`); demo.removeAttribute('aria-hidden'); demo.setAttribute('role','img');
  const fallback = document.createElement('details'); fallback.className='css-visual-select-fallback';
  const summary = document.createElement('summary'); summary.textContent='完整选项';
  const nativeSelect = document.createElement('select');nativeSelect.className='hui-input hui-select';nativeSelect.setAttribute('aria-label',property);
  for(const item of options){const option=document.createElement('option');option.value=item;option.textContent=meanings[item]?`${meanings[item]} · ${item}`:item;nativeSelect.append(option);}
  nativeSelect.value=value;fallback.append(summary,nativeSelect);

  function stop() { for (const animation of animations) animation.cancel(); animations = []; }
  function draw(next: string, animate = true) {
    if (disposed) return;
    // Measure the rendered positions before cancelling an interrupted FLIP.
    const before = Array.from(demo.querySelectorAll<HTMLElement>('.css-visual-layout-item'), child => child.getBoundingClientRect());
    stop();
    const fresh = demonstration(document,property,next,mode,false,context);
    demo.replaceChildren(...Array.from(fresh.childNodes)); demo.dataset.kind = fresh.dataset.kind!; demo.dataset.value = fresh.dataset.value!;
    current = next; output.textContent = next; nativeSelect.value=next;
    for (const button of buttons) {
      const selected = button.dataset.value === next;
      button.setAttribute('aria-checked',String(selected)); button.tabIndex = selected ? 0 : -1;
    }
    if (!animate || media?.matches || !demo.isConnected) return;
    const children = demo.querySelectorAll<HTMLElement>('.css-visual-layout-item');
    children.forEach((child,index) => {
      const old = before[index], rect = child.getBoundingClientRect();
      if (!old?.width || !rect.width || !rect.height || typeof child.animate !== 'function') return;
      const animation = child.animate([
        {transform:`translate(${old.x-rect.x}px, ${old.y-rect.y}px) scale(${old.width/rect.width}, ${old.height/rect.height})`,transformOrigin:'top left'},
        {transform:'none',transformOrigin:'top left'},
      ],{duration:260,easing:'ease-out'});
      animations.push(animation);
    });
  }
  function select(index: number, focus: boolean) {
    if (disposed) return;
    const button = buttons[index]; if (!button) return;
    if (focus) button.focus();
    const next = button.dataset.value!;
    if (next !== current) { draw(next); change(next); }
  }
  for (const [index,option] of options.entries()) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'css-visual-option'; button.dataset.value = option;
    button.setAttribute('role','radio'); button.setAttribute('aria-label',`${property}: ${option}`); button.setAttribute('aria-checked',String(option===current)); button.tabIndex = option===current ? 0 : -1;
    const label = document.createElement('span'); label.className = 'css-visual-option-label'; label.textContent = meanings[option] ?? option;
    const code = document.createElement('code'); code.textContent = option;
    button.append(demonstration(document,property,option,mode,true,context),label,code);
    button.addEventListener('click',()=>select(index,false));
    button.addEventListener('keydown',event=>{
      const offset = ['ArrowRight','ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 0;
      const next = event.key==='Home' ? 0 : event.key==='End' ? buttons.length-1 : offset ? (index+offset+buttons.length)%buttons.length : undefined;
      if (next!==undefined) {event.preventDefault();event.stopPropagation();select(next,true);}
    });
    buttons.push(button); group.append(button);
  }
  if (contextual) {
    const modes = document.createElement('div'); modes.className = 'css-visual-demo-modes'; modes.setAttribute('role','group'); modes.setAttribute('aria-label','局部示意布局');
    for (const next of ['flex','grid']) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'css-visual-demo-mode'; button.textContent = next; button.setAttribute('aria-pressed',String(next===mode));
      button.addEventListener('click',()=>{
        if (disposed || mode===next) return;
        mode = next;
        title.textContent = `局部示意 · ${mode}`;
        for (const item of Array.from(modes.children)) item.setAttribute('aria-pressed',String(item===button));
        for (const item of buttons) item.firstElementChild!.replaceWith(demonstration(document,property,item.dataset.value!,mode,true,context));
        draw(current);
      }); modes.append(button);
    }
    caption.append(modes);
  }
  nativeSelect.addEventListener('change',()=>{if(!disposed&&nativeSelect.value!==current){draw(nativeSelect.value);change(nativeSelect.value);}});
  root.append(group,caption,demo,output,fallback);
  if (registerCleanup) {
    const motionChange = () => {if (media?.matches) stop();};
    media?.addEventListener('change',motionChange);
    registerCleanup(()=>{disposed=true;stop();media?.removeEventListener('change',motionChange);});
  }
  return root;
}
