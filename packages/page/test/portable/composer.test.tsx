/** @aiPurpose Verify editor continuity and the shared editor continuity and the retained placement hook's input lifetimes. */
// @vitest-environment jsdom
import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ContextComposerPanel } from "../../src/context-workspace/composer.js";
import { BorrowedContextComposerPanel } from "../../src/feedback-session/borrowed-composer.js";
import { createPageEditorPresentation } from "../../src/feedback-session/presentation.js";
import { mountIdeasWorkspace, createMemoryIdeaStore } from "@dancingai/inspection-page/feedback-ui/ideas";
import { useCommentPlacement } from "../../src/v2/lightweight/placement.js";
import type { CommentPlacementOptions } from "../../src/v2/lightweight/placement.js";
import type {
  ContextComposer,
  ContextComposerOptions,
  ContextComposerPersistence,
  ContextCapture,
  PromptDraft,
} from "@dancingai/inspection-page/feedback-ui/context-composer";
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
Object.assign(HTMLDialogElement.prototype, {showModal() {this.setAttribute('open', '');}, close() {this.removeAttribute('open');}});
const cleanup: Array<() => void> = [];
afterEach(async () => {
  await act(async () => cleanup.splice(0).forEach((close) => close()));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("updates late Runtime quick actions without replacing the shared draft, title or caret", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container),
    composer = { current: null as ContextComposer | null };
  let draft: PromptDraft = { body: "", references: [], nextId: 1, revision: 0 };
  const persistence: ContextComposerPersistence = {
    async request(message) {
      if (message.operation === "write-draft")
        draft = { ...message.content, revision: draft.revision + 1 };
      return { ok: true, draft };
    },
  };
  cleanup.push(() => {
    root.unmount();
    container.remove();
  });
  const render = async (quickActions: ContextComposerOptions["quickActions"]) =>
    act(async () =>
      root.render(
        <ContextComposerPanel
          document={document}
          subject
          active
          composer={composer}
          persistence={persistence}
          {...(quickActions ? { quickActions } : {})}
          onBrowse={() => {}}
          onClose={() => {}}
        />,
      ),
    );
  const pageStructure = vi.fn(async () => undefined),
    componentStructure = vi.fn(async () => undefined);
  await render({ pageStructure });
  await composer.current!.ready;
  const owner = composer.current,
    workspace = container.querySelector<HTMLElement>("[data-harness-ideas]")!,
    workspaceRoot = workspace.shadowRoot!,
    host = workspaceRoot.querySelector<HTMLElement>("[data-harness-page-context]")!,
    shadow = host.shadowRoot!;
  const body = shadow.querySelector<HTMLTextAreaElement>('[aria-label="反馈正文"]')!;
  const title = shadow.querySelector<HTMLInputElement>('[aria-label="反馈标题"]')!;
  const editTitle = shadow.querySelector<HTMLButtonElement>('[aria-label="编辑反馈标题"]')!;
  const componentButton = shadow.querySelector<HTMLButtonElement>('[aria-label="添加组件结构"]')!;
  const expectOriginalEditor = () => {
    expect(composer.current).toBe(owner);
    expect(container.querySelectorAll("[data-harness-ideas]")).toHaveLength(1);
    expect(container.querySelector("[data-harness-ideas]")).toBe(workspace);
    expect(workspace.shadowRoot).toBe(workspaceRoot);
    expect(workspaceRoot.querySelectorAll("[data-harness-page-context]")).toHaveLength(1);
    expect(workspaceRoot.querySelector("[data-harness-page-context]")).toBe(host);
    expect(host.shadowRoot).toBe(shadow);
    expect(shadow.querySelectorAll('[aria-label="反馈正文"]')).toHaveLength(1);
    expect(shadow.querySelector('[aria-label="反馈正文"]')).toBe(body);
    expect(shadow.querySelector('[aria-label="反馈标题"]')).toBe(title);
    expect(shadow.querySelector('[aria-label="添加组件结构"]')).toBe(componentButton);
    expect(body.value).toBe("Original unsent draft");
    expect(title.value).toBe("Original title");
    expect([body.selectionStart, body.selectionEnd]).toEqual([3, 7]);
    expect(owner!.getContent()).toMatchObject({
      body: "Original unsent draft",
      title: "Original title",
    });
  };
  expect(body.disabled).toBe(false);
  expect(componentButton.hidden).toBe(true);
  await act(async () => {
    body.value = "Original unsent draft";
    body.dispatchEvent(new Event("input", { bubbles: true }));
    editTitle.click();
    expect(title.hidden).toBe(false);
    title.value = "Original title";
    title.dispatchEvent(new Event("input", { bubbles: true }));
    body.focus();
    body.setSelectionRange(3, 7);
  });
  await render({ pageStructure, componentStructure });
  expectOriginalEditor();
  expect(shadow.activeElement).toBe(body);
  expect(componentButton.hidden).toBe(false);
  expect(componentButton.disabled).toBe(false);
  await act(async () => componentButton.click());
  expect(componentStructure).toHaveBeenCalledOnce();
  expectOriginalEditor();
  await render({ pageStructure });
  expect(componentButton.hidden).toBe(true);
  expectOriginalEditor();
  expect(componentStructure).toHaveBeenCalledOnce();
  expect(pageStructure).not.toHaveBeenCalled();
});

/** The unified Studio shell owns current movement. Keep this legacy placement
 * hook's own gesture/viewport/cleanup contract independent of the new shell. */
function CommentPlacementHarness({options, withoutHandle}: {options: CommentPlacementOptions; withoutHandle: boolean}) {
  const panel = useRef<HTMLElement>(null), handle = useRef<HTMLDivElement>(null);
  useCommentPlacement(panel, handle, document, options);
  return <section ref={panel} data-surface="feedback" hidden={!options.active}>
    {!withoutHandle && <div ref={handle} role="button" tabIndex={0} aria-label="移动想法面板"/>}
    <textarea aria-label="Original body" defaultValue="Original [#1]"/>
    <input aria-label="Original object" defaultValue="component-original"/>
    <button data-submit>Submit original</button><span data-material>Frozen material #1</span>
  </section>;
}
async function movingComment(withoutHandle = false) {
  localStorage.clear();
  const oldWidth = window.innerWidth,
    oldHeight = window.innerHeight;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
  cleanup.push(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: oldWidth });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: oldHeight });
  });
  const observers = new Set<{ notify(): void }>();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: () => void) {
        observers.add(this);
      }
      observe() {}
      disconnect() {
        observers.delete(this);
      }
      notify() {
        this.callback();
      }
    },
  );
  let options: CommentPlacementOptions = {
      mode: "lightweight",
      active: true,
      anchor: { x: 500, y: 120 },
    },
    contentHeight = 220;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const panel = this.matches('[data-surface="feedback"]')
      ? this
      : this.closest<HTMLElement>('[data-surface="feedback"]');
    if (!panel || panel.hidden) return new DOMRect();
    const shift = panel.style.translate.split(" ").map(Number.parseFloat),
      inline = options.mode === "lightweight";
    const limit = Number.parseFloat(panel.style.getPropertyValue("--dv-comment-max-width")) || 1200;
    const x = (inline ? 0 : 720) + (shift[0] || 0),
      y = (inline ? 0 : 80) + (shift[1] || 0);
    const width = Math.min(inline ? 300 : 454, limit);
    return this === panel
      ? new DOMRect(x, y, width, contentHeight)
      : this.matches('[aria-label="移动想法面板"]')
        ? new DOMRect(x + width - 84, y + 4, 80, 32)
        : new DOMRect();
  });
  const render = async (patch: Partial<CommentPlacementOptions> = {}) => {
    options = { ...options, ...patch };
    await act(async () =>
      root.render(
        <div className="dv-tools" data-mode={options.mode}>
          <CommentPlacementHarness options={options} withoutHandle={withoutHandle}/>
        </div>,
      ),
    );
  };
  let mounted = true;
  const unmount = async () => {
    if (mounted) {
      await act(async () => root.unmount());
      mounted = false;
    }
  };
  cleanup.push(() => {
    if (mounted) root.unmount();
    container.remove();
  });
  await render();
  const panel = container.querySelector<HTMLElement>('[data-surface="feedback"]')!,
    move = panel.querySelector<HTMLElement>('[aria-label="移动想法面板"]');
  const captures = new Set<number>();
  if (move)
    Object.assign(move, {
      setPointerCapture: (id: number) => captures.add(id),
      hasPointerCapture: (id: number) => captures.has(id),
      releasePointerCapture: (id: number) => captures.delete(id),
    });
  const rect = () => panel.getBoundingClientRect();
  const key = async (name: string, shiftKey = false) =>
    act(async () =>
      move!.dispatchEvent(
        new KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true, cancelable: true }),
      ),
    );
  async function pointer(
    target: EventTarget,
    type: string,
    x: number,
    y: number,
    id = 1,
    primary = true,
  ) {
    const event = new MouseEvent(type, {
      button: 0,
      clientX: x,
      clientY: y,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperties(event, {
      pointerId: { value: id },
      isPrimary: { value: primary },
      pointerType: { value: "touch" },
    });
    await act(async () => target.dispatchEvent(event));
  }
  const resize = async (height = contentHeight) => {
    contentHeight = height;
    await act(async () => {
      [...observers].forEach((observer) => observer.notify());
      await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
    });
  };
  return { container, panel, move, captures, rect, key, pointer, render, resize, unmount };
}

it("keeps a manually moved inline comment when target and content change, without storing an inline position", async () => {
  const f = await movingComment(),
    body = f.panel.querySelector("textarea")!,
    material = f.panel.querySelector("[data-material]");
  expect([f.rect().x, f.rect().y]).toEqual([350, 132]);
  await f.key("ArrowLeft");
  const moved = [f.rect().x, f.rect().y];
  expect(moved).toEqual([330, 132]);
  body.value = "Edited [#1]";
  await f.render({ anchor: { x: 100, y: 400 } });
  await f.resize(360);
  expect([f.rect().x, f.rect().y]).toEqual(moved);
  expect(f.panel.querySelector("textarea")).toBe(body);
  expect(body.value).toBe("Edited [#1]");
  expect(f.panel.querySelector("[data-material]")).toBe(material);
  expect(f.panel.querySelector("input")!.value).toBe("component-original");
  expect(localStorage.length).toBe(0);
});
it("restores each mode position across close/reopen and mode changes on the same comment root", async () => {
  const f = await movingComment(),
    original = f.panel.querySelector("textarea");
  await f.key("ArrowLeft");
  const inline = [f.rect().x, f.rect().y];
  await f.render({ mode: "standard" });
  expect([f.rect().x, f.rect().y]).toEqual(inline);
  await f.key("ArrowRight", true);
  const standard = [f.rect().x, f.rect().y];
  expect(standard).toEqual([inline[0]! + 80, inline[1]]);
  await f.render({ active: false });
  await f.render({ active: true });
  expect([f.rect().x, f.rect().y]).toEqual(standard);
  await f.render({ mode: "lightweight" });
  expect([f.rect().x, f.rect().y]).toEqual(inline);
  await f.render({ mode: "standard" });
  expect([f.rect().x, f.rect().y]).toEqual(standard);
  expect(f.panel.querySelector("textarea")).toBe(original);
});
it("moves only from the dedicated primary touch handle and ends movement on cancel or hiding", async () => {
  const f = await movingComment(),
    before = [f.rect().x, f.rect().y];
  for (const element of [
    f.panel.querySelector("textarea")!,
    f.panel.querySelector("input")!,
    f.panel.querySelector("[data-submit]")!,
  ]) {
    await f.pointer(element, "pointerdown", 500, 150);
    await f.pointer(window, "pointermove", 200, 300);
    await f.pointer(window, "pointerup", 200, 300);
    expect([f.rect().x, f.rect().y]).toEqual(before);
  }
  await f.pointer(f.move!, "pointerdown", 500, 150, 2, false);
  await f.pointer(window, "pointermove", 200, 300, 2);
  expect([f.rect().x, f.rect().y]).toEqual(before);
  await f.pointer(f.move!, "pointerdown", 500, 150);
  expect(f.captures.has(1)).toBe(true);
  await f.pointer(window, "pointermove", 380, 210);
  expect([f.rect().x, f.rect().y]).toEqual([230, 192]);
  await f.pointer(window, "pointercancel", 380, 210);
  expect(f.captures.size).toBe(0);
  await f.pointer(window, "pointermove", 600, 500);
  expect([f.rect().x, f.rect().y]).toEqual([230, 192]);
  await f.pointer(f.move!, "pointerdown", 380, 210);
  await f.render({ active: false });
  expect(f.captures.size).toBe(0);
  await f.render({ active: true });
  expect([f.rect().x, f.rect().y]).toEqual([230, 192]);
});
it("keeps the move control inside a smaller visual viewport after content grows", async () => {
  const f = await movingComment();
  await f.key("ArrowRight", true);
  const viewport = Object.assign(new EventTarget(), {
    width: 390,
    height: 260,
    offsetLeft: 10,
    offsetTop: 30,
  });
  vi.stubGlobal("visualViewport", viewport);
  await act(async () => window.dispatchEvent(new Event("resize")));
  await f.resize(500);
  const grip = f.move!.getBoundingClientRect();
  expect(grip.left).toBeGreaterThanOrEqual(10);
  expect(grip.right).toBeLessThanOrEqual(400);
  expect(grip.top).toBeGreaterThanOrEqual(30);
  expect(grip.bottom).toBeLessThanOrEqual(290);
  expect(f.panel.style.getPropertyValue("--dv-comment-max-width")).toBe("358px");
  await f.render({ mode: "standard" });
  expect(f.move!.getBoundingClientRect().right).toBeLessThanOrEqual(400);
});
it("releases a captured placement gesture on disposal and leaves an unbound host unchanged", async () => {
  const f = await movingComment();
  await f.pointer(f.move!, "pointerdown", 500, 150);
  await f.unmount();
  expect(f.captures.size).toBe(0);
  const released = f.panel.style.translate;
  await f.pointer(window, "pointermove", 200, 400);
  expect(f.panel.style.translate).toBe(released);
  const embedded = await movingComment(true);
  expect(embedded.move).toBeNull();
  expect(embedded.panel.style.translate).toBe("");
});

async function borrowedEditor() {
  const home = document.createElement("div"),
    editor = document.createElement("div");
  const end = document.createElement("p"),
    full = document.createElement("div");
  home.append(editor, end);
  document.body.append(home, full);
  let draft: PromptDraft = {
    body: "Original unsent comment",
    title: "Original title",
    references: [],
    nextId: 1,
    revision: 0,
  };
  const persistence: ContextComposerPersistence = {
    async request(input) {
      if (input.operation === "write-draft")
        draft = { ...input.content, revision: draft.revision + 1 };
      return { ok: true, draft };
    },
  };
  const copyText = vi.fn(async (_text: string) => {});
  let original!: ReturnType<typeof mountIdeasWorkspace>;
  await act(async () => {
    original = mountIdeasWorkspace({
      document,
      container: editor,
      persistence,
      ideas: createMemoryIdeaStore(),
      presentation: "inline",
      copyText,
      publishMaterials: async materials=>materials.map(item=>({name:item.name,mediaType:item.mediaType,readUrl:'https://service.test/material'})),
    });
    expect(await original.ready).toBe(true);
  });
  const owner = createPageEditorPresentation(editor, original),
    root = createRoot(full);
  const composer = { current: null as ContextComposer | null },
    onMounted = vi.fn();
  const workspace = editor.querySelector<HTMLElement>("[data-harness-ideas]")!;
  const host = workspace.shadowRoot!.querySelector<HTMLElement>("[data-harness-page-context]")!;
  const body = host.shadowRoot!.querySelector<HTMLTextAreaElement>('[aria-label="反馈正文"]')!;
  const button = host.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="添加页面结构"]')!;
  cleanup.push(() => {
    root.unmount();
    owner.dispose();
    original.dispose();
    home.remove();
    full.remove();
  });
  async function render(
    presentation: "standard" | "inline",
    quickActions?: ContextComposerOptions["quickActions"],
  ) {
    await act(async () =>
      root.render(
        <BorrowedContextComposerPanel
          port={owner.port}
          presentation={presentation}
          composer={composer}
          onMounted={onMounted}
          {...(quickActions ? { quickActions } : {})}
        />,
      ),
    );
  }
  return {
    home,
    editor,
    end,
    full,
    original,
    owner,
    composer,
    workspace,
    host,
    body,
    button,
    copyText,
    render,
    clear: () => act(async () => root.render(null)),
  };
}

it("presents the original local editor across full modes and returns the same draft, title, materials and caret", async () => {
  const f = await borrowedEditor();
  await act(async () => expect(
    f.original.addResource({
      source: "file",
      name: "note.txt",
      mediaType: "text/plain",
      base64: "bm90ZQ==",
    }),
  ).toBe(true));
  const content = structuredClone(f.original.getContent());
  f.body.focus();
  f.body.setSelectionRange(3, 7);
  const onShow = vi.fn(),
    onBrowse = vi.fn(),
    onClose = vi.fn();
  f.owner.setActive(true);
  expect(f.owner.show()).toBe(true); // A real request may precede the full React effect.
  const unbind = f.owner.port.bind({ onShow, onBrowse, onClose });
  expect(onShow).toHaveBeenCalledOnce();
  await f.render("inline");
  const supporting = f.host.shadowRoot!.querySelector<HTMLElement>('.composer-settings')!;
  expect(supporting.hidden).toBe(true);
  await act(async () => f.host.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="编辑标题与标签"]')!.click());
  expect(supporting.hidden).toBe(false);
  const titleButton = supporting.querySelector<HTMLButtonElement>('[aria-label="编辑反馈标题"]')!;
  const titleInput = supporting.querySelector<HTMLInputElement>('[aria-label="反馈标题"]')!;
  await act(async () => titleButton.click());
  expect(titleInput.hidden).toBe(false);
  await act(async () => titleInput.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})));
  expect(titleInput.hidden).toBe(true);
  await act(async () => supporting.querySelector<HTMLButtonElement>('[aria-label="关闭反馈设置"]')!.click());
  expect(supporting.hidden).toBe(true);
  expect(f.host.shadowRoot!.activeElement).toBe(f.host.shadowRoot!.querySelector('[aria-label="编辑标题与标签"]'));
  const materialTrigger = f.host.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="查看资源 #1"]')!;
  await act(async () => materialTrigger.click());
  const materialDialog = f.host.shadowRoot!.querySelector<HTMLDialogElement>('dialog.composer-material-detail')!;
  expect(materialDialog.open).toBe(true);
  expect(materialDialog.textContent).toContain('note.txt');
  expect(materialDialog.querySelector('pre')?.textContent).toBe('note');
  expect(f.host.shadowRoot!.querySelector('[aria-label="反馈正文"]')).toBe(f.body);
  expect(f.original.getContent()).toEqual(content);
  await act(async () => materialDialog.querySelector<HTMLButtonElement>('button')!.click());
  expect(f.host.shadowRoot!.querySelector('dialog.composer-material-detail')).toBeNull();
  expect(f.host.shadowRoot!.activeElement).toBe(materialTrigger);
  await act(async () => f.host.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="复制给 AI"]')!.click());
  expect(f.copyText).toHaveBeenCalledOnce();
  expect(f.copyText.mock.calls[0]![0]).toContain('Original unsent comment');
  expect(f.full.contains(f.editor)).toBe(true);
  expect(f.home.contains(f.editor)).toBe(false);
  expect(f.composer.current).toBe(f.original);
  f.body.focus();
  await f.render("standard", { pageStructure: async () => undefined });
  expect(f.host.shadowRoot!.activeElement).toBe(f.body);
  expect(f.workspace.shadowRoot!.querySelector("[data-harness-page-context]")).toBe(f.host);
  expect(f.host.shadowRoot!.querySelector('[aria-label="反馈正文"]')).toBe(f.body);
  expect([f.body.selectionStart, f.body.selectionEnd]).toEqual([3, 7]);
  expect(f.original.getContent()).toEqual(content);
  expect(f.owner.browse()).toBe(true);
  expect(onBrowse).toHaveBeenCalledOnce();
  expect(f.owner.close()).toBe(true);
  expect(onClose).toHaveBeenCalledOnce();
  f.owner.setActive(false);
  expect(f.editor.parentNode).toBe(f.home);
  expect(f.editor.nextSibling).toBe(f.end);
  expect(f.owner.show()).toBe(false);
  expect(f.button.hidden).toBe(true);
  expect(f.original.getContent()).toEqual(content);
  // A suspended full tree keeps its slot, but cannot pull the local editor back on a late render.
  await f.render("inline", { pageStructure: async () => undefined });
  expect(f.editor.parentNode).toBe(f.home);
  expect(f.button.hidden).toBe(true);
  f.owner.setActive(true);
  expect(f.full.contains(f.editor)).toBe(true);
  expect(f.composer.current).toBe(f.original);
  expect(f.original.getContent()).toEqual(content);
  expect([f.body.selectionStart, f.body.selectionEnd]).toEqual([3, 7]);
  unbind();
});

it("aborts borrowed acquisition on return to local and rejects its late material without disposing the original editor", async () => {
  const f = await borrowedEditor(),
    content = structuredClone(f.original.getContent());
  let resolve: (value: ContextCapture) => void = () => {
    throw new Error("No original acquisition");
  };
  let signal: AbortSignal | undefined;
  const pending = new Promise<ContextCapture>((complete) => {
    resolve = complete;
  });
  f.owner.setActive(true);
  await f.render("inline", {
    pageStructure: async (value) => {
      signal = value;
      return pending;
    },
  });
  expect(f.button.hidden).toBe(false);
  expect(f.button.disabled).toBe(false);
  f.button.click();
  expect(signal).toBeDefined();
  f.owner.setActive(false);
  expect(signal!.aborted).toBe(true);
  f.owner.setActive(true); // A later presentation must not revive the previous acquisition.
  await act(async () =>
    resolve({
      snapshot: {
        kind: "element",
        basis: "dom-derived",
        page: { url: document.location.href, title: "" },
        capturedAt: "2026-11-13T00:00:00Z",
        element: { tag: "button", text: "Late original acquisition" },
        children: [],
        locators: [],
        gaps: [],
        viewport: { width: 800, height: 600, scrollX: 0, scrollY: 0 },
      },
    }),
  );
  expect(f.original.getContent()).toEqual(content);
  expect(f.composer.current).toBe(f.original);
  expect(f.body.disabled).toBe(false);
  f.owner.setActive(false);
  const first = document.createElement("div");
  f.full.append(first);
  expect(() => f.owner.port.attach(first)).toThrow(/一个呈现/);
  await f.clear();
  const oldDetach = f.owner.port.attach(first);
  oldDetach();
  const detach = f.owner.port.attach(first);
  oldDetach(); // A retired effect must not revoke the later use of the same DOM slot.
  f.owner.setActive(true);
  expect(first.contains(f.editor)).toBe(true);
  detach();
  expect(f.editor.parentNode).toBe(f.home);
  const callbacks = { onShow: vi.fn(), onBrowse: vi.fn(), onClose: vi.fn() };
  const oldUnbind = f.owner.port.bind(callbacks);
  oldUnbind();
  const unbind = f.owner.port.bind(callbacks);
  oldUnbind();
  f.owner.show();
  expect(callbacks.onShow).toHaveBeenCalledOnce();
  unbind();
});

/** Exercise the new screenshot forwarding at its original presentation authority.
 * The editor remains borrowed; this port neither captures nor retains material itself. */
it('forwards componentScreenshot only while its presentation is active', async () => {
  const element=document.createElement('div');document.body.append(element);
  const setQuickActions=vi.fn();
  const composer={setQuickActions,setPresentation:vi.fn()} as unknown as ContextComposer;
  const owner=createPageEditorPresentation(element,composer);
  cleanup.push(()=>{owner.dispose();element.remove();});
  const capture:ContextCapture={snapshot:{kind:'element',basis:'dom-derived',page:{url:document.location.href,title:''},capturedAt:'2026-11-13T00:00:00Z',element:{tag:'button',text:'Original component'},children:[],locators:[],gaps:[],viewport:{width:800,height:600,scrollX:0,scrollY:0}},visual:[{role:'selected',basis:'dom-derived',capturedAt:'2026-11-13T00:00:00Z',mediaType:'image/png',base64:'AAAA'}]};
  const read=vi.fn(async(_signal:AbortSignal)=>capture);
  owner.port.update('inline',{componentScreenshot:read});expect(setQuickActions).not.toHaveBeenCalled();
  owner.setActive(true);
  const action=setQuickActions.mock.calls.at(-1)![0].componentScreenshot as (signal:AbortSignal)=>Promise<ContextCapture|undefined>;
  expect(await action(new AbortController().signal)).toBe(capture);expect(read).toHaveBeenCalledOnce();
  owner.setActive(false);
  expect(setQuickActions).toHaveBeenLastCalledWith(undefined);
  expect(await action(new AbortController().signal)).toBeUndefined();expect(read).toHaveBeenCalledOnce();
});
it.each(['deactivation','caller abort','detach','dispose'])('rejects late componentScreenshot material after %s',async withdrawal=>{
  const home=document.createElement('div'),element=document.createElement('div'),destination=document.createElement('div');home.append(element);document.body.append(home,destination);
  const setQuickActions=vi.fn(),composer={setQuickActions,setPresentation:vi.fn()} as unknown as ContextComposer;
  const owner=createPageEditorPresentation(element,composer);
  cleanup.push(()=>{owner.dispose();home.remove();destination.remove();});
  let finish!:(capture:ContextCapture)=>void,originalSignal!:AbortSignal;
  const read=vi.fn(async(signal:AbortSignal)=>{originalSignal=signal;return new Promise<ContextCapture>(resolve=>{finish=resolve;});});
  const detach=owner.port.attach(destination);owner.port.update('standard',{componentScreenshot:read});owner.setActive(true);
  const action=setQuickActions.mock.calls.at(-1)![0].componentScreenshot as (signal:AbortSignal)=>Promise<ContextCapture|undefined>;
  const caller=new AbortController(),pending=action(caller.signal);
  expect(originalSignal.aborted).toBe(false);expect(destination.contains(element)).toBe(true);
  if(withdrawal==='deactivation'){owner.setActive(false);owner.setActive(true);}else if(withdrawal==='caller abort')caller.abort();else if(withdrawal==='detach')detach();else owner.dispose();
  expect(originalSignal.aborted).toBe(true);
  const capture={snapshot:{kind:'element',basis:'dom-derived',page:{url:document.location.href,title:''},capturedAt:'2026-11-13T00:00:00Z',element:{tag:'button',text:'Late screenshot'},children:[],locators:[],gaps:[],viewport:{width:800,height:600,scrollX:0,scrollY:0}}} as ContextCapture;
  finish(capture);expect(await pending).toBeUndefined();expect(read).toHaveBeenCalledOnce();
  if(withdrawal==='detach'||withdrawal==='dispose')expect(element.parentNode).toBe(home);
});
