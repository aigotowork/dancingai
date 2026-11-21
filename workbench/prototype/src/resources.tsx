/** @aiPurpose Provide a resource-first catalogue and a saved Context reader linked back to the originating feedback. */
import { useState, type ReactNode } from "react";
import {
  Shapes,
  ArrowUpRight,
  ArrowLeft,
  Code2,
  Layers,
  Image,
  FileCode2,
  Braces,
  GitBranch,
  Check,
  AlertCircle,
  Search,
  ChevronRight,
  Copy,
} from "lucide-react";
import {
  PageHeading,
  Panel,
  Button,
  SearchField,
  Fact,
  EvidencePreview,
  RelationLink,
  EmptyResult,
} from "./ui";
import { resourceDefinitions, navigate, type Feedback } from "./model";
/** @aiPurpose Make resource meanings, relationships and supported operations reviewable against source owners. @aiUsage Inventory is explanatory and does not add backend CRUD capabilities. */
export function ResourceCatalogue() {
  const [selected, setSelected] = useState("feedback"),
    [search, setSearch] = useState("");
  const item = resourceDefinitions.find((x) => x.id === selected)!;
  const filtered = resourceDefinitions.filter((x) =>
    `${x.name} ${x.english} ${x.methods.join(" ")}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <div className="area-page">
      <PageHeading
        eyebrow="MANAGEMENT / RESOURCE MODEL"
        title="资源与能力"
        description="先理解管理对象，再找到它的关联、操作与边界。"
      />
      <div className="resource-map">
        <span className="map-scope">Space · 反馈范围</span>
        <ChevronRight />
        <button onClick={() => setSelected("feedback")}>反馈</button>
        <span>引用</span>
        <button onClick={() => setSelected("context")}>固定现场</button>
        <span>采集自</span>
        <button onClick={() => setSelected("runtime")}>在线页面</button>
        <div className="map-divider" />
        <button onClick={() => setSelected("review")}>检查记录</button>
        <button onClick={() => setSelected("request")}>原操作回执</button>
      </div>
      <div className="catalogue-layout">
        <Panel title="资源类型" meta={`${resourceDefinitions.length}`}>
          <div className="panel-search">
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="搜索资源或方法"
            />
          </div>
          <div className="catalogue-list">
            {filtered.map((x) => (
              <button
                className={`catalogue-item ${selected === x.id ? "active" : ""}`}
                key={x.id}
                onClick={() => setSelected(x.id)}
              >
                <span className="type-glyph">
                  <Shapes />
                </span>
                <span>
                  <strong>{x.name}</strong>
                  <small>{x.english}</small>
                </span>
                <span className="count-pill">{x.methods.length}</span>
                <ChevronRight />
              </button>
            ))}
            {!filtered.length && <EmptyResult clear={() => setSearch("")} />}
          </div>
        </Panel>
        <Panel
          title={item.name}
          meta={item.english}
          action={
            <Button onClick={() => navigate(item.area)}>
              进入工作区
              <ArrowUpRight />
            </Button>
          }
        >
          <div className="resource-detail">
            <p className="resource-definition">{item.definition}</p>
            <dl>
              <Fact label="资源身份">
                <code>{item.identity}</code>
              </Fact>
              <Fact label="关联关系">{item.relationship}</Fact>
            </dl>
            <div className="section-caption">
              可操作方法 <span>{item.methods.length}</span>
            </div>
            <div className="method-list">
              {item.methods.map((m, i) => (
                <div className="method-row" key={m}>
                  <span className="method-index">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <strong>{m}</strong>
                  <span>按原合同准入</span>
                  <Button variant="quiet" onClick={() => navigate(item.area)}>
                    定位操作
                    <ArrowUpRight />
                  </Button>
                </div>
              ))}
            </div>
            <div className="boundary-note">
              <AlertCircle />
              <div>
                <strong>能力边界</strong>
                <p>{item.boundary}</p>
              </div>
            </div>
            <div className="source-reference">
              <FileCode2 />
              <span>权威来源</span>
              <code>{item.source}</code>
            </div>
          </div>
        </Panel>
      </div>
      <div className="footnote">
        7 类任务资源 ·
        类型与方法来自当前源码合同；这里是设计阅读视图，不提供类型创建或删除。
      </div>
    </div>
  );
}
/** @aiPurpose Browse fixed Contexts and their six native reading lanes while retaining explicit feedback return navigation. @aiUsage The visual lane is a labeled reconstruction; missing source remains unavailable. */
export function ContextWorkspace({
  items,
  selected,
}: {
  items: Feedback[];
  selected?: string;
}) {
  const [search, setSearch] = useState(""),
    [lane, setLane] = useState("visual");
  const item = items.find((x) => x.context === selected) || items[0];
  const filtered = items.filter((x) =>
    `${x.target} ${x.context}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className="area-page">
      <PageHeading
        eyebrow="WORKSPACE / SAVED CONTEXTS"
        title="现场材料"
        description="阅读采集时的现场，与当前在线页面保持清楚的边界。"
        actions={
          <Button onClick={() => navigate("inspection")}>
            打开在线检查
            <ArrowUpRight />
          </Button>
        }
      />
      <ContextCatalogueLayout
        directory={<ContextDirectory items={items} filtered={filtered} item={item} search={search} setSearch={setSearch}/>}
        reader={<ContextReader item={item} lane={lane} setLane={setLane}/>}
      />
    </div>
  );
}
/** @aiPurpose Preserve the accepted directory/reader geometry. @aiUsage Slots own domain state; this layout adds no selection behavior. */
function ContextCatalogueLayout({directory,reader}:{directory:ReactNode;reader:ReactNode}) {
  return <div className="context-layout" data-ui-layout="contexts-workspace">{directory}{reader}</div>;
}

const contextLanes = [
    ["visual", "图像", Image],
    ["structure", "结构", GitBranch],
    ["state", "状态", Braces],
    ["source", "源码", FileCode2],
    ["snapshot", "快照", Layers],
    ["summary", "摘要", Code2],
  ] as const;

/** @aiPurpose Present the searchable material collection. @aiUsage Uses the prototype's explicit local selection only. */
function ContextDirectory({items,filtered,item,search,setSearch}:{items:Feedback[];filtered:Feedback[];item:Feedback;search:string;setSearch:(value:string)=>void}) {
  return (
    <Panel title="材料目录" meta={`${items.length}`} data-ui-block="context-directory">
      <div className="panel-search">
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="搜索材料或组件"
        />
      </div>
      {filtered.map((x, i) => (
        <button
          className={`material-row ${x.id === item.id ? "active" : ""}`}
          onClick={() => navigate("contexts", x.context)}
          key={x.id}
        >
          <span className={`type-glyph ${i % 2 ? "sage" : ""}`}>
            <Layers />
          </span>
          <span>
            <strong>{x.target}</strong>
            <small>
              {x.context} · {x.kind === "component" ? "组件" : "元素"}现场
            </small>
          </span>
          <span className="material-count">{i === 3 ? "5" : "6"} 侧面</span>
        </button>
      ))}
      {!filtered.length && <EmptyResult clear={() => setSearch("")} />}
    </Panel>
  );
}

/** @aiPurpose Present the selected fixed material and six reading sides. @aiUsage Content remains a declared prototype simulation. */
function ContextReader({item,lane,setLane}:{item:Feedback;lane:string;setLane:(value:string)=>void}) {
  return (
    <Panel
      data-ui-block="context-reader"
      title={item.target}
      meta={item.context}
      action={
        <Button
          variant="quiet"
          onClick={() => navigate("feedback", item.id)}
        >
          <ArrowLeft />
          返回关联反馈
        </Button>
      }
    >
      <div className="context-meta">
        <span className="tag">固定现场</span>
        <span>11月16日 {item.time}</span>
        <span className="mono">{item.page}</span>
      </div>
      <div className="detail-tabs" role="group" aria-label="材料侧面">
        {contextLanes.map(([id, label, Icon]) => (
          <button
            className={lane === id ? "active" : ""}
            aria-pressed={lane === id}
            key={id}
            onClick={() => setLane(id)}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <div className="context-reader">
        {lane === "visual" ? (
          <EvidencePreview />
        ) : lane === "structure" ? (
          <StructureTree target={item.target} />
        ) : lane === "state" ? (
          <CodeReading
            title="采集时的组件状态"
            value={
              '{\n  "search": "",\n  "filters": {\n    "category": "all",\n    "readingStatus": "in-progress"\n  },\n  "isFilterOpen": true,\n  "viewport": { "width": 390, "height": 844 }\n}'
            }
          />
        ) : lane === "source" ? (
          item.id === "FB-0245" ? (
            <div className="empty-result">
              <AlertCircle />
              <strong>源码位置不可用</strong>
              <p>此 DOM 采集没有可信源码映射。其他材料仍可阅读。</p>
            </div>
          ) : (
            <CodeReading
              title={`src/components/${item.target}.tsx:42`}
              value={`export function ${item.target}() {\n  const [search, setSearch] = useState('');\n  const [filters, setFilters] = useState(defaultFilters);\n\n  return (\n    <Toolbar aria-label="筛选书籍">\n      <SearchField value={search} onChange={setSearch} />\n      <FilterMenu value={filters} onChange={setFilters} />\n    </Toolbar>\n  );\n}`}
            />
          )
        ) : (
          <dl className="snapshot-facts">
            <Fact label="资源地址">
              <code>contexts/{item.context}</code>
            </Fact>
            <Fact label="采集目标">{item.target}</Fact>
            <Fact label="类型 / 依据">
              {item.kind} /{" "}
              {item.kind === "component" ? "runtime" : "dom-derived"}
            </Fact>
            <Fact label="页面">{item.page}</Fact>
            <Fact label="窗口">390 × 844</Fact>
            <Fact label="已提供侧面">
              {item.id === "FB-0245"
                ? "summary, snapshot, structure, state, visual"
                : "summary, snapshot, structure, source, state, visual"}
            </Fact>
            <Fact label="数据边界">确定性原型样本，非真实采集</Fact>
          </dl>
        )}
      </div>
      <footer className="context-footer">
        <span>保存的材料只读 · 不授予当前 Runtime 权限</span>
        <button onClick={() => navigate("feedback", item.id)}>
          关联反馈 {item.id}
          <ArrowUpRight />
        </button>
      </footer>
    </Panel>
  );
}

/** @aiPurpose Show an explicitly selected component path with readable parent relationships. @aiUsage Tree is fixture structure, not an inferred resource relationship. */
export function StructureTree({ target }: { target: string }) {
  return (
    <div className="structure-tree">
      <div>
        <Layers />
        ReadingRoom <span>App</span>
      </div>
      <div className="tree-level-one">
        <Code2 />
        LibraryPage<span>page</span>
      </div>
      <div className="tree-level-two">
        <Code2 />
        LibraryHeader
      </div>
      <div className="tree-level-two selected">
        <Code2 />
        {target}
        <span>选中</span>
      </div>
      <div className="tree-level-three">
        <Search />
        SearchField<span>input</span>
      </div>
      <div className="tree-level-three">
        <Code2 />
        FilterMenu<span>button</span>
      </div>
      <div className="tree-level-two">
        <Code2 />
        BookGrid<span>12 children</span>
      </div>
      <div className="tree-level-three">
        <Code2 />
        BookCard<span>× 12</span>
      </div>
    </div>
  );
}
/** @aiPurpose Read bounded technical evidence without presenting an editing affordance. @aiUsage Caller labels source and snapshot meaning. */
export function CodeReading({
  title,
  value,
}: {
  title: string;
  value: string;
}) {
  return (
    <div className="code-reading">
      <header>
        <FileCode2 />
        {title}
        <span>只读样本</span>
      </header>
      <pre>
        <code>{value}</code>
      </pre>
    </div>
  );
}
