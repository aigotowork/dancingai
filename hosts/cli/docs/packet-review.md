---
schema: document
description: 从已核验固定 Packet 包生成无需服务的本地交互审阅页面。
links: [./local-cli.md, ../src/packet-review/index.ts, ../../../capabilities/capture/cli/.docs/packet-bundle-v1.md]
---

# 离线 Packet 审阅

当你收到一个已经导出的固定 Packet 包，希望按资源、条目与证据缺口阅读时，使用 packet review。命令只核验明确选择的包，并创建一个新的 HTML 文件；页面打开后不需要项目配置、provider、服务器、模型或网络。

## 选择命令

| 目的 | 调用 | 结果 |
| --- | --- | --- |
| 核验包而不创建页面 | icomment packet inspect --bundle /absolute/bundle | 原公共核验报告 |
| 生成交互审阅页面 | icomment packet review --bundle /absolute/bundle --output /absolute/review.html | 新建单个自包含 HTML；完整返回 0，合法 partial 返回 2 |
| 限制读取量 | icomment packet review --bundle /absolute/bundle --output /absolute/review.html --max-bytes 1048576 | 超过 1 MiB 的包拒绝，不截断 |

工作区直接入口为 node hosts/cli/dist/local/cli.js，后接上述 packet 子命令。运行后手动打开报告中的 outputFile；命令不自动启动浏览器。

## 参数

| 参数 | 默认 | ENV | 边界 |
| --- | --- | --- | --- |
| --bundle DIR | 未设，必填 | ICOMMENT_PACKET_BUNDLE | 绝对目录，复用公共 inspector 的全部格式和路径限制 |
| --output FILE | 未设，必填 | ICOMMENT_REVIEW_OUTPUT | 绝对新文件，父目录已经存在；不能位于输入包内；不覆盖任何已存在目标或符号链接 |
| --max-bytes N | 67108864 | ICOMMENT_PACKET_MAX_BYTES | 整数 1–67108864，输入全部实际字节 |
| --help | false | 无 | 不读取文件、ENV 配置或 provider |

优先级为默认值 → ENV → 显式 CLI；没有配置文件字段。显式空值、0、重复或无关选项均拒绝。在线 ENV 被忽略；显式 --config / --session 不适用。输出上限 128 MiB，超过则拒绝，不截断。目标目录不递归创建。

## 阅读与恢复

页面顶部显示 Packet 身份、固定时间、导出观察时间、完整性与范围；完整性只证明包内一致性，不认证作者。中部筛选资源、全文关键字与缺口；左侧保留原始 slot 序号与顺序，右侧呈现所选条目的正文、精确身份、目标、历史线程及证据。搜索和过滤不重排条目。无匹配时明确提示并可重置；包为空时明确显示空 Packet。

缺口保留 annotation-unavailable、packet-expired、permission-denied 与每个 evidence 的 captured-missing / unavailable / forbidden / read-failed / external-unarchived 原始状态。每份证据展示自己的 revision，而非替换为目标 revision。页面不读取当前线程；包内 thread 标为固定历史。附件仅展示已核验的元数据及包内相对位置，不执行或自动打开。来源 URI、正文、模板、结构化值均作为文本。原包 REVIEW.md 仍由 Sources 提供，页面不重新生成该格式。

键盘使用原生输入、select、button 与 details：Tab 移动，Enter/Space 选择或展开；跳至详情链接支持快速定位。窄屏按筛选 → 条目 → 详情排列，条目导航有高度限制；长身份与内容可换行。页面不保存选择，不发起任何网络请求。

| 情况 | 退出 | 处理 |
| --- | --- | --- |
| verified complete / partial | 0 / 2 | 打开新页面；partial 如实保留缺口 |
| corrupt / unsupported / incomplete / invalid | 1 | 无可信页面、无新目标；获取有效包 |
| 目标存在、路径错误、读写/容量失败 | 1 | 原目标保留；选择新的合法文件 |
| 发布前取消 | 130 | 无最终页面；只清理本次临时文件 |
| 发布后同步或清理失败 | 1 | publication-unconfirmed，保留目标并说明问题，不伪称回滚 |

本机文件系统的 create-only 硬链接是最终发布点；发布点后到达的取消不改变已发布结果。恶意并发路径替换、硬件掉电和网络文件系统不在保证范围内。
