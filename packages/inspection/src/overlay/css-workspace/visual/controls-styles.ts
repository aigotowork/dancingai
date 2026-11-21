/** Appended by the workspace style owner; no document-level styles or registrations. */
export const cssVisualControlStyles = `
.css-workspace {
  --css-visual-gap:6px;--css-visual-tight:3px;--css-visual-line:1px;--css-visual-focus:2px;
  --css-visual-radius:4px;--css-visual-text:11px;--css-visual-code:10px;--css-visual-target:32px;
  --css-visual-tile:76px;--css-visual-mini-height:38px;--css-visual-demo-height:120px;
  --css-visual-child-width:32px;--css-visual-child-height:24px;--css-visual-mini-child-width:12px;--css-visual-mini-child-height:10px;
  --css-visual-border:6px;--css-visual-mini-border:4px;--css-visual-border-width:76px;--css-visual-border-height:60px;
  --css-visual-mini-border-width:38px;--css-visual-mini-border-height:26px;--css-visual-curve-height:170px;
  --css-visual-dot-size:16px;--css-visual-motion-height:28px;--css-visual-position-inset:12%;
  --css-visual-accent:var(--hui-accent,#2563eb);--css-visual-surface:var(--hui-surface,#fff);
  --css-visual-muted:var(--hui-muted,#64748b);--css-visual-stroke:var(--hui-border,#cbd5e1);
  --css-visual-text-color:var(--hui-text,#0f172a);
  --css-visual-fill:color-mix(in srgb,var(--css-visual-accent) 12%,var(--css-visual-surface));
}
.css-workspace :is(.css-visual-layout,.css-visual-easing){display:grid;gap:var(--css-visual-gap);min-width:0;width:100%;flex-basis:100%;color:var(--css-visual-text-color)}
.css-workspace .css-visual-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,var(--css-visual-tile)),1fr));gap:var(--css-visual-tight);min-width:0}
.css-workspace .css-visual-option{display:grid;justify-items:stretch;gap:var(--css-visual-tight);min-width:0;padding:var(--css-visual-tight);border:var(--css-visual-line) solid var(--css-visual-stroke);border-radius:var(--css-visual-radius);background:var(--css-visual-surface);color:inherit;font:inherit;cursor:pointer;touch-action:manipulation}
.css-workspace .css-visual-option[aria-checked=true]{border-color:var(--css-visual-accent);box-shadow:inset 0 0 0 var(--css-visual-line) var(--css-visual-accent);background:var(--css-visual-fill)}
.css-workspace .css-visual-option[aria-checked=true] .css-visual-option-label::before{content:'✓ ';color:var(--css-visual-accent)}
.css-workspace :is(.css-visual-option,.css-visual-demo-mode,.css-visual-bezier-handle,.css-scalar-range):focus-visible{outline:var(--css-visual-focus) solid var(--css-visual-accent);outline-offset:var(--css-visual-line)}
.css-workspace .css-visual-option-label{font-size:var(--css-visual-text);line-height:1.3;overflow-wrap:anywhere}
.css-workspace .css-visual-option code{font:var(--css-visual-code)/1.3 var(--hui-mono,monospace);overflow-wrap:anywhere;color:var(--css-visual-muted)}
.css-workspace .css-visual-stage{--css-visual-item-width:var(--css-visual-child-width);--css-visual-item-height:var(--css-visual-child-height);position:relative;contain:layout paint;isolation:isolate;box-sizing:border-box;min-width:0;width:100%;height:var(--css-visual-demo-height);overflow:hidden;background:var(--css-visual-fill);border:var(--css-visual-line) solid var(--css-visual-stroke);border-radius:var(--css-visual-radius);padding:var(--css-visual-gap);color:var(--css-visual-accent)}
.css-workspace .css-visual-stage-mini{--css-visual-item-width:var(--css-visual-mini-child-width);--css-visual-item-height:var(--css-visual-mini-child-height);height:var(--css-visual-mini-height);padding:var(--css-visual-tight);border-color:transparent}
.css-workspace .css-visual-layout-subject{display:flex;position:relative;align-items:flex-start;gap:var(--css-visual-tight);width:100%;height:100%;min-width:0;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));box-sizing:border-box}
.css-workspace .css-visual-layout-item{display:inline-flex;box-sizing:border-box;align-items:center;justify-content:center;min-width:0;flex:none;width:var(--css-visual-item-width);height:var(--css-visual-item-height);color:var(--css-visual-surface);background:var(--css-visual-accent);border-radius:var(--css-visual-radius);font:var(--css-visual-text)/1 var(--hui-mono,monospace);vertical-align:top}
.css-workspace .css-visual-stage-mini .css-visual-layout-item{font-size:0;border-radius:var(--css-visual-line)}
.css-workspace .css-visual-stage[data-kind=display][data-value=block] .css-visual-layout-item{display:flex}
.css-workspace .css-visual-stage[data-kind=display]:is([data-value=inline],[data-value=inline-block]) .css-visual-layout-subject{width:calc(2 * (var(--css-visual-item-width) + var(--css-visual-tight)));height:auto;font-size:0;line-height:0}
.css-workspace .css-visual-stage[data-kind=display]:is([data-value=inline],[data-value=inline-block]) .css-visual-layout-item{margin-inline-end:var(--css-visual-tight)}
.css-workspace .css-visual-stage[data-kind=display][data-value=inline-block] .css-visual-layout-subject{outline:var(--css-visual-line) dashed currentColor;outline-offset:var(--css-visual-line)}
.css-workspace .css-visual-stage[data-kind=flex-wrap] .css-visual-layout-subject{width:55%;align-content:flex-start}
.css-workspace .css-visual-stage[data-kind=align-content] .css-visual-layout-subject{flex-wrap:wrap}
.css-workspace .css-visual-stage[data-kind=align-content] .css-visual-layout-item{width:42%}
.css-workspace .css-visual-stage[data-kind=align-items] .css-visual-layout-item{height:auto;min-height:var(--css-visual-item-height)}
.css-workspace .css-visual-stage[data-kind=align-items] .css-visual-layout-item:nth-child(even){min-height:calc(var(--css-visual-item-height) * 1.6)}
.css-workspace .css-visual-stage[data-kind=align-items] .css-visual-layout-subject[style*=stretch] .css-visual-layout-item{align-self:auto}
.css-workspace .css-visual-stage[data-kind=position] .css-visual-position-item{inset-block-start:var(--css-visual-position-inset);inset-inline-start:var(--css-visual-position-inset)}
.css-workspace .css-visual-stage[data-kind=box-sizing] .css-visual-layout-subject{width:75%;height:75%;padding:var(--css-visual-gap);border:var(--css-visual-mini-border) solid var(--css-visual-muted)}
.css-workspace .css-visual-stage[data-kind^=overflow] .css-visual-layout-subject{width:70%;height:75%;border:var(--css-visual-line) dashed var(--css-visual-muted)}
.css-workspace .css-visual-stage[data-kind^=overflow] .css-visual-layout-item{width:45%;height:130%}
.css-workspace .css-visual-stage[data-kind=border]{display:grid;place-items:center}
.css-workspace .css-visual-stage[data-kind=border] .css-visual-layout-subject{width:var(--css-visual-border-width);height:var(--css-visual-border-height);border:var(--css-visual-border) solid currentColor;display:block}
.css-workspace .css-visual-stage-mini[data-kind=border] .css-visual-layout-subject{width:var(--css-visual-mini-border-width);height:var(--css-visual-mini-border-height);border-width:var(--css-visual-mini-border)}
.css-workspace .css-visual-stage[data-kind=border] .css-visual-layout-item{display:none}
.css-workspace .css-visual-caption{display:flex;align-items:center;justify-content:space-between;gap:var(--css-visual-gap);font-size:var(--css-visual-text);color:var(--css-visual-muted);flex-wrap:wrap}
.css-workspace :is(.css-visual-demo-modes,.css-visual-motion-actions){display:flex;gap:var(--css-visual-tight);flex-wrap:wrap}
.css-workspace .css-visual-demo-mode{box-sizing:border-box;min-height:var(--css-visual-target);padding:var(--css-visual-tight) var(--css-visual-gap);border:var(--css-visual-line) solid var(--css-visual-stroke);border-radius:var(--css-visual-radius);background:var(--css-visual-surface);color:inherit;font:inherit;cursor:pointer;touch-action:manipulation}
.css-workspace .css-visual-demo-mode[aria-pressed=true]{border-color:var(--css-visual-accent);background:var(--css-visual-fill)}
.css-workspace .css-visual-current{font:var(--css-visual-text)/1.4 var(--hui-mono,monospace);overflow-wrap:anywhere;min-width:0;color:var(--css-visual-muted)}
.css-workspace .css-visual-select-fallback{font-size:var(--css-visual-text);min-width:0}
.css-workspace .css-visual-select-fallback select{width:100%;margin-block-start:var(--css-visual-tight)}
.css-workspace .css-visual-bezier{display:block;box-sizing:border-box;width:100%;height:var(--css-visual-curve-height);overflow:hidden;border:var(--css-visual-line) solid var(--css-visual-stroke);border-radius:var(--css-visual-radius);background:var(--css-visual-fill)}
.css-workspace .css-visual-bezier-axis{fill:none;stroke:var(--css-visual-stroke);stroke-width:1;stroke-dasharray:3 3}
.css-workspace .css-visual-bezier-guide{fill:none;stroke:var(--css-visual-muted);stroke-width:1}
.css-workspace .css-visual-bezier-path{fill:none;stroke:var(--css-visual-accent);stroke-width:2}
.css-workspace .css-visual-bezier-handle{cursor:grab;touch-action:none;outline:none}
.css-workspace .css-visual-bezier-handle:active{cursor:grabbing}
.css-workspace .css-visual-bezier-target{fill:transparent;stroke:none;pointer-events:all}
.css-workspace .css-visual-bezier-point{fill:var(--css-visual-surface);stroke:var(--css-visual-accent);stroke-width:3;pointer-events:none}
.css-workspace .css-visual-bezier-handle:focus-visible .css-visual-bezier-point{fill:var(--css-visual-accent);stroke:var(--css-visual-text-color)}
.css-workspace .css-visual-bezier-channels{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--css-visual-tight);min-width:0}
.css-workspace .css-visual-coordinate{display:grid;gap:var(--css-visual-tight);min-width:0;font-size:var(--css-visual-text)}
.css-workspace .css-visual-coordinate .hui-input{width:100%}
.css-workspace .css-value-control .css-visual-easing-preset{width:100%}
.css-workspace .css-visual-motion{display:grid;gap:var(--css-visual-gap);min-width:0}
.css-workspace .css-visual-motion-ends{display:flex;justify-content:space-between;gap:var(--css-visual-gap);font-size:var(--css-visual-text);color:var(--css-visual-muted)}
.css-workspace .css-visual-motion-track{position:relative;box-sizing:border-box;height:var(--css-visual-motion-height);width:100%;border-block-end:var(--css-visual-line) solid var(--css-visual-stroke);overflow:hidden}
.css-workspace .css-visual-motion-dot{position:absolute;inset-inline-start:0;inset-block-start:var(--css-visual-tight);display:block;box-sizing:border-box;width:var(--css-visual-dot-size);height:var(--css-visual-dot-size);border-radius:50%;background:var(--css-visual-accent)}
.css-workspace .css-visual-motion-status{font-size:var(--css-visual-text);color:var(--css-visual-muted)}
.css-workspace .css-scalar-drag{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:var(--css-visual-tight);flex-basis:100%;min-width:0}
.css-workspace .css-scalar-range{width:100%;min-width:0;margin:0;min-height:var(--css-visual-target);accent-color:var(--css-visual-accent);touch-action:pan-y}
.css-workspace .css-scalar-bounds{grid-column:1/-1;display:flex;justify-content:space-between;gap:var(--css-visual-gap);font:var(--css-visual-code)/1.3 var(--hui-mono,monospace);color:var(--css-visual-muted)}
.css-workspace :is(.css-visual-bezier,.css-visual-bezier-channels)[hidden]{display:none}
@media (prefers-reduced-motion:reduce){.css-workspace :is(.css-visual-layout-item,.css-visual-motion-dot){transition:none}}
`;
