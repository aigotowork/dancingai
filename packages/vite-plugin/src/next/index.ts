/** @aiPurpose Instrument Next.js Webpack client entries while leaving RSC and server compilation with Next. */
import {fileURLToPath} from 'node:url';

export interface DancingAINextOptions {
  endpoint?: string;
  includeInBuild?: boolean;
}
type WebpackConfig = {
  entry: unknown;
  context?: string;
  module?: {rules?: unknown[]};
};
type NextConfig = {webpack?: (config: WebpackConfig, context: {dev: boolean; isServer: boolean; dir: string}) => WebpackConfig; [key: string]: unknown};

/** @aiPurpose Compose with Next's original Webpack hook and prepend Runtime before its renderer entry. @aiUsage Use next dev/build --webpack, render <DancingAI />, and mount createDancingAI() in the same Node server. */
export function withDancingAI<T extends NextConfig>(config: T, options: DancingAINextOptions = {}): T {
  const registry = fileURLToPath(new URL('./registries.js', import.meta.url));
  const entry = fileURLToPath(new URL('./runtime-entry.js', import.meta.url));
  return {...config, webpack(initial: WebpackConfig, context: {dev: boolean; isServer: boolean; dir: string}) {
    const result = config.webpack?.(initial, context) ?? initial;
    if ((!context.dev && !options.includeInBuild)) return result;
    const root = result.context ?? process.cwd();
    result.module ??= {}; result.module.rules ??= [];
    result.module.rules.push(
      {test: /\.[jt]sx$/, include: root, exclude: /(?:node_modules|\.next|\.local)[/\\]/,
        enforce: 'pre', use: [{loader: fileURLToPath(new URL('./loader.cjs', import.meta.url)), options: {root, registry, server: context.isServer}}]},
      {test: (file: string) => file === entry, use: [{loader: fileURLToPath(new URL('./runtime-loader.cjs', import.meta.url)), options: {endpoint: options.endpoint ?? '/dancingai/', registry}}]},
    );
    if (context.isServer) return result;
    const original = result.entry;
    result.entry = async () => {
      const entries = typeof original === 'function' ? await original() : await original;
      for (const name of ['main-app', 'main']) {
        const value = entries?.[name];
        if (value) entries[name] = [entry, ...(Array.isArray(value) ? value : [value])];
      }
      return entries;
    };
    return result;
  }};
}
