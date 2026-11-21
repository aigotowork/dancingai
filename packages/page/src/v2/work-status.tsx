/** @aiPurpose Show connection and selected-target diagnostics on demand. */
import type { ReactNode } from "react";
import { Button } from "@dancingai/ui";
import type { PageSessionSnapshot } from "./session.js";
import { Icon } from "./icons.js";

export function WorkStatus({connection, ready, onClose, onReconnect, children}: {
  connection: PageSessionSnapshot; ready: boolean; onClose: () => void;
  onReconnect: () => void; children: ReactNode;
}) {
  return <section className="dv-status-panel dv-section">
	<div className="dv-row">
		<strong>工作状态</strong>
		<Button
			className="dv-icon"
			aria-label="关闭状态"
			onClick={onClose}
		>
			<Icon name="close" />
		</Button>
	</div>
	<dl className="dv-lanes">
		<div>
			<dt>服务连接</dt>
			<dd>
				{connection.connection === "connected"
					? "已连接"
					: connection.connection === "connecting"
						? "连接中"
						: "未连接"}
			</dd>
		</div>
		<div>
			<dt>页面绑定</dt>
			<dd>
				{ready
					? "当前页面已关联"
					: connection.binding === "checking"
						? "正在确认"
						: "未关联"}
			</dd>
		</div>
		<div>
			<dt>组件索引</dt>
			<dd>
				{
					{
						starting: "启动中",
						ready: "已就绪",
						unsupported: "不支持",
						failed: "读取失败",
					}[connection.index]
				}
			</dd>
		</div>
	</dl>
	{connection.connection !== "connected" && <p className="dv-muted">{connection.message}</p>}
	{children}
	<Button
		onClick={onReconnect}
	>
		重新连接 / 读取
	</Button>
</section>;
}
