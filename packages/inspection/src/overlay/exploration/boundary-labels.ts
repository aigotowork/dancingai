/** Keyed semantic names, optional overview labels and one active disclosure; bodies stay transparent. */
import type { Rect } from "@dancingai/inspection-contracts/values";
import { createButton, createSurface } from "@dancingai/ui/dom";
import type { ExplorationNode } from "./contracts.js";
import { COMPONENT_OUTLINE } from "../browser/presentation.js";

type Boundary = { component: ExplorationNode; box: Readonly<Rect> };
type Summary = { nodeId: string; state: readonly string[]; events: readonly string[] };
let nextTooltipId = 0;

export function createBoundaryLabels(options: {
  document: Document;
  layer: HTMLElement;
  componentIds: boolean;
  noun: string;
  iconButton(
    label: string,
    icon: "focus" | "minus" | "plus",
    action: () => void,
  ): HTMLButtonElement;
  obstacles?(): readonly Rect[];
  selectOnClick?: boolean;
  focus(id: string): void;
  less(): void;
  more(): void;
  canReduceDepth(): boolean;
  preview(id: string, immediate: boolean): void;
  readSummary?(id: string): Promise<Summary | undefined>;
}) {
  const { document, layer } = options;
  const window = document.defaultView;
  if (!window) throw new Error("Boundary labels require a browser document");
  const entries = new Map<string, ReturnType<typeof createEntry>>();
  const connectors = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  connectors.classList.add("exploration-label-connectors"); connectors.setAttribute("aria-hidden", "true");
  let active: ReturnType<typeof createEntry> | undefined;
  let current: ReturnType<typeof createEntry> | undefined;
  let revision = 0,
    summaryBusy = false,
    touching = false;
  let pendingSummary: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function close() {
    revision++;
    clearTimeout(timer);
    pendingSummary = undefined;
    touching = false;
    if (!active) return;
    active.region.removeAttribute("data-open");
    active.label.setAttribute("aria-expanded", "false");
    active.label.removeAttribute("aria-describedby");
    active.details.hidden = true;
    active = undefined;
  }
  async function readSummary(entry: ReturnType<typeof createEntry>, ticket: number) {
    if (!options.readSummary || ticket !== revision || active !== entry) return;
    if (summaryBusy) {
      pendingSummary = () => void readSummary(entry, ticket);
      return;
    }
    summaryBusy = true;
    entry.details.replaceChildren(entry.title, entry.source);
    try {
      const summary = await options.readSummary(entry.node.id);
      if (!summary || ticket !== revision || active !== entry || summary.nodeId !== entry.node.id)
        return;
      for (const [heading, lines] of [
        ["状态", summary.state],
        ["相关事件", summary.events],
      ] as const) {
        const title = document.createElement("h4");
        title.textContent = heading;
        entry.details.append(title);
        for (const line of lines.slice(0, 4)) {
          const text = document.createElement("p");
          text.textContent = line.slice(0, 200);
          entry.details.append(text);
        }
      }
    } catch {
      if (ticket === revision && active === entry) {
        const text = document.createElement("p");
        text.textContent = "摘要暂不可读。";
        entry.details.append(text);
      }
    } finally {
      summaryBusy = false;
      const next = pendingSummary;
      pendingSummary = undefined;
      next?.();
    }
  }
  function open(entry: ReturnType<typeof createEntry>, immediate: boolean) {
    if (current !== entry) show(entry.node.id);
    if (active === entry) {
      if (immediate && entry.details.hidden) {
        clearTimeout(timer);
        entry.details.hidden = false;
        entry.label.setAttribute("aria-describedby", entry.details.id);
        void readSummary(entry, revision);
      }
      return;
    }
    close();
    active = entry;
    entry.region.dataset.open = "true";
    entry.label.setAttribute("aria-expanded", "true");
    const ticket = revision;
    const showDetails = () => {
      if (ticket !== revision || active !== entry) return;
      entry.details.hidden = false;
      entry.label.setAttribute("aria-describedby", entry.details.id);
      void readSummary(entry, ticket);
    };
    if (immediate) showDetails();
    else timer = setTimeout(showDetails, 300);
  }
  function createEntry(initial: Boundary) {
    const nodeId = initial.component.id;
    const outline = document.createElement("div");
    const connector = document.createElementNS("http://www.w3.org/2000/svg", "line");
    connector.setAttribute("data-hidden", ""); connectors.append(connector);
    outline.className = "box";
    outline.dataset.nodeId = nodeId;
    if (options.componentIds) outline.dataset.componentId = nodeId;
    const region = createSurface(document, {
      density: "compact",
      className: "exploration-boundary",
    });
    const line = document.createElement("div");
    line.className = "exploration-label-line";
    const role = document.createElement("span");
    role.className = "exploration-label-role";
    role.textContent = "预览";
    role.hidden = true;
    const label = createButton(document, { label: "", variant: "quiet" });
    label.classList.add("name", "exploration-label");
    label.setAttribute("aria-expanded", "false");
    const actions = document.createElement("div");
    actions.className = "exploration-label-actions";
    const details = document.createElement("div");
    details.className = "exploration-label-details";
    details.setAttribute("role", "tooltip");
    details.setAttribute("aria-label", `${options.noun}检查摘要`);
    details.id = `exploration-label-${++nextTooltipId}`;
    details.hidden = true;
    const title = document.createElement("strong"),
      source = document.createElement("small");
    details.append(title, source);
    const run = (action: () => void) => () => {
      if (outline.isConnected && entries.get(nodeId)?.outline === outline) action();
    };
    const focus = options.iconButton(
      "聚焦",
      "focus",
      run(() => options.focus(nodeId)),
    );
    const reduceDepth = options.iconButton("深度 −", "minus", run(options.less));
    actions.append(focus, reduceDepth, options.iconButton("深度 +", "plus", run(options.more)));
    line.append(role, label, actions);
    region.append(line, details);
    outline.append(region);
    const entry = {
      outline,
      connector,
      region,
      line,
      label,
      role,
      details,
      title,
      source,
      node: initial.component,
      update({ component, box }: Boundary) {
        entry.node = component;
        reduceDepth.disabled = !options.canReduceDepth();
        // Values here are supplied viewport geometry, not presentation constants.
        outline.style.left = `${box.x}px`;
        outline.style.top = `${box.y}px`;
        outline.style.width = `${box.width}px`;
        outline.style.height = `${box.height}px`;
        const identity = component.shortLabel ?? component.label;
        const short = identity.length > 48 ? `${identity.slice(0, 47)}…` : identity;
        if (label.textContent !== short) label.textContent = short;
        label.setAttribute("aria-label", short);
        // UI titles are replaced by this keyboard/touch-accessible local disclosure.
        label.removeAttribute("title");
        if (title.textContent !== component.label) title.textContent = component.label;
        source.textContent = component.source
          ? `${component.source.file}:${component.source.line}`
          : "";
        source.hidden = !component.source;
        focus.setAttribute("aria-label", `聚焦 ${short}`);
        focus.title = `聚焦 ${short}`;
      },
    };
    label.onpointerenter = () => options.preview(nodeId, false);
    region.onpointerdown = (event) => {
      touching = event.pointerType === "touch";
    };
    label.onfocus = () => options.preview(nodeId, true);
    label.onclick = () => options.selectOnClick ? options.focus(nodeId) : options.preview(nodeId, true);
    region.onpointerleave = (event) => {
      if (
        event.pointerType !== "touch" &&
        !touching &&
        active === entry &&
        !region.contains((region.getRootNode() as ShadowRoot).activeElement)
      )
        close();
    };
    region.addEventListener("focusout", (event) => {
      if (!touching && !region.contains(event.relatedTarget as Node | null) && active === entry)
        close();
    });
    region.onkeydown = (event) => {
      touching = false;
      if (event.key === "Escape") {
        close();
        event.stopPropagation();
      }
    };
    return entry;
  }
  const outside = (event: PointerEvent) => {
    if (active && !event.composedPath().includes(active.region)) close();
  };
  document.addEventListener("pointerdown", outside, true);
  function show(id: string | undefined) {
    const next = id ? entries.get(id) : undefined;
    if (current === next) return;
    close();
    current?.region.removeAttribute("data-current");
    current = next;
    if (current) current.region.dataset.current = "true";
  }
  return {
    update(boundaries: readonly Boundary[], state: {currentId?: string | undefined; selectedId?: string | undefined; hostSelection?: boolean; allLabels?: boolean} = {}) {
      if (!connectors.isConnected) layer.prepend(connectors);
      const used = new Set(boundaries.map((item) => item.component.id));
      for (const [id, entry] of entries)
        if (!used.has(id)) {
          if (active === entry) close();
          if (current === entry) current = undefined;
          entry.outline.remove();
          entry.connector.remove();
          entries.delete(id);
        }
      for (const boundary of boundaries) {
        let entry = entries.get(boundary.component.id);
        if (!entry) {
          entry = createEntry(boundary);
          entries.set(boundary.component.id, entry);
          layer.append(entry.outline);
        }
        entry.update(boundary);
        const selected = boundary.component.id === state.selectedId;
        const preview = boundary.component.id === state.currentId && !selected;
        // Only a confirmed selection may use selected paint. Hover/focus are preview.
        entry.outline.toggleAttribute("data-emphasis", selected && !state.hostSelection);
        entry.outline.toggleAttribute("data-preview", preview);
        entry.role.hidden = !preview;
        entry.outline.toggleAttribute("data-host-selected", !!state.hostSelection && boundary.component.id === state.selectedId);
        entry.region.toggleAttribute("data-labeled", !!state.allLabels);
      }
      show(state.currentId);
      // Coincident wrapper/fragment coverage is one stroke, never a stack of borders.
      const strokes = new Map<string, ReturnType<typeof createEntry>>();
      for (const {component, box} of boundaries) {
        const entry = entries.get(component.id)!;
        entry.outline.removeAttribute("data-coincident");
        const key = `${box.x},${box.y},${box.width},${box.height}`;
        const previous = strokes.get(key);
        if (!previous) strokes.set(key, entry);
        else if (component.id === state.currentId) {
          previous.outline.dataset.coincident = "true";
          strokes.set(key, entry);
        } else entry.outline.dataset.coincident = "true";
      }
      // Batch DOM writes, layout reads, then placement writes. Measuring each label
      // immediately after changing it would force up to 200 separate layouts.
      const measured = [...boundaries].sort((a, b) => Number(b.component.id === state.currentId) - Number(a.component.id === state.currentId) || a.box.y - b.box.y || a.box.x - b.box.x).flatMap(({ component, box }) => {
        const entry = entries.get(component.id);
        if (!entry || entry !== current && !state.allLabels) return [];
        const height = entry.line.offsetHeight;
        return [{entry, box, height, width: entry.region.offsetWidth}];
      });
      const occupied: Array<Rect> = [], placed = new Map<string,{x:number;y:number;width:number;height:number}>();
      const obstacles = options.obstacles?.() ?? [];
      const gap = 6;
      const intersects = (a: Rect,b: Rect,pad=0) => a.x < b.x+b.width+pad && a.x+a.width+pad > b.x && a.y < b.y+b.height+pad && a.y+a.height+pad > b.y;
      let omitted = 0;
      for (const {entry, box, height, width} of measured) {
        const baseX = Math.max(gap,Math.min(box.x,window.innerWidth-width-gap)), baseY = Math.max(gap,Math.min(box.y,window.innerHeight-height-gap));
        const candidates: Array<{x:number;y:number;distance:number;side:string}> = [];
        const add=(x:number,y:number,side:string) => {const rect={x,y,width,height};if(x<gap||y<gap||x+width>window.innerWidth-gap||y+height>window.innerHeight-gap||intersects(rect,box,gap-1)||occupied.some(other=>intersects(rect,other,gap))||obstacles.some(other=>intersects(rect,other,gap)))return;const dx=Math.max(box.x-x-width,x-box.x-box.width,0),dy=Math.max(box.y-y-height,y-box.y-box.height,0);candidates.push({x,y,side,distance:dx+dy+Math.abs(x-baseX)*.05+Math.abs(y-baseY)*.05});};
        for(let row=0;row<9;row++)for(let column=-3;column<=3;column++){const x=baseX+column*(width+gap),y=baseY+column*(height+gap);add(x,box.y-height-gap-row*(height+gap),'top');add(x,box.y+box.height+gap+row*(height+gap),'bottom');add(box.x-width-gap-row*(width+gap),y,'left');add(box.x+box.width+gap+row*(width+gap),y,'right');}
        const position=candidates.sort((a,b)=>a.distance-b.distance)[0];
        entry.region.toggleAttribute('data-label-overflow',!position);
        if(!position){omitted++;entry.connector.setAttribute('data-hidden','');continue;}
        const {x,y,side}=position;occupied.push({x,y,width,height});placed.set(entry.node.id,{x,y,width,height});
        const below=window.innerHeight-y-height,above=y>below;
        entry.region.toggleAttribute('data-details-above',above);entry.region.style.left=`${x}px`;entry.region.style.top=`${y}px`;
        entry.region.style.setProperty('--exploration-label-available',`${window.innerWidth-x}px`);entry.region.style.setProperty('--exploration-details-available',`${above?y:below}px`);
        const anchorX=side==='left'?box.x:side==='right'?box.x+box.width:Math.max(box.x,Math.min(x+width/2,box.x+box.width));
        const anchorY=side==='top'?box.y:side==='bottom'?box.y+box.height:Math.max(box.y,Math.min(y+height/2,box.y+box.height));
        entry.connector.removeAttribute('data-hidden');entry.connector.setAttribute('x1',String(side==='left'?x+width:side==='right'?x:x+width/2));entry.connector.setAttribute('y1',String(side==='top'?y+height:side==='bottom'?y:y+height/2));entry.connector.setAttribute('x2',String(anchorX));entry.connector.setAttribute('y2',String(anchorY));
      }
      for(const old of connectors.querySelectorAll('[data-relation]'))old.remove();
      for(const {component} of boundaries){const child=placed.get(component.id),parent=component.parentId?placed.get(component.parentId):undefined;if(!child||!parent)continue;const line=document.createElementNS('http://www.w3.org/2000/svg','line');line.dataset.relation=component.id;line.setAttribute('x1',String(parent.x+parent.width/2));line.setAttribute('y1',String(parent.y+parent.height/2));line.setAttribute('x2',String(child.x+child.width/2));line.setAttribute('y2',String(child.y+child.height/2));line.setAttribute('stroke-dasharray','3 4');line.setAttribute('opacity','.35');connectors.prepend(line);}
      return {shown: measured.length - omitted, omitted};
    },
    preview(id: string, immediate = false) {
      show(id);
      if (current) open(current, immediate);
    },
    close,
    clear() {
      close();
      current = undefined;
      entries.clear();
      connectors.replaceChildren();
      layer.replaceChildren();
    },
    dispose() {
      this.clear();
      document.removeEventListener("pointerdown", outside, true);
    },
  };
}
