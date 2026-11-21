import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const requireCapture = createRequire(new URL('../../package.json', import.meta.url));
const ts = requireCapture('typescript');
const requireTool = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium} = requireTool('@playwright/test');
const browser = await chromium.launch({headless: true, channel: 'chrome'});
try {
  const page = await browser.newPage();
  await page.route('https://css-source.test/**', async route => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (!/^[a-z-]+\.js$/.test(name)) throw Error('Invalid CSS source fixture');
    const source = await readFile(new URL(`../src/styles/${name.replace(/\.js$/, '.ts')}`, import.meta.url), 'utf8');
    const body = ts.transpileModule(source, {compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022}}).outputText;
    await route.fulfill({contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}, body});
  });
  await page.route('https://css-foreign.test/theme.css', route => route.fulfill({contentType: 'text/css', body: ':root {--Foreign: 31px;} .card {outline: 1px solid green;}'}));
  await page.route('https://css-observation.test/**', route => route.fulfill({contentType: 'text/html', body: `<!doctype html><html><head>
    <style>
      :root {--Accent: rgb(180, 20, 30); --accent: rgb(20, 30, 180); --space: 12px; --radius: 7px; --Mixed: var(--Accent); --Important: 42px !important;}
      .variable-usage {border-radius: var(--radius); gap: var(--space);}
      .card {--LocalOnly: local; display: grid; grid-template-columns: 100px 100px; margin: 3px 4px; padding: var(--space); font-family: sans-serif; font-size: 18px; line-height: 24px; background-color: var(--Accent); border: 2px solid rgb(4, 5, 6); border-radius: 7px; box-shadow: 1px 2px 3px rgb(10, 20, 30);}
      @media (min-width: 99999px) {:root {--Inactive: 22px;}}
      @supports (display: grid) {:root {--Supported: 1;}}
      @layer theme {:root {--Layer: 2;}}
      @property --Registered {syntax: '<length>'; inherits: false; initial-value: 7px;}
    </style>
    <link rel="stylesheet" href="https://css-foreign.test/theme.css">
    <style data-hui-styles>.hui-root {--ToolFoundation: private; color: var(--ToolFoundation);}</style>
    </head><body>
      <div id="target" class="card" style="color: rgb(1, 2, 3) !important; padding: 6px 10px; --Inline: 5px;">Card</div>
      <div data-tool><style>:root {--ToolSheet: private;}</style><div style="--ToolInline: private"></div></div>
      <div id="shadow-host"></div><iframe id="frame" srcdoc="<div id='foreign'>Foreign</div>"></iframe>
      <svg><rect id="svg" width="10" height="10" /></svg>
    </body></html>`}));
  await page.goto('https://css-observation.test/');
  const result = await page.evaluate(async () => {
    const api = await import('https://css-source.test/index.js');
    const {readPageCssTokens, readElementCss, formatCssObservation, formatCssPropertyDetails, createCssOverrideLease, compactCssProperties, createCssThemeLease} = api;
    let checks = 0;
    const check = (ok, message) => {checks++; if (!ok) throw Error(message);};
    const rejects = (action, message) => {let rejected = false; try {action();} catch {rejected = true;} check(rejected, message);};
    const options = {document, isPagePermitted: () => true, isToolUiTarget: element => element.hasAttribute('data-tool')};
    const target = document.getElementById('target');
    const adopted = new CSSStyleSheet(); adopted.replaceSync(':root {--Adopted: 13px;}'); document.adoptedStyleSheets = [adopted];
    const disabled = document.createElement('style'); disabled.textContent = ':root {--Disabled: 6px;}'; document.head.append(disabled); disabled.sheet.disabled = true;
    const shadow = document.getElementById('shadow-host').attachShadow({mode: 'open'});
    shadow.innerHTML = '<style>.inside {--ShadowOnly: 9px; color: rgb(9, 8, 7);}</style><div class="inside">Shadow</div>';

    const pageTokens = readPageCssTokens(options);
    const token = name => pageTokens.tokens.find(item => item.name === name);
    check(token('--Accent').usedBy.includes('background-color'), 'observed variable usage is structured property evidence');
    check(['border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius'].every(property => token('--radius').usedBy.includes(property)), 'pending-substitution radius shorthand retains all observed property usages');
    check(['row-gap', 'column-gap'].every(property => token('--space').usedBy.includes(property)), 'pending-substitution gap shorthand retains both observed property usages');
    check(token('--Accent').rootValue === 'rgb(180, 20, 30)' && token('--accent').rootValue === 'rgb(20, 30, 180)', 'case-sensitive names and independent root values');
    check(token('--Mixed').rootValue === 'rgb(180, 20, 30)' && token('--Mixed').declarations[0].value === 'var(--Accent)', 'resolved and declared values remain separate');
    check(token('--LocalOnly').rootValue === undefined && token('--LocalOnly').declarations[0].selector === '.card', 'local-only token is not claimed to resolve at root');
    check(token('--Inline').declarations[0].source === 'inline' && token('--Inline').declarations[0].selector === 'div#target', 'readable inline origin');
    check(token('--Inactive').rootValue === undefined && token('--Inactive').declarations[0].conditions.some(value => value.includes('99999px')), 'inactive conditional declaration is not reported as active');
    check(token('--Supported').declarations[0].conditions.some(value => value.includes('display: grid')), 'supports provenance');
    check(token('--Layer').declarations[0].conditions.some(value => value.includes('theme')), 'layer provenance');
    check(token('--Important').declarations[0].priority === 'important', 'declaration priority is independent provenance');
    check(token('--Disabled').rootValue === undefined && token('--Disabled').declarations[0].conditions.includes('stylesheet disabled'), 'disabled stylesheet evidence does not claim root resolution');
    check(token('--Adopted').rootValue === '13px' && token('--Adopted').declarations[0].source === 'stylesheet', 'adopted stylesheet evidence');
    check(token('--Foreign').rootValue === '31px' && token('--Foreign').declarations.length === 0 && pageTokens.gaps.some(gap => gap.code === 'stylesheet-inaccessible' && gap.href === 'https://css-foreign.test/theme.css'), 'real cross-origin CSS applies while its provenance remains inaccessible');
    check(!token('--ToolInline') && !token('--ToolSheet')?.declarations.length, 'tool declaration sources excluded');
    check(!token('--ToolFoundation'), 'document-installed shared tool stylesheet is excluded from variable and usage observation');
    check(pageTokens.gaps.some(gap => gap.code === 'shadow-excluded') && !token('--ShadowOnly'), 'page scan explicitly excludes shadow declarations');
    check(token('--Accent').declarations[0].rulePath.every(Number.isInteger), 'readable CSSOM rule path');

    const selected = readElementCss(target, options);
    check(selected.groups.background.some(item => item.property === 'background-image' && item.value === 'none'), 'background longhands observed');
    check(selected.groups.motion.find(item=>item.property==='transition-duration').value==='0s','motion longhands observed');
    const motionLease=createCssOverrideLease(target,options);
    motionLease.apply([{property:'transition-duration',value:'200ms'},{property:'animation-delay',value:'-1s'},{property:'transition-timing-function',value:'cubic-bezier(.25,.1,.25,1)'}]);
    check(target.style.transitionDuration==='200ms'&&target.style.animationDelay==='-1s','typed motion longhands admitted');
    motionLease.dispose();
    const backgroundLease=createCssOverrideLease(target,options);
    backgroundLease.apply([{property:'background-image',value:'linear-gradient(red, blue)'},{property:'background-size',value:'cover'}]);
    check(target.style.backgroundImage.includes('linear-gradient')&&target.style.backgroundSize==='cover','background batch permitted');
    rejects(()=>backgroundLease.apply([{property:'background-image',value:'none'},{property:'background-size',value:'not-a-size'}]),'invalid background batch rejected');
    check(target.style.backgroundImage.includes('linear-gradient'),'invalid batch wrote nothing');
    target.style.backgroundImage='linear-gradient(green, yellow)';
    check(backgroundLease.dispose().preserved.includes('background-image')&&target.style.backgroundSize==='','concurrent background edit retained and owned size restored');
    target.style.removeProperty('background-image');
    const value = (group, property) => selected.groups[group].find(item => item.property === property)?.value;
    check(Object.keys(selected.groups).join(',') === 'layout,spacing,typography,colors,background,borders,radius,shadow,motion', 'all compact CSS panel groups supplied');
    check(value('layout', 'display') === 'grid' && value('spacing', 'padding-left') === '10px' && value('typography', 'font-size') === '18px', 'actual layout spacing typography');
    check(value('colors', 'background-color') === 'rgb(180, 20, 30)' && value('borders', 'border-top-width') === '2px' && value('radius', 'border-top-left-radius') === '7px' && value('shadow', 'box-shadow').includes('1px 2px 3px'), 'actual colors borders radius shadow');
    check(selected.customProperties.some(item => item.property === '--LocalOnly' && item.value === 'local'), 'resolved selected custom properties');
    const background = selected.declarations.find(row => row.property === 'background-color');
    check(background?.value === 'var(--Accent)' && background.references.some(row => row.property === '--Accent' && row.value === 'rgb(180, 20, 30)'), 'matched declaration retains actual var reference and selected-Element resolution');
    check(selected.declarations.some(row => row.property === 'color' && row.source === 'inline' && row.priority === 'important'), 'selected inline declarations retain real priority');
    check(formatCssPropertyDetails(selected, 'padding-left').some(text => text.includes('var(--space)') && text.includes('--space → 12px')), 'shorthand variable evidence remains discoverable from its longhand row');
    check(formatCssObservation(selected).includes('padding: var(--space);'), 'copy text retains the original shorthand declaration and its variable expression');
    check(selected.gaps.some(gap => gap.code === 'stylesheet-inaccessible'), 'matched declaration gaps preserve inaccessible source evidence');
    check(readElementCss(shadow.querySelector('.inside'), options).declarations.some(row => row.property === '--ShadowOnly' && row.selector === '.inside'), 'selected shadow Element reads declarations from its own style scope');
    const boundedSelected = readElementCss(target, {...options, limits: {declarations: 1, stylesheets: 1, rules: 1}});
    check(boundedSelected.declarations.length <= 1 && boundedSelected.gaps.some(gap => gap.code === 'limit'), 'selected declaration scan obeys the original finite budgets');
    target.style.fontFamily = '"var(--LiteralText)"';
    check(!readElementCss(target, options).declarations.find(row => row.property === 'font-family').references.length, 'quoted CSS strings do not invent variable references');
    target.style.removeProperty('font-family');
    check(readElementCss(shadow.querySelector('.inside'), options).customProperties.some(item => item.property === '--ShadowOnly' && item.value === '9px'), 'exact runtime-associated shadow Element uses its own computed scope');
    const copied = formatCssObservation(pageTokens), selectedCopy = formatCssObservation(selected);
    check(copied.includes('resolved on documentElement') && copied.includes('not resolved on documentElement') && copied.includes('declared: var(--Accent)') && copied.includes('stylesheet-inaccessible') && copied.includes('not evaluated'), 'standalone copy retains value/provenance/gap distinctions');
    check(selectedCopy.includes('Computed CSS for <div>') && selectedCopy.includes('[spacing]') && selectedCopy.includes('padding-left: 10px;') && selectedCopy.includes('[custom properties resolved on selected Element]'), 'selected copy is useful CSS grouped text');
    check(!Object.values(pageTokens).includes(document) && !JSON.stringify(pageTokens).includes('ownerDocument'), 'copied facts contain no DOM handles');

    const concise = compactCssProperties([
      ...['position:static', 'padding-left:0px', 'transform:none', 'width:0px', 'min-width:0px', 'opacity:0', 'display:none', 'top:0px', 'z-index:0', 'flex-shrink:0', '--Zero:0'].map(text => {const [property, value] = text.split(':'); return {property, value};}),
      {property: 'border-top-style', value: 'none'}, {property: 'border-top-width', value: '0px'}, {property: 'border-top-color', value: 'rgb(1, 2, 3)'},
      {property: 'text-decoration-line', value: 'none'}, {property: 'text-decoration-color', value: 'rgb(1, 2, 3)'},
    ]).map(row => row.property);
    check(concise.join(',') === 'width,min-width,opacity,display,top,z-index,flex-shrink,--Zero', 'property-aware summary preserves meaningful zero/none and variables, removes inactive detail');
    check(!selectedCopy.includes('position: static;') && formatCssObservation(selected, {includeDefaults: true}).includes('position: static;') && selected.groups.layout.some(row => row.property === 'position'), 'concise and complete copy project the same unchanged observation');

    const themeStyle = document.createElement('style'); themeStyle.textContent = 'html[data-theme="day"]{--ThemeValue:day}html[data-theme="night"]{--ThemeValue:night}.dark{--Mode:dark}.light{--Mode:light}.unrelated{--Other:no}@media(min-width:99999px){html[data-theme="inactive"]{--No:no}}'; document.head.append(themeStyle);
    const themes = readPageCssTokens(options).themes;
    check(themes.length === 2 && themes.find(theme => theme.id === 'root:data-theme').values.join(',') === ',day,night', 'only actual simple unconditional themes are discovered, without invented options');
    check(!themes.some(theme => theme.values.includes('unrelated') || theme.values.includes('inactive')), 'unrelated classes and inactive conditional selectors do not become themes');
    const theme = createCssThemeLease(themes, options);
    theme.apply('root:data-theme', 'night'); check(getComputedStyle(document.documentElement).getPropertyValue('--ThemeValue') === 'night', 'theme choice changes real resolved variables');
    theme.reset(); check(!document.documentElement.hasAttribute('data-theme'), 'reset restores absent theme attribute');
    rejects(() => theme.apply('root:data-theme', 'invented'), 'unobserved theme choice rejected');
    theme.apply('root:class', 'dark'); document.documentElement.classList.add('business-change'); theme.reset();
    check(document.documentElement.classList.contains('business-change') && !document.documentElement.classList.contains('dark'), 'theme reset preserves unrelated concurrent classes');
    theme.apply('root:data-theme', 'night'); document.documentElement.setAttribute('data-theme', 'day');
    check(theme.reset().preserved.includes('root:data-theme') && document.documentElement.getAttribute('data-theme') === 'day', 'theme reset preserves concurrent page theme changes');
    theme.apply('root:data-theme', 'night'); theme.dispose(); theme.dispose(); check(document.documentElement.getAttribute('data-theme') === 'day', 'theme close restores latest baseline and is idempotent');
    rejects(() => theme.apply('root:data-theme', 'night'), 'disposed theme rejects writes');
    document.documentElement.removeAttribute('data-theme'); document.documentElement.classList.remove('business-change');
    document.body.classList.add('dark');
    check(readPageCssTokens(options).themes.find(theme => theme.id === 'body:class').values.includes('light') && !readPageCssTokens(options).themes.some(theme => theme.id === 'root:class'), 'generic class alternatives follow the observed body owner together');
    document.body.classList.remove('dark');
    let themePermitted = true;
    const revokedTheme = createCssThemeLease(themes, {...options, isPagePermitted: () => themePermitted}); revokedTheme.apply('root:data-theme', 'night'); themePermitted = false;
    rejects(() => revokedTheme.apply('root:data-theme', 'day'), 'theme permission withdrawal fences new writes'); revokedTheme.dispose();
    check(!document.documentElement.hasAttribute('data-theme'), 'theme cleanup remains possible after withdrawal');
    themeStyle.remove();

    const lease = createCssOverrideLease(target, options);
    lease.apply([{property: 'color', value: 'rgb(40, 50, 60)', priority: 'important'}, {property: 'padding-left', value: '20px'}, {property: '--PreviewCase', value: '8px'}]);
    check(getComputedStyle(target).color === 'rgb(40, 50, 60)' && getComputedStyle(target).paddingLeft === '20px' && getComputedStyle(target).getPropertyValue('--PreviewCase') === '8px', 'explicit apply changes real styles');
    const beforeInvalid = target.style.cssText;
    rejects(() => lease.apply([{property: 'width', value: '100px'}, {property: 'padding', value: '4px'}]), 'invalid shorthand rejects complete batch');
    check(target.style.cssText === beforeInvalid, 'failed batch makes zero page writes');
    rejects(() => lease.apply([{property: 'color', value: 'red; width: 1000px'}]), 'CSS declaration injection rejected');
    rejects(() => lease.apply([{property: '--', value: 'yes'}]), 'empty custom identifier rejected');
    target.style.setProperty('--HugeOriginal', 'x'.repeat(2049));
    rejects(() => lease.apply([{property: 'height', value: '100px'}, {property: '--HugeOriginal', value: 'small'}]), 'oversized undo baseline rejects complete batch');
    check(target.style.height === '' && target.style.getPropertyValue('--HugeOriginal').length === 2049, 'oversized original remains exact and earlier batch property unchanged');
    target.style.removeProperty('--HugeOriginal');
    target.style.setProperty('color', 'rgb(8, 9, 10)', 'important');
    target.style.paddingRight = '33px'; target.style.opacity = '0.7';
    const reset = lease.reset();
    check(reset.preserved.includes('color') && target.style.color === 'rgb(8, 9, 10)' && target.style.getPropertyPriority('color') === 'important', 'same-property concurrent edit preserved');
    check(target.style.paddingLeft === '10px' && target.style.paddingRight === '33px' && target.style.opacity === '0.7', 'longhand restoration preserves concurrent shorthand sibling and unrelated edits');
    check(target.style.getPropertyValue('--PreviewCase') === '', 'newly introduced custom property removed');
    lease.apply([{property: 'width', value: '200px'}]);
    target.style.width = '222px';
    const reapplied = lease.apply([{property: 'width', value: '250px'}]);
    check(reapplied.preserved.includes('width') && target.style.width === '250px', 'explicit reapply records intervening page baseline');
    lease.reset(); check(target.style.width === '222px', 'reapply restores newest page edit');
    lease.apply([{property: 'color', value: 'red', priority: 'important'}]);
    target.style.setProperty('color', 'red', '');
    check(lease.reset().preserved.includes('color') && target.style.getPropertyPriority('color') === '', 'same value with changed priority remains a business edit');
    lease.apply([{property: 'padding-left', value: '40px'}]); target.style.padding = '9px';
    check(lease.reset().preserved.includes('padding-left') && target.style.paddingLeft === '9px', 'concurrent shorthand change survives reset');
    lease.apply([{property: '--LeaseCase', value: 'one'}, {property: '--leasecase', value: 'two'}, {property: '--Escaped Name', value: 'three'}]);
    check(target.style.getPropertyValue('--LeaseCase') === 'one' && target.style.getPropertyValue('--leasecase') === 'two', 'preview preserves custom property case');
    check(target.style.getPropertyValue('--Escaped Name') === 'three' && target.style.cssText.includes('--Escaped\\ Name'), 'CSSOM actual custom names retain browser escaping');
    const disposed = lease.dispose();
    check(lease.disposed && disposed.changed.includes('--LeaseCase') && target.style.getPropertyValue('--LeaseCase') === '', 'dispose restores owned values');
    check(lease.dispose().changed.length === 0, 'dispose is idempotent');
    rejects(() => lease.apply([{property: 'width', value: '300px'}]), 'disposed lease rejects writes');

    let admitted = true;
    const revoked = createCssOverrideLease(target, {...options, isPagePermitted: () => admitted});
    revoked.apply([{property: 'width', value: '333px'}]); admitted = false;
    rejects(() => revoked.apply([{property: 'width', value: '444px'}]), 'withdrawn permission rejects apply');
    target.remove(); revoked.dispose();
    check(target.style.width === '222px', 'cleanup restores owned edits after withdrawal and detachment');
    document.body.append(target);
    const svg = document.getElementById('svg'), svgLease = createCssOverrideLease(svg, options);
    svgLease.apply([{property: 'opacity', value: '0.4'}]); check(getComputedStyle(svg).opacity === '0.4', 'native SVG Element preview'); svgLease.dispose();
    check(svg.style.opacity === '', 'native SVG cleanup');

    rejects(() => readElementCss(document.getElementById('frame').contentDocument.getElementById('foreign'), options), 'foreign Document Element rejected');
    rejects(() => readElementCss(document.createElement('div'), options), 'detached Element rejected');
    rejects(() => readElementCss(document.querySelector('[data-tool] div'), options), 'tool Element rejected');
    rejects(() => readPageCssTokens({...options, isPagePermitted: () => false}), 'denied observation rejected');
    let admissionChecks = 0;
    rejects(() => readPageCssTokens({...options, isPagePermitted: () => ++admissionChecks === 1}), 'final admission fence rejects stale result');
    const limited = readPageCssTokens({...options, limits: {tokens: 2, declarations: 1, elements: 1, rules: 1, stylesheets: 1, valueLength: 4}});
    check(limited.tokens.length <= 2 && limited.tokens.flatMap(item => item.declarations).length <= 1 && limited.tokens.every(item => (item.rootValue?.length ?? 0) <= 4) && limited.gaps.some(gap => gap.code === 'limit'), 'lower work and payload budgets enforced');
    const empty = readPageCssTokens({...options, limits: {tokens: 0, declarations: 0, elements: 0, rules: 0, stylesheets: 0}});
    check(empty.tokens.length === 0 && empty.gaps.some(gap => gap.code === 'limit'), 'explicit zero budgets omit work');
    rejects(() => readPageCssTokens({...options, limits: {tokens: Infinity}}), 'non-finite limit rejected');
    rejects(() => readElementCss(target, {...options, limits: {tokens: -1}}), 'negative limit rejected');
    const tools = [];
    for (let i = 0; i < 100; i++) {const node = document.createElement('div'); node.setAttribute('data-budget-tool', ''); tools.push(node);}
    document.body.prepend(...tools);
    let rejectedVisits = 0;
    readPageCssTokens({...options, limits: {elements: 9}, isToolUiTarget: node => {if (node.hasAttribute('data-budget-tool')) {rejectedVisits++; return true;} return node.hasAttribute('data-tool');}});
    check(rejectedVisits <= 3, 'excluded sibling visits count toward the inline traversal budget');
    tools.forEach(node => node.remove());
    return {checks, groups: Object.keys(selected.groups), tokenNames: pageTokens.tokens.map(item => item.name), gapCodes: [...new Set(pageTokens.gaps.map(item => item.code))], preview: 'real computed apply/reset/dispose and concurrent edits verified'};
  });
  assert(result.checks >= 45);
  console.log('PASS CSS browser contract', JSON.stringify(result));
} finally {await browser.close();}
