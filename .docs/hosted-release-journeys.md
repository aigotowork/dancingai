# 正式托管用户旅程与发布验收

基线：官方 dev 8bdcf4831a1181abea123df0f831df301a75b96b，tree dc3a67d42f14a2cf051777c575955f96b936c241，[Actions 45527094201/1](https://github.com/aigotowork/dancingai/actions/runs/45527094201)，Worker 2498c714-bbb1-4f01-8dbf-343e136e3135，[私有候选归档 14983396366](https://github.com/aigotowork/dancingai/actions/runs/45527094201/artifacts/14983396366)。从正式 dev 取得的入口 product-Bpcjk8UX.js 的 SHA-256 为 f5ac6a559c932c56007194e528ebc3e1e9f247fceadb9db4a924f68ecedd46f7；ZIP 为 6b8b95419c7321f11de09f856d90fcec9c4c12c790c1dfb19228372d03908a74；CLI 为 dc833b418f1c7c5b5450a80aa483b76e9892310b938c52935561cf6e6d7f2cc7。生产是 [同源码独立构建 45526151898](https://github.com/aigotowork/dancingai/actions/runs/45526151898)。本轮对两环境使用 390px Chrome，只证匿名登录入口、下载链接及构建身份。

历史基线共 20 项：9 项实证通过（8 项 CI，1 项同版合成项目人工），1 项确认失败，10 项未核验全链路；12 项没有同候选的自动门槛。后来新增的 B1 不改历史分母。表中「缺」是缺端到端证据，不能计作产品缺陷。

| ID / 责任域 | 从实际入口到业务结果；未达到即失败 | 基线证据 |
|---|---|---|
| A1 / 账户 | /ui/ 登录、打开正确项目、返回、退出撤回会话 | CI 的 Workbench 登录、挂载与返回，服务级撤回 |
| A2 / 账户 | 从用户管理创建用户、重置密码；新密码登录、旧会话失效，普通账户不能管理他人项目 | 缺；CI 使用账户 API |
| A3 / 账户 | 从项目设置复制接入，分别轮换令牌、停用再恢复；角色和项目保持 | 缺；服务断言与独立 Node 账户 UI 测试只能证明片段 |
| F1 / Page | 内置反馈连接用默认、再显式地址，项目授权、提交、回执及构建不串项目 | CI |
| F2 / Page | 内置 HTML 选「独立评论」，采集并发送，原回执与原始 JSX 文件行列在详情一致 | CI |
| F3 / React | 内置 React 选空态「选择一条反馈」，两种 React 材料有组件定义位置，发送后同一反馈可回看 | 失败；隔离 Chrome 加载正式同字节，组件定义标记缺失，vega 独立负责 |
| F4 / Page | 内置 CSS 选取、加入材料、回看同一目标的样式规则和属性 | 缺；HTML 及 CSS 单测不能代替 |
| F5 / Page | 从详情采集截图并混合结构和文字提交，原 PNG 尺寸/摘要一致，外项目不可读 | 缺；草稿和独立上传接口 |
| F6 / Page | 服务已保存但响应丢失，重连后 UI 核对原回执，不再次派发 | 缺；有原回执 API 和其他宿主恢复 |
| F7 / Page | 在原生项目设置模态框内打开反馈工具，点选真实设置按钮，无业务点击或写请求。退出点选后业务按钮、Escape 和焦点恢复正常 | 新增专项，使用合成项目和同版 Workbench 资产 |
| W1 / Workbench | 从收件列表及深链打开同一反馈和回复；入口暂不可用后恢复 | CI；区分账号模式和旧令牌模式 |
| W2 / Workbench | 详情回复和变更状态，刷新后仍是同一反馈、回复和状态 | 缺；CI 写入主要走 API |
| W3 / Workbench | 390px 登录后切项目、选反馈、开材料、返回，控件可达且选择不丢 | 缺；线上只证匿名入口 |
| E1 / Browser | 从 Workbench 点击下载，文件名及 ZIP 字节等于候选 | CI 下载事件；线上另核过摘要 |
| E2 / Browser | 临时 Chrome 干净安装官方 ZIP，原生动作连接项目，提交、回看同一反馈，只保留一个工具栏 | 同版人工合成项目实证，缺 CI；Workbench 与业务 fixture 分别记账 |
| I1 / 外部网页 | 用项目脚本在独立来源连接、提交，下载 CLI 原请求和原正文读回 | CI |
| I2 / CLI | 下载 CLI 在仓库外执行并导入 SDK，核对项目、角色和原回执 | CI；不是 npm/CDN 分发 |
| I3 / 发布 | Workbench 生成坐标上传前待映射，私有发布后沿原反馈准确还原，原回执不变，公开 map 404 | CI；生成坐标受控植入 |
| I4 / 外部 CI | 包外按文档构建真实业务页一次，以下载客户端发布同份私有 map，浏览器发送后从 Workbench 查源码 | 缺；包外 SDK 与手工 fixture 各证片段 |
| O1 / Workbench | 开发 → 源码版本 → 同项目/构建对应反馈 → 返回，身份保持 | 缺；目录 API 与详情源码不证明导航 |
| O2 / Workbench | 从原反馈到现场材料，再返回同一对象；无权不显示替代材料 | 缺；Context SDK 与字节权限不证明 UI |
| B1 / 公开浏览器 API | 从文档 Window 门面发现组件/对象和 scope 或句柄，调用受支持能力，核对可见或持久结果，验证 iframe、重挂载和无效/外 scope | 新增专项；不替代需要点按的用户流程 |

实际 CI 运行了账户服务、包外 Agent 和 [Worker/Workbench Chrome 验收](../deploy/cloudflare/e2e.test.mjs)。HTML 路径选择真实元素，但生成坐标另行植入；历史合成项目验收从浏览器插件触发。两类证据均未覆盖内置 React 面板。缺定义位置、压缩名与提示是同一缺陷；无证据表明因此提交失败。

不承诺公开注册、托管增强 Runtime 的 Hook 名和稳定定位、普通无标记页面的凭空源码定位、托管宿主文件/原生历史、商店安装或独立 npm/CDN 发布。Edge 安装支持应留独立兼容证据，不能继承 Chrome 结论。基线正式仅有 Cloudflare 与 recovery workflows；GitHub 私库分支保护和 Rulesets API 返回套餐限制，production Environment 只限制 main。配置文件不证明合并保护已生效。

可写验证只使用隔离 Worker、合成账户和项目。正式 dev 只读复核公开身份，以及已有授权的专用合成项目入口；不访问真实反馈、不借管理员或其他项目角色。生产冒烟默认只读匿名入口。上线冒烟失败先查原部署及流量；确认迁移可与旧版本共同读取后才能回退 Worker，否则向前修。绝不重放迁移或业务请求来消除未知状态。

## 复跑与发布裁决

用干净的独立 git 检出。Node 与 pnpm 版本用根仓配置，Chrome 必须支持扩展 CDP 命令，Linux runner 需 Xvfb 和 unzip。只需安装一次。根盘或 watcher 紧张时可设置自有 TMPDIR；runner 为每个领域另建空 D1/R2/DO、Web 服务和状态目录。

```bash
pnpm install --frozen-lockfile
export DANCINGAI_RELEASE_SHA="$(git rev-parse HEAD)"
export DANCINGAI_WORKBENCH_BUILD_ID="$DANCINGAI_RELEASE_SHA-local-1"
pnpm build:deploy
pnpm check:agent-docs
node deploy/cloudflare/prepare-assets.mjs
candidate_dir="$(mktemp -d)"
pnpm exec wrangler deploy --dry-run --autoconfig=false --config deploy/cloudflare/wrangler.ci.toml --env=dev --outdir "$candidate_dir"
export DANCINGAI_FROZEN_WORKER="$candidate_dir/worker.js"
export CHROME_EXECUTABLE="$(command -v google-chrome)"
export DANCINGAI_HOSTED_RECEIPT="$candidate_dir/hosted-release-receipt.json"
xvfb-run -a node deploy/cloudflare/journeys/run.mjs
node deploy/cloudflare/journeys/candidate.mjs "$DANCINGAI_HOSTED_RECEIPT"
node --test deploy/cloudflare/release-policy.test.mjs deploy/cloudflare/verify-source-release.test.mjs
```

只跑指定域可在 run.mjs 后加 account-workbench、built-in-feedback、public-window 或 extension-external。定向收据诊断该域即可，不能用于发布。失败时看各 ID 的断言和对应的失败收据；缺项、跳过、失败、重跑时变更候选或错误 SHA/tree/attempt 均不合格。F3 由 [React 独立变更 #15](https://github.com/aigotowork/dancingai/pull/15) 的同候选回归提供，B1 不取代任何需要用户实际点按的用例。

Validate Worker 构建并测试冻结候选；dev 部署用同 Worker 和资产，不再打包 Worker。保留 Actions run/attempt、源码树、Worker/公开资产/私有映射摘要、各场景结果、Cloudflare deployment/version 和线上公开核对结果。私有映射及失败原始证据仍走该版本私有恢复路径，失败收据不能升级成发布证据。生产推广检查当前 dev 的原始合格回执和仍在服务的公开字节。生产是不同构建时，同样在第一条远端迁移前冻结、复跑和核对；正常闭合事件与显式 recovery 共用该门槛。若首次推广触发旧 workflow，先停止旧流程，按正常 recovery 流程启动新 main 的工作流。

正式 dev 的认证只读复核由合成项目 owner 明确授权：在 GitHub development 环境设置 DANCINGAI_DEV_SMOKE_PROJECT、DANCINGAI_DEV_SMOKE_FEEDBACK、DANCINGAI_DEV_SMOKE_TITLE，以及保密的 DANCINGAI_DEV_SMOKE_USERNAME、DANCINGAI_DEV_SMOKE_PASSWORD。只允许已确认的合成账号（非管理员、仅一个指定合成项目）和合成反馈；探针限制到该项目的读方法，只有正常登录使用写型 HTTP 方法。没有授权就保留 unavailable：开发部署的匿名核验仍可完成，生产推广必须拒绝。生产 default 是匿名冒烟，无真实项目反馈访问。

## 审计中确认的产品缺陷

- F3：旧发行 Workbench 缺组件定义标记，HTML 的 JSX 调用点和已发布 map 不能替代。原修复及反证见 [#15](https://github.com/aigotowork/dancingai/pull/15)，治理在实际 Worker 回归完成后计入 F3。
- B1：公开 Page 对象描述对普通 HTML 枚举时，把不可选的 head、style 或 script 交给会拒绝它们的 provider，导致描述提前失败。同 provider 的选择规则现在应用于枚举，Chrome 同公网脚本入口验证正确发现、截图保留、跨文档拒绝与重挂载。
- O2：打开某条反馈的材料后，「现场材料」主菜单记住了带返回反馈锚点的地址，再点主菜单仍打开原附件。修复将关联材料地址与独立目录的选择记忆分开。真实候选先证旧版点按失败，再用同一旅程验证原 PNG、返回反馈、回到独立目录及外项目拒绝。
