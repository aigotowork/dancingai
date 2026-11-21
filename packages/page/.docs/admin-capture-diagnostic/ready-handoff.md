Admin原因已实测定位并有明确ready条件。不是Page preview异步漏等：NavigationProgress在router非pending时调用react-top-loading-bar.complete()；其1000ms等待+300ms淡出之后还会React reset，networkidle/fonts.ready不覆盖该业务commit。CDP：整个Document/session/epoch/port保持，registry 7→9，业务#root loading bar从width100%/opacity0到width0%/opacity1；截图stale-capture，原Runtime拒绝正确。

在Page ready后、选区/提交前，等待现有业务loading bar完整reset（不固定sleep）：

```js
await page.waitForFunction(() => {
  const container = document.querySelector('#root > div');
  const bar = container?.firstElementChild;
  return container?.style.position === 'fixed' &&
    container.style.height === '2px' &&
    bar?.style.width === '0%' && bar.style.opacity === '1' &&
    bar.style.transition === '';
});
```

精确选择器来自当前NavigationProgress渲染顺序；建议harness自己保留该业务语义条件。长期若加data/aria busy归examples owner，Page不应知道Admin组件。 之后可用整个页面→勾附带当前画面→正文→提交，原权威检查全保留。

实际诊断：apps/inspection-page/.docs/admin-capture-diagnostic/2026-10-06T20-11-47.008Z/diagnosis.json + ready.json + cleanup.json：ready条件后单次capture generation10→10、0commit、scope/current=true，931ms，page bitmap captured、base64长245540。所有save已在浏览器403拒绝，不写新Annotation；临时Chrome全部关闭，shared listener/Vite/candidate原样。请用该条件完成最终真实保存/CLI/回看并保留先前partial；我等你实际结果关闭有限跟进。
