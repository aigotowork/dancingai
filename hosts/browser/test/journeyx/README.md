> Historical Browser Journey evidence. Active composition was retired on 2026-10-30. Runnable source/configuration is retained at `../.archive/page-first-journey/journeyx/`; commands below describe the original campaign, not current Browser support. Evidence and original records remain in place.

# Browser场景背景实际验证

当前结果：[final/result.json](evidence-20261007-final/result.json)。任务与能力边界见[Browser Task](../../../../tools/journeyx/.controller/browser-delivery/browser.md)。测试使用Node24、原Google Chrome MV3、正式Feedback文件API及JourneyX普通文件host，只有浏览器输入/丢回包驱动，没有业务mock。

```sh
cd apps/browser
BROWSER_UI=v2 node_modules/.bin/vite build --outDir /tmp/your-owned-browser-candidate
JOURNEYX_BROWSER_CANDIDATE=/tmp/your-owned-browser-candidate JOURNEYX_BROWSER_EVIDENCE=test/journeyx/your-new-evidence node test/journeyx/browser.mjs
node --test test/journeyx/selection.test.mjs
```

必须选择新的自有candidate/evidence路径。driver自动关闭自有Chrome、动态HTTP服务并删除临时profile/原文件根；build candidate由调用方清理。不能指向现有用户profile、4496或其他固定服务。

final保存320px参考选择/评论成功、重开讨论、关系unknown、材料partial、Document替换和评论unknown的PNG与AX/状态。`fixed-background.json`是原JSON附件；`feedback-files/`和`associations/`是实际文件副本。`offline-cli.json`保留真实CLI结果：原c100有效，exit2仅表示包含PNG的全目录读取范围不完整。原路径和当时身份保留为出处；复制文件不恢复原路径的授权。

先前a–f是原始失败驱动证据：a/b关闭sidepanel方式错误，c等待disabled行不足，d选择器引号错误，e未等待采集完成，f未接受CLI的合法部分覆盖exit2。g通过完整UI链但离线检查前只关闭Chrome；final明确关闭两个host后再读原文件。失败记录保留，当前断言以final为准。
