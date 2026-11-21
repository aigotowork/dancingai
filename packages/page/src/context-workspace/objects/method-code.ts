/** Parameter metadata is descriptive, so an unfilled template must never invoke a native method. */
import type {ObjectWorkspaceObject} from './adapter.js';
export function nativeMethodCode(handle: ObjectWorkspaceObject['handle'], method: string): string {
 return `const objects = window.dancingai.inspection.objects;
const object = objects.get(${JSON.stringify(handle)});
// 填入真实参数，例如 [childObject]；确认方法无需参数时填 []。
const args = undefined;
if (!Array.isArray(args)) throw new Error("请先将 args 替换为该方法需要的参数数组；对象参数必须是真实实例。");
await object[${JSON.stringify(method)}](...args);`;
}
