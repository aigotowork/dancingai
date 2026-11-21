/** @aiPurpose Render explicit named-state observations without erasing serialized-value distinctions. */
import {IconButton, Textarea} from "@dancingai/ui";
import {Copy, RefreshCw} from "lucide-react";
import {useEffect, useState} from "react";
import {
	isGetComponentStateResult,
	type GetComponentStateResult,
} from "@dancingai/inspection-contracts/protocol";
import type { PageV2TaskProps } from "../contracts.js";
import { ReadNotice, timeText, useRead } from "./shared.js";
import {ValueRows, RawValue, ObservationStamp} from './presentation/values.js';
import {useCopyNotice} from '../../context-workspace/interaction.js';

export function StateDetails({ scope, component, active = true }: PageV2TaskProps & {active?: boolean}) {
	if (!component) return null;
	return <SelectedStateDetails key={`${scope.key}:${component.id}:${active ? 'visible' : 'hidden'}`} scope={scope} component={component} active={active}/>;
}

function SelectedStateDetails({scope, component, active}: Pick<PageV2TaskProps, 'scope'> & {component: NonNullable<PageV2TaskProps['component']>; active: boolean}) {
	const { state, read } = useRead<GetComponentStateResult>(scope);
	const [manual, setManual] = useState(''), [notice, setNotice] = useState('');
	const showCopied = useCopyNotice();
	const capture = () =>
		read(async () => {
			const params = { componentId: component.id };
			const result = await scope.transport.request({
				method: "get_component_state",
				params,
				sessionId: scope.session.id,
			});
			if (!isGetComponentStateResult(result, params))
				throw new Error("状态响应与当前对象不匹配。");
			return result;
		});
	useEffect(() => {if (active) void capture();}, [scope, component.id, active]);
	const result = state.status === "ready" ? state.data : null;
	const observed = result?.status === 'found' ? `${timeText(result.snapshot.capturedAt)} · ${result.cacheStatus === 'hit' ? '缓存观察' : '本次采集'}` : undefined;
	return (
		<section className="dv-section dv-runtime-state" aria-label="组件状态">
			<div className="dv-runtime-section-heading">
				<h3 title={observed}>状态</h3>
				{result?.status === "found" && <ObservationStamp at={result.snapshot.capturedAt} label={result.cacheStatus === "hit" ? "缓存观察" : "本次采集"}/>}
				<IconButton label="复制当前状态" variant="quiet" disabled={state.status !== 'ready'} onClick={async event => {
					if (state.status !== 'ready') return;
					const anchor = event.currentTarget;
					const text = JSON.stringify(state.data, null, 2);
					try {await anchor.ownerDocument.defaultView!.navigator.clipboard.writeText(text); setManual(''); setNotice(''); showCopied(anchor, '状态已复制');}
					catch {setManual(text); setNotice('请手动复制下方状态。');}
				}}><Copy size={14}/></IconButton>
				<IconButton label="重新读取状态" variant="quiet"
					disabled={state.status === "loading"}
					onClick={() => void capture()}><RefreshCw size={14}/></IconButton>
			</div>
			<ReadNotice state={state} />
			{notice && <p role="status">{notice}</p>}
			{manual && <Textarea readOnly aria-label="手动复制当前状态" value={manual} onFocus={event => event.currentTarget.select()}/>}
			{result?.status === "not-found" && (
				<p className="dv-warning">对象已不在当前页面，请重新选择。</p>
			)}
			{result?.status === "unavailable" && (
				<p className="dv-muted">状态不可用：{result.reason}</p>
			)}
			{result?.status === "error" && (
				<p className="dv-error" role="alert">
					状态读取失败：{result.error.message}
				</p>
			)}
			{result?.status === "found" && (
				<>
					{!result.snapshot.hooks?.length && !result.snapshot.relatedGlobalState?.length && <p className="dv-muted">未返回状态值。</p>}
                    {!!result.snapshot.hooks?.length && <ValueRows label="Hook 状态" entries={result.snapshot.hooks.map(hook => ({name: hook.name ?? `${hook.kind ?? 'Hook'} #${hook.index}`, value: hook.value, observation: `${observed}${hook.kind ? ` · ${hook.kind}` : ''}`}))}/>}
                    {!!result.snapshot.relatedGlobalState?.length && <><h4 className="dv-runtime-group-label">外部状态</h4><ValueRows label="外部状态值" entries={result.snapshot.relatedGlobalState.map(store => ({name: store.adapter, value: store.value, observation: `${timeText(store.capturedAt)} · 外部状态`}))}/></>}
                    <RawValue value={result} label="原始状态快照"/>
					{!!result.adapterErrors.length && (
						<div className="dv-warning">
							<p>部分状态采集失败：</p>
							{result.adapterErrors.map((error) => (
								<p key={error.adapterId}>
									{error.adapterId}：{error.message}
								</p>
							))}
						</div>
					)}
				</>
			)}
		</section>
	);
}

