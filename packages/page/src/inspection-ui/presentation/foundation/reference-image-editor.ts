/** @aiPurpose Own explicit pasted image decoding, preview URLs and a bounded comment image draft. */
import {createBrowserId} from '@dancingai/ui/dom';
import {createButton, createDisclosure, createSurface} from "@dancingai/ui/dom";
import {installStyles} from "@dancingai/ui/styles";
import { REFERENCE_IMAGE_LIMITS, isReferenceImageDrafts, type ReferenceImageDraft } from "@dancingai/inspection-contracts/protocol";

export interface ReferenceImageEditor {
  /** Explicit submission read; bytes never enter default presentation snapshots. */
  freeze(): readonly ReferenceImageDraft[];
  setDisabled(value: boolean): void;
  reset(images?: readonly ReferenceImageDraft[]): void;
  dispose(): void;
}
/** @aiPurpose Attach one image draft to a focused comment textarea. @aiUsage Dispose with the editor/target; onChange supplies immutable original bytes for the same comment mutation. */
export function mountReferenceImageEditor(textarea: HTMLTextAreaElement, container: HTMLElement, options: {
  images?: readonly ReferenceImageDraft[];
  onChange?(images: readonly ReferenceImageDraft[]): void;
  onBusy?(busy: boolean): void;
} = {}): ReferenceImageEditor {
  const doc = container.ownerDocument;
  const root = container.getRootNode();
  const styleLease = installStyles(root.nodeType === 11 && "host" in root ? root as ShadowRoot : doc);
  const section = createSurface(doc, {density: "compact"}); section.setAttribute("role", "region"); section.setAttribute("aria-label", "用户参考图片"); section.dataset.referenceImages = "";
  const line = doc.createElement("div"), info = doc.createElement("span"), count = doc.createElement("small"), addButton = createButton(doc, {label: "添加参考图", variant: "quiet"}), error = doc.createElement("p"), list = doc.createElement("div"), picker = doc.createElement("input");
  line.style.cssText = "display:flex;align-items:center;gap:6px;font-size:12px;color:inherit";
  info.textContent = "粘贴图片或"; addButton.type = "button"; addButton.textContent = "添加参考图";
  addButton.title = "用户提供的参考图，与现场截图分开保存。最多4张PNG、JPEG或WebP，每张2 MiB，总共6 MiB。";
  addButton.onclick = () => picker.click(); picker.hidden = true;
  count.style.marginLeft = "auto"; line.append(info, addButton, count);
  error.setAttribute("role", "alert"); picker.type = "file"; picker.accept = "image/png,image/jpeg,image/webp"; picker.multiple = true; picker.setAttribute("aria-label", "添加参考图片");
  section.append(line, picker, error, list); container.append(section);
  let images: readonly ReferenceImageDraft[] = [], urls: string[] = [], generation = 0, disposed = false, disabled = false, busy = false;
  function release() { for (const url of urls) URL.revokeObjectURL(url); urls = []; }
  function render() {
    release(); list.replaceChildren();
    count.textContent = images.length ? `${images.length}/4 张 · ${(images.reduce((n,i) => n+i.byteLength,0)/1048576).toFixed(2)} MiB` : "";
    error.hidden = !error.textContent;
    addButton.disabled = disabled || busy;
    picker.disabled = disabled || busy;
    for (const image of images) {
      const bytes = Uint8Array.from(atob(image.base64), c => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], {type: image.mediaType})); urls.push(url);
      const row = doc.createElement("div"), disclosure = createDisclosure(doc, {summary: "", variant: "plain"}), details = disclosure.element, summary = disclosure.summary, thumb = doc.createElement("img"), preview = doc.createElement("img"), remove = createButton(doc, {label: "删除参考图", variant: "quiet"});
      thumb.src = preview.src = url; thumb.alt = `参考图：${image.name}`; preview.alt = `${image.name} 原图预览`;
      thumb.style.cssText = "max-width:96px;max-height:72px;object-fit:contain"; preview.style.cssText = "max-width:100%;height:auto";
      summary.append(thumb, doc.createTextNode(`${image.name} · ${image.width}×${image.height} · 预览`)); disclosure.content.append(preview);
      remove.type = "button"; remove.textContent = "删除参考图"; remove.disabled = disabled || busy;
      remove.onclick = () => { if (disabled || busy) return; images = images.filter(item => item.id !== image.id); options.onChange?.(structuredClone(images)); render(); };
      row.style.cssText = "margin-top:8px;font-size:12px";
      summary.style.cssText = "display:flex;align-items:center;gap:6px;cursor:pointer;overflow-wrap:anywhere";
      row.append(details, remove); list.append(row);
    }
  }
  async function add(files: File[]) {
    if (disposed || disabled || busy || files.length === 0) return;
    const current = ++generation; busy = true; options.onBusy?.(true); error.textContent = ""; render();
    try {
      if (images.length + files.length > REFERENCE_IMAGE_LIMITS.count) throw new Error("最多添加4张参考图片。");
      if (images.reduce((n,i) => n+i.byteLength,0) + files.reduce((n,f) => n+f.size,0) > REFERENCE_IMAGE_LIMITS.totalBytes) throw new Error("参考图片总大小不能超过6 MiB。");
      const added: ReferenceImageDraft[] = [];
      for (const file of files) {
        if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size === 0 || file.size > REFERENCE_IMAGE_LIMITS.bytesPerImage) throw new Error("请选择不超过2 MiB的PNG、JPEG或WebP图片。");
        const bitmap = await createImageBitmap(file);
        const {width, height} = bitmap; bitmap.close();
        if (width < 1 || height < 1 || width > REFERENCE_IMAGE_LIMITS.dimension || height > REFERENCE_IMAGE_LIMITS.dimension || width * height > REFERENCE_IMAGE_LIMITS.pixels) throw new Error("图片尺寸超过8192边长或16MP限制。");
        const bytes = new Uint8Array(await file.arrayBuffer()); let binary = "";
        for (let at = 0; at < bytes.length; at += 16384) binary += String.fromCharCode(...bytes.subarray(at, at+16384));
        added.push({id: `ref-${createBrowserId()}`, role: "user-reference", name: file.name.replace(/[\u0000-\u001f]/g, "").trim().slice(0,256) || "参考图片", mediaType: file.type as ReferenceImageDraft["mediaType"], byteLength: bytes.length, width, height, base64: btoa(binary)});
      }
      if (disposed || current !== generation || disabled) return;
      images = [...images, ...added]; options.onChange?.(structuredClone(images));
    } catch (cause) { if (!disposed && current === generation) error.textContent = cause instanceof Error ? `未添加图片：${cause.message} 原草稿已保留。` : "图片无法解码，原草稿已保留。"; }
    finally { if (!disposed && current === generation) { busy = false; options.onBusy?.(false); render(); } }
  }
  function paste(event: ClipboardEvent) {
    const files = Array.from(event.clipboardData?.items ?? []).filter(item => item.kind === "file" && item.type.startsWith("image/")).map(item => item.getAsFile()).filter((file): file is File => file !== null);
    if (!files.length) return;
    event.preventDefault(); void add(files);
  }
  textarea.addEventListener("paste", paste);
  picker.onchange = () => { void add(Array.from(picker.files ?? [])); picker.value = ""; };
  function reset(next: readonly ReferenceImageDraft[] = []) { if (!isReferenceImageDrafts(next)) throw new TypeError("Invalid reference image draft"); generation++; busy = false; options.onBusy?.(false); images = structuredClone(next); error.textContent = ""; render(); }
  reset(options.images);
  return {
    freeze() { if (busy) throw new Error("请等待参考图片读取完成。"); return structuredClone(images); },
    setDisabled(value) { disabled = value; if (value && busy) { generation++; busy = false; options.onBusy?.(false); } render(); },
    reset,
    dispose() { disposed = true; generation++; textarea.removeEventListener("paste", paste); release(); section.remove(); styleLease.release(); },
  };
}
