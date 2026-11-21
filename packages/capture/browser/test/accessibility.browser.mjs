import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {installContextSource} from './context-source.mjs';
const requireTool = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium} = requireTool('@playwright/test');
const browser = await chromium.launch({headless: true, channel: 'chrome'});
try {
  const page = await browser.newPage();
  page.on('pageerror', error => console.error(error));
  await page.route('https://semantics.test/**', route => route.fulfill({contentType: 'text/html', body: `<!doctype html><html><body>
    <span id="first">Save</span><span hidden id="second">changes</span><p id="help">Writes the current draft</p>
    <button id="save" aria-labelledby="first second" aria-describedby="help" aria-expanded="false" aria-valuetext="PRIVATE-ARIA">wrong fallback</button>
    <label for="user">Account name</label><input id="user" value="PRIVATE-INPUT">
    <label for="multi">First</label><label>Middle<input id="multi"></label><label for="multi">Last</label>
    <label>Password<input id="password" type="password" value="PRIVATE-PASSWORD"></label>
    <label for="textarea">Notes</label><textarea id="textarea">PRIVATE-TEXTAREA</textarea>
    <label for="select">Choice</label><select id="select"><option selected>PRIVATE-SELECT</option></select>
    <div id="editor" contenteditable role="textbox" aria-label="Editor"><span id="editor-child">PRIVATE-EDITOR</span></div>
    <button id="embedded">Safe <input value="PRIVATE-EMBEDDED"><span role="slider" aria-valuenow="97" aria-valuetext="PRIVATE-RANGE"></span></button>
    <input id="check" type="checkbox" disabled aria-checked="true" aria-label="Accept">
    <button id="aria-disabled" aria-disabled="true">Available focus</button><span id="programmatic" tabindex="-1">Target</span>
    <div style="display:none"><button id="hidden">Invisible</button></div>
    <div aria-hidden="true"><button id="aria-hidden" aria-hidden="false">Invisible too</button></div>
    <div inert><button id="inert">Inert</button></div><img id="image" alt="Portrait"><h2 id="heading">Settings</h2>
    <button id="description" aria-description="Author hint" title="Fallback">Go</button>
    <a id="semantic-link" title="Open catalog" type="text/html" href="https://person:PRIVATE-PASSWORD@catalog.test/plans?token=PRIVATE-QUERY#PRIVATE-FRAGMENT" data-testid="plan-link" data-component="PricingCard" data-section="pricing" data-payload='{"private":"PRIVATE-PAYLOAD"}' class="PRIVATE-CLASS" style="width:20px" width="20" aria-expanded="false">View plans</a>
    <a id="unsupported-link" href="data:text/plain,PRIVATE-HREF">Other link</a><a id="fragment-link" href="#PRIVATE-FRAGMENT">Jump</a>
    <div id="invalid-marker" data-component='{"private":"PRIVATE-MARKER"}'>Card</div><img id="decorative" alt="">
    <div data-tool><span id="tool-label">PRIVATE-TOOL</span></div><button id="tool-ref" aria-labelledby="tool-label">Safe</button>
    <div id="shadow"></div><iframe id="frame" srcdoc="<button>Frame</button>"></iframe>
    <section id="children"><button>One</button><a href="/next">Two</a></section>
    <button id="large"></button><div id="deep"></div>
    </body></html>`}));
  await page.goto('https://semantics.test/');
  await installContextSource(page);
  const result = await page.evaluate(async () => {
    const assert = (condition, message) => {if (!condition) throw Error(message);};
    const options = {document, isPagePermitted: () => true, isToolUiTarget: element => element.hasAttribute('data-tool')};
    const read = id => window.readElementContext(document.getElementById(id), options);
    let liveValueReads = 0;
    const originalAttribute = Element.prototype.getAttribute;
    Element.prototype.getAttribute = function (name) {
      if (this.ownerDocument === document && ['value', 'aria-valuenow', 'aria-valuetext', 'data-payload', 'data-private'].includes(name.toLowerCase())) {liveValueReads++; throw Error('Live value/private payload attribute read');}
      return originalAttribute.call(this, name);
    };
    for (const constructor of [HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement]) {
      const descriptor = Object.getOwnPropertyDescriptor(constructor.prototype, 'value');
      Object.defineProperty(constructor.prototype, 'value', {...descriptor, get() {
        if (this.ownerDocument === document) {liveValueReads++; throw Error('Live value read');}
        return descriptor.get.call(this);
      }});
    }
    const before = document.documentElement.outerHTML;
    const save = read('save');
    assert(save.element.role === 'button' && save.element.name === 'Save changes', 'ordered ID refs including hidden referenced text');
    assert(save.accessibility.description === 'Writes the current draft', 'aria-describedby');
    assert(save.accessibility.attributes['aria-expanded'] === 'false' && !('aria-valuetext' in save.accessibility.attributes), 'finite non-value attributes');
    assert(save.accessibility.focusable && !save.accessibility.hidden, 'native focus');
    const user = read('user');
    assert(user.element.role === 'textbox' && user.element.name === 'Account name', 'native external label');
    assert(read('multi').element.name === 'First Middle Last', 'native labels preserve original document order');
    assert(read('password').element.name === 'Password' && read('password').element.role === undefined, 'wrapping password label, no fabricated role');
    assert(read('textarea').element.name === 'Notes' && read('select').element.name === 'Choice', 'textarea/select native labels');
    assert(read('image').element.role === 'img' && read('image').element.name === 'Portrait', 'native image role/alt');
    assert(read('heading').element.role === 'heading' && read('heading').element.name === 'Settings', 'heading');
    assert(read('description').accessibility.description === 'Author hint', 'aria-description precedence over title');
    const semantic = read('semantic-link'), attributes = semantic.accessibility.attributes;
    assert(attributes.href === 'https://catalog.test/plans' && attributes.title === 'Open catalog' && attributes.type === 'text/html', 'useful supplied native properties and sanitized target');
    assert(attributes.id === 'semantic-link' && attributes['data-testid'] === 'plan-link' && attributes['data-component'] === 'PricingCard' && attributes['data-section'] === 'pricing', 'finite semantic marker values');
    assert(!JSON.stringify(semantic).includes('PRIVATE-') && !('style' in attributes) && !('class' in attributes) && !('width' in attributes), 'private/executable/layout payloads excluded from properties');
    assert(!('href' in read('unsupported-link').accessibility.attributes) && !('href' in read('fragment-link').accessibility.attributes), 'unsupported and fragment-only targets omitted');
    assert(!('data-component' in read('invalid-marker').accessibility.attributes), 'JSON marker payload omitted');
    assert(read('password').accessibility.attributes.type === 'password' && !('value' in read('password').accessibility.attributes), 'control type is separate from its unread value');
    assert(read('image').accessibility.attributes.alt === 'Portrait' && read('decorative').accessibility.attributes.alt === '', 'supplied alt including decorative empty value retained');
    assert(!read('check').accessibility.focusable && read('check').element.role === 'checkbox', 'native disabled');
    assert(read('aria-disabled').accessibility.focusable, 'aria-disabled does not disable native focus');
    assert(read('programmatic').accessibility.focusable, 'tabindex=-1 is programmatically focusable');
    for (const id of ['hidden', 'aria-hidden', 'inert']) {
      const facts = read(id).accessibility;
      assert(facts.hidden && !facts.focusable, `${id} ancestor exclusion`);
    }
    const privateIds = ['user', 'password', 'textarea', 'select', 'editor', 'editor-child', 'embedded', 'tool-ref'];
    for (const id of privateIds) assert(!JSON.stringify(read(id)).includes('PRIVATE-'), `${id} privacy`);
    assert(liveValueReads === 0, 'no original value getters');
    assert(document.documentElement.outerHTML === before, 'observation does not mutate the original page');
    let projections = 0, styleCalls = 0;
    const seenStyles = new Set();
    const originalCreate = document.implementation.createHTMLDocument.bind(document.implementation);
    const originalStyle = window.getComputedStyle.bind(window);
    document.implementation.createHTMLDocument = (...args) => {projections++; return originalCreate(...args);};
    window.getComputedStyle = element => {styleCalls++; assert(!seenStyles.has(element), 'styles shared across child summaries'); seenStyles.add(element); return originalStyle(element);};
    const children = read('children');
    window.getComputedStyle = originalStyle;
    document.implementation.createHTMLDocument = originalCreate;
    assert(projections === 1 && children.children.map(child => child.name).join(',') === 'One,Two', 'one shared projection and standard child names');
    const large = document.getElementById('large');
    for (let i = 0; i < 1500; i++) large.appendChild(document.createElement('span')).textContent = 'long ';
    const bounded = read('large');
    assert(bounded.gaps.some(gap => gap.includes('1000 visited nodes')), 'explicit total node bound');
    assert(bounded.children.length <= 20 && (bounded.element.name?.length ?? 0) <= 256, 'bounded output');
    large.setAttribute('aria-label', 'x'.repeat(2000)); large.setAttribute('aria-description', 'y'.repeat(2000));
    const lengths = read('large');
    assert(lengths.element.name.length === 256 && lengths.accessibility.description.length === 512 && lengths.accessibility.attributes['aria-label'].length === 512, 'string bounds');
    const refRoot = document.createElement('button'); refRoot.id = 'many-refs'; document.body.appendChild(refRoot);
    const ids = [];
    for (let i = 0; i < 10; i++) {const label = document.createElement('span'); label.id = `ref-${i}`; label.textContent = `Label${i}`; document.body.appendChild(label); ids.push(label.id);}
    refRoot.setAttribute('aria-labelledby', ids.join(' '));
    const limitedRefs = read('many-refs');
    assert(limitedRefs.element.name.endsWith('Label7') && !limitedRefs.element.name.includes('Label8') && limitedRefs.gaps.some(gap => gap.includes('8 per attribute')), 'bounded reference expansion');
    const {ELEMENT_ACCESSIBILITY_ATTRIBUTES} = await import('https://context-source.test/context/index.ts');
    const attributesRoot = document.createElement('button'); attributesRoot.id = 'many-attributes'; document.body.appendChild(attributesRoot);
    for (const key of ELEMENT_ACCESSIBILITY_ATTRIBUTES) attributesRoot.setAttribute(key, key === 'role' ? 'button' : 'true');
    assert(Object.keys(window.readElementContext(attributesRoot, options).accessibility.attributes).length === 32, 'supplied attribute count bound');
    const textRoot = document.createElement('button'); textRoot.id = 'many-text'; document.body.appendChild(textRoot);
    textRoot.textContent = 't'.repeat(20000);
    assert(read('many-text').gaps.some(gap => gap.includes('16000 characters')), 'projection text bound');
    let deep = document.getElementById('deep');
    for (let i = 0; i < 40; i++) deep = deep.appendChild(document.createElement('div'));
    assert(window.readElementContext(deep, options).accessibility === undefined, 'incomplete ancestor proof omits facts');
    const reject = (element, override = {}) => {try {window.readElementContext(element, {...options, ...override}); return false;} catch {return true;}};
    assert(reject(document.getElementById('save'), {isPagePermitted: () => false}), 'denied permission');
    let permissionChecks = 0;
    assert(reject(document.getElementById('save'), {isPagePermitted: () => ++permissionChecks === 1}), 'permission revoked at final fence');
    assert(reject(document.createElement('button')), 'detached proof');
    assert(reject(document.querySelector('[data-tool]')), 'tool root');
    const shadow = document.getElementById('shadow').attachShadow({mode: 'open'});
    shadow.innerHTML = '<button>Shadow</button>';
    assert(reject(shadow.firstElementChild), 'shadow interior proof');
    assert(reject(document.getElementById('frame').contentDocument.querySelector('button')), 'frame proof');
    return {assertions: 'roles, labels, references, descriptions, hidden, disabled, focus, privacy, budgets, original-document fences', projections, styleCalls, liveValueReads};
  });
  assert.equal(result.liveValueReads, 0);
  console.log('PASS DOM accessibility browser contract', JSON.stringify(result));
} finally {await browser.close();}
