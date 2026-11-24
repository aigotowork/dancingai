# 当前批量来源导入

用 `dancingai file import` 把明确的 native 来源意见及原材料保存为普通反馈文件。无需Project、Source注册或init；原意图恢复另见 [历史读取](intent-history.md)。

```sh
dancingai file import preview --workspace /work --directory imports --source-root /source --input /source/native.json
# 查看items、缺口、目标地址及version后明确确认：
dancingai file import submit --workspace /work --directory imports --source-root /source --input /source/native.json --expected-version sha256:PREVIEW_VERSION
```

输入仍使用 [Capture native格式](../../../capabilities/capture/cli/.docs/native-input.md)：`schemaVersion=icomment.native/1`，明确provider/collection与各record的externalRecordId、resource.externalId、revision.externalId、正文和text.path/digest/byteLength。CLI调用公开Capture reader，不复制格式或解析器。外部材料根必须明确选择；材料路径相对native文件目录，不能越过准入范围。元信息最多1MiB、1000条记录、每材料8MiB、整批64MiB，超限拒绝而非截断。

preview只读，列出new/existing/source_changed/conflict/missing和canSubmit。provider+collection为来源范围，externalRecordId为原去重键；同key改变原内容或关联不覆盖，人工编辑现存body/status仍保留。新外部记录引用同source resource的新revision会保存新观察和新材料，旧版本不变。相同版本声明不同原字节冲突。existing只说明现存资料，不证明过去unknown调用已成功。

submit重新读取全部外部输入与当前目标，必须匹配原preview version；输入、配置、目录、目的内容或材料变化拒绝，不静默重新采样确认。返回逐项bytes/resource/feedback步骤和none/saved/partial/unknown/not_attempted；partial/unknown立即停止，不自动重试、续跑或回滚。未知时保留原输入、目标和结果，先核对现存资料。

输入优先级是默认 < ENV < CLI，无新增配置键。--input/--source-root/--directory必填；submit另须--expected-version。ENV为 `ICOMMENT_FILE_INPUT`、`ICOMMENT_FILE_SOURCE_ROOT`、`ICOMMENT_FILE_DIRECTORY`、`ICOMMENT_FILE_EXPECTED_VERSION`；workspace/config/format沿用file家族。input不可stdin，source-root相对cwd解析，directory相对workspace。各级--help不读输入。

stdout沿用current-files报告。退出0=preview可提交或本次submit完成；preview的缺口/冲突=2；参数/提交前变化拒绝=1；部分保存=2；未知效果=3；提交前取消=130。以完整steps判断实际效果。
