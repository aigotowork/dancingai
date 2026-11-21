/** @aiPurpose Read one explicitly selected attachment and release its display bytes when authority or selection changes. */
import {useEffect, useRef, useState} from "react";

type Bytes = {mediaType: string; base64: string};
/** @aiPurpose Keep unsupported formats downloadable and all text inert, without fetching attachments during list rendering. */
export function ResourceBytes({name, read, isCurrent, subscribe}: {
	name: string;
	read(): Promise<Bytes>;
	isCurrent(): boolean;
	subscribe(listener: () => void): () => void;
}) {
	const [loaded, setLoaded] = useState<{url: string; image: boolean; text?: string}>();
	const [error, setError] = useState(""), [busy, setBusy] = useState(false);
	const generation = useRef(0), url = useRef<string | undefined>(undefined);
	function release() {if (url.current) URL.revokeObjectURL(url.current); url.current = undefined;}
	useEffect(() => {
		setLoaded(undefined); setError(""); setBusy(false);
		const withdraw = subscribe(() => {
			if (isCurrent()) return;
			generation.current++; release(); setLoaded(undefined); setBusy(false); setError("原目录连接已撤销，请重新连接。");
		});
		return () => {generation.current++; release(); withdraw();};
	}, [isCurrent, subscribe]);
	async function load() {
		if (!isCurrent() || busy) return;
		const ticket = ++generation.current;
		release(); setLoaded(undefined); setBusy(true); setError("");
		try {
			const value = await read();
			if (ticket !== generation.current || !isCurrent()) return;
			const bytes = Uint8Array.from(atob(value.base64), character => character.charCodeAt(0));
			const image = /^image\/(png|jpeg|webp|gif|avif)$/.test(value.mediaType);
			const text = /^(text\/|application\/json$)/.test(value.mediaType) ? new TextDecoder().decode(bytes.slice(0, 64000)) + (bytes.length > 64000 ? "\n…仅显示前 64000 字节，请下载完整文件。" : "") : undefined;
			url.current = URL.createObjectURL(new Blob([bytes], {type: image ? value.mediaType : "application/octet-stream"}));
			setLoaded({url: url.current, image, ...(text !== undefined ? {text} : {})});
		} catch (cause) {if (ticket === generation.current && isCurrent()) setError(cause instanceof Error ? cause.message : "附件暂不可读");}
		finally {if (ticket === generation.current) setBusy(false);}
	}
	return <div className="dv-resource-bytes">
		<button disabled={busy || !isCurrent()} onClick={() => void load()}>{busy ? "正在读取附件…" : "读取附件"}</button>
		{error && <p role="alert" className="dv-warning">{error}</p>}
		{loaded && <><a href={loaded.url} download={name}>下载 {name}</a>{loaded.image ? <img src={loaded.url} alt={name}/> : loaded.text !== undefined ? <pre>{loaded.text}</pre> : <p className="dv-muted">此格式不提供页内预览，可下载原文件。</p>}</>}
	</div>;
}
