/** @aiPurpose Keep task-owned publication behind current host authority, without owning transport. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import type { DevtoolsResource } from "../../inspection-ui/workspace/index.js";
import type { PageV2Scope } from "../contracts.js";

export function borrowedRequests(
	scope: PageV2Scope,
	current: () => boolean,
	revoke: () => void = () => {},
): Pick<DevtoolsTransport, "request"> {
	const assertCurrent = () => {
		if (!scope.isCurrent() || !current()) {
			revoke();
			throw new Error("当前对象或连接已失效，请重新选择对象。");
		}
	};
	return {
		async request(request) {
			assertCurrent();
			try {
				const result = await scope.transport.request(request);
				assertCurrent();
				return result;
			} catch (error) {
				assertCurrent();
				throw error;
			}
		},
	};
}

interface OwnedFeature {
	subscribe(listener: () => void): () => void;
	dispose(): void;
}
/** Construction is inert; effects adopt and dispose only the feature, including StrictMode remounts. */
export function useFeature<T extends OwnedFeature>(
	scope: PageV2Scope,
	create: (transport: Pick<DevtoolsTransport, "request">) => T,
): T | null {
	const [feature, setFeature] = useState<T | null>(null);
	const [, redraw] = useState(0);
	useEffect(() => {
		let alive = true;
		let owned: T | undefined;
		const revoke = () => {
			alive = false;
			owned?.dispose();
		};
		if (!scope.isCurrent()) return;
		owned = create(borrowedRequests(scope, () => alive, revoke));
		const unsubscribe = owned.subscribe(() => redraw((value) => value + 1));
		setFeature(owned);
		return () => {
			unsubscribe();
			revoke();
		};
	}, [scope]);
	return scope.isCurrent() ? feature : null;
}

export type ReadState<T> =
	| { status: "idle" | "loading" }
	| { status: "ready"; data: T }
	| { status: "error"; message: string };
export function useRead<T>(scope: PageV2Scope) {
	const [state, setState] = useState<ReadState<T>>({ status: "idle" });
	const epoch = useRef(0);
	const alive = useRef(false);
	useEffect(() => {
		alive.current = true;
		return () => {
			alive.current = false;
			epoch.current++;
		};
	}, [scope]);
	const read = async (request: () => Promise<T>) => {
		if (!alive.current || !scope.isCurrent()) return;
		const generation = ++epoch.current;
		setState({ status: "loading" });
		try {
			const data = await request();
			if (alive.current && scope.isCurrent() && generation === epoch.current)
				setState({ status: "ready", data });
		} catch (error) {
			if (alive.current && scope.isCurrent() && generation === epoch.current)
				setState({ status: "error", message: errorText(error) });
		}
	};
	return { state, read };
}

export const errorText = (error: unknown) =>
	error instanceof Error ? error.message : String(error);
export const timeText = (time: number) =>
	new Date(time).toLocaleString("zh-CN", { hour12: false });
export const dataOf = <T,>(resource: DevtoolsResource<T>): T | null =>
	resource.status === "ready" || resource.status === "empty"
		? resource.data
		: null;
export function Json({ value }: { value: unknown }) {
	return <pre className="dv-code">{JSON.stringify(value, null, 2)}</pre>;
}
export function Resource<T>({
	value,
	children,
}: {
	value: DevtoolsResource<T>;
	children: (data: T) => ReactNode;
}) {
	if (value.status === "error")
		return (
			<p className="dv-error" role="alert">
				{value.failure.message}
			</p>
		);
	if (value.status === "loading") return <p role="status">正在读取…</p>;
	if (value.status === "disconnected")
		return <p className="dv-warning">连接已失效，请重新选择对象。</p>;
	if (value.status === "idle") return <p className="dv-muted">尚未读取。</p>;
	return <>{children(value.data)}</>;
}
export function ReadNotice<T>({ state }: { state: ReadState<T> }) {
	return state.status === "error" ? (
		<p className="dv-error" role="alert">
			{state.message}
		</p>
	) : state.status === "loading" ? (
		<p role="status">正在读取…</p>
	) : null;
}
export function Limitations({
	items,
}: {
	items: readonly { code: string; message: string }[];
}) {
	return items.length ? (
		<ul className="dv-warning" aria-label="证据限制">
			{items.map((item, index) => (
				<li key={index}>
					{item.message}（{item.code}）
				</li>
			))}
		</ul>
	) : null;
}
