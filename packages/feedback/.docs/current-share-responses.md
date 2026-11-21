# 固定交接的外部答复回流

公共入口 `@dancingai/feedback/sharing/responses` 的 `createCurrentShareResponses` 借用固定 reader 与 current owner 的 `shareResponses` 写口。Core 的同名后缀提供可在浏览器使用的 `parseShareResponses` / `decodeShareResponses`；不可信输入只含以下文本与固定引用。

```json
{
  "format": "feedback-share-responses/1",
  "shareDigest": "sha256:<固定清单digest的64位十六进制>",
  "replies": [{"position": 0, "address": ".feedback/collection.yaml#comments/c100", "content": "建议在窄屏显示完整说明。", "resources": [0]}]
}
```

`position` 是固定 members 的原位置，`address` 必须等于该槽的原地址。`resources` 是固定 resources 数组中的原索引，每一项必须属于该成员或其原固定讨论。无资源引用可给空数组。未知字段（包括 action、status、author、workspace、destination）拒绝；不从正文或文件名推断执行权。最多1MiB输入、50条答复、每条100个资源引用，位置/原地址和资源索引不得重复。JSON原文件由宿主先以1MiB限额读入，再用 public codec 解码。

```ts
import {createCurrentShareResponses} from '@dancingai/feedback/sharing/responses';
const service = createCurrentShareResponses({source: feedback.workspace.root, fixed: sharing.reader, current: feedback.shareResponses});
const input = {share: 'shares/round.json', response: parsedExternalInput, author: '本次导入者', destinations: ['replies/external-1.yaml']};
const preview = await service.preview(input); // 只读
// 展示entries中的原固定反馈/来源/资料缺口、当前反馈、正文、作者、确切目的地。
// 用户确认后，使用完全相同的input和preview.value.version：
const result = await service.import({...input, expectedVersion: preview.value.version});
```

[精确合同](../src/services/sharing/responses/contracts.ts) 区分外部输入和用户选择。preview 校验完整清单 digest、成员/原地址、资源关系、当前原工作区与当前有效反馈。已经在固定交接后改动的反馈显示 `currentState: changed`，用户仍可明确回复该原对象；它不代表固定依据改变。当前对象删除/失效则拒绝，不能转发到相似对象。

preview 不写计划；import 重新验证用户确认的相同输入与当前对象。正文、作者、目的地、固定字节可读性或当前对象任一变化均使 expectedVersion 冲突，写前拒绝。每条追加还由原 current owner 在其准入/完整写 lane 内 fresh read 原目标并比较确认值，然后只做一次 standalone response exclusive create。并行外部进程仍须遵守 current single-writer；不是跨进程CAS或多文件事务。

回复为普通 `feedback-response`：只有讨论文字，`share_response` 保存原manifest身份、source、固定成员正文/metadata及所据资源描述和availability。原输入digest为描述，不是全局去重键。来源不依赖外部答复文件未来内容；修改/删除它不改保存依据。材料字节继续由固定 reader 的 digest身份读取；available说明导入观察时成功读回，external/unavailable明确保存，不伪装完整资料。状态、处理声明和人的决定完全不写。

多条按输入顺序写入；每条 steps 有原position/to/address与not_attempted/saved/none/unknown。明确拒绝前面的已保存回复保留为partial；写后丢回复为unknown并停止后续，没有自动补写/回滚。目的地必须全新standalone YAML/Markdown，原路径已存在不视为幂等成功，也不检查相似正文猜测原调用结果。重新调用是新的显式用户动作；调用方须保存unknown结果，不能换地址自动重试。

owner生命周期由host持有；close/rebind后借用端口失效。CLI真正preview/import与离线HTML过滤由commands-adoption采用，此服务不关闭L6整体。
