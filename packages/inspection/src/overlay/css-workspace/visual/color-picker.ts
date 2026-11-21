/** Inline plain-DOM picker: works in both page and extension isolated worlds. */
import Pickr from '@simonwep/pickr';

interface Rgba {r:number;g:number;b:number;a:number}
export function createColorPicker(document:Document,label:string,change:(color:Rgba)=>void) {
  const element=document.createElement('div');element.className='css-color-picker';
  element.setAttribute('role','group');element.setAttribute('aria-label',`${label} 二维调色`);
  const anchor=document.createElement('button');element.append(anchor);
  const picker=Pickr.create({el:anchor,container:element,inline:true,useAsButton:true,showAlways:true,
    autoReposition:false,adjustableNumbers:false,comparison:true,theme:'nano',outputPrecision:4,
    components:{palette:true,hue:true,opacity:true,interaction:{}},
  });
  element.querySelector('.pcr-app')?.setAttribute('role','group');
  const parts=[['saturation','.pcr-palette','饱和度与明度',100],['hue','.pcr-hue','色相',360],['alpha','.pcr-opacity','透明度',1]] as const;
  for(const [part,selector,name,max] of parts){
    const control=element.querySelector<HTMLElement>(selector)!;
    control.dataset.colorPart=part;control.setAttribute('aria-label',`${label} ${name}`);
    control.setAttribute('role','slider');control.setAttribute('aria-valuemin','0');control.setAttribute('aria-valuemax',String(max));
  }
  let ready=false,disposed=false,updating=false,notifying=false,latest:Rgba={r:0,g:0,b:0,a:1};
  function describe(){
    const [h,s,v,a]=picker.getColor().toHSVA();
    const values=[s,h,a];
    parts.forEach(([part,selector],index)=>{
      const control=element.querySelector(selector)!;control.setAttribute('aria-valuenow',String(values[index]));
      control.setAttribute('aria-valuetext',part==='saturation'?`饱和度 ${Math.round(s!)}%，明度 ${Math.round(v!)}%`:part==='hue'?`${Math.round(h!)}°`:`${Math.round(a!*100)}%`);
    });
    const [r,g,b]=picker.getColor().toRGBA();element.style.setProperty('--css-picker-opaque-color',`rgb(${r},${g},${b})`);
  }
  function setColor(color:Rgba){
    latest=color;
    if(!ready||disposed||notifying)return;
    updating=true;
    try{picker.setColor(`rgba(${color.r},${color.g},${color.b},${color.a})`,true);describe();}
    finally{updating=false;}
  }
  picker.on('init',()=>{if(disposed)return;ready=true;setColor(latest);element.dataset.colorReady='true';});
  picker.on('change',(color:Pickr.HSVaColor)=>{
    if(!ready||disposed||updating)return;
    const [r,g,b,a]=color.toRGBA();describe();notifying=true;
    try{change({r:r!,g:g!,b:b!,a:a!});}finally{notifying=false;}
  });
  return {element,setColor,dispose(){if(disposed)return;disposed=true;picker.destroyAndRemove();element.remove();}};
}
