import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {installContextSource} from './context-source.mjs';
const requireTool = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium} = requireTool('@playwright/test');
const browser = await chromium.launch({headless: true, channel: 'chrome'});
try {
  const page = await browser.newPage();
  await page.route('https://html-content.test/**', route => route.fulfill({contentType: 'text/html', body: `<!doctype html><html><body><main id="page">
    <div id="wrapper-a"><div id="wrapper-b"><div id="pricing">
    ${['Starter', 'Team', 'Business', 'Enterprise'].map((name, i) => `<div data-card="${name}"><h2><span>${name}</span></h2><div>$${[9, 29, 79, 199][i]}/month</div><ul><li>Feature A</li><li><span>Feature B</span></li></ul><button>Buy ${name}</button></div>`).join('')}
    </div></div></div>
    <div id="picked-wrapper"><div><p>Standalone content</p></div></div>
    <div id="depth-content">Before <span>inline</span> after<div id="depth-wrapper-a"><div id="depth-wrapper-b"><p id="depth-text">Selected <em>content</em></p><button id="depth-action"><span>Continue</span></button></div></div> tail</div>
    <ul id="features"><li>One feature</li><li><span>Two features</span></li><li>Three features</li></ul>
    <div id="plain-action">Open details</div><button aria-label="Confirm">Submit</button>
    <div data-tool><p>PRIVATE-TOOL</p></div><input value="PRIVATE-INPUT"><textarea>PRIVATE-TEXTAREA</textarea><div contenteditable>PRIVATE-EDITOR</div>
    </main><section id="wide"></section><section id="deep"></section></body></html>`}));
  await page.goto('https://html-content.test/');
  await installContextSource(page);
  const result = await page.evaluate(async () => {
    const assert = (ok, message) => {if (!ok) throw Error(message);};
    const {formatContextStructure, captureStructure, CONTEXT_CAPTURE_DEPTH} = await import('https://context-source.test/context/index.ts');
    document.getElementById('plain-action').onclick = () => {};
    const options = {document, scopeId: 'content', isPagePermitted: () => true, isToolUiTarget: element => element.hasAttribute('data-tool')};
    const provider = window.createProvider(options);
    const ids = elements => elements.map(element => provider.registerElement(element));
    const cards = ids([...document.querySelectorAll('[data-card]')]);
    const buttons = ids([...document.querySelectorAll('[data-card] button')]);
    const wrappers = ids(['wrapper-a', 'wrapper-b', 'pricing', 'picked-wrapper'].map(id => document.getElementById(id)));
    const read = input => provider.readStructure({depth: 2000, ...input});
    const compact = await read({});
    const byId = new Map(compact.nodes.map(node => [node.id, node]));
    for (let i = 0; i < cards.length; i++) {
      const card = compact.nodes.find(node => node.id === cards[i]);
      const subtree = compact.nodes.filter(node => {for (let current = node; current; current = byId.get(current.parentId)) if (current.id === cards[i]) return true; return false;});
      const content = subtree.map(node => node.label).join('\n');
      assert(card?.tag === 'div' && content.includes(['Starter', 'Team', 'Business', 'Enterprise'][i]) && content.includes('$'), 'four meaningful pricing cards with independent nested content');
      assert(!card.label.includes('Buy') && !card.label.includes('$'), 'expanded cards do not repeat their published descendants');
      assert(subtree.some(node => node.id === buttons[i] && node.label.includes('Buy')), 'each purchase action remains navigable within its own card');
    }
    assert(wrappers.every(id => !compact.nodes.some(node => node.id === id)), 'registered one-child/collection wrappers are not pinned');
    const featureId = provider.registerElement(document.getElementById('features'));
    const feature = compact.nodes.find(node => node.id === featureId);
    assert(feature.label.includes('3 items: One feature; Two features; Three features'), 'plain list summarized as readable content');
    const featureItems = ids([...document.querySelectorAll('#features li, #features li span')]);
    assert(featureItems.every(id => !compact.nodes.some(node => node.id === id)), 'text-only list descendants are not redundant navigation rows');
    const handlerId = provider.registerElement(document.getElementById('plain-action'));
    assert(compact.nodes.some(node => node.id === handlerId && node.label.includes('Open details')), 'observable DOM handler hint');
    assert(compact.nodes.some(node => node.label.includes('Confirm')), 'standard accessible name in labels');
    assert(!JSON.stringify(compact).includes('PRIVATE-'), 'structure content privacy');
    const technical = await read({technical: true});
    assert(technical.nodes.some(node => node.id === wrappers[0]) && technical.nodes.some(node => featureItems.includes(node.id)), 'all-DOM view retains wrappers and plain list nodes');
    assert(technical.nodes.every(node => provider.resolveElement(node.id)?.localName === node.tag), 'all supplied tags are real DOM tags');
    const selected = await read({selectedId: wrappers[3]});
    const picked = selected.nodes.find(node => node.id === wrappers[3]);
    assert(picked?.parentId === provider.registerElement(document.getElementById('page')), 'picked wrapper retained with actual original parent');
    assert(provider.resolveElement(picked.id) === document.getElementById('picked-wrapper'), 'picked row retains exact locate target');
    const unselected = await read({});
    assert(!unselected.nodes.some(node => node.id === wrappers[3]), 'selection is per-read, not permanent registration state');
    const capture = await provider.capture(cards[1]);
    assert(capture.structure.nodes.some(node => node.id === cards[1] && node.tag === 'div'), 'capture preserves selected real tag');
    const copied = formatContextStructure(capture.structure);
    for (const name of ['Starter', 'Team', 'Business', 'Enterprise']) assert(copied.includes(name), 'default page depth preserves all four card labels');
    for (const id of buttons) assert(capture.structure.nodes.some(node => node.id === id), 'meaningful depth preserves all purchase actions through wrapper chains');
    assert(copied.includes('<div label=') && !copied.includes('<Element'), 'formatter keeps enriched labels separate from XML tag');
    assert(capture.snapshot.children.some(child => child.text?.includes('$29')), 'bounded child content is supplied in details');
    assert(capture.snapshot.children.every(child => !child.text || child.text.length <= 256), 'child text bounds');
    const contentRoot = provider.registerElement(document.getElementById('depth-content'));
    const depthContent = [];
    for (const depth of [1, 2, 3]) {
      const structure = await provider.readStructure({rootId: contentRoot, selectedId: contentRoot, depth});
      const text = formatContextStructure(structure, {technical: true});
      for (const part of ['Before', 'inline', 'after', 'Selected content', 'Continue', 'tail']) assert(text.split(part).length === 2, `depth ${depth} retains each independent text exactly once: ${part}`);
      const root = structure.nodes.find(node => node.id === contentRoot);
      assert(root?.semantic === false, 'explicit unnamed selected root is retained');
      assert(!structure.nodes.some(node => ['depth-wrapper-a', 'depth-wrapper-b'].includes(provider.resolveElement(node.id)?.id)), 'ordinary wrappers stay omitted');
      if (depth === 1) assert(structure.nodes.length === 1 && root.label.includes('Selected content Continue'), 'collapsed boundary keeps its bounded descendant summary');
      else assert(!root.label.includes('Selected content') && !root.label.includes('Continue') && !root.label.includes('inline'), 'expanded root owns only text outside included descendants');
      if (depth === 3) assert(structure.nodes.find(node => provider.resolveElement(node.id)?.id === 'depth-action')?.label === '<button>', 'expanded text-derived accessible name does not repeat its child');
      depthContent.push({depth, nodes: structure.nodes.length, text});
    }
    const boundaryFixture = document.createElement('section');
    boundaryFixture.setAttribute('aria-label', 'Boundary fixture');
    boundaryFixture.innerHTML = '<article id="page-boundary">Page boundary own <p>page-boundary-fact</p></article><article aria-label="Selected ancestor"><section aria-label="Selected branch"><div id="deep-picked" role="group" aria-label="selected-name-kept">selected-own-fact<section aria-label="Nested section"><article id="selected-boundary">selected-boundary-own<p>selected-boundary-fact</p></article></section></div></section></article><button id="explicit-equal-name" aria-label="Same explicit name"><span>Same explicit name</span></button>';
    document.getElementById('page').append(boundaryFixture);
    const deepPicked = provider.registerElement(document.getElementById('deep-picked'));
    const deepCapture = await provider.capture(deepPicked);
    const deepText = formatContextStructure(deepCapture.structure);
    for (const part of ['page-boundary-fact', 'selected-own-fact', 'selected-boundary-fact']) assert(deepText.split(part).length === 2, 'frozen page3 and deep selected subtree3 retain each owned fact once: ' + part);
    assert(!deepCapture.structure.nodes.find(node => provider.resolveElement(node.id)?.id === 'page').label.includes('page-boundary-fact'), 'frozen expanded ancestor excludes published descendants');
    assert(deepCapture.structure.nodes.find(node => provider.resolveElement(node.id)?.id === 'selected-boundary').label.includes('selected-boundary-fact'), 'frozen selected boundary keeps text from omitted descendants');
    assert(deepText.includes('selected-name-kept'), 'explicit selected accessible name is preserved');
    const exactExplicit = await provider.readStructure({rootId: provider.registerElement(document.getElementById('explicit-equal-name')), depth: 3});
    assert(exactExplicit.nodes[0].label.includes('Same explicit name'), 'explicit accessible name equal to descendant content survives expansion');
    const pageOnly = captureStructure(await provider.readStructure({depth: CONTEXT_CAPTURE_DEPTH}));
    const pageOnlyText = formatContextStructure(pageOnly);
    assert(pageOnlyText.split('page-boundary-fact').length === 2 && pageOnlyText.includes('selected-boundary-fact'), 'selection-free semantic page3 retains unexpanded descendants without repeating expanded text');
    const wide = document.getElementById('wide');
    for (let i = 0; i < 5000; i++) wide.appendChild(document.createElement('div')).textContent = `Row ${i}`;
    const bounded = window.createProvider({...options, scopeId: 'wide', maxNodes: 40});
    const wideRoot = bounded.registerElement(wide), late = bounded.registerElement(wide.lastElementChild);
    let projections = 0, styleCalls = 0;
    const styles = new Set(), originalCreate = document.implementation.createHTMLDocument.bind(document.implementation), originalStyle = window.getComputedStyle.bind(window);
    document.implementation.createHTMLDocument = (...args) => {projections++; return originalCreate(...args);};
    window.getComputedStyle = element => {styleCalls++; assert(!styles.has(element), 'one style read per original across structure summaries'); styles.add(element); return originalStyle(element);};
    const started = performance.now();
    const wideRead = await bounded.readStructure({rootId: wideRoot, selectedId: late, technical: true, depth: 2000});
    const milliseconds = performance.now() - started;
    window.getComputedStyle = originalStyle; document.implementation.createHTMLDocument = originalCreate;
    assert(projections === 1 && styleCalls <= 40 && wideRead.nodes.length <= 40 && wideRead.truncated, 'wide input is scanned/projected once within original budget');
    assert(wideRead.nodes.some(node => node.id === late), 'late picked target takes bounded priority over unrelated wide siblings');
    let deep = document.getElementById('deep');
    for (let i = 0; i < 50; i++) deep = deep.appendChild(document.createElement('div'));
    assert((await read({technical: true})).truncated, 'deep input has explicit bound');
    const tooDeep = provider.registerElement(deep);
    assert(await read({selectedId: tooDeep}).then(() => false, () => true), 'unprovable selected depth explicitly rejected');
    const foreign = document.createElement('button'); document.body.appendChild(foreign); const foreignId = provider.registerElement(foreign); foreign.remove();
    assert(await read({selectedId: foreignId}).then(() => false, () => true), 'stale selected ID rejected');
    bounded.dispose(); provider.dispose();
    return {cards: cards.length, purchaseActions: buttons.length, compactNodes: compact.nodes.length, technicalNodes: technical.nodes.length, depthContent,
      captureBoundary: {selected: deepText, pageOnly: pageOnlyText}, wide: {projections, styleCalls, nodes: wideRead.nodes.length, milliseconds}};
  });
  assert.equal(result.cards, 4);
  console.log('PASS HTML content projection', JSON.stringify(result));
} finally {await browser.close();}
