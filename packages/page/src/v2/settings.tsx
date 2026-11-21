/** @aiPurpose Edit local presentation preferences without changing Runtime authority. */
import type { PagePreferences } from "./preferences.js";
import { Icon } from "./icons.js";
export function Settings({
	value,
	onChange,
	onClose,
	onExit,
}: {
	value: PagePreferences;
	onChange: (patch: Partial<PagePreferences>) => void;
	onClose: () => void;
	onExit: () => void;
}) {
	return (
		<section className="dv-section dv-settings" aria-label="显示与操作设置">
			<div className="dv-row">
				<strong>让工具适合你的习惯</strong>
				<button className="dv-icon" aria-label="关闭设置" onClick={onClose}>
					<Icon name="close" />
				</button>
			</div>
			<label className="dv-row">
				显示密度
				<select
					value={value.density}
					onChange={(event) =>
						onChange({
							density: event.target.value as PagePreferences["density"],
						})
					}
				>
					<option value="simple">简洁</option>
					<option value="detailed">详细</option>
				</select>
			</label>
			<label className="dv-row">
				选中对象后
				<select
					value={value.selectionDestination}
					onChange={(event) =>
						onChange({
							selectionDestination: event.target
								.value as PagePreferences["selectionDestination"],
						})
					}
				>
					<option value="feedback">写反馈</option>
					<option value="details">对象详情</option>
				</select>
			</label>
			<label className="dv-row">
				工具内启用 S / F 快捷键
				<input
					type="checkbox"
					checked={value.shortcuts}
					onChange={(event) => onChange({ shortcuts: event.target.checked })}
				/>
			</label>
			<div className="dv-actions">
				<button
					onClick={() => onChange({ side: "left", x: undefined, y: undefined })}
				>
					停靠左侧
				</button>
				<button
					onClick={() =>
						onChange({ side: "right", x: undefined, y: undefined })
					}
				>
					停靠右侧
				</button>
				<button onClick={onExit}>退出工具</button>
			</div>
			<p className="dv-muted">
				快捷键只在工具内生效，输入时不触发单键快捷键。⌘ / Ctrl + Enter 提交；Esc 逐层退出。
			</p>
		</section>
	);
}
