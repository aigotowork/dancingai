# 本地工作台界面

根应用的普通浏览器源码；不单独安装或发布。

```sh
pnpm build:workbench
pnpm check:workbench
pnpm dev:workbench
pnpm storybook
```

入口 `src/app/main.tsx` 组合文件来源、评审交接、历史与原操作核对。`src/files` 保留原治理界面的来源、定位和返回行为；`src/current-preview` 只在显式开发预览或 Storybook 使用，生产包排除它。API 通过同源的本地工作台供给，界面本身不选择文件系统权限。
