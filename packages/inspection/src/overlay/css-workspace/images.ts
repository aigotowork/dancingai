/** Session image resources. Hosts retain all CSS mutation and compare-restore authority. */
import {createButton} from '@dancingai/ui/dom';
import {field} from './controls.js';
export const cssImageUrl = (url:string) => `url("${url.replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/[\n\r\f]/g,'')}")`;
/** Recognize one serialized URL only; never split gradients, image-set or layers by comma. */
export function singleImage(value:string): string|undefined {
  const match=/^url\(\s*(?:"([^"\\\r\n]*)"|'([^'\\\r\n]*)'|([^"'()\\\s]+))\s*\)$/i.exec(value.trim());
  return match ? match[1]??match[2]??match[3] : undefined;
}
export class CssImages {
  readonly #urls=new Set<string>();
  readonly #applied=new Set<string>();
  constructor(readonly document:Document){}
  create(file:File):string {
    if(!['image/png','image/jpeg','image/gif','image/webp','image/avif'].includes(file.type))throw Error('请选择 PNG、JPEG、GIF、WebP 或 AVIF 图片');
    if(!file.size||file.size>10*1024*1024)throw Error('图片须为 10 MB 以内');
    const url=this.document.defaultView!.URL.createObjectURL(file);this.#urls.add(url);return url;
  }
  applied(values:readonly {value:string}[]):void {for(const url of this.#urls)if(values.some(item=>item.value.includes(url)))this.#applied.add(url);}
  /** Discard never-applied files immediately. Applied files live until the owning lease restores. */
  discard(url:string):void {if(this.#urls.has(url)&&!this.#applied.has(url)){this.document.defaultView!.URL.revokeObjectURL(url);this.#urls.delete(url);}}
  discardValues(values:readonly {value:string}[]):void {for(const url of this.#urls)if(values.some(item=>item.value.includes(url)))this.discard(url);}
  release(preserved:readonly string[]):void {
    for(const url of this.#urls){
      // An overlapping page write may retain our blob. Keep it alive for the Document rather than break it.
      if(this.#applied.has(url)&&preserved.some(name=>name==='background-image'||name.startsWith('--'))){this.#urls.delete(url);this.#applied.delete(url);continue;}
      this.document.defaultView!.URL.revokeObjectURL(url);this.#urls.delete(url);this.#applied.delete(url);
    }
  }
}
export function imageControl(document:Document, value:string, images:CssImages, isCurrent:()=>boolean, change:(value:string)=>void): {element:HTMLElement;dispose():void} {
  const root=document.createElement('div');root.className='css-image-control';let disposed=false,revision=0,pendingUrl:string|undefined;const cancelLoads=new Set<()=>void>();
  const image=document.createElement('img');image.className='css-image-thumbnail';image.alt='背景图片预览';image.hidden=true;
  const status=document.createElement('p');status.className='css-image-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const url=document.createElement('input');url.type='url';url.className='hui-input';url.value=singleImage(value)??'';url.placeholder='https://…';url.setAttribute('aria-label','背景图片 URL');
  const valid=()=>!disposed&&isCurrent();
  async function load(source:string,apply:boolean,local=false) {
    const ticket=++revision;status.textContent='正在读取图片…';
    const probe=document.createElement('img');probe.decoding='async';
    // Decode is bounded in time and decoded area. Late completions cannot change a new target.
    let timer:number|undefined,cancel:()=>void=()=>{};
    try {
      await new Promise<void>((resolve,reject)=>{cancel=()=>reject(Error('图片读取已取消'));cancelLoads.add(cancel);timer=document.defaultView!.setTimeout(()=>reject(Error('图片读取超时')),15000);probe.onload=()=>{if(probe.naturalWidth*probe.naturalHeight>40_000_000)reject(Error('图片尺寸超出 4000 万像素'));else void probe.decode().then(resolve,reject);};probe.onerror=()=>reject(Error('图片加载失败，请检查 URL 或页面 CSP'));probe.src=source;});
      if(probe.naturalWidth*probe.naturalHeight>40_000_000)throw Error('图片尺寸超出 4000 万像素');
      if(!valid()||ticket!==revision){if(local)images.discard(source);return;}
      if(pendingUrl&&pendingUrl!==source)images.discard(pendingUrl);pendingUrl=local?source:undefined;
      image.src=source;image.hidden=false;status.textContent=local?'会话临时图片 · 关闭预览后失效':'';
      if(apply)change(cssImageUrl(source));
    }catch(error){if(local)images.discard(source);if(valid()&&ticket===revision)status.textContent=error instanceof Error?error.message:String(error);}
    finally{cancelLoads.delete(cancel);if(timer!==undefined)document.defaultView!.clearTimeout(timer);probe.onload=probe.onerror=null;probe.removeAttribute('src');}
  }
  const use=createButton(document,{label:'使用 URL',onClick:()=>{
    try{const parsed=new URL(url.value,document.baseURI);if(!['https:','http:'].includes(parsed.protocol))throw Error('请输入 HTTP 或 HTTPS 图片 URL');void load(parsed.href,true);}
    catch(error){status.textContent=error instanceof Error?error.message:String(error);}
  }});
  const file=document.createElement('input');file.type='file';file.accept='image/png,image/jpeg,image/gif,image/webp,image/avif';file.setAttribute('aria-label','选择背景图片');
  file.addEventListener('change',()=>{const selected=file.files?.[0];if(!selected||!valid())return;try{void load(images.create(selected),true,true);}catch(error){status.textContent=error instanceof Error?error.message:String(error);}file.value='';});
  const remove=createButton(document,{label:'移除图片',onClick:()=>{revision++;image.hidden=true;image.removeAttribute('src');url.value='';status.textContent='';if(pendingUrl)images.discard(pendingUrl);pendingUrl=undefined;change('none');}});
  root.append(image,field(document,'背景图片 URL',url),use,file,remove,status);
  const original=singleImage(value);if(original)void load(original,false);
  else if(value!=='none')status.textContent='渐变 / 多层背景 · 使用原值编辑';
  return {element:root,dispose(){disposed=true;revision++;for(const cancel of cancelLoads)cancel();cancelLoads.clear();image.removeAttribute('src');}};
}
