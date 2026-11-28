# React / Vite 接入与源码定位

<a id="react"></a>
### React：在共享根布局挂一次

将 `PROJECT_URL` 设为交接信息里的完整项目地址，从应用目录下载接入包。下例解压到 `src/dancingai/`；更新时将包内目录整体替换。使用应用已有的 React / React DOM。

```bash
curl -fsS -o dancingai-react-vite.zip "${PROJECT_URL}tools/dancingai-react-vite.zip" &&
  unzip dancingai-react-vite.zip -d src
```

在共享根布局挂一次，将示例地址替换为实际项目地址：

```tsx
import {DancingAI} from './dancingai/DancingAI.mjs';

export function AppRoot({children}: {children: React.ReactNode}) {
  return (
    <>
      {children}
      <DancingAI endpoint="https://feedback.example.com/projects/acme/" />
    </>
  );
}
```

React SPA 放到应用根入口；SSR 应用放在共享根布局的客户端组件树中，例如 Next.js 的 `'use client'` 组件。如果已有 DancingAI 入口，只更新它的 `endpoint`。打开反馈面板，[连接并核对项目](project-quickstart.md#submit)。旧服务没有下载包时，可以用[托管脚本](project-quickstart.md#script)。

<a id="nextjs"></a>
### Next.js：挂载组件与 Webpack 适配

**只接托管反馈：**把同一份 ZIP 解压到 `vendor/dancingai/`。在 App Router 中创建 `'use client'` 组件，按上面的方式导入并渲染 `<DancingAI endpoint={projectUrl} />`，在 `app/layout.tsx` 挂一次。可以保留现有 Next 构建器和部署方式，无需改 `next.config`。这个入口可以反馈，但单凭它不保证点选时有源码文件和行号。

**需要自动源码与 Runtime 插桩：**仓库有独立的 Next 适配 `@dancingai/vite-plugin/next`，随已构建的工作区包或私有交付使用，**未包含在 React / Vite ZIP**。例如在现有 `next.config.mjs` 中包装配置：

```js
import {withDancingAI} from '@dancingai/vite-plugin/next';

export default withDancingAI(nextConfig, {includeInBuild: true});
```

这里的 `nextConfig` 是项目现有配置。已验证的[完整 Next 示例](../../examples/nextjs/README.md)使用 Next 16.4.6、`--webpack` 和自定义 Node 服务；生产开启 `includeInBuild` 保留插桩。它覆盖浏览器 Client Components。Turbopack、Edge、serverless 和 standalone 没有这套增强接入的验证。这个适配也不会自动上传 Source Map；要回溯线上生成坐标，接入[私有发布](source-maps.md)，并按 Next 的实际输出目录和浏览器资源 URL 生成清单。

<a id="inspect-source"></a>
### 点选时显示源码文件和行号

先确定需要哪种信息：

| 想看到什么 | 怎么接 |
| --- | --- |
| 组件名、树、Props、能读取的状态 | 挂载网页入口后打开「React / Runtime Inspection」→「选择 Runtime 组件」。未做额外配置时，面板从浏览器里已渲染的 React 树探测，Hook 值按槽位显示。 |
| 点选组件或元素时看到源文件和行列 | Vite 应用加下方的 `objectSources`。它在源码转换时记录组件的**定义位置**和 HTML 元素的 **JSX 位置**。 |
| 线上反馈只有生成脚本坐标，需要还原源码 | 确认反馈采到了脚本 URL、行列和构建 ID，再按[私有 Source Map 指南](source-maps.md)发布同版映射。 |
| Hook 变量名或跨会话稳定定位 | 使用独立的增强 Runtime。网页的项目令牌不授权 Runtime；下方的 `objectSources` 也不提供这两项能力。 |

Vite dev 的 Source Map 能把**已有的脚本坐标**映射回源码。页面上点到一个元素时，浏览器不一定提供对应的组件定义坐标；开启 dev 本身不能替代这一步。

从[同一个接入包](#react)导入 Vite 插件。在现有 `vite.config.ts` 的 `plugins` 数组中加上官方插件，放在 JSX 转换插件之前，保留其余配置。已有同版包时可从 `@dancingai/vite-plugin/object-sources` 导入：

```ts
import { objectSources } from './src/dancingai/object-sources.mjs'

// Add to the existing plugins array, before the JSX transform.
objectSources({ reactComponents: true, htmlElements: true })
```

`reactComponents` 覆盖支持的具名顶层 React 定义；`htmlElements` 记录应用中原生 JSX 标签的位置。包中的组件或无法静态识别的定义可能没有位置。插件默认仅在 Vite 开发服务启用；只有明确需要部署可检查的页面时才考虑 `includeInBuild: true`，它会把源码路径和行列保留在产物中。使用 TanStack Start 时，按 `tanstackStart()` → `objectSources(…)` → React JSX 转换的顺序放置插件。这样先拆分路由模块，再为剩余的声明写入标记，并沿 TanStack 的映射还原到原文件。建议在真实的内页点选验收，不能只测首页。若要明确限制处理范围，可提供 `include: (file) => file.startsWith("src/")`，其路径相对于 Vite 根目录。保留既有 `<DancingAI endpoint={projectUrl} />` 或脚本：这一配置不添加第二个工具栏、不启动 API，也不改变反馈项目或凭据。

可在[可运行的 React 示例](../../examples/react-browser/README.md)中比较启用前后的效果。重启 Vite 并刷新目标页。在 React 面板点选应用自己定义的组件，查看「概览 → 对象概况」里的 `source`，对照编辑器中的文件和行列；再用「选择 HTML 元素」检查 JSX 位置。两个位置可以不同。只看到组件名或者只看到工具栏，都不能证明这一步通过。「未取得 renderer 版本证据」表示面板走了 Fiber 结构探测；即使这一提示仍在，也可独立核对 `source`。若要在反馈里保留组件位置，从选中的 React 面板加入组件信息，再检查反馈材料。
