/** Color semantics and visual projection load only when a color editor opens. */
import {ColorSpace,HSL,OKLCH,P3,sRGB,parse,to,serialize,inGamut,type PlainColorObject} from 'colorjs.io/fn';
import {createButton,createDisclosure} from '@dancingai/ui/dom';
import {field,selectControl} from './controls.js';
import {createColorPicker} from './visual/color-picker.js';
for(const space of [sRGB,HSL,OKLCH,P3])ColorSpace.register(space);
const spaces={
  srgb:{label:'RGB',channels:['R','G','B'],max:[255,255,255],step:[1,1,1]},
  hsl:{label:'HSL',channels:['H','S','L'],max:[360,100,100],step:[1,1,1]},
  oklch:{label:'OKLCH',channels:['L','C','H'],max:[1,.4,360],step:[.005,.002,1]},
  p3:{label:'Display P3',channels:['R','G','B'],max:[1,1,1],step:[.005,.005,.005]},
} as const;
type Format=keyof typeof spaces;
export function colorControl(document:Document,property:string,value:string,change:(value:string)=>void,replacement=false,registerCleanup?:(cleanup:()=>void)=>void):HTMLElement {
  const root=document.createElement('div');root.className='css-color-control';let color:PlainColorObject,disposed=false;
  try{const parsed=parse(value);color=to(parsed,parsed.spaceId!);}
  catch{if(replacement)color=to(parse('#000000'),'srgb');else{const hint=document.createElement('span');hint.textContent='颜色表达式 · 使用原值或变量';root.append(hint);return root;}}
  let format:Format=color.space.id in spaces?color.space.id as Format:'srgb';
  const picker=createColorPicker(document,property,next=>{
    if(disposed||!canPick())return;const source=color.space.id;
    color=to({space:sRGB,coords:[next.r/255,next.g/255,next.b/255],alpha:next.a},source);commit();
  });
  const heading=document.createElement('div');heading.className='css-color-heading';
  const swatch=document.createElement('span');swatch.className='css-color-swatch';swatch.setAttribute('aria-label','颜色样本');
  const info=document.createElement('span');info.className='css-color-info';info.setAttribute('role','status');
  const convert=createButton(document,{label:'转为 sRGB',onClick:()=>{formatSelect.focus({preventScroll:true});color=to(color,'srgb');color.coords=color.coords.map(channel=>Math.max(0,Math.min(1,Number(channel)))) as PlainColorObject['coords'];format='srgb';formatSelect.value=format;commit();channels();}});
  heading.append(swatch,info,convert);
  const formatSelect=selectControl(document,`${property} 颜色格式`,Object.keys(spaces),format,next=>{format=next as Format;channels();});
  Array.from(formatSelect.options).forEach(option=>{option.textContent=spaces[option.value as Format].label;});
  const alphaNumber=document.createElement('input');alphaNumber.type='number';alphaNumber.className='hui-input css-color-alpha-number';alphaNumber.min='0';alphaNumber.max='1';alphaNumber.step='.01';alphaNumber.setAttribute('aria-label',`${property} Alpha`);
  const formats=document.createElement('div');formats.className='css-color-format';formats.append(formatSelect,field(document,'Alpha',alphaNumber));alphaNumber.setAttribute('aria-label',`${property} Alpha`);
  const advanced=createDisclosure(document,{summary:'颜色通道',variant:'plain'}),channelBox=document.createElement('div');channelBox.className='css-color-channels';advanced.content.append(channelBox);
  const alpha=document.createElement('input');alpha.type='range';alpha.className='css-color-alpha';alpha.min='0';alpha.max='1';alpha.step='.01';alpha.setAttribute('aria-label',`${property} 透明度`);
  const alphaField=field(document,`${property} 透明度`,alpha);alphaField.classList.add('css-color-alpha-field');
  const native=document.createElement('input');native.type='color';native.setAttribute('aria-label',`${property} sRGB 选色`);advanced.content.append(field(document,'系统选色',native));native.setAttribute('aria-label',`${property} sRGB 选色`);
  let channelInputs:HTMLInputElement[]=[],channelRanges:HTMLInputElement[]=[];
  const round=(n:number)=>String(Math.round(n*10000)/10000);
  const multiplier=()=>format==='srgb'?255:1;
  const canPick=()=>['srgb','hsl'].includes(color.space.id)&&inGamut(color,'srgb');
  function refresh(updateChannels=true){
    const rgb=to(color,'srgb'),clipped=rgb.coords.map(channel=>Math.max(0,Math.min(1,Number(channel))));
    picker.setColor({r:clipped[0]!*255,g:clipped[1]!*255,b:clipped[2]!*255,a:color.alpha??1});
    const direct=canPick();picker.element.hidden=!direct;alphaField.hidden=direct;native.disabled=!direct;
    convert.hidden=direct;root.dataset.colorSpace=color.space.id;
    info.textContent=`${color.space.name}${inGamut(color,'srgb')?'':' · 超出 sRGB'}`;
    swatch.style.background=serialize(color,{inGamut:false});native.value='#'+clipped.map(channel=>Math.round(channel*255).toString(16).padStart(2,'0')).join('');
    alpha.value=alphaNumber.value=round(color.alpha??1);
    alpha.style.setProperty('--css-color-alpha-gradient',`linear-gradient(to right, transparent, ${serialize({...color,alpha:1},{inGamut:false})})`);
    if(updateChannels){
      const projection=to(color,format),enabled=!(format==='srgb'||format==='hsl')||direct;
      channelInputs.forEach((input,index)=>{input.disabled=!enabled;if((input.getRootNode() as Document|ShadowRoot).activeElement!==input)input.value=round(Number(projection.coords[index])*multiplier());});
      channelRanges.forEach((range,index)=>{
        range.disabled=!enabled;const current=Number(projection.coords[index])*multiplier();range.max=String(Math.max(spaces[format].max[index]!,current));range.value=String(current);
        const stops=Array.from({length:13},(_,step)=>{const coords=[...projection.coords] as PlainColorObject['coords'];coords[index]=Number(range.max)*step/12/multiplier();return `${serialize({...projection,coords,alpha:1},{inGamut:false})} ${step/12*100}%`;});
        range.style.setProperty('--css-color-channel-gradient',`linear-gradient(to right, ${stops.join(',')})`);
      });
    }
  }
  function commit(){if(disposed)return;change(serialize(color,{inGamut:false}));refresh();}
  function channels(){
    channelBox.replaceChildren();channelInputs=[];channelRanges=[];
    spaces[format].channels.forEach((name,index)=>{
      const input=document.createElement('input');input.type='number';input.step='any';input.className='hui-input';input.setAttribute('aria-label',`${property} ${name}`);
      const range=document.createElement('input');range.type='range';range.className='css-color-channel-range';range.min='0';range.max=String(spaces[format].max[index]);range.step=String(spaces[format].step[index]);range.setAttribute('aria-label',`${property} ${name} 滑块`);
      const group=document.createElement('div');group.className='css-color-channel';group.append(field(document,name,input),range);input.setAttribute('aria-label',`${property} ${name}`);
      const write=(raw:string)=>{const projection=to(color,format);projection.coords[index]=Number(raw)/multiplier();color=projection;commit();};
      input.addEventListener('input',()=>{if(input.value!==''&&input.validity.valid)write(input.value);});range.addEventListener('input',()=>write(range.value));
      channelInputs.push(input);channelRanges.push(range);channelBox.append(group);
    });
    advanced.element.open=!canPick()||format==='oklch'||format==='p3';refresh();
  }
  native.addEventListener('input',()=>{if(!native.disabled){color={...to(parse(native.value),'srgb'),alpha:color.alpha};commit();}});
  alpha.addEventListener('input',()=>{color.alpha=Number(alpha.value);commit();});
  alphaNumber.addEventListener('input',()=>{if(alphaNumber.value!==''&&alphaNumber.validity.valid){color.alpha=Number(alphaNumber.value);commit();}});
  root.append(heading,picker.element,formats,alphaField,advanced.element);channels();
  registerCleanup?.(()=>{disposed=true;picker.dispose();});return root;
}
