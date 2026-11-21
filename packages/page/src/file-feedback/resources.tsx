/** @aiPurpose Render the canonical resources/outputs of one current message and read their bytes only on request. */
import {useEffect, useState} from "react";
import type {LocalFeedbackClient} from "@dancingai/api/local-feedback";
import type {PageFileFeedbackOptions} from "./contracts.js";
import {ResourceBytes} from "./resource-bytes.js";

type ResourceList = Awaited<ReturnType<LocalFeedbackClient["resources"]>>;

export function FileResources({options, address}: {options: PageFileFeedbackOptions; address: string}) {
	const [result, setResult] = useState<ResourceList>(), [error, setError] = useState("");
	useEffect(() => {
		let active = true;
		setResult(undefined); setError("");
		const current = () => active && options.isCurrent();
		const unsubscribe = options.subscribe(() => {if (!options.isCurrent()) {setResult(undefined); setError("原目录连接已撤销，请重新连接。");}});
		if (options.isCurrent()) void options.client.resources({address}).then(value => {if (current()) setResult(value);}, cause => {if (current()) setError(cause instanceof Error ? cause.message : "附件描述暂不可读");});
		return () => {active = false; unsubscribe();};
	}, [options, address]);
	return <div className="dv-resources">
		{error && <p role="alert" className="dv-warning">{error}</p>}
		{result && (!result.ok ? <p className="dv-warning">{result.error.message}</p> : <>
			{!result.value.complete && <p className="dv-warning">部分附件描述不可读，保留原引用供核对。</p>}
			{result.value.items.map((item, index) => {
				const resource = item.resource, metadata = resource?.record.metadata;
				const name = typeof metadata?.name === "string" ? metadata.name : "附件";
				return <section className="dv-card dv-resource" aria-label={`附件 ${name}`} key={`${item.address ?? item.ref}:${index}`}>
					<strong>{materialName(name)}</strong>
					{resource?.record.content && <p className="dv-pre">{resource.record.content}</p>}
					{metadata && <p className="dv-muted">{typeof metadata.mediaType === "string" ? metadata.mediaType : "类型未声明"}{typeof metadata.byteLength === "number" ? ` · ${metadata.byteLength} 字节` : ""}</p>}
					{item.error && <p className="dv-warning">{item.error.message}</p>}
					{resource?.location.kind === "uri" ? <p>外部资源地址（未下载）：<span className="dv-code">{resource.location.uri}</span></p> : resource && <ResourceBytes name={name} isCurrent={options.isCurrent} subscribe={options.subscribe} read={async () => {
						const bytes = await options.client.readResource({address, resource: resource.address});
						if (!bytes.ok) throw new Error(bytes.error.message);
						if (bytes.value.state !== "bytes") throw new Error("此资源已变为外部地址，未下载内容；请刷新附件描述。");
						return {base64: bytes.value.base64, mediaType: typeof bytes.value.resource.record.metadata.mediaType === "string" ? bytes.value.resource.record.metadata.mediaType : "application/octet-stream"};
					}}/>}
					<details><summary>附件地址与描述</summary><pre>{JSON.stringify(item, null, 2)}</pre></details>
				</section>;
			})}
		</>)}
	</div>;
}

export function materialName(name: string) {return ({observation:"现场记录", "screenshot-component":"对象画面", "screenshot-parent":"父级画面", "screenshot-page":"页面画面", "runtime-preview":"现场采集", "fact-state":"组件状态", "fact-visual":"视觉观察", "fact-timeline":"事件过程"} as Record<string,string>)[name] ?? name;}
