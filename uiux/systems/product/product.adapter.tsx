import { createContext, useContext, useState, type ReactNode } from 'react';
import type { SystemAdapter } from '@longwork/uiux';
import { Surface, Field, Select, Button, type Theme, type Density } from './product.web';
import '@dancingai/ui/styles.css';
import './product.styles.css';
type Settings = { theme: Theme; density: Density };
const defaults: Settings = { theme: 'light', density: 'compact' };
const Context = createContext({ value: defaults, apply: (_value: Settings) => {} });
function Provider({ children }: { children: ReactNode }) {
  const [value, apply] = useState(defaults);
  return <Context.Provider value={{ value, apply }}><Surface theme={value.theme} density={value.density} variant="workbench" className="product-system">{children}</Surface></Context.Provider>;
}
function Controls() {
  const { value, apply } = useContext(Context);
  return <div className="product-header-settings"><Field label="产品主题">{props => <Select {...props} value={value.theme} onChange={event => apply({ ...value, theme: event.target.value as Theme })}><option value="light">浅色</option><option value="dark">深色</option><option value="system">跟随系统</option></Select>}</Field>
    <Field label="产品密度">{props => <Select {...props} value={value.density} onChange={event => apply({ ...value, density: event.target.value as Density })}><option value="compact">紧凑</option><option value="standard">标准</option></Select>}</Field>
    <Button onClick={() => apply(defaults)}>重置视觉</Button></div>;
}
function TokenEditor() {
  return <div className="product-settings"><p>唯一变量源：packages/ui/src/styles/tokens.css</p><div className="product-swatches" aria-label="语义角色"><span className="product-swatch-accent">主操作</span><span className="product-swatch-selected">选中</span><span className="product-swatch-warning">待核对</span></div><p>通过产品主题/密度观察同一组件；源码修改经共享样式生成器同步，不维护第二份 JSON 色值。</p></div>;
}
function validateSettings(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '需要视觉设置对象';
  const settings = value as Record<string, unknown>;
  return Object.keys(settings).every(key => key === 'theme' || key === 'density') && ['light','dark','system'].includes(String(settings.theme)) && ['compact','standard'].includes(String(settings.density)) ? null : '不支持的主题或密度';
}
function useSettings() {
  const { value, apply } = useContext(Context);
  return { value, apply: (next: Record<string, unknown>) => { if (validateSettings(next) === null) apply(next as Settings); } };
}
export const productSystem: SystemAdapter = {
  id: 'product', title: 'DancingAI 产品界面', Provider, Controls, TokenEditor, useSettings, validateSettings,
  composition: { resource: 'product/workspace', scene: 'feedback' },
  canvas: [{ resource: 'product/workspace', scene: 'feedback', wide: true }, { resource: 'product/controls', scene: 'states' }, { resource: 'product/layout', scene: 'empty' }, { resource: 'product/layout', scene: 'toolPanel' }, { resource: 'product/catalogue', scene: 'materials', wide: true }, { resource: 'product/catalogue', scene: 'capabilities', wide: true }],
};
