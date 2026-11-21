/** @aiPurpose Present a coherent target investigation from the canonical readers while keeping original activity visible across view changes. */

import type { InspectionTarget } from "../../../presentation/experience/index.js";
import { TargetSummary } from "../../../presentation/experience/index.js";
import { Button, Notice, Tabs, TabsContent, TabsList, TabsTrigger } from "@dancingai/ui";
import type { ReactNode } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { InspectionInvestigation } from "../../investigation/contracts.js";
import { ComponentNavigator } from "../components/navigator.js";
import { ComponentOverview, ComponentStatePanel } from "../components/panels.js";
import { OperationsPanel } from "../operations/panel.js";

export interface InvestigationWorkspaceProps {
  readonly investigation: InspectionInvestigation;
  /** Host-projected page/source display facts, never admission. */
  readonly pageTarget: InspectionTarget;
  readonly narrow?: boolean;
  /** Already-readable original materials; the host may continue supplying these offline. */
  readonly originalScene?: ReactNode;
  readonly copyIdentity?: (text: string) => Promise<void>;
}

/** @aiPurpose Compose tree, source, named state, explicit operations and original materials.
 * @aiUsage Mount within @dancingai/ui Surface and install feature styles; host owns admission/disposal and independently readable originalScene. Hiding or unmounting this component never disposes its borrowed investigation. */
export function InvestigationWorkspace(props: InvestigationWorkspaceProps) {
  // The host chooses a new page display key at a navigation/admission boundary.
  return <InvestigationView key={props.pageTarget.key} {...props} />;
}

function InvestigationView({
  investigation,
  pageTarget,
  narrow = false,
  originalScene,
  copyIdentity,
}: InvestigationWorkspaceProps) {
  const snapshot = useSyncExternalStore(
    investigation.subscribe,
    investigation.getSnapshot,
    investigation.getSnapshot,
  );
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [detail, setDetail] = useState(false);
  const [tab, setTab] = useState("source");
  const [failure, setFailure] = useState<{
    owner: InspectionInvestigation;
    message: string;
  } | null>(null);
  const latest = useRef(investigation);
  latest.current = investigation;
  const root = useRef<HTMLDivElement>(null);
  const detailRegion = useRef<HTMLElement>(null);
  useEffect(() => {
    if (narrow && detail) detailRegion.current?.focus();
  }, [narrow, detail]);
  const invoke = (work: () => void | Promise<void>) => {
    setFailure(null);
    void Promise.resolve()
      .then(work)
      .catch((error: unknown) => {
        if (latest.current === investigation)
          setFailure({
            owner: investigation,
            message: error instanceof Error ? error.message : "请求未能完成",
          });
      });
  };
  const state = snapshot.components;
  const view = snapshot.componentView;
  const selected = view.selectedComponent;
  const target: InspectionTarget = selected
    ? {
        key: `${pageTarget.key}:${selected.id}`,
        kind: "component",
        label: selected.displayName,
        ...(selected.source ? { location: `${selected.source.file}:${selected.source.line}` } : {}),
        identity: [
          ...pageTarget.identity,
          { label: "Component", value: selected.id },
          { label: "Use site", value: selected.useSiteId },
        ],
      }
    : pageTarget;
  const current = snapshot.targetAvailable;
  const panels = {
    refreshSource: () =>
      invoke(() => investigation.components.selectComponent(state.selectedComponentId)),
    refreshComponentState: () => invoke(investigation.components.refreshComponentState),
  };
  const operations = investigation.operations;
  const operationCommands = {
    refreshOperations: () => invoke(operations.refreshOperations),
    selectOperation: (id: string) => invoke(() => operations.selectOperation(id)),
    updateOperationParameter: (id: string, name: string, text: string) =>
      invoke(() => operations.updateOperationParameter(id, name, text)),
    requestOperation: (id: string) => invoke(() => operations.requestOperation(id)),
    confirmOperation: () => invoke(operations.confirmOperation),
    cancelOperation: () => invoke(operations.cancelOperation),
    refreshOperationTraces: () => invoke(() => operations.refreshOperationTraces()),
  };
  const back = () => {
    setDetail(false);
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>('[role="treeitem"][aria-selected="true"]')?.focus(),
    );
  };
  return (
    <div
      className="ifx-investigation"
      data-narrow={narrow}
      data-dai-surface="experience"
      ref={root}
    >
      {!snapshot.available && (
        <Notice tone="warning" title="当前检查已断开">
          重新连接并核实当前页面后才能继续检查。原材料与本次操作记录仍可阅读。
        </Notice>
      )}
      <div className="ifx-investigation-layout">
        <aside aria-label="组件导航" hidden={narrow && detail}>
          <ComponentNavigator
            state={state}
            viewModel={view}
            expandedIds={expanded}
            onExpandedIdsChange={setExpanded}
            onRefreshComponents={() => invoke(() => investigation.components.refreshComponents())}
            onExpandComponent={(id) => invoke(() => investigation.components.expandComponent(id))}
            onSelectComponent={(id) => {
              invoke(() => investigation.components.selectComponent(id));
              setDetail(true);
            }}
          />
        </aside>
        <section aria-label="组件调查" hidden={narrow && !detail} tabIndex={-1} ref={detailRegion}>
          {narrow && <Button onClick={back}>返回组件</Button>}
          <TargetSummary
            target={target}
            availability={{
              status: current ? "current" : "unavailable",
              message: current
                ? "已读取当前挂载的身份；操作仍需独立发现与确认。"
                : "先选择并核实组件；原目标和历史材料不能授予当前执行资格。",
            }}
            {...(copyIdentity ? { copyIdentity } : {})}
          />
          {failure?.owner === investigation && (
            <Notice title="请求未能完成" tone="warning" role="alert">
              {failure.message}
            </Notice>
          )}
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList aria-label="调查视图">
              <TabsTrigger value="source">源码</TabsTrigger>
              <TabsTrigger value="state">状态</TabsTrigger>
              <TabsTrigger value="operations">操作</TabsTrigger>
            </TabsList>
            <TabsContent value="source">
              {selected ? (
                <ComponentOverview viewModel={view} commands={panels} />
              ) : (
                <p>选择组件以查看源码与身份。</p>
              )}
            </TabsContent>
            <TabsContent value="state">
              <ComponentStatePanel viewModel={view} commands={panels} />
            </TabsContent>
            <TabsContent value="operations">
              <OperationsPanel viewModel={snapshot.operationView} commands={operationCommands} />
            </TabsContent>
          </Tabs>
        </section>
      </div>
      {snapshot.activity.length > 0 && (
        <section aria-label="本次调查操作记录" className="ifx-operation-activity">
          <h3>本次调查操作记录</h3>
          <p>操作结果属于原目标。停止等待或离开视图不会撤销效果；未知结果不能自动重发。</p>
          <ol>
            {snapshot.activity.map(({ componentId, componentLabel, operationLabel, execution }) => (
              <li key={execution.attemptId}>
                <strong>{componentLabel}</strong> · {operationLabel}
                <p role={execution.status === "unknown" ? "alert" : "status"}>
                  {execution.status === "unknown"
                    ? "结果未知 · 可能已经执行"
                    : execution.status === "pending"
                      ? "等待原操作结果"
                      : execution.status === "succeeded"
                        ? "原操作已完成"
                        : "原操作未成功"}
                </p>
                {"failure" in execution && <p>{execution.failure.message}</p>}
                <details>
                  <summary>原操作身份</summary>
                  <code>
                    {componentId} / {execution.operationId} / {execution.attemptId}
                    {"result" in execution ? ` / ${execution.result.traceId}` : ""}
                  </code>
                </details>
              </li>
            ))}
          </ol>
        </section>
      )}
      {originalScene && <section aria-label="原现场与材料">{originalScene}</section>}
      <p className="ifx-caption">
        组件操作与技术 Issue / Audit 由 Inspection 管理；不会自动创建用户反馈或确认反馈已解决。
      </p>
    </div>
  );
}
