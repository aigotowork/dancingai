/** @aiPurpose Turn user-provided clipboard image files into local image materials without clipboard API permissions. */
import type {Material} from './fixtures';
const maximumImageBytes=5*1024*1024;
/** @aiPurpose Preserve original image bytes as a previewable material. @aiUsage Caller owns paste interception, unique session ID and cancellation; no files are uploaded. */
export async function clipboardImage(file:File,id:number):Promise<Material>{
 if(!file.type.startsWith('image/'))throw Error('剪贴板内容不是图片');if(file.size>maximumImageBytes)throw Error('图片超过 5 MB，请选择较小的图片');
 const content=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('图片读取失败，请重新粘贴'));reader.readAsDataURL(file);});
 const extension=file.type==='image/jpeg'?'jpg':file.type==='image/webp'?'webp':file.type==='image/gif'?'gif':file.type==='image/svg+xml'?'svg':'png';
 return {id:`clipboard-${id}`,kind:'image',name:`粘贴图片 ${id}.${extension}`,detail:`剪贴板图片 · ${Math.max(1,Math.ceil(file.size/1024))} KB`,content};
}
