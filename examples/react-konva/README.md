# React Konva 对象关联

这里使用已安装的 DancingAI 包和真实 React Konva renderer。打开 Inspection → React / Runtime Inspection，点选蓝色“前景矩形”，在“关系”中打开 SceneCard，再回到原矩形添加材料。两个图形由同名组件渲染；数据中的 `marker` 可区分它们。

先用 `acquireDocumentObjectInspection(document)` 持有观察 lease，再导入并挂载 renderer。Stage 可用时调用 `inspectKonva(stage, {linkReactOwner: true})`；组件卸载时释放画布 lease，页面结束时释放观察 lease。晚于首次 commit 安装时，需要一次新的受支持 commit 后才可能看到关系。

从仓库根运行：

```sh
pnpm build:deploy
pnpm pack:all
node examples/test/verify-react-konva-owners.mjs
```

检查器将 tarball 和此示例安装在临时目录，用 Vite 和 Chrome 验证公开入口及生产 Studio。应用使用本地 Notes，无需 Feedback 或 Native 服务，不会使用系统浏览器配置。
