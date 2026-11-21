import {cssMatchingRegions} from './impact.js';
import {isFrameHtml} from '../../frames/html-provider.js';
/** @aiPurpose Adapt public CSS observations and original Runtime RPCs into supplied Overlay presentation. */
import {CSS_PROPERTY_GROUPS, compactCssProperties, readPageCssTokens, readElementCss, formatCssObservation, formatCssPropertyDetails, createCssOverrideLease, type BrowserCssOptions} from '@icomment/sources/browser';
import {isGetComputedStyleResult, isGetStyleSourcesResult, MAX_VISUAL_CSS_PROPERTIES, MAX_VISUAL_SOURCE_DECLARATIONS, MAX_VISUAL_STYLE_SOURCES, type GetComputedStyleResult} from '@dancingai/inspection-contracts/protocol';
import type {CssWorkspaceObservation, CssWorkspaceTarget} from '@dancingai/inspection/overlay';
import type {HtmlInspectionProvider} from '@icomment/sources/browser/context';
import type {PageV2Scope} from '../../v2/contracts.js';
import {isHtmlTool} from '../html/provider.js';

const propertyLabels: Record<string,string> = {'color':'文字颜色','background-color':'背景颜色','font-size':'字号','font-family':'字体','padding':'内边距','margin':'外边距','gap':'间距','grid-template-columns':'列布局','line-height':'行高','border-radius':'圆角','box-shadow':'阴影'};
function tokenLabel(name: string, usedBy: readonly string[]): string {
  const meanings = [...new Set(usedBy.map(property => propertyLabels[property] ?? (/^padding-/.test(property) ? '内边距' : /^margin-/.test(property) ? '外边距' : /gap$/.test(property) ? '间距' : /color$/.test(property) ? '颜色' : property)))];
  return meanings.length ? meanings.slice(0,2).join(' · ') : name.replace(/^--/, '').replace(/[-_]+/g, ' ');
}
const labels: Record<string, string> = {layout: '布局', spacing: '间距', typography: '字体', colors: '颜色', background: '背景图片', borders: '边框', radius: '圆角', shadow: '阴影', motion: '动画与过渡'};
/** @aiPurpose Read bounded page variables through Capture. @aiUsage Supply the original Document and admission predicate. */
export function readPageCss(options: BrowserCssOptions): CssWorkspaceObservation {
  const observation = pageCssObservation(readPageCssTokens(options)), matching = cssMatchingRegions(options);
  const groups = [...observation.groups.map(group => ({...group, rows: group.rows.map(row => ({...row, impact: matching.token(row.name), priority: options.document.documentElement.style.getPropertyPriority(row.name) === 'important' ? 'important' as const : '' as const}))})), matching.classes];
  const gaps = [...observation.gaps, ...matching.gaps, '影响轮廓为当前 Document 中的声明引用/选择器匹配（最多 200 个区域），不判定级联胜出；不包含 shadow tree。'];
  return {...observation, groups, gaps, text: [observation.text, '[样式类]', ...matching.classes.rows.map(row => row.name), ...gaps.slice(observation.gaps.length).map(gap => `! ${gap}`)].join('\n')};
}
export function pageCssObservation(result:ReturnType<typeof readPageCssTokens>):CssWorkspaceObservation {
  // Put usable root controls ahead of descendant-only declaration evidence.
  const tokens = [...result.tokens].sort((a,b) => Number(b.rootValue !== undefined) - Number(a.rootValue !== undefined));
  return {label: ':root · 页面变量', groups: [{id: 'tokens', label: '自定义属性', rows: tokens.map(token => ({name: token.name, label: tokenLabel(token.name, token.usedBy), value: token.rootValue ?? '未在 :root 解析', editable: token.rootValue !== undefined, declarations: token.declarations, usedBy: token.usedBy, references: result.tokens.filter(item=>item.rootValue!==undefined).map(item=>({property:item.name,value:item.rootValue!})), details: token.declarations.map(declaration => [
    `${declaration.value}${declaration.priority ? ' !important' : ''}`,
    [declaration.source, declaration.selector, declaration.href, declaration.rulePath?.join('.')].filter(Boolean).join(' · '),
    ...declaration.conditions.map(condition => `条件：${condition}`),
  ].filter(Boolean).join('\n'))}))}], themes: result.themes.map(theme => ({id: theme.id, label: `${theme.target === 'root' ? 'html' : 'body'} · ${theme.attribute}`, value: theme.value, values: theme.values})), gaps: result.gaps.map(gap => `${gap.message}${gap.href ? ` · ${gap.href}` : ''}`), text: formatCssObservation(result)};
}
/** @aiPurpose Keep CSS bound to the provider's original registered Element. @aiUsage No selector lookup or capture is performed. */
export function htmlCssTarget(provider: HtmlInspectionProvider, document: Document, nodeId: string): CssWorkspaceTarget | undefined {
  if(isFrameHtml(provider))return provider.cssTarget(nodeId);
  const element = provider.resolveElement(nodeId); if (!element) return;
  const isCurrent = () => provider.isCurrent() && provider.resolveElement(nodeId) === element;
  const options: BrowserCssOptions = {document, isPagePermitted: isCurrent, isToolUiTarget: isHtmlTool};
  return {key: `${provider.scopeId}:${nodeId}`, label: `HTML · <${element.localName}>`, isCurrent,
    read() {
      const observation = elementCssObservation(readElementCss(element, options)), matching = cssMatchingRegions(options);
      return {...observation, groups: [...observation.groups.map(group => ({...group, rows: group.rows.map(row => row.name.startsWith('--') ? {...row, impact: matching.token(row.name)} : row)})), {...matching.classes, rows: matching.classes.rows.filter(row => {try {return element.matches(row.name);} catch {return false;}})}]};
    }, createPreview: () => createCssOverrideLease(element, options)};
}
export function elementCssObservation(result:ReturnType<typeof readElementCss>):CssWorkspaceObservation {
      const summary = new Set(compactCssProperties(Object.values(result.groups).flat()).map(row => row.property));
      return {label: `HTML · <${result.tagName}> · computed`, groups: [...Object.entries(result.groups).map(([id, rows]) => ({id, label: labels[id] ?? id, rows: rows.map(row => ({name: row.property, label: tokenLabel(row.property, []), value: row.value, declarations: result.declarations.filter(item => item.properties.includes(row.property)), references: result.customProperties, usedBy: row.property.startsWith('--') ? result.declarations.filter(item => item.references.some(ref => ref.property === row.property)).flatMap(item => item.properties) : [], priority: result.declarations.find(item => item.source === 'inline' && item.property === row.property)?.priority ?? '', summaryHidden: !summary.has(row.property), details: formatCssPropertyDetails(result, row.property)}))})),
        {id: 'custom-properties', label: '元素变量 · resolved', rows: result.customProperties.map(row => ({name: row.property, label: tokenLabel(row.property, []), value: row.value, declarations: result.declarations.filter(item => item.properties.includes(row.property)), references: result.customProperties, usedBy: result.declarations.filter(item => item.references.some(ref => ref.property === row.property)).flatMap(item => item.properties), details: formatCssPropertyDetails(result, row.property)}))}],
        gaps: result.gaps.map(gap => gap.message), text: formatCssObservation(result), allText: formatCssObservation(result, {includeDefaults: true})};
}
/** @aiPurpose Read only the original Runtime component's native style facts. @aiUsage No Element handle or preview authority is inferred. */
export function runtimeCssTarget(scope: PageV2Scope, componentId: string, name: string): CssWorkspaceTarget {
  return {key: `${scope.key}:${componentId}`, label: `Runtime · ${name}`, isCurrent: scope.isCurrent, async read() {
    const current = () => {if (!scope.isCurrent()) throw new Error('原 Runtime 范围已结束。');}; current();
    const groups = [], gaps = new Set<string>();
    for (const [id, profile] of Object.entries(CSS_PROPERTY_GROUPS)) {
      // One group fits the native32-property bound; declarations use24-property batches.
      const params = {componentId, properties: [...profile], maxProperties: MAX_VISUAL_CSS_PROPERTIES};
      let computed: GetComputedStyleResult;
      try {
        const value = await scope.transport.request({method: 'get_computed_style', sessionId: scope.session.id, params}); current();
        if (!isGetComputedStyleResult(value, params)) throw new Error('Runtime CSS 返回无法验证。');
        computed = value;
      } catch (error) {current(); gaps.add(`${labels[id] ?? id}：${error instanceof Error ? error.message : 'computed CSS 读取失败'}`); continue;}
      const details = new Map<string, string[]>();
      for (let offset = 0; offset < profile.length; offset += MAX_VISUAL_SOURCE_DECLARATIONS) {
        const sourceParams = {componentId, properties: profile.slice(offset, offset + MAX_VISUAL_SOURCE_DECLARATIONS), maxSources: MAX_VISUAL_STYLE_SOURCES};
        try {
          const sources = await scope.transport.request({method: 'get_style_sources', sessionId: scope.session.id, params: sourceParams}); current();
          if (!isGetStyleSourcesResult(sources, sourceParams)) throw new Error('Runtime 声明返回无法验证。');
          for (const source of sources.styleSources) {
            if (source.type === 'unknown') {gaps.add(source.reason); continue;}
            for (const [property, value] of Object.entries(source.declarations)) details.set(property, [...(details.get(property) ?? []), `${source.type}${'selector' in source ? ` · ${source.selector}` : ''}\n${property}: ${value};`]);
          }
          if (sources.styleSources.length === MAX_VISUAL_STYLE_SOURCES) gaps.add(`Runtime 声明达到${MAX_VISUAL_STYLE_SOURCES}项上限`);
        } catch (error) {current(); gaps.add(error instanceof Error ? error.message : 'Runtime 声明不可读');}
      }
      groups.push({id, label: labels[id] ?? id, rows: Object.entries(computed.computedStyle).map(([name, value]) => ({name, value, ...(details.has(name) ? {details: details.get(name)!} : {})}))});
    }
    const summary = new Set(compactCssProperties(groups.flatMap(group => group.rows.map(row => ({property: row.name, value: row.value})))).map(row => row.property));
    const presented = groups.map(group => ({...group, rows: group.rows.map(row => ({...row, summaryHidden: !summary.has(row.name)}))}));
    const label = `Runtime · ${name} · computed`;
    const format = (all: boolean) => [label, ...presented.flatMap(group => {
      const rows = group.rows.filter(row => all || !row.summaryHidden);
      return rows.length ? [`[${group.label}]`, ...rows.map(row => `${row.name}: ${row.value};${row.details?.length ? `\n  ${row.details.join('\n  ')}` : ''}`)] : [];
    }), ...[...gaps].map(gap => `! ${gap}`)].join('\n');
    return {label, groups: presented, gaps: [...gaps], text: format(false), allText: format(true)};
  }};
}
