/** Finite public UI actions for an already visible real comment; launches nothing. */
export async function verifyVisibleCommentMovement({ page, comment, expect, readInvariant }) {
  // The caller reads the original public bundle/session, never injected product state.
  const beforeInvariant = await readInvariant();
  const move = comment.locator(':scope > header[aria-label="移动想法面板"]');
  await expect(move).toBeVisible();
  await expect(move).toBeEnabled();
  const before = await comment.boundingBox();
  if (!before) throw new Error("The original comment is not visible");
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("The finite movement scene needs a declared viewport");
  const firstGrip = await move.boundingBox();
  if (!firstGrip) throw new Error("The original move control has no visible bounds");
  const route = [
    { key: "ArrowLeft", axis: "x", delta: -20, room: before.x },
    { key: "ArrowRight", axis: "x", delta: 20, room: viewport.width - before.x - before.width },
    { key: "ArrowUp", axis: "y", delta: -20, room: before.y },
    {
      key: "ArrowDown",
      axis: "y",
      delta: 20,
      room: viewport.height - firstGrip.y - firstGrip.height,
    },
  ].find((option) => option.room >= 20);
  if (!route) throw new Error("This finite scene needs at least 20px of reachable movement");
  await move.focus();
  await page.keyboard.press(route.key);
  await expect
    .poll(async () => (await comment.boundingBox())?.[route.axis])
    .toBe(before[route.axis] + route.delta);
  const keyed = await comment.boundingBox(),
    grip = await move.boundingBox();
  if (!keyed || !grip) throw new Error("The move control disappeared after keyboard movement");
  const dx =
    keyed.x >= viewport.width - keyed.x - keyed.width
      ? -Math.min(60, keyed.x)
      : Math.min(60, viewport.width - keyed.x - keyed.width);
  const dy =
    keyed.y >= viewport.height - grip.y - grip.height
      ? -Math.min(40, keyed.y)
      : Math.min(40, viewport.height - grip.y - grip.height);
  const x = grip.x + grip.width / 2,
    y = grip.y + grip.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
  } finally {
    await page.mouse.up();
  }
  await expect.poll(async () => (await comment.boundingBox())?.x).toBe(keyed.x + dx);
  await expect.poll(async () => (await comment.boundingBox())?.y).toBe(keyed.y + dy);
  const reached = await move.boundingBox();
  if (!reached) throw new Error("The move control disappeared after pointer movement");
  expect(reached.x).toBeGreaterThanOrEqual(0);
  expect(reached.y).toBeGreaterThanOrEqual(0);
  expect(reached.x + reached.width).toBeLessThanOrEqual(viewport.width);
  expect(reached.y + reached.height).toBeLessThanOrEqual(viewport.height);
  expect(await readInvariant()).toEqual(beforeInvariant);
  return { before, keyboard: keyed, moved: await comment.boundingBox(), invariantPreserved: true };
}
