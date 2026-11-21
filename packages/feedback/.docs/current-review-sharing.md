# 当前评审提交与固定阅读

`@dancingai/feedback/sharing` 从一轮可变 Review 或明确有序意见生成固定资料。原 Review 继续可编辑；固定资料有独立文件地址、内容版本和完整 bundle digest。无需 Project/Actor 初始化或 prepare/commit 会话。

```ts
import {createFeedback} from '@dancingai/feedback/node';

const feedback = await createFeedback({storage: {kind: 'files'}, cwd: workspace, workspaceRoot: workspace, configFile: false});
try {
  const sharing = feedback.sharing;
  const selection = {kind: 'review' as const, address: 'review.yaml'};
  // 另一入口：{kind: 'addresses' as const, addresses: ['a.yaml', 'missing.yaml', 'b.yaml']}
  const preview = await sharing.preview(selection);
  if (!preview.ok) throw new Error(preview.error.message);
  // 展示 preview.value.content；确认按钮才调用 submit。
  const submitted = await sharing.submit({selection, destination: 'shares/round-1.feedback-share.json',
    title: '本轮界面评审', expectedVersion: preview.value.version});
  if (submitted.ok) {
    const fixed = await sharing.reader.read(submitted.value.address, submitted.value.digest);
    // fixed 的 copied resource 给出 asset；readAsset({address,digest}, asset) 只读固定文件。
  }
} finally {await feedback.close();}
```

## 内容与覆盖

[Application 声明](../src/services/sharing/contracts.ts) 拥有操作；[Core 声明](../../core/src/model/sharing/contracts.ts) 拥有值与 reader/storage port。正文、完整 metadata、目标原引用、成员顺序及重复/缺失槽、发现的回复、其原查询覆盖/诊断，以及 canonical `resources` / `outputs` 的描述与字节随本次保存。任意 metadata 内的链接和 target 不自动取回；URI 不发网络请求。附件缺失、超限、外部 URI、无效成员、回复发现不完整与观察期间已知变化均保存在 `coverage.gaps`。`complete` 只描述这些被选内容。

采样是有界顺序读，不锁源目录、不承诺跨文件原子快照。末尾再读已观察记录可揭示变化，但不能证明整个采样期间从未变化。固定资料保存实际早期观察；它不是源工作区当前内容的证明。预览没有持久寿命；submit 重新观察，optional `expectedVersion` 比较内容/字节/覆盖与诊断，忽略查询尝试 receipt。遇到变化返回 conflict/effect none；允许不完整的明确提交，缺项不得隐藏。

默认最多200成员、每讨论200回复、1000个资源关系、单附件8MiB、总附件32MiB、正文/观察8MiB；宿主可显式调整。成员/资源关系超限整次拒绝，不删除尾部槽。清单默认12MiB（`maxManifestBytes`），Storage 对单附件/总字节另有相同有限界限；超限在写前拒绝。

## 文件与只读消费

Storage 复用已有 `CurrentBytesStore` 的根/路径检查与 exclusive create。清单是 UTF-8 JSON `feedback-share-manifest/1`，包含 `share`（`feedback-share/1`）和 manifest digest。每个 copied asset 保存为 `清单地址.assets/<SHA256十六进制>.bin`；同一次选择中的同字节只复制一次，不共享跨提交的可变目录。原 Resource record、location、owner 和 authored ref 完整保留在清单，各 bytes copy 有独立 digest/长度。目标和原出处不会被重解释为 fixed-copy 地址。

无中央数据库或跨文件事务。使用平台 SHA-256 和排序 JSON；content version 输入归 `feedbackShareContentJson`，manifest digest 包括全部 evidence 和资产身份。manifest 与同名 `.assets` 目录一起复制即可离线传递，清单可改名但需同时改其目录前缀；不改变 digest。source workspace 只是出处描述，hash 是一致性依据，不是作者认证。离线单文件 HTML 是消费者根据 reader 生成的投影，不是固定资料的主存储格式。

独立 reader 可用 `createFileFeedbackShareStore({bytes: openFileFeedbackStore(workspace)})`，无需打开 current queries。`read` 只读有界清单，验证其结构/版本/digest，不装载附件，也不宣称附件当前完整。`readAsset({address,digest}, asset)` 再核对原清单身份，只读所选固定文件并检查实际 digest/长度；副本缺失或损坏分别失败，原清单仍可解释原依据。二者都不访问原 source/target/URI。CLI/offline HTML 应依赖 reader，转义展示字符串，不把保存的 metadata 当执行指令。

## 效果与寿命

preview 只读；submit 对 store 调用一次，Store 顺序 exclusive-create 每个资产，最后写清单。没有更新/删除/自动重发。先检查清单是否存在，最终创建仍采用排他语义。`already_exists` 或写前拒绝返回 effect none；前面资产已保存、后一步明确拒绝返回 partial；任何已开始而结果不明的文件返回 unknown。每个结果的 `steps` 给出实际尝试地址、asset/manifest、saved/none/unknown 和错误，未尝试的写不伪造效果。

失败保留已保存或未知文件，不回滚、不重用现存资产、不自动重试。清单不存在不代表之前没有字节效果；未知清单写可按原地址 read 确认，附件可独立 readAsset 核验。部分损坏或未发布目录保留供人工解释，用户重新提交须显式选择新的目的地址。manifest-last 是清晰的可读发布边界，不是跨文件原子性、锁或断电 fsync 持久事务保证。

owner 的 sharing 随原生命周期接纳和排空；调用方需等待操作完成后 close/rebind，新配置需使用重新绑定的 facade。低层 `createCurrentFeedbackSharing` 显式借用 source、store 和 limits，不拥有资源寿命。下游生产 UI/CLI/API 的采用由其 Task 负责，本服务通过不等于 L5/L6 全部承接。
