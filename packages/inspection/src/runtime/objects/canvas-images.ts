/** Region captures preserve visible scene pixels; isolated exports belong to each engine. */
import {ObjectInspectionError, type ObjectBounds} from './contracts.js';

export async function cropCanvasObject(element: HTMLElement, dataUrl: string, box: ObjectBounds): Promise<string> {
  const document = element.ownerDocument, surface = element.getBoundingClientRect();
  if (surface.width <= 0 || surface.height <= 0) throw new ObjectInspectionError('UNAVAILABLE', 'Canvas has no measurable surface');
  const image = new document.defaultView!.Image(); image.src = dataUrl; await image.decode();
  const scaleX = image.naturalWidth / surface.width, scaleY = image.naturalHeight / surface.height;
  const x = Math.max(0, Math.floor((box.x - surface.x) * scaleX)), y = Math.max(0, Math.floor((box.y - surface.y) * scaleY));
  const right = Math.min(image.naturalWidth, Math.ceil((box.x + box.width - surface.x) * scaleX));
  const bottom = Math.min(image.naturalHeight, Math.ceil((box.y + box.height - surface.y) * scaleY));
  const width = right - x, height = bottom - y;
  if (![x,y,width,height].every(Number.isFinite) || width <= 0 || height <= 0) throw new ObjectInspectionError('UNAVAILABLE', 'Object is outside the canvas surface');
  if (width * height > 16_000_000) throw new ObjectInspectionError('LIMIT', 'Object capture exceeds pixel budget');
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new ObjectInspectionError('UNAVAILABLE', 'Browser cannot crop canvas pixels');
    context.drawImage(image, x, y, width, height, 0, 0, width, height);
    return canvas.toDataURL('image/png');
  } finally {canvas.width = 0; canvas.height = 0;}
}
