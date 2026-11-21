# Disposable Code acceptance

Use the explicit standalone Node 24.21+ already authorized by the Task. No install is performed. The default Code executable is the local macOS application; `VSCODE_EXECUTABLE` may select another explicitly authorized executable.

```sh
node apps/vscode/test/review-experience/acceptance.mjs --scenes=smoke
node apps/vscode/test/review-experience/acceptance.mjs --scenes=native
node apps/vscode/test/review-experience/acceptance.mjs --scenes=files
node apps/vscode/test/review-experience/acceptance.mjs
```

`acceptance.mjs` is the single lifecycle owner. It starts `runner.mjs`, waits for the actual original-identity extension, runs selected scenes in order, tells the host to drain, and records `acceptance.json` plus `lifetime.json`. It prints the evidence path. The default runs the fresh native Settings scene. Use `--scenes=settings` and `--scenes=draft` as separate fresh hosts. Historical review/later/finish scenes have their original dependent fixture state and acceptance scope. Smoke and native-menu capture are independent. Full behavior was accepted in staged runs; the consolidated entry has separate actual smoke and native-menu receipts. Do not infer a single uninterrupted full-run receipt from those staged facts.

- `runner.mjs`: short temporary workspace/profile/extension, original extension entry, source/output/test hashes, explicit Code PID and private CDP port, exit/cleanup.
- `extension.cjs` / `host.cjs`: observe commands, native controls and actual child lifetimes; fixture source/selection and readback use the actual VSCode API. They do not replace provider results or answer native controls.
- `driver.mjs`: connection restricted to this run's unique renderer title, bounded bridge, selector click, native text input, screenshot/DOM readback. `enterComment` selects the active editor group and expands collapsed reply input before typing.
- Scene files: real UI actions and business assertions. Host URI arguments, direct fixture writes and editor API preparation are labeled seams. A menu contribution in JSON is not visible-menu acceptance.

For an explicitly owned running host, set `REVIEW_RUN_FILE` to its exact `run.json`. Direct exploratory use may launch `runner.mjs`, then reuse driver/scene functions with that binding. Close with the bridge `finish` command and retain the runner's lifetime receipt; never kill arbitrary Code processes. No global “last run” pointer is used.

```sh
REVIEW_RUN_FILE=/absolute/run.json node apps/vscode/test/review-experience/capture-window.mjs source-menu
```

CDP screenshots cover the actual workbench renderer, not macOS native context menus. The optional capture tool compiles `window.c` using existing clang, verifies the exact owned Code PID/profile binding, selects its single layer-zero window, and invokes `screencapture -l`. It captures no desktop or unrelated window. A refusal is saved as `unavailable`, not interpreted as permission state. No permission changes or native keyboard injection are included. On this machine the native source and Explorer menu screenshots succeeded; a prior initial capture failed before the owned window became drawable.

Review screenshots themselves for readable text, focus, target identity and continuity. DOM text/assertions support the image; they do not prove clipped text is readable. Retain failures with their cause: tests may need a bounded wait for native UI propagation, active-group selection, and labels matched independently of descriptions. Do not rerun unaffected accepted scenes merely to produce one report.

Actual receipts and remaining limits belong to the [Session/Comments Task](../../../../products/.controller/editor-review-experience/tasks/session-comments.md). General project guidance remains with its owner.

The independent `files` scene belongs to the [file-native Editor Task](../../../../products/.controller/dancingai-file-feedback/tasks/editor.md): native Comments saves allocated `c100`, the visible copy action produces the formal CLI recipe, an actual separate CLI process reads/replies, and native refresh observes that reply plus direct carrier edits. Explicit status remains separate. It retains three checkpoint layers, current carrier bytes, recipe/readback and the runner's cleanup receipt. Source/selection and initial start are actual VSCode API fixture inputs; comment typing/save/copy/refresh/status use the renderer. The system clipboard is sampled and restored; no installed profile is used.

Markdown inline 验收：`node apps/vscode/test/review-experience/acceptance.mjs --scenes=inline`。该独立场景不配置运行环境，验证可见命令/Comments、原文 dirty/save/undo/redo、空模板回复、状态、Agent 外部修改、长引用与长文草稿；来源设置与 readback 是明确的 API fixture。结果归属[inline Task](../../../../products/.controller/inline-feedback/task.md)。

Current settings and draft regressions: `--scenes=settings` starts with no Node configuration and verifies Settings, scope selection, automatic detection, default/overridden saves and unavailable-runtime independence. `--scenes=draft` uses the real simple Save dialog in its disposable profile to verify cancellation, chosen-path export, retained body and submission. This does not claim native OS dialog automation.


`--scenes=originals` copies the fixed original Product/queue witness generated by this Task’s real old producers, then verifies only public read-only recovery in Code. Its normal regression runner imports no old producer. `test/recovery/produce-fixtures.mjs` is the historical generation recipe, requiring explicit build:legacy; the retained original bytes and full target identity are never rewritten. It does not open existing user queues. `EDITOR_ARTIFACT=/absolute/current-candidate` relocates that whole candidate and denies Code/descendants repository filesystem access on macOS; the wrapper and host runner are copied outside the repository. Native pickers/dialogs use counted answers for the adoption/originals scenes; screenshots, text models and child lifetimes are real.
