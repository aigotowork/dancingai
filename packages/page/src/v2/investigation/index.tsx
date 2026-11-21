/** @aiPurpose Compose object details and checks under the host's current selection and lifetime. */
import { useState } from "react";
import type { PageV2TaskProps } from "../contracts.js";
import { StateDetails } from "./state.js";
import { StructureDetails } from "./structure.js";
import { VisualDetails } from "./visual.js";
import { OperationDetails } from "./operations.js";
export { PageChecks } from "./checks.js";

export function ObjectDetails(props: PageV2TaskProps) {
	if (!props.scope.isCurrent())
		return <p className="dv-warning">连接或对象范围已失效，请重新选择。</p>;
	if (!props.component)
		return (
			<p className="dv-muted">
				请先选择一个已登记组件，再查看状态、视觉、操作和结构。
			</p>
		);
	return (
		<SelectedDetails
			key={`${props.scope.key}:${props.component.id}`}
			{...props}
		/>
	);
}
function SelectedDetails(props: PageV2TaskProps) {
	const [section, setSection] = useState("state");
	const sections = [
		["state", "状态", StateDetails],
		["visual", "视觉", VisualDetails],
		["operations", "操作", OperationDetails],
		["structure", "结构", StructureDetails],
	] as const;
	return (
		<div className="dv-section">
			<h2>对象详情 · {props.component?.displayName}</h2>
			<div className="dv-segments" role="group" aria-label="对象详情分区">
				{sections.map(([id, label]) => (
					<button
						type="button"
						key={id}
						className={section === id ? "dv-selected" : ""}
						aria-pressed={section === id}
						onClick={() => setSection(id)}
					>
						{label}
					</button>
				))}
			</div>
			{sections.map(([id, , Panel]) => (
				<div key={id} hidden={section !== id}>
					{(id !== 'state' || section === id) && <Panel {...props} />}
				</div>
			))}
		</div>
	);
}
