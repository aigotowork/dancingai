---
schema: document
description: 用正式 dancingai 导入、关联、读取和导出图片及通用附件。
---

# 图片和文件附件

在已有 `dancingai file` 工作区内使用这些命令。无需 Server、页面 Session、Project 注册或新数据库；[基础用法](current-files.md)解释目录、短地址、查询覆盖和状态。Resource 描述与字节保存在普通文件中，评论用 resources 引用，回复用 outputs 引用。

## 选择操作

| 目的 | 命令 | 效果 |
| --- | --- | --- |
| 保存图片副本 | `dancingai file resource import /tmp/screen.png --media-type image/png` | 导入字节、发布 Resource，逐步报告实际路径 |
| 保存一般文件副本 | `dancingai file resource import /tmp/report.zip` | 默认 media type 为 application/octet-stream；不猜格式或解析档案 |
| 指定保存目录和名称 | `dancingai file resource import /tmp/screen.png --directory admin --name narrow-screen.png --media-type image/png` | directory 相对 workspace；名称是描述，不是任意存储路径 |
| 查看资源 | `dancingai file resource get RESOURCE` | 显示规范 Resource 地址、当前文件位置、描述与可读状态 |
| 导出原字节 | `dancingai file resource export RESOURCE --output /tmp/copy.png` | 校验并复制到新文件；输出已存在则失败；stdout 保持 JSON/text |
| 给原意见追加附件 | `dancingai file resource attach 'admin/#c100' RESOURCE` | 只关联现有 Resource，不复制 bytes；重复关联不重复引用 |
| 解除一个附件关联 | `dancingai file resource detach 'admin/#c100' RESOURCE` | 只改此消息引用，保留共享 Resource 和原字节；不能把无文字消息变空 |
| 发附件回复 | `dancingai file reply 'admin/#c100' --attach RESOURCE` | 不伪造正文；可重复 attach 附多份资源 |

`RESOURCE` 使用导入返回的规范描述文件地址，不能直接用 PNG 路径代替。输入文件和 output 路径相对 cwd，可显式位于 workspace 之外；记录、Resource 和 directory 参数相对 workspace。`--workspace`、`ICOMMENT_FILE_WORKSPACE` 及最近 `.icomment.yaml` 优先级沿用原家族。单次 name/media-type/output/attach 没有配置或 ENV 默认，name 默认输入文件名。

导入、读取和导出的默认单文件上限为 8 MiB（8388608 字节），`--max-bytes N` 选择本次正安全整数字节预算；无 ENV/config 映射。零字节文件有效；超过预算在导入写入或 export 创建前失败。import 只接显式普通文件，不支持 `-` stdin、目录或自动 URL 下载。声明的 media type 不等于已解码验证图片格式。

## 只发图片，再补文字和回复

先导入图片，保留实际返回的 Resource 地址：

```sh
dancingai file resource import /tmp/screen.png --directory admin --media-type image/png --workspace .
```

在 `annotation.json` 中写目标和状态，可以省略 content：

```json
{"metadata":{"schema":"feedback-annotation","target":{"kind":"file","ref":"admin/src/login.tsx"},"status":"open"}}
```

下列 RESOURCE 需替换为刚才返回的地址：

```sh
dancingai file create --input annotation.json --directory admin --attach RESOURCE --workspace .
dancingai file get 'admin/#c100' --workspace . --format text
dancingai file materials 'admin/#c100' --workspace . --format text
dancingai file resource get RESOURCE --workspace .
dancingai file resource export RESOURCE --output /tmp/verified-screen.png --workspace .
dancingai file reply 'admin/#c100' --attach RESOURCE --body '已核对截图，结果见附件。' --workspace .
dancingai file discussion 'admin/#c100' --workspace . --format text
```

以实际创建地址替换示意 c100。支持查看图片的 Agent 可打开实际本地文件；描述/摘要和成功导出不等于已经看过图片。一般文件使用同一导入/关联/导出流程，交给能理解对应格式的 reader；CLI 不执行附件里的脚本，也不自动访问 URI。

## 保存、共享与失败

导入字节、发布 Resource、把 Resource 关联到消息是分开的效果。导入失败时查看具体步骤，成功的先前文件不会被说成回滚；unknown 不自动重试。已经导入但尚未关联的 Resource 仍可以按原地址读取或显式关联。解除关联不删除共享 bytes，不自动垃圾清理；另一条评论的引用继续有效。

完全空白的 Annotation/Response 仍拒绝；有 resources/outputs 的消息无需补正文。要删除最后一份资源，先补文字，或另行明确删除整条消息。旧文字评论和回复的行为保持；status 是独立动作，不以附件导入成功代替人验收。

字节输出必须使用 `--output FILE`，不支持 `-` 或隐式 binary stdout，不生成巨量 base64。输出文件采用 create-only，冲突不覆盖；若写入或关闭时出错且文件可能已产生，报告 unknown 和原 output 路径供核对，不自动删文件或重放。

文件移走、字节修改、大小/摘要不符都保留真实失败。图片不是 UTF-8 文本；普通 get/materials 仍可能因真实二进制文字覆盖缺口返回 2，但资源字节读取可以独立验证原图。子根创建后改从父根读取，公开载体相对引用仍指向同一 bytes；不要手动再次拼子目录。

CLI 与 API/UI 使用同一当前 Resource 与文件，显式刷新可见导入、追加与解除。支持范围以实际宿主发布入口为准：CLI 导入与导出不代表浏览器安装 profile 已更新，也不声称所有界面都有拖放/粘贴按钮。
