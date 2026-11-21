/** Bounded translation and pixel evidence; no resizing, overlap trimming or design verdict. */
export function comparePixels(reference, candidate, {shift = 4, tolerance = 24} = {}) {
  if (!Number.isInteger(shift) || shift < 0 || shift > 16 || !Number.isFinite(tolerance) || tolerance < 0 || tolerance > 255) throw Error('shift must be 0..16 integer; tolerance must be 0..255');
  for (const image of [reference,candidate]) if (!Number.isInteger(image.width) || image.width < 1 || !Number.isInteger(image.height) || image.height < 1 || image.data.length !== image.width*image.height*4) throw Error('Invalid RGBA image');
  const width = Math.max(reference.width, candidate.width), height = Math.max(reference.height, candidate.height);
  const sample = (image, x, y) => x < 0 || y < 0 || x >= image.width || y >= image.height ? null : (y * image.width + x) * 4;
  const difference = (a, b) => {
    if (a === null || b === null) return 255;
    let maximum = 0;
    for (let channel = 0; channel < 3; channel++) {
      const left = reference.data[a + channel] * reference.data[a + 3] / 255 + 255 - reference.data[a + 3];
      const right = candidate.data[b + channel] * candidate.data[b + 3] / 255 + 255 - candidate.data[b + 3];
      maximum = Math.max(maximum, Math.abs(left - right));
    }
    return maximum;
  };
  // Compare the full union, including uncovered borders, for every offset.
  const measure = (dx, dy, stride, paint = false) => {
    const left = Math.min(0, dx), top = Math.min(0, dy);
    const right = Math.max(reference.width, dx + candidate.width), bottom = Math.max(reference.height, dy + candidate.height);
    const outputWidth = right - left, outputHeight = bottom - top;
    const pixels = paint ? new Uint8ClampedArray(outputWidth * outputHeight * 4) : undefined;
    let total = 0, changed = 0, sum = 0, overlapSum = 0, overlapCount = 0, bounds;
    for (let y = top; y < bottom; y += stride) for (let x = left; x < right; x += stride) {
      const a = sample(reference, x, y), b = sample(candidate, x - dx, y - dy);
      if (a === null && b === null) continue;
      const delta = difference(a, b), differs = delta > tolerance;
      total++; sum += delta;
      if (a !== null && b !== null) {overlapSum += delta; overlapCount++;}
      if (differs) {
        changed++;
        bounds = bounds ? {left:Math.min(bounds.left,x),top:Math.min(bounds.top,y),right:Math.max(bounds.right,x+1),bottom:Math.max(bounds.bottom,y+1)} : {left:x,top:y,right:x+1,bottom:y+1};
      }
      if (pixels) {
        const offset = ((y - top) * outputWidth + x - left) * 4;
        pixels.set(differs ? [225, 40, 90, 255] : [240, 240, 240, 255], offset);
      }
    }
    return {ratio:changed / total, meanChannelDifference:sum / total, overlapMean:overlapCount ? overlapSum/overlapCount : 255, changed, total, bounds:bounds ?? null, width:outputWidth,height:outputHeight,pixels};
  };
  const raw = measure(0, 0, 1);
  // Find translation on overlapping pixels; the final reported metric still includes ALL borders.
  let best = {dx:0,dy:0,score:measure(0,0,Math.max(1,Math.floor(Math.min(width,height)/160))).overlapMean};
  const stride = Math.max(1,Math.floor(Math.min(width,height)/160));
  for (let dy = -shift; dy <= shift; dy++) for (let dx = -shift; dx <= shift; dx++) {
    const score = measure(dx,dy,stride).overlapMean;
    if (score < best.score || (score === best.score && Math.abs(dx)+Math.abs(dy) < Math.abs(best.dx)+Math.abs(best.dy))) best = {dx,dy,score};
  }
  const aligned = measure(best.dx,best.dy,1,true);
  const {pixels,...metrics} = aligned;
  const {pixels:unused,...rawMetrics} = raw;
  return {referenceSize:{width:reference.width,height:reference.height},candidateSize:{width:candidate.width,height:candidate.height},offset:{x:best.dx,y:best.dy},tolerance,searchRadius:shift,raw:rawMetrics,aligned:metrics,diff:pixels};
}
