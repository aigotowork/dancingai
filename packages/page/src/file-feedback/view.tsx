/** @aiPurpose Present current file addresses, original material gaps and CLI handoff independently of live Runtime Issues. */
import {Button, Disclosure, Input, Textarea} from "@dancingai/ui";
import {useEffect, useRef, useState} from "react";
import {FileSummary} from "./summary.js";
import {FileResources, materialName} from "./resources.js";
import {createFileFeedbackReadRecipe} from "@dancingai/cli/current-files";
import type {LocalFeedbackClient} from "@dancingai/api/local-feedback";
import type {PageFileFeedbackOptions} from "./contracts.js";
import type {PageFileFeedbackController, PageFileFeedbackState} from "./controller.js";

type Listing = Awaited<ReturnType<LocalFeedbackClient["list"]>>;
type Discussion = Awaited<ReturnType<LocalFeedbackClient["discussion"]>>;
type Read = Exclude<Discussion["record"], {error: unknown}>["items"][number];
type CurrentRead = Read;

/** @aiPurpose Disclose the original save location without displacing the draft. @aiUsage Render the immutable root and directory; disclosure does not grant directory editing. */
export function FileDirectory({options}: {options: PageFileFeedbackOptions}) {
	const {directory, writable} = options.client.binding;
	const name = directory === "." ? options.root.label : directory.split("/").filter(Boolean).pop() || options.root.label;
	return <Disclosure variant="plain" summary={<><span className="dv-file-location-label">保存位置</span><span className="dv-file-location-name">{name}</span>{!writable && <span className="dv-file-readonly">只读</span>}</>} className="dv-file-directory" onKeyDown={event => {
		if (event.key !== "Escape" || !event.currentTarget.open) return;
		event.preventDefault(); event.stopPropagation(); event.currentTarget.open = false;
		event.currentTarget.querySelector("summary")?.focus();
	}}>
		<dl><div><dt>根目录</dt><dd>{options.root.label}</dd></div><div><dt>文件路径基准</dt><dd><code>{options.root.workspace}</code></dd></div><div><dt>子目录</dt><dd><code>{directory}</code></dd></div></dl>
		{!writable && <p>此目录当前只读。</p>}
	</Disclosure>;
}

/** @aiPurpose Copy the formal read recipe with a manual fallback. @aiUsage Copying only transfers inert text and never invokes the command. */
export function FileHandoff({options, address}: {options: PageFileFeedbackOptions; address: string}) {
	const [notice, setNotice] = useState("");
	const recipe = createFileFeedbackReadRecipe({workspace: options.root.workspace, address});
	async function copy() {
		try {await navigator.clipboard.writeText(recipe.command); setNotice("读取命令已复制");}
		catch {setNotice("无法访问剪贴板，请手动复制下方读取命令。");}
	}
	return <div className="dv-file-handoff"><Button onClick={() => void copy()}>复制给 Agent</Button><p role="status">{notice}</p><label className="dv-field"><span>Agent 读取命令</span><Textarea readOnly rows={3} aria-label="Agent 读取命令" value={recipe.command} onFocus={event => event.currentTarget.select()}/></label></div>;
}

/** @aiPurpose Show independently known Annotation and material effects. @aiUsage Unknown offers read-only checking; a new draft requires explicit acknowledgement. */
export function FileSubmissionResult({controller, state, draftText, onHistory, onNew, allowUnknownAcknowledgement = true}: {allowUnknownAcknowledgement?: boolean; controller: PageFileFeedbackController; state: PageFileFeedbackState; draftText: string; onHistory: (address?: string) => void; onNew: () => void}) {
	const [recoveryStatus, setRecoveryStatus] = useState("");
	const pending = state.phase === "saving" || state.phase === "preparing";
	const receipt = state.conversationReceipt;
	const receiptObservation = receipt?.state === "returned" ? receipt.result : receipt?.state === "refused" ? receipt.message : receipt?.state;
	return <section className="dv-section dv-file-result" aria-label="文件保存结果">
		<h2>{state.phase === "saved" ? "反馈已保存" : state.phase === "partial" ? "部分内容已保存" : state.phase === "unknown" ? "保存结果待核对" : state.phase === "refused" ? "意见未保存" : "正在保存"}</h2>
		<p role="status">{state.message}</p>
		{draftText && state.phase !== "saved" && <details open={state.phase === "unknown" || undefined}><summary>原提交正文</summary><p className="dv-pre">{draftText}</p></details>}
		{state.originalRequestId && state.phase !== "saved" && <p>原请求：<code>{state.originalRequestId}</code></p>}
		{state.address && state.originalOnly && <p>原地址：<code>{state.address}</code></p>}
		{state.address && !state.originalOnly && <><strong className="dv-badge">{shortKey(state.address)}</strong><p className="dv-code">{state.address}</p><FileHandoff options={controller.options} address={state.address}/>{controller.options.onOpenFeedback && <Button onClick={() => controller.options.onOpenFeedback?.(state.address!)}>在 Workbench 继续</Button>}</>}
		{state.result && <><h3>已供给的材料</h3><ul>{state.result.materials.map((item, index) => <li key={index}>{materialName(item.name)}：{item.state === "saved" ? `已保存 (${item.byteLength} 字节)` : item.reason}</li>)}</ul>{state.result.gaps.map((gap, index) => <p key={index} className="dv-warning">{gap}</p>)}</>}
		{state.conversationIds?.map(address => <article key={address}><p>会话：<code>{address}</code></p><FileHandoff options={controller.options} address={address}/>{controller.options.onOpenFeedback && <Button onClick={() => controller.options.onOpenFeedback?.(address)}>在 Workbench 继续</Button>}</article>)}
		{state.conversationReceipt && <details open={state.phase === 'partial' || state.phase === 'unknown'}><summary>原提交逐项结果</summary><pre>{JSON.stringify(receiptObservation, null, 2)}</pre></details>}
		{state.canLookupOriginal && state.current && ['partial', 'unknown'].includes(state.phase) && <Button onClick={() => {
      setRecoveryStatus('正在核对原请求…');
      void controller.recoverComposition().then(result => setRecoveryStatus(result.state === 'saved' ? '原请求已确认。' : result.message));
    }}>核对原请求</Button>}
    {state.hasOriginalFile && <Button variant="quiet" onClick={() => {if (!controller.exportOriginal()) setRecoveryStatus('无法下载原请求记录，请保留此页面。');}}>下载原请求记录</Button>}
    {recoveryStatus && <p role="status">{recoveryStatus}</p>}
		{!state.storageAvailable && <p className="dv-warning">本标签页无法保留恢复信息，请复制正文和地址后再退出。</p>}
		<div className="dv-actions">{pending ? <Button onClick={controller.cancel}>{state.phase === "preparing" ? "取消采集" : "停止等待"}</Button> : <><Button onClick={() => onHistory(state.originalOnly ? undefined : state.address)}>查看目录反馈</Button>{state.phase !== 'partial' && (state.phase !== "unknown" || allowUnknownAcknowledgement && !state.originalOnly) && <Button onClick={onNew}>{state.phase === "unknown" ? "已核对，开始新草稿" : "再提一条"}</Button>}</>}</div>
	</section>;
}

/** @aiPurpose Refresh current on-disk records and replies with no live Session dependency. @aiUsage Keep this mounted per immutable binding and withdraw reads when its host grant ends. */
export function FileFeedbackHistory({options, initialAddress}: {options: PageFileFeedbackOptions; initialAddress?: string}) {
	const [listing, setListing] = useState<Listing>();
  const [conversations, setConversations] = useState<Awaited<ReturnType<LocalFeedbackClient['listConversations']>>>();
  const [conversation, setConversation] = useState<Awaited<ReturnType<LocalFeedbackClient['readConversation']>>>();
  const [conversationAddress, setConversationAddress] = useState('');
	const [record, setRecord] = useState<Discussion["record"]>();
	const [responses, setResponses] = useState<Discussion["responses"]>();
	const [responseError, setResponseError] = useState("");
	const forceResponses = useRef(false);
	const [savedPage, setSavedPage] = useState<Awaited<ReturnType<LocalFeedbackClient["materials"]>>>();
	const [address, setAddress] = useState(initialAddress ?? "");
	const [refresh, setRefresh] = useState(0), [error, setError] = useState("");
	const [loading, setLoading] = useState(false);
	const generation = useRef(0);
	useEffect(() => {if (initialAddress) setAddress(initialAddress);}, [initialAddress]);
	useEffect(() => {
		let active = true;
		const ticket = ++generation.current;
		const current = () => active && ticket === generation.current && options.isCurrent();
		setListing(undefined); setConversations(undefined); setConversation(undefined); setRecord(undefined); setResponses(undefined); setResponseError(""); setSavedPage(undefined); setError(""); setLoading(true);
		const withdraw = options.subscribe?.(() => {if (!options.isCurrent()) {generation.current++; setListing(undefined); setConversations(undefined); setConversation(undefined); setRecord(undefined); setResponses(undefined); setResponseError(""); setSavedPage(undefined); setError("原目录连接已撤销，请重新连接。"); setLoading(false);}});
		if (!options.isCurrent()) {setError("原目录连接已撤销，请重新连接。"); setLoading(false); return () => {active = false; withdraw?.();};}
    const failure = (cause: unknown) => {if (current()) setError(previous => [previous, cause instanceof Error ? cause.message : "部分文件暂不可读"].filter(Boolean).join("；"));};
    void options.client.list({scope: "directory", limit: 100}).then(value => {if (current()) setListing(value);}).catch(failure).finally(() => {if (current()) setLoading(false);});
    void options.client.listConversations({}).then(value => {if (current()) setConversations(value);}).catch(failure);
    if (conversationAddress) void options.client.readConversation({address: conversationAddress}).then(value => {if (current()) setConversation(value);}).catch(failure);
    const queryOptions = forceResponses.current ? {refresh: "force" as const} : {}; forceResponses.current = false;
    if (address) {
      void options.client.read({address}).then(value => {if (current()) setRecord(value);}).catch(failure);
      void options.client.materials({address}).then(value => {if (current()) setSavedPage(value);}).catch(failure);
      void options.client.responses({address, limit: 100, ...queryOptions}).then(value => {if (current()) setResponses(value);}).catch(cause => {if (current()) setResponseError(cause instanceof Error ? cause.message : "外部回复暂不可读");});
    }
		return () => {active = false; withdraw?.();};
	}, [options, address, conversationAddress, refresh]);
	const owner = record && !("error" in record) ? record.items[0] : undefined;
	const replies = [...new Map([...(responses && !("error" in responses) ? responses.items : []), ...(record && !("error" in record) ? record.embeddedResponses ?? [] : [])].map(item => [item.address, item])).values()].sort(responseOrder);
	const metadata = owner?.state === "valid" ? owner.record.metadata : undefined;
	return <section className="dv-section" aria-label="目录反馈">
		<FileDirectory options={options}/><div className="dv-actions"><Button disabled={loading} onClick={() => setRefresh(value => value + 1)}>重读当前文件</Button>{(address || conversationAddress) && <Button onClick={() => {setAddress(""); setConversationAddress("");}}>返回目录列表</Button>}</div>
		{loading && <p role="status">正在读取当前文件…</p>}{error && <p className="dv-error" role="alert">{error}</p>}
		{listing && <><Coverage value={listing}/>{!("error" in listing) && listing.items.length === 0 && <p>此目录暂无意见。</p>}{!address && !conversationAddress && !("error" in listing) && listing.items.map(summary => <FileSummary key={summary.address} summary={summary} open={() => {setConversationAddress(""); setAddress(summary.address);}}/>)}</>}
    {conversations && !address && !conversationAddress && <><h3>反馈会话</h3><Coverage value={conversations}/>{!('error' in conversations) && conversations.items.map(summary => <FileSummary key={summary.address} summary={summary} open={() => {setAddress(''); setConversationAddress(summary.address);}}/>)}</>}
    {conversationAddress && conversation && (conversation.ok ? <><h3>{typeof conversation.value.review.metadata.title === 'string' ? conversation.value.review.metadata.title : '反馈会话'}</h3><p className="dv-code">{conversationAddress}</p><FileHandoff options={options} address={conversationAddress}/><p>待处理 {conversation.value.progress.open} · 待审查 {conversation.value.progress.addressed} · 已关闭 {conversation.value.progress.resolved} · 未完整读取 {conversation.value.progress.unavailable}</p><Coverage value={conversation.value.members}/>{!('error' in conversation.value.members) && conversation.value.members.items.map(member => <RecordContent key={member.position} read={member.read} options={options}/>)}<details><summary>会话讨论与读取范围</summary><pre>{JSON.stringify(conversation.value.discussion, null, 2)}</pre></details></> : <p className="dv-warning">{conversation.error.message}</p>)}

		{record && <><h3>原意见与当前讨论</h3><p className="dv-code">{address}</p><FileHandoff options={options} address={address}/><Coverage value={record}/>{!("error" in record) && (record.items.length ? record.items.map((read, i) => <RecordContent key={i} read={read} options={options}/>) : <p className="dv-warning">原地址未找到；文件或 key 可能已改名或删除。不会猜测新的身份。</p>)}
			{savedPage?.gaps.map((gap, i) => <p key={i} className="dv-warning">{gap}</p>)}<details><summary>保存的目标与现场信息</summary><pre>{JSON.stringify(savedPage ?? metadata, null, 2)}</pre></details>
      </>}
      {address && <><h3>当前回复</h3><Button onClick={() => {forceResponses.current = true; setRefresh(value => value + 1);}}>刷新回复索引</Button>
        {responseError ? <p className="dv-warning" role="alert">外部回复查询失败：{responseError}；回复尚未完整读取。</p> : !responses ? <p role="status">正在查询外部回复；当前文件内回复先显示，尚未完整读取…</p> : <Coverage value={responses}/>}
        {replies.map(item => <RecordContent key={item.address} read={item.read} options={options}/>)}
        {responses && !("error" in responses) && !replies.length && <p>本次查询范围内暂无回复。</p>}
      </>}
	</section>;
}
function recordOf(read: Read) {return read.state === "valid" ? read.record : read.state === "invalid" ? read.document : undefined;}
function RecordContent({read, options}: {read: Read; options?: PageFileFeedbackOptions}) {const value = recordOf(read); return <article className="dv-card">{value ? <>{read.state === "invalid" && <p className="dv-warning">文件存在格式问题</p>}<strong>{shortKey(value.address)}</strong>{typeof value.metadata.status === "string" && <span className="dv-badge">{value.metadata.status}</span>}<p className="dv-pre">{value.content}</p>{typeof value.metadata.author === "string" && <small>{value.metadata.author}</small>}{read.state === "valid" && options && <FileResources options={options} address={value.address}/>}</> : <p className="dv-warning">{read.state === "unavailable" ? `原地址未读取到：${read.reason}` : "文件不可读"}</p>}</article>;}
function Coverage({value}: {value: Omit<Exclude<Listing, {error: unknown}>, "items"> | {error: unknown}}) {
  if ("error" in value) return <div className="dv-warning"><p>本次读取未完成，请查看诊断；不能据此认定没有外部回复。</p><details><summary>读取诊断</summary><pre>{JSON.stringify(value.error, null, 2)}</pre></details></div>;
  return <div className="dv-muted"><p>{value.direct ? "指定文件或目录读取 · 不代表外部回复完整" : value.coverage.complete ? "已读取查询范围" : "查询范围部分可读"}{value.observations?.some(observation => observation.stale) && " · 索引观察已过期，请刷新索引核对"}{value.coverage.truncated ? " · 列表已截断" : ""} · 关联{value.relations.validity === "valid" ? "有效" : value.relations.validity === "invalid" ? "存在失效" : "尚未完整核对"}</p>{(value.diagnostics.length > 0 || !value.coverage.complete) && <details><summary>查看读取范围与缺口</summary><pre>{JSON.stringify({coverage:value.coverage,diagnostics:value.diagnostics,observations:value.observations},null,2)}</pre></details>}</div>;
}
function shortKey(address: string) {return address.split("/").pop() ?? address;}

function responseOrder(a: {address: string; read: CurrentRead}, b: {address: string; read: CurrentRead}) {
  const sequence = (read: CurrentRead) => read.state === 'valid' && typeof read.record.metadata.sequence === 'number' ? read.record.metadata.sequence : Number.MAX_SAFE_INTEGER;
  return sequence(a.read) - sequence(b.read) || a.address.localeCompare(b.address);
}
