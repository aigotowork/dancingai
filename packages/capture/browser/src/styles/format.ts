import type {CssElementStyles, CssPageTokens} from './contracts.js';
import {compactCssProperties} from './concise.js';

/** Standalone copy text only. The host owns actual clipboard effects and acknowledgements. */
export function formatCssObservation(observation: CssPageTokens | CssElementStyles, options: {includeDefaults?: boolean} = {}): string {
  const lines = [observation.kind === 'page-tokens' ? 'Page CSS custom properties (resolved on documentElement)' : `Computed CSS for <${observation.tagName}>`, `Observed: ${observation.capturedAt}`];
  if (observation.kind === 'page-tokens') {
    for (const theme of observation.themes) lines.push(`Theme ${theme.target}[${theme.attribute}]: ${theme.value || '(default)'}; choices: ${theme.values.map(value => value || '(default)').join(', ')}`);
    lines.push('Declarations are readable evidence; cascade winners and conditional activity are not inferred.');
    for (const token of observation.tokens) {
      lines.push('', `${token.name}: ${token.rootValue === undefined ? '(not resolved on documentElement)' : token.rootValue}`);
      if(token.usedBy.length) lines.push(`  observed usages (not evaluated): ${token.usedBy.join(', ')}`);
      for (const declaration of token.declarations) {
        const origin = [declaration.source, declaration.selector, declaration.href, declaration.rulePath ? `rule ${declaration.rulePath.join('.')}` : undefined].filter(Boolean).join(' | ');
        lines.push(`  declared: ${declaration.value}${declaration.priority ? ' !important' : ''} [${origin}]`);
        if (declaration.conditions.length) lines.push(`  conditions (not evaluated): ${declaration.conditions.join(' > ')}`);
      }
      if (!token.declarations.length) lines.push('  declaration provenance unavailable within this observation');
    }
    if (!observation.tokens.length) lines.push('No custom properties observed within the supplied bounds.');
  } else {
    const retained = new Set(compactCssProperties(Object.values(observation.groups).flat()).map(row => row.property));
    for (const [name, properties] of Object.entries(observation.groups)) {
      const shown = options.includeDefaults ? properties : properties.filter(row => retained.has(row.property));
      if (shown.length) lines.push('', `[${name}]`, ...shown.map(({property, value}) => `${property}: ${value};`));
    }
    if (observation.customProperties.length) lines.push('', '[custom properties resolved on selected Element]', ...observation.customProperties.map(({property, value}) => `${property}: ${value};`));
    if (observation.declarations.length) {
      lines.push('', '[matching declaration evidence; cascade winners and conditions not evaluated]');
      for (const property of new Set(observation.declarations.map(row => row.property))) lines.push(...formatCssPropertyDetails(observation, property));
    }
  }
  if (observation.gaps.length) lines.push('', 'Observation gaps:', ...observation.gaps.map(gap => `- [${gap.code}] ${gap.message}${gap.href ? ` ${gap.href}` : ''}`));
  return lines.join('\n');
}

/** Reuse original declaration evidence and resolved references in host rows and exact-copy text. */
export function formatCssPropertyDetails(observation: CssElementStyles, property: string): string[] {
  return observation.declarations.filter(row => row.property === property || row.properties.includes(property)).map(row => [
    `${row.property}: ${row.value}${row.priority ? ' !important' : ''};`,
    [row.source, row.selector, row.href, row.rulePath?.join('.')].filter(Boolean).join(' · '),
    ...row.references.map(reference => `${reference.property} → ${reference.value || '(未解析)'}`),
    ...row.conditions.map(condition => `条件（未判定）：${condition}`),
  ].join('\n'));
}
