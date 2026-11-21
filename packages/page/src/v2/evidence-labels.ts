/** @aiPurpose Explain common evidence outcomes while preserving original technical reasons on demand. */
export const evidenceReasons: Readonly<Record<string, string>> = {
	"not-available": "当前未提供这项证据",
	"not-requested": "本次没有请求采集",
	"provider-not-installed": "尚未接入采集能力",
	"screenshot-provider-not-installed": "尚未接入截图能力",
	"runtime-not-ready": "页面仍在准备",
	"planner-not-installed": "尚未接入证据计划",
	"target-not-found": "原对象已不存在",
	"target-unavailable": "原对象当前不可读",
	"capture-failed": "本次采集未完成",
	"capture-timeout": "采集超时",
};
export function evidenceReason(code: string): string {
	return evidenceReasons[code] ?? "这项证据暂时无法取得";
}
