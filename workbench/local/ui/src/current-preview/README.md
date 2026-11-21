# 当前公共组件预览

DEV 的 `?preview=controlled` 与两份精确 Storybook stories 共用这里的 harness。五个反馈读取状态直接采用 `@dancingai/feedback/service` 类型和 `@dancingai/feedback-ui` 集合/正文；共享控件消费 `@dancingai/ui`。所有数据明确为展示样例，没有服务请求、provider 或本地持久写。

本目录只持有有限样例、选择/筛选/页码、焦点与内存输入，业务解释和控件行为仍由公共 owner 实现。搜索、状态筛选、分页与详情返回；empty/loading/error/partial；Dialog 的 Shift+Tab/Tab、Escape 焦点返回及重开输入；外观/密度与 AsyncResult 均可实际操作。

`npm run test:browser:foundation` 构建临时 Storybook，检查六个确切 story ID，再启动自有临时 Vite/静态服务，使用独立 Chrome context 验证这些交互及390px无溢出。`PREVIEW_EVIDENCE` 指定自有输出目录时保留结果和截图。服务、浏览器及临时 build 在 finally 中清理。生产隔离仍由相邻 `preview/preview-boundary.test.mjs` 持有，不能随旧preview归档。
