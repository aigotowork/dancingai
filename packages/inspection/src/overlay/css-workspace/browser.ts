import {rowTool} from './values.js';
import {createTokenSelector} from './tokens.js';
/** @aiPurpose Present one independent CSS workspace over supplied observations and explicit local preview effects. */
import {bindSurfaceTheme, bindAnchoredPopover, createButton, createDisclosure, createIconButton, createSurface, createTabs, createTransientNotice} from '@dancingai/ui/dom';
import {installStyles} from '@dancingai/ui/styles';
import {Boxes, Camera, Copy, Crosshair, ListFilter, Pencil, RefreshCw, RotateCcw, Plus, Info, Palette, Type, Columns2, SlidersHorizontal, Code2, Search, createElement} from 'lucide';
import type {BrowserCssWorkspace, BrowserCssWorkspaceOptions, CssWorkspaceObservation, CssWorkspacePreview, CssWorkspaceTarget, CssWorkspaceThemePreview} from './contracts.js';
import {createCssRowPresentation} from './rows.js';
import {createCssEditors} from './editor.js';
import {createCssWorkspaceLayout, cssWorkspaceStyles} from './layouts/workspace.js';

/** @aiPurpose Render supplied CSS only. @aiUsage Host owns collection, admission and clipboard; dispose on close or Document withdrawal. */
export function createBrowserCssWorkspace(options: BrowserCssWorkspaceOptions): BrowserCssWorkspace {
  const {container, identify} = options, document = container.ownerDocument, view = document.defaultView;
  if (!view) throw new Error('CSS workspace requires a browser Document.');
  const root = createSurface(document, {density: 'compact', variant: 'studio', className: 'css-workspace'}); root.dataset.cssWorkspace = ''; root.classList.add('css-token-workspace'); root.dataset.uiBlock = 'css-token-workspace';
  root.dataset.cssReadCount = '0';
  const theme = bindSurfaceTheme(root, container);
  const styleRoot = container.getRootNode(), styles = installStyles(styleRoot instanceof view.ShadowRoot ? styleRoot : document);
  const style = document.createElement('style'); style.textContent = cssWorkspaceStyles; root.append(style);
  let disposed = false, epoch = 0, target: CssWorkspaceTarget | undefined, preview: CssWorkspacePreview | undefined;
  let tab = 'page', displayed: CssWorkspaceObservation | undefined, busy = false, copying = false, includeDefaults = false, themePreview: CssWorkspaceThemePreview | undefined;
  let compact = false, picking = false, adding = false, pageView = 'tokens';
  const baselines = new Map<string, {value: string; priority: '' | 'important'}>();
  let modifiedOnly = false, pinned: import('./contracts.js').CssWorkspaceRow | undefined;
  let visible: CssWorkspaceObservation | undefined, impact: {dispose(): void} | undefined;
  function releaseImpact() {impact?.dispose(); impact = undefined;}
  function showImpact(row = pinned) {releaseImpact(); if (current() && (tab === 'page' || targetCurrent())) impact = row?.impact?.();}
  function clearPin() {pinned = undefined; releaseImpact();}
  let rowPresentations:Array<{mount():void;dispose():void}>=[];
  function releaseRows(){for(const row of rowPresentations)row.dispose();rowPresentations=[];}
  let pickers: Pick<BrowserCssWorkspaceOptions, 'pickHtml' | 'pickRuntime'> = options;
  const editors = createCssEditors({root,isCurrent:()=>current() && (tab === 'page' || targetCurrent()),async apply(values) {
    if (!previewFactory() || !current() || (tab === 'selected' && !targetCurrent())) return false;
    try {
      preview ??= previewFactory()!();
      const revision = epoch;
      const result = await preview.apply(values);
      if (!current() || revision !== epoch) return false;
      const ticket = epoch + 1;
      void read().then(() => {if(current() && ticket === epoch) message(result.preserved.length ? `已应用；保留页面修改：${result.preserved.join(', ')}` : '本地预览已应用');});
      controls(); return true;
    } catch(error) {message(errorText(error),true);controls();return false;}
  }});
  const current = () => !disposed && options.isCurrent();
  const targetCurrent = () => current() && !!target?.isCurrent();
  const content = document.createElement('div'), status = document.createElement('p'); status.className = 'css-status'; status.setAttribute('aria-live', 'polite');
  const search = document.createElement('input'); search.type = 'search'; search.className = 'hui-input css-workspace-search'; search.placeholder = '搜索属性或值'; search.setAttribute('aria-label', '搜索 CSS');
  const icon = (value: typeof Copy) => document.importNode(createElement(value, {width: 14, height: 14}), true);
  const refresh = createIconButton(document, {label: '读取 CSS', variant: 'quiet', icon: icon(RefreshCw), onClick: () => {void read();}});
  const copy = createIconButton(document, {label: '复制当前 CSS', variant: 'quiet', icon: icon(Copy), disabled: true, onClick: () => {if (visible) void copyText(visible.text, copy);}});
  const add = createIconButton(document, {label: '将当前 CSS 加入上下文', variant: 'quiet', icon: icon(Plus), onClick: async () => {
    if (!visible || !options.addContext || adding || !current()) return;
    const frozen = visible, ticket = epoch; adding = true; controls();
    try {const accepted = await options.addContext(frozen); if (current() && ticket === epoch) message(accepted ? '已加入上下文' : '当前上下文不可写');}
    catch (error) {if (current() && ticket === epoch) message(errorText(error), true);}
    finally {adding = false; if (!disposed) controls();}
  }});
  const modified = createIconButton(document, {label: '只看已修改的 Tokens', variant: 'quiet', icon: icon(ListFilter), onClick: () => {modifiedOnly = !modifiedOnly; render(); controls();}});
  const changedBadge = document.createElement('b'); changedBadge.className='tool-count'; modified.append(changedBadge);
  const defaults = createIconButton(document, {label: '显示默认值', variant: 'quiet', icon: icon(ListFilter), onClick: () => {
    includeDefaults = !includeDefaults; render(); controls();
  }});
  const selectionButtons: Array<{button: HTMLButtonElement; kind: 'pickHtml' | 'pickRuntime'}> = [];
  for (const [label, glyph, kind] of [['选择 HTML 元素', Crosshair, 'pickHtml'], ['选择 Runtime 组件', Boxes, 'pickRuntime']] as const) {
    const button = createIconButton(document, {label, variant: 'quiet', icon: icon(glyph), onClick: () => {const pick = pickers[kind]; if (pick) void select(pick);}});
    identify?.(button, kind === 'pickHtml' ? 'pick-html' : 'pick-runtime');
    selectionButtons.push({button, kind});
  }
  const viewButtons = ['tokens', 'classes'].map(mode => {
    const button = createButton(document, {label: mode === 'tokens' ? 'Tokens' : '样式类', variant: 'quiet', onClick: () => {pageView = mode; render(); controls();}});
    identify?.(button, `view-${mode}`);
    return button;
  });
  viewButtons.forEach((button,index)=>button.setAttribute('aria-label',index?'样式类':'Tokens'));
  const compactTarget = document.createElement('span'); compactTarget.className = 'css-compact-target';
  const compactReset = createIconButton(document, {label: '还原 CSS 预览', variant: 'quiet', icon: icon(RotateCcw), onClick: async () => {
    if (!current()) return;
    try {const revision = epoch, restored = await releasePreview(); if (!current() || revision !== epoch) return; void read().then(() => {if (current() && restored.preserved.length) message(`保留页面修改：${restored.preserved.join(', ')}`);});}
    catch (error) {message(errorText(error), true);} controls();
  }});
  compactReset.classList.add('css-compact-reset');
  const previewToggle = createIconButton(document, {label: '自定义 CSS 预览', variant: 'quiet', icon: icon(Pencil)});
  const searchField = document.createElement('label'); searchField.className = 'css-token-search'; searchField.append(icon(Search), search); search.placeholder = '搜索…';
  const filters = document.createElement('div'); filters.className = 'css-workspace-filters css-view-controls'; filters.append(...viewButtons, searchField);
  const actionBar = document.createElement('div'); actionBar.className = 'css-workspace-actions'; actionBar.append(compactTarget, modified, refresh, compactReset);
  const persistent = document.createElement('div'); persistent.className = 'css-persistent-actions hui-tool-actions';
  const capture = createIconButton(document, {label:'截图并预览',variant:'quiet',icon:icon(Camera),onClick:()=>options.screenshot?.()}); capture.hidden=!options.screenshot;
  const scopeCount = document.createElement('small');scopeCount.className='css-scope-count'; persistent.append(copy,capture,previewToggle,...selectionButtons.map(item => item.button),defaults,scopeCount,add);
  const toolbar = document.createDocumentFragment(); toolbar.append(actionBar, filters);
  const pageSlot = document.createElement('div'), selectedSlot = document.createElement('div');
  const tabs = createTabs(document, {label: 'CSS 范围', value: 'page', identify: (element, part, name) => identify?.(element, `scope-${part}-${name}`), items: [{value: 'page', label: '页面变量', content: pageSlot}, {value: 'selected', label: '选中样式', content: selectedSlot}], onValueChange(nextTab) {
    void releasePreview().catch(()=>{}); tab = nextTab; baselines.clear(); clearPin(); epoch++; displayed = undefined; busy = false; notice.clear(); render(); message(''); controls();
    property.value = value.value = ''; important.checked = false;
    if (tab === 'page' || targetCurrent()) void read();
  }});
  content.append(tabs.element);
  const scope = document.createElement('select'); scope.className = 'css-scope-select'; scope.setAttribute('aria-label','CSS 范围');
  for (const [value,label] of [['page','页面 Tokens'],['selected','选中对象样式']]) {const option = document.createElement('option'); option.value = value!; option.textContent = label!; scope.append(option);}
  scope.addEventListener('change', () => {const triggers = tabs.element.querySelectorAll<HTMLButtonElement>('[role=tab]'); triggers[scope.value === 'page' ? 0 : 1]?.click();}); actionBar.prepend(scope);
  const previewBlock = createDisclosure(document, {summary: '本地预览'}), property = document.createElement('input'), value = document.createElement('input'), important = document.createElement('input');
  property.className = value.className = 'hui-input'; property.placeholder = '属性'; value.placeholder = '值'; property.setAttribute('aria-label', '预览属性'); value.setAttribute('aria-label', '预览值');
  important.type = 'checkbox'; const importantLabel = document.createElement('label'); importantLabel.append(important, ' !important');
  const fields = document.createElement('div'); fields.className = 'css-preview-fields'; fields.append(property, value);
  const actions = document.createElement('div'); actions.className = 'css-preview-actions';
  const apply = createButton(document, {label: '应用', variant: 'primary', onClick: async () => {
    if (!previewFactory() || !current() || (tab === 'selected' && !targetCurrent())) return;
    try {
      preview ??= previewFactory()!();
      const revision = epoch;
      const result = await preview.apply([{property: property.value.trim(), value: value.value, priority: important.checked ? 'important' : ''}]);
      if (!current() || revision !== epoch) return;
      const ticket = epoch + 1;
      void read().then(() => {if (current() && ticket === epoch) message(result.preserved.length ? `已应用；保留页面修改：${result.preserved.join(', ')}` : '本地预览已应用');});
    } catch (error) {message(errorText(error), true);} controls();
  }});
  const reset = createButton(document, {label: '还原', onClick: async () => {
    try {const revision = epoch, result = await preview?.reset(); if (!current() || revision !== epoch) return; editors.clear(result?.preserved); const ticket = epoch + 1; void read().then(() => {if (current() && ticket === epoch) message(result?.preserved.length ? `已还原；保留页面修改：${result.preserved.join(', ')}` : '本地预览已还原');});}
    catch (error) {message(errorText(error), true);} controls();
  }});
  actions.append(importantLabel, apply, reset); previewBlock.content.append(fields, actions);
  const previewPanel = document.createElement('section'); previewPanel.className = 'css-row-popover'; previewPanel.setAttribute('aria-label','自定义 CSS 预览'); previewBlock.element.open = true; previewPanel.append(previewBlock.element);
  const footerContent = document.createElement('div'); footerContent.append(persistent, status);
  root.append(createCssWorkspaceLayout(document, {toolbar, observations: content, preview: document.createDocumentFragment(), status: footerContent}),previewPanel); container.append(root);
  if (identify) {
    const controls = {
      workspace: root, search, refresh, copy, 'add-to-feedback': add, 'modified-only': modified,
      'include-defaults': defaults, 'reset-preview': compactReset, 'preview-open': previewToggle,
      'view-controls': filters, actions: persistent, 'screenshot-open': capture, 'scope-select': scope,
      'scope-tabs': tabs.list, 'preview-property': property, 'preview-value': value,
      'preview-important': important, 'preview-apply': apply, 'preview-reset': reset,
      'preview-popover': previewPanel, status,
    };
    for (const [name, element] of Object.entries(controls)) identify(element, name);
  }
  const previewBinding = bindAnchoredPopover(previewToggle,previewPanel,{placement:'top-end'});
  const notice = createTransientNotice(copy);
  const previewFactory = () => tab === 'page' ? options.createPagePreview : target?.createPreview;
  function message(text: string, error = false) {status.textContent = text; status.hidden = !text; status.setAttribute('role', error ? 'alert' : 'status');}
  function controls() {
    scope.value = tab;
    modified.hidden = tab !== 'page' || pageView !== 'tokens'; modified.setAttribute('aria-pressed',String(modifiedOnly));
    const changeCount = displayed?.groups.flatMap(group => group.rows).filter(row => baselines.has(row.name) && baselines.get(row.name)!.value !== row.value).length ?? 0;
    changedBadge.textContent=String(changeCount);changedBadge.hidden=!changeCount; modified.title = `只看已修改的 Tokens · ${changeCount}`; root.dataset.cssModifiedCount = String(changeCount);
    viewButtons.forEach((button, index) => {button.hidden = tab !== 'page'; button.setAttribute('aria-pressed', String(pageView === (index ? 'classes' : 'tokens'))); const count=displayed?.groups.filter(group=>index ? group.id==='classes' : group.id!=='classes').flatMap(group=>group.rows).length ?? 0; button.textContent=(index?'样式类':'Tokens') + (count ? ` ${count}` : '');});
    add.hidden = !options.addContext; add.disabled = !current() || !visible || adding || busy;
    const admitted = current() && (tab === 'page' || targetCurrent());
    refresh.disabled = !admitted || busy; copy.disabled = !admitted || !visible || copying;
    defaults.hidden = tab !== 'selected'; defaults.disabled = !displayed;
    defaults.setAttribute('aria-pressed', String(includeDefaults));
    const defaultLabel = includeDefaults ? '隐藏默认值' : '显示默认值'; defaults.setAttribute('aria-label', defaultLabel); defaults.title = defaultLabel;
    root.dataset.cssIncludeDefaults = String(includeDefaults);
    const canPreview = !!previewFactory() && current() && (tab === 'page' || targetCurrent());
    previewBlock.element.hidden = !previewFactory(); previewToggle.hidden = !previewFactory(); if(!previewFactory())previewBinding.close();
    previewBlock.summary.textContent = tab === 'page' ? '本地预览 · :root' : '本地预览';
    apply.disabled = !canPreview; reset.disabled = !canPreview || !preview;
    property.disabled = value.disabled = important.disabled = !canPreview;
    for (const {button, kind} of selectionButtons) {button.hidden = !pickers[kind]; button.disabled = !current() || picking || !pickers[kind];}
    compactTarget.textContent = tab === 'page' ? ':root' : target?.label ?? '未选择';
    compactTarget.title = compactTarget.textContent;
    compactReset.disabled = !current() || (!preview && !themePreview);
    root.dataset.cssPreview = String(!!preview || !!themePreview);
  }
  async function select(pick: () => void | Promise<void>) {
    if (!current() || picking) return;
    picking = true; controls(); message('');
    try {await pick();}
    catch (error) {if (current()) message(errorText(error), true);}
    finally {picking = false; if (current()) controls();}
  }
  function render() {
    editors.close(); releaseRows(); releaseImpact(); visible = undefined;
    const slot = tab === 'page' ? pageSlot : selectedSlot; pageSlot.replaceChildren(); selectedSlot.replaceChildren();
    const heading = document.createElement('h3'); heading.textContent = displayed?.label ?? (tab === 'page' ? '页面变量' : target?.label ?? '在 HTML 或 Runtime Inspection 中选择对象'); slot.className = 'css-observation'; if (!displayed) slot.append(heading);
    if (!displayed) return;
    if (tab === 'page' && displayed.themes?.length && options.createPageThemePreview) {
      const themes = document.createElement('section'); themes.className = 'css-group css-themes'; themes.setAttribute('aria-label', '页面主题');
      const header = document.createElement('div'); header.className = 'css-theme-header';
      const title = document.createElement('h4'); title.textContent = '主题';
      const restore = createIconButton(document, {label: '还原主题', icon: icon(RotateCcw), variant: 'quiet', disabled: !themePreview, onClick: async () => {
        try {const revision = epoch, result = await themePreview?.reset(); if (!current() || revision !== epoch) return; const ticket = epoch + 1; void read().then(() => {if (current() && ticket === epoch && result?.preserved.length) message(`保留页面修改：${result.preserved.join(', ')}`);});}
        catch (error) {message(errorText(error), true);}
      }});
      identify?.(themes, "themes"); identify?.(restore, "theme-reset");
      header.append(title, restore); themes.append(header);
      for (const theme of displayed.themes) {
        const label = document.createElement('label'); label.className = 'css-theme-row';
        const name = document.createElement('code'); name.textContent = theme.label;
        const select = document.createElement('select'); select.className = 'hui-input hui-select'; select.setAttribute('aria-label', `主题 ${theme.label}`);
        for (const value of theme.values) {const option = document.createElement('option'); option.value = value; option.textContent = value || '默认'; select.append(option);}
        identify?.(select, "theme-select", theme.id);
        select.value = theme.value;
        select.addEventListener('change', async () => {
          if (!current() || tab !== 'page') return;
          try {const revision = epoch; themePreview ??= options.createPageThemePreview!(); await themePreview.apply(theme.id, select.value); if (current() && revision === epoch) void read();}
          catch (error) {select.value = theme.value; message(errorText(error), true);}
        });
        label.append(name, select); themes.append(label);
      }
      slot.append(themes);
    }
    const query = search.value.trim().toLocaleLowerCase(); let count = 0;
    const visibleGroups: CssWorkspaceObservation['groups'][number][] = [];
    for (const group of displayed.groups) {
      if (tab === 'page' && (pageView === 'classes' ? group.id !== 'classes' : group.id === 'classes')) continue;
      const rows = group.rows.filter(row => (includeDefaults || !row.summaryHidden) && (!modifiedOnly || tab !== 'page' || pageView !== 'tokens' || baselines.has(row.name) && baselines.get(row.name)!.value !== row.value) && [row.name, row.label ?? '', row.value, ...(row.details ?? [])].join('\n').toLocaleLowerCase().includes(query));
      if (!rows.length) continue; count += rows.length; visibleGroups.push({...group, rows});
      const section = document.createElement('section'); section.className = 'css-group'; section.dataset.cssGroup = group.id;
      identify?.(section, "group", tab, group.id);
      const title = document.createElement('h4'); title.textContent = group.label; if(tab === 'selected' && group.id !== 'custom-properties')section.append(title);
      for (const row of rows) {
        const line = document.createElement('div'); line.className = row.name.startsWith('--') ? 'css-row css-token-row' : 'css-row';
        const identifyRow = (element: Element, action: string) => identify?.(element, `row-${action}`, tab, group.id, row.name);
        identifyRow(line, 'item');
        const label = row.label ?? row.name.replace(/^--/,'').replace(/[-_]+/g,' ');
        if (row.impact) {
          line.addEventListener('pointerenter', () => showImpact(row)); line.addEventListener('pointerleave', () => showImpact());
          line.addEventListener('focusin', () => showImpact(row)); line.addEventListener('focusout', event => {if (!line.contains(event.relatedTarget as Node)) showImpact();});
        }
        const name = document.createElement('code'); name.textContent = row.name;
        const presentation = row.name.startsWith('--') || group.id === 'classes' ? {value: document.createElement('code'), source: undefined, mount() {}, dispose() {}} : createCssRowPresentation(document,root,row,()=>current()&&(tab==='page'||targetCurrent()),previewFactory()&&row.editable!==false?(trigger)=>editors.open(trigger,row,displayed!):undefined,()=>displayed?.groups.flatMap(group=>group.rows)??[]);
        if(row.name.startsWith('--'))presentation.value.textContent=row.value;
        rowPresentations.push(presentation); const shownValue=presentation.value;
        const button = createIconButton(document, {label: `复制 ${row.name}`, variant: 'quiet', icon: icon(Copy), onClick: () => {void copyText(`${row.name}: ${row.value};`, button);}});
        identifyRow(button, "copy");
        const actions = document.createElement('div'); actions.className = 'css-row-actions';
        if (previewFactory() && row.editable !== false) {
          const edit = createIconButton(document, {label: `编辑 ${row.name}`, variant: 'quiet', icon: icon(Pencil), onClick: () => {
            if (!current() || (tab === 'selected' && !targetCurrent())) return;
            editors.open(edit, row, displayed!);
          }}); identifyRow(edit, "edit"); actions.append(edit);
        }
        if(presentation.source){identifyRow(presentation.source, "source"); actions.append(presentation.source);}
        actions.append(button);
        if (row.name.startsWith('--')) {
          line.dataset.cssToken = row.name; line.dataset.modified = String(baselines.has(row.name) && baselines.get(row.name)!.value !== row.value);
          const heading = document.createElement('div'); heading.className = 'css-token-heading';
          const identity = document.createElement('span'), title = document.createElement('strong'); title.textContent = label; identity.append(title,name);
          const kind = rowTool(row).kind, glyph = kind === 'color' ? Palette : row.usedBy?.some(name => /font/.test(name)) ? Type : kind === 'enum' ? Columns2 : SlidersHorizontal;
          heading.append(icon(glyph),identity);
          if (row.impact) {const pin = createIconButton(document,{label:`高亮 ${label} 的影响范围`,variant:'quiet',icon:icon(Crosshair),onClick:()=>{pinned = pinned?.name === row.name ? undefined : row; showImpact(); render(); controls();}}); pin.setAttribute('aria-pressed',String(pinned?.name===row.name));identifyRow(pin, "highlight"); heading.append(pin);}
          if (line.dataset.modified === 'true') {const restore = createIconButton(document,{label:`还原 ${label}`,variant:'quiet',icon:icon(RotateCcw),onClick:()=>{const baseline=baselines.get(row.name);if(baseline)void applyRow(row,baseline.value,baseline.priority);}});identifyRow(restore, "reset"); heading.append(restore);}
          // The same lossless editor, provenance and exact-copy ports remain available locally.
          const advanced = createIconButton(document,{label:`编辑 ${row.name}`,variant:'quiet',icon:icon(Pencil),onClick:()=>editors.open(advanced,row,displayed!)});
          if(previewFactory() && row.editable!==false){identifyRow(advanced, "edit"); heading.append(advanced);}
          line.append(heading);
          if(!previewFactory() || row.editable===false)line.append(shownValue);
        } else if (group.id === 'classes') {
          line.className = 'css-class-row'; line.tabIndex = 0; line.setAttribute('role','button');line.setAttribute('aria-pressed',String(pinned?.name===row.name));
          const identity=document.createElement('span'), description=document.createElement('small'); description.textContent=row.label ?? '当前页面选择器';identity.append(name,description);line.append(icon(Code2),identity,icon(Crosshair));
          const pin=()=>{pinned=pinned?.name===row.name?undefined:row;showImpact();render();controls();};line.addEventListener('click',pin);line.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();pin();}});
        } else line.append(name,shownValue,actions);
        if (row.name.startsWith('--') && previewFactory() && row.editable !== false) {
          const selector = createTokenSelector(document, row, value => applyRow(row,value), displayed.groups.flatMap(group => group.rows));
          if (selector) {identifyRow(selector, "value"); line.append(selector);}
        }
        section.append(line);
      }
      slot.append(section);
    }
    if(pinned){const next=displayed.groups.flatMap(group=>group.rows).find(row=>row.name===pinned!.name);if(next)pinned=next;else clearPin();}
    if (visibleGroups.length) visible = {...displayed, groups: visibleGroups, text: [displayed.label, ...(tab === 'page' && pageView === 'tokens' ? displayed.themes?.map(theme => `${theme.label}: ${theme.value}`) ?? [] : []), ...visibleGroups.flatMap(group => [`[${group.label}]`, ...group.rows.map(row => `${row.name}: ${row.value};${row.details?.length ? '\n' + row.details.join('\n') : ''}`)]), ...displayed.gaps.map(gap => `! ${gap}`)].join('\n')};
    for(const row of rowPresentations)row.mount();
    if(pinned)showImpact();
    scopeCount.textContent=`${count} ${tab==='page'&&pageView==='tokens'?'Tokens':tab==='page'?'样式类':'属性'}`;
    add.disabled = !current() || !visible || adding;
    if (!count && (query || !displayed.themes?.length || tab !== 'page')) {const empty = document.createElement('p'); empty.textContent = modifiedOnly && tab==='page' && pageView==='tokens' ? '没有匹配的修改' : query ? '无匹配项' : '没有可读样式'; slot.append(empty);}
    if (displayed.gaps.length) {
      const trigger = createIconButton(document, {label: `读取缺口 · ${displayed.gaps.length}`, variant: 'quiet', icon: icon(Info)});
      trigger.classList.add('css-gaps-trigger');
      const count = document.createElement('span'); count.textContent = String(displayed.gaps.length); trigger.append(count);
      const gaps = document.createElement('section'); gaps.className = 'css-row-popover css-gaps-popover'; gaps.setAttribute('aria-label', 'CSS 读取缺口');
      const heading = document.createElement('h4'); heading.textContent = '读取缺口'; gaps.append(heading);
      for (const text of displayed.gaps) {const item = document.createElement('p'); item.textContent = text; gaps.append(item);}
      slot.append(trigger); root.append(gaps);
      const binding = bindAnchoredPopover(trigger, gaps, {placement: 'top-end'});
      rowPresentations.push({mount() {}, dispose() {binding.dispose(); gaps.remove();}});
    }
  }
  async function applyRow(row: import('./contracts.js').CssWorkspaceRow, value: string, priority = row.priority ?? '') {
    const revision=epoch;if(!current() || !previewFactory() || row.editable===false || tab==='selected'&&!targetCurrent())return;
    try {const lease=preview??=previewFactory()!();const result=await lease.apply([{property:row.name,value,priority}]);if(!current()||revision!==epoch)return;await read();if(result.preserved.length)message(`保留页面修改：${result.preserved.join(', ')}`);}catch(error){if(current()&&revision===epoch)message(errorText(error),true);}
  }
  async function read() {
    if (!current() || (tab === 'selected' && !targetCurrent())) {invalidate(); return;}
    const ticket = ++epoch, selected = target, selectedTab = tab;
    displayed = undefined; busy = true; notice.clear(); render(); message('正在读取…'); controls();
    try {
      root.dataset.cssReadCount = String(Number(root.dataset.cssReadCount) + 1);
      const result = await (selectedTab === 'page' ? options.readPage() : selected!.read());
      if (disposed || ticket !== epoch) return;
      if (!current() || (selectedTab === 'selected' && !selected?.isCurrent())) {invalidate(); return;}
      for(const row of result.groups.flatMap(group=>group.rows))if(!baselines.has(row.name))baselines.set(row.name,{value:row.value,priority:row.priority??''});
      displayed = result; root.dataset.cssObservationRevision = String(ticket); root.dataset.cssScope = selectedTab; render(); message('');
    } catch (error) {if (!disposed && ticket === epoch) message(errorText(error), true);}
    finally {if (!disposed && ticket === epoch) {busy = false; controls();}}
  }
  async function copyText(text: string, _anchor: HTMLButtonElement) {
    if (!current() || !displayed || copying || (tab === 'selected' && !targetCurrent())) return;
    const ticket = epoch; copying = true; controls();
    try {await options.copyText(text); if (current() && ticket === epoch) {message(''); notice.show('已复制 CSS');}}
    catch (error) {if (current() && ticket === epoch) message(errorText(error), true);}
    finally {copying = false; if (!disposed) controls();}
  }
  async function releasePreview() {
    const original = preview, theme = themePreview, revision = epoch; preview = undefined; themePreview = undefined; editors.clear();
    const results = await Promise.all([original?.dispose(), theme?.dispose()]);
    if (revision === epoch && !disposed) editors.clear(results.flatMap(result => result?.preserved ?? []));
    return {changed: results.flatMap(result => result?.changed ?? []), preserved: results.flatMap(result => result?.preserved ?? [])};
  }
  function invalidate() {clearPin();previewBinding.close();epoch++; busy = false; displayed = undefined; void releasePreview().catch(()=>{}); render(); message('原 CSS 对象已不可用'); controls();}
  search.addEventListener('input', () => {render(); controls();});
  // Admission checks do not collect page facts. They release owned overrides promptly after withdrawal/detachment.
  const timer = view.setInterval(() => {
    if (!current() || (tab === 'selected' && target && !target.isCurrent())) {if (preview || themePreview || displayed || busy) invalidate(); else controls();}
  }, 250);
  render(); controls(); message(''); void read();
  return {
    setTarget(next, selectionOptions) {
      if (disposed) return;
      const same = target?.key === next?.key;
      if (same && !selectionOptions?.activate) return;
      if (same && tab === 'selected') {if (targetCurrent()) void read(); return;}
      if (selectionOptions?.activate) {tab = 'selected'; tabs.setValue(tab);}
      if (tab === 'page') {target = next; controls(); return;}
      epoch++; baselines.clear();clearPin();busy = false; displayed = undefined; const restored = releasePreview(); target = next;
      property.value = value.value = ''; important.checked = false;
      render(); controls(); message(''); void restored.then(result=>{if(current()&&target===next&&result.preserved.length)message(`保留页面修改：${result.preserved.join(', ')}`);}).catch(error => {if (current() && target === next) message(errorText(error), true);});
      if (tab === 'selected' && targetCurrent()) void read();
    },
    setCompact(value) {if (disposed || compact === value) return; compact = value; if(value) {editors.close();releaseRows();clearPin();previewBinding.close();} root.dataset.compact = String(value); if(!value)render();controls();},
    setPickers(next) {if (!disposed) {pickers = next; controls();}},
    dispose() {if (disposed) return; theme.dispose(); disposed = true; epoch++; view.clearInterval(timer); void releasePreview().catch(()=>{}); editors.dispose(); releaseRows(); clearPin(); previewBinding.dispose(); notice.dispose(); root.remove(); styles.release();},
  };
}
function errorText(error: unknown): string {return error instanceof Error ? error.message : String(error);}
