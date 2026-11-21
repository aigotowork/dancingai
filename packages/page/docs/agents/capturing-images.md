# 采集图片到想法与反馈

统一入口为`window.dancingai.page.objects.captureImage({handle})`。先从`objects.listSources/query`取得当前完整句柄，按`objects.describe({handle}).methods`确认适用方法；精确输入、输出、错误和效果从`api.describe({method:'objects.captureImage'})`取得。方法与其他能力共用原生oRPC/Zod、typed client、invoke和生成Schema。

## 结果与范围

成功结果是原Notes资源输入：`{source:'file',name,mediaType,base64,page?,capturedAt?,gaps?}`。媒体类型由原Context图像schema派生，为`image/png`、`image/jpeg`或`image/webp`；base64仅为原图片字节，不带data URL前缀。准确类型可导入`ObjectImage`。采集不读写系统剪贴板、不写Notes、不上传或提交反馈。

| 对象 | 实际图片范围 |
| --- | --- |
| HTML | 原HTML provider返回的selected图像，保留原截图能力限制 |
| 插桩React | 原Runtime provider返回的selected图像，保留原session、视觉新鲜度与采集策略 |
| 本地React | 原observer确认的后代DOM外框与当前视口交集；无源码身份或业务方法执行能力 |
| Konva / Fabric / Pixi / Three | 原已注册场景的整画布PNG；选中对象身份/外框可另用JSON材料保存 |
| 状态来源 / 冻结资源 | 无实时截图provider，明确UNSUPPORTED |

对象支持图片方法不代表每次都能取到像素。离开视口、无可测DOM范围、缺少原selected图像、跨域污染或绘图库截图失败会明确拒绝。Canvas图片不承诺单对象裁剪。导航、删除或注销期间晚到的图片不能变为新对象的结果；旧句柄需要重新发现。

## 从Playwright采集并保存

下面的handle已经通过目标frame中的`objects.query`确认唯一；定位方法见[统一对象句柄](object-handles.md)。

```js
const result = await page.evaluate(async handle => {
  const api = window.dancingai.page;
  const descriptor = await api.objects.describe({handle});
  if (!descriptor.methods.includes('objects.captureImage')) throw Error('该对象没有图片能力');
  const image = await api.objects.captureImage({handle});
  const requestId = crypto.randomUUID();
  const added = await api.notes.addResource({requestId, resource:image});
  if (added.state !== 'accepted') return {added, requestId};
  const saved = await api.notes.flush({requestId:crypto.randomUUID()});
  return {added, saved, requestId, name:image.name, mediaType:image.mediaType};
}, handle);
```

也可使用`api.invoke({method:'objects.captureImage',input:{handle}})`，其校验和直接调用相同。图片通过原`notes.addResource`加入当前想法/反馈草稿，原编辑器按image媒体类型提供图片预览；这里的`source:file`保留采集来源，不能直接传给要求`source:clipboard`的`notes.addImage`。`accepted`是草稿接纳，`flush.saved`才表示原存储确认；提交仍是独立的原提交操作。写入结果未知时保留requestId并用原lookup机制核对，不以新ID重复添加。

图片可通过`resources.list/stat`查到，并用`resources.readBytes`按原资源id有界读取；不要把PNG交给按文本/JSON读取的`resources.read`。已保存图片保留原字节，之后对象删除不撤回冻结资源。跨frame时在对应Playwright frame内获取client，保持该Document的坐标、Notes及句柄所有权。

## 同时保留对象事实

`objects.capture({handle,screenshot:false})`返回JSON观察材料，`captureImage({handle})`返回独立图片。两次调用是两次观察，不构成原子快照；需要同时保存时分别加入原Notes，并核对各自采集时间。现有`objects.capture`的`{handle,capturedAt,observation}`格式保持兼容；带图JSON在无像素时仍可保留事实和gap，独立图片接口则不会以无图结果冒充成功。

扩展图片provider时复用原图片/资源schema及冻结函数，增加适用方法发现、实际consumer与生命周期拒绝场景，再运行根生成检查；不用另一套全局对象或图片上传通道。复现与当前证据见[验收说明](verification.md)。
