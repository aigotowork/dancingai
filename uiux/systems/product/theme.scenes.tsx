import { Badge, StatusIndicator, Panel } from './product.web';
function ThemeRoles() {
  return <div className="product-controls"><Panel title="同一语义映射" meta="浅色 / 深色 / 系统"><div className="product-controls"><p>保持主体、草稿、选中与可用性；主题只映射视觉角色。</p><div className="hui-actions"><Badge tone="info">选中</Badge><Badge tone="warning">待核对</Badge><Badge tone="danger">失败</Badge><StatusIndicator label="独立人工确认" tone="success" /></div><p className="hui-muted">唯一来源 packages/ui/src/styles/tokens.css；无第二套主题。</p></div></Panel></div>;
}
export const scenes = { states: ThemeRoles };
