/** Page-local paint belongs below every movable tool surface, including its controls. */
export const INSPECTION_LAYERS = Object.freeze({
  highlight: 2_147_482_999,
  // Active structure labels/summaries stay readable above pointer-transparent selection paint.
  structure: 2_147_483_000,
  tools: 2_147_483_001,
});

/** Selected, hovered and focused components share one visual language. */
export const COMPONENT_OUTLINE = Object.freeze({
  width: 2,
  labelHeight: 20,
  color: "#1677ff",
  fill: "rgba(22, 119, 255, 0.10)",
});
