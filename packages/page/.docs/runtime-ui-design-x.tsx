import React, { useState } from 'react';
import { 
  Bug, MessageSquare, HelpCircle, Camera, Play, Pause, Square,
  ChevronDown, ChevronRight, Search, Target, Eye, Settings,
  CheckCircle, XCircle, AlertCircle, Loader, X, Maximize2,
  FileText, Image as ImageIcon, Code, Layers, Activity,
  Zap, MousePointer, Box, GitBranch, Clock, ArrowRight,
  Send, Sparkles, Filter, MoreVertical, ExternalLink,
  Copy, RefreshCw, Minimize2, Pin, PinOff, Crosshair
} from 'lucide-react';

const DancingAIRuntimeUI = () => {
  // 核心状态
  const [mode, setMode] = useState('observe'); // observe | inspect | feedback | investigate
  const [isPinned, setIsPinned] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('ready');
  
  // 上下文状态
  const [currentTarget, setCurrentTarget] = useState(null);
  const [selectionHistory, setSelectionHistory] = useState([]);
  const [contextStack, setContextStack] = useState([]);
  
  // 反馈流程状态
  const [feedbackDraft, setFeedbackDraft] = useState(null);
  const [capturePreview, setCapturePreview] = useState(null);
  
  // 调查状态
  const [investigationContext, setInvestigationContext] = useState(null);
  const [timelineView, setTimelineView] = useState(false);

  // 模拟选中组件
  const mockSelectComponent = () => {
    setCurrentTarget({
      id: 'comp_btn_submit_42',
      type: 'component',
      name: 'SubmitButton',
      path: 'src/components/Form/SubmitButton.tsx:42',
      state: { disabled: false, loading: false, text: '提交' },
      capabilities: {
        hasState: true,
        hasOperations: true,
        hasVisual: true,
        canInspect: true
      },
      context: {
        parent: 'FormContainer',
        siblings: 3,
        instances: 1
      }
    });
    setSelectionHistory(prev => [...prev, { id: 'comp_btn_submit_42', timestamp: Date.now() }]);
  };

  // 快速动作面板 - 始终可见的核心控制
  const QuickActionBar = () => (
    <div className="flex items-center justify-between px-3 py-2 bg-gradient-to-r from-blue-600 to-blue-500 text-white">
      <div className="flex items-center gap-2">
        <div className={`w-2 h-2 rounded-full ${
          connectionStatus === 'ready' ? 'bg-green-400' : 
          connectionStatus === 'waiting' ? 'bg-yellow-400 animate-pulse' : 'bg-red-400'
        }`} />
        <span className="text-sm font-medium">DancingAI</span>
      </div>

      <div className="flex items-center gap-1">
        {/* 核心快速动作 */}
        <button
          onClick={mockSelectComponent}
          className={`p-1.5 rounded transition-colors ${
            mode === 'observe' ? 'bg-white/30' : 'hover:bg-white/20'
          }`}
          title="选择元素 (快捷键: S)"
        >
          <Crosshair className="w-4 h-4" />
        </button>
        
        <button
          onClick={() => setMode('feedback')}
          className={`p-1.5 rounded transition-colors ${
            mode === 'feedback' ? 'bg-white/30' : 'hover:bg-white/20'
          }`}
          title="快速反馈 (快捷键: F)"
        >
          <MessageSquare className="w-4 h-4" />
        </button>

        <button
          onClick={() => setMode('investigate')}
          className={`p-1.5 rounded transition-colors ${
            mode === 'investigate' ? 'bg-white/30' : 'hover:bg-white/20'
          }`}
          title="深度调查 (快捷键: I)"
        >
          <Search className="w-4 h-4" />
        </button>

        <div className="w-px h-4 bg-white/30 mx-1" />

        <button
          onClick={() => setIsPinned(!isPinned)}
          className="p-1.5 hover:bg-white/20 rounded"
          title={isPinned ? '取消固定' : '固定面板'}
        >
          {isPinned ? <Pin className="w-4 h-4" /> : <PinOff className="w-4 h-4" />}
        </button>

        <button
          onClick={() => setIsMinimized(!isMinimized)}
          className="p-1.5 hover:bg-white/20 rounded"
        >
          {isMinimized ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );

  // 当前上下文卡片 - 显示用户正在关注什么
  const ContextCard = () => {
    if (!currentTarget) {
      return (
        <div className="p-6 text-center">
          <Crosshair className="w-12 h-12 mx-auto mb-3 text-gray-300" />
          <p className="text-sm text-gray-600 mb-3">点击页面上的任何元素开始</p>
          <button
            onClick={mockSelectComponent}
            className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 text-sm font-medium"
          >
            选择元素
          </button>
        </div>
      );
    }

    return (
      <div className="p-4 bg-gradient-to-br from-blue-50 to-indigo-50 border-b border-blue-100">
        <div className="flex items-start justify-between mb-3">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <Box className="w-4 h-4 text-blue-600" />
              <h3 className="font-semibold text-gray-900">{currentTarget.name}</h3>
            </div>
            <p className="text-xs text-gray-600 font-mono">{currentTarget.path}</p>
          </div>
          <button className="p-1 hover:bg-white/50 rounded">
            <MoreVertical className="w-4 h-4 text-gray-600" />
          </button>
        </div>

        {/* 能力快速视图 */}
        <div className="flex flex-wrap gap-2 mb-3">
          {currentTarget.capabilities.hasState && (
            <span className="px-2 py-1 bg-blue-100 text-blue-700 text-xs rounded-full flex items-center gap-1">
              <Activity className="w-3 h-3" />
              有状态
            </span>
          )}
          {currentTarget.capabilities.hasOperations && (
            <span className="px-2 py-1 bg-green-100 text-green-700 text-xs rounded-full flex items-center gap-1">
              <Zap className="w-3 h-3" />
              可操作
            </span>
          )}
          {currentTarget.capabilities.hasVisual && (
            <span className="px-2 py-1 bg-purple-100 text-purple-700 text-xs rounded-full flex items-center gap-1">
              <Eye className="w-3 h-3" />
              视觉信息
            </span>
          )}
        </div>

        {/* 快速动作 */}
        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={() => setMode('inspect')}
            className="px-3 py-2 bg-white hover:bg-gray-50 rounded-lg text-xs font-medium text-gray-700 flex items-center justify-center gap-1 shadow-sm"
          >
            <Eye className="w-3 h-3" />
            检查
          </button>
          <button
            onClick={() => setMode('feedback')}
            className="px-3 py-2 bg-white hover:bg-gray-50 rounded-lg text-xs font-medium text-gray-700 flex items-center justify-center gap-1 shadow-sm"
          >
            <MessageSquare className="w-3 h-3" />
            反馈
          </button>
          <button
            onClick={() => setMode('investigate')}
            className="px-3 py-2 bg-white hover:bg-gray-50 rounded-lg text-xs font-medium text-gray-700 flex items-center justify-center gap-1 shadow-sm"
          >
            <Search className="w-3 h-3" />
            调查
          </button>
        </div>
      </div>
    );
  };

  // 观察模式 - 默认状态，显示最近的活动和快速入口
  const ObserveMode = () => (
    <div className="p-4 space-y-4">
      <div>
        <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">最近选择</h4>
        {selectionHistory.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-4">暂无历史记录</p>
        ) : (
          <div className="space-y-2">
            {selectionHistory.slice(-3).reverse().map((item, idx) => (
              <div key={idx} className="p-2 bg-gray-50 rounded-lg flex items-center justify-between hover:bg-gray-100 cursor-pointer">
                <span className="text-sm text-gray-700">组件 #{item.id.slice(-6)}</span>
                <span className="text-xs text-gray-500">{new Date(item.timestamp).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">快速操作</h4>
        <div className="grid grid-cols-2 gap-2">
          <button className="p-3 bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg hover:from-blue-100 hover:to-blue-200 transition-all">
            <Search className="w-5 h-5 text-blue-600 mb-1" />
            <p className="text-xs font-medium text-blue-900">搜索组件</p>
          </button>
          <button className="p-3 bg-gradient-to-br from-green-50 to-green-100 rounded-lg hover:from-green-100 hover:to-green-200 transition-all">
            <Activity className="w-5 h-5 text-green-600 mb-1" />
            <p className="text-xs font-medium text-green-900">页面审计</p>
          </button>
          <button className="p-3 bg-gradient-to-br from-purple-50 to-purple-100 rounded-lg hover:from-purple-100 hover:to-purple-200 transition-all">
            <Clock className="w-5 h-5 text-purple-600 mb-1" />
            <p className="text-xs font-medium text-purple-900">查看历史</p>
          </button>
          <button className="p-3 bg-gradient-to-br from-orange-50 to-orange-100 rounded-lg hover:from-orange-100 hover:to-orange-200 transition-all">
            <Play className="w-5 h-5 text-orange-600 mb-1" />
            <p className="text-xs font-medium text-orange-900">开始录制</p>
          </button>
        </div>
      </div>
    </div>
  );

  // 检查模式 - 深入查看组件详情
  const InspectMode = () => {
    const [activeInspectTab, setActiveInspectTab] = useState('state');

    return (
      <div className="flex flex-col h-full">
        {/* 检查标签 */}
        <div className="flex border-b border-gray-200 bg-white px-2">
          {[
            { id: 'state', label: '状态', icon: Activity },
            { id: 'visual', label: '视觉', icon: Eye },
            { id: 'operations', label: '操作', icon: Zap },
            { id: 'tree', label: '结构', icon: GitBranch }
          ].map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveInspectTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2.5 border-b-2 transition-colors text-sm ${
                  activeInspectTab === tab.id
                    ? 'border-blue-500 text-blue-600 font-medium'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 检查内容 */}
        <div className="flex-1 overflow-y-auto p-4">
          {activeInspectTab === 'state' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-semibold text-gray-900">组件状态</h4>
                <button className="text-xs text-blue-600 hover:text-blue-700 flex items-center gap-1">
                  <RefreshCw className="w-3 h-3" />
                  刷新
                </button>
              </div>

              {currentTarget?.state && Object.entries(currentTarget.state).map(([key, value]) => (
                <div key={key} className="p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-mono text-gray-600">{key}</span>
                    <button className="p-1 hover:bg-gray-200 rounded">
                      <Copy className="w-3 h-3 text-gray-500" />
                    </button>
                  </div>
                  <div className="text-sm font-medium text-gray-900">
                    {typeof value === 'boolean' ? (
                      <span className={value ? 'text-green-600' : 'text-red-600'}>
                        {value.toString()}
                      </span>
                    ) : (
                      <span className="text-blue-600">"{value}"</span>
                    )}
                  </div>
                </div>
              ))}

              <div className="p-3 bg-blue-50 border border-blue-100 rounded-lg">
                <p className="text-xs text-blue-700">
                  💡 状态采集时间：{new Date().toLocaleTimeString()}
                </p>
              </div>
            </div>
          )}

          {activeInspectTab === 'visual' && (
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-gray-900 mb-3">视觉信息</h4>
              
              <div className="p-3 bg-gray-50 rounded-lg space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">位置</span>
                  <span className="font-mono text-gray-900">x: 120, y: 340</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">尺寸</span>
                  <span className="font-mono text-gray-900">120 × 40 px</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">可见性</span>
                  <span className="text-green-600 font-medium">可见</span>
                </div>
              </div>

              <button className="w-full px-4 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-medium">
                捕获视觉快照
              </button>

              <button className="w-full px-4 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-medium">
                检测视觉异常
              </button>
            </div>
          )}

          {activeInspectTab === 'operations' && (
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-gray-900 mb-3">可用操作</h4>
              
              <div className="space-y-2">
                {[
                  { name: 'click', safety: 'local-state', desc: '触发点击事件' },
                  { name: 'focus', safety: 'read', desc: '聚焦到此元素' },
                  { name: 'submit', safety: 'mutation', desc: '提交表单数据' }
                ].map(op => (
                  <div key={op.name} className="p-3 bg-white border border-gray-200 rounded-lg hover:border-gray-300">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-gray-900">{op.name}</span>
                      <span className={`px-2 py-0.5 text-xs rounded-full ${
                        op.safety === 'read' ? 'bg-green-100 text-green-700' :
                        op.safety === 'local-state' ? 'bg-blue-100 text-blue-700' :
                        'bg-orange-100 text-orange-700'
                      }`}>
                        {op.safety === 'read' ? '只读' : 
                         op.safety === 'local-state' ? '本地' : '需确认'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 mb-2">{op.desc}</p>
                    <button className="w-full px-3 py-1.5 bg-blue-500 text-white rounded hover:bg-blue-600 text-xs font-medium">
                      执行
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeInspectTab === 'tree' && (
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-gray-900 mb-3">组件树</h4>
              
              <div className="space-y-1 text-sm font-mono">
                <div className="text-gray-500 pl-0">FormContainer</div>
                <div className="text-gray-500 pl-4">├─ FormHeader</div>
                <div className="text-blue-600 font-semibold pl-4">├─ SubmitButton ← 当前</div>
                <div className="text-gray-500 pl-4">├─ CancelButton</div>
                <div className="text-gray-500 pl-4">└─ FormFooter</div>
              </div>

              <div className="p-3 bg-gray-50 rounded-lg text-xs text-gray-600">
                <p>父组件：FormContainer</p>
                <p>兄弟组件：3 个</p>
                <p>子组件：0 个</p>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // 反馈模式 - 智能反馈流程
  const FeedbackMode = () => {
    const [feedbackType, setFeedbackType] = useState('bug');
    const [feedbackText, setFeedbackText] = useState('');
    const [targetScope, setTargetScope] = useState('component');
    const [evidenceOptions, setEvidenceOptions] = useState({
      state: true,
      visual: true,
      screenshot: true,
      timeline: false
    });

    return (
      <div className="flex flex-col h-full">
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 反馈类型选择 */}
          <div>
            <h4 className="text-sm font-semibold text-gray-900 mb-3">这是什么类型的反馈？</h4>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'bug', label: '问题', icon: Bug, color: 'red' },
                { id: 'suggestion', label: '建议', icon: Sparkles, color: 'blue' },
                { id: 'question', label: '疑问', icon: HelpCircle, color: 'yellow' }
              ].map(type => {
                const Icon = type.icon;
                const isActive = feedbackType === type.id;
                return (
                  <button
                    key={type.id}
                    onClick={() => setFeedbackType(type.id)}
                    className={`p-3 rounded-lg border-2 transition-all ${
                      isActive
                        ? `border-${type.color}-500 bg-${type.color}-50`
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <Icon className={`w-5 h-5 mx-auto mb-1 ${
                      isActive ? `text-${type.color}-600` : 'text-gray-600'
                    }`} />
                    <p className={`text-xs font-medium ${
                      isActive ? `text-${type.color}-900` : 'text-gray-700'
                    }`}>
                      {type.label}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 目标范围 */}
          <div>
            <h4 className="text-sm font-semibold text-gray-900 mb-3">反馈针对</h4>
            <div className="flex gap-2">
              {[
                { id: 'component', label: '当前组件' },
                { id: 'region', label: '选择区域' },
                { id: 'page', label: '整个页面' }
              ].map(scope => (
                <button
                  key={scope.id}
                  onClick={() => setTargetScope(scope.id)}
                  className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    targetScope === scope.id
                      ? 'bg-blue-500 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {scope.label}
                </button>
              ))}
            </div>
          </div>

          {/* 反馈内容 */}
          <div>
            <h4 className="text-sm font-semibold text-gray-900 mb-2">描述你的发现</h4>
            <textarea
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="详细描述你观察到的现象、期望的行为，或者你的建议..."
              className="w-full h-32 px-3 py-2 border border-gray-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            />
            <div className="flex justify-between items-center mt-1">
              <p className="text-xs text-gray-500">{feedbackText.length} / 4096</p>
              <button className="text-xs text-blue-600 hover:text-blue-700 flex items-center gap-1">
                <ImageIcon className="w-3 h-3" />
                添加参考图
              </button>
            </div>
          </div>

          {/* 证据采集预览 */}
          <div>
            <h4 className="text-sm font-semibold text-gray-900 mb-2">将自动采集的证据</h4>
            <div className="space-y-2">
              {[
                { key: 'state', label: '组件状态', status: 'ready', icon: Activity },
                { key: 'visual', label: '视觉信息', status: 'ready', icon: Eye },
                { key: 'screenshot', label: '页面截图', status: 'optional', icon: Camera },
                { key: 'timeline', label: '操作时间线', status: 'unavailable', icon: Clock }
              ].map(evidence => {
                const Icon = evidence.icon;
                return (
                  <div key={evidence.key} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 text-gray-600" />
                      <span className="text-sm text-gray-700">{evidence.label}</span>
                    </div>
                    {evidence.status === 'ready' && (
                      <CheckCircle className="w-4 h-4 text-green-500" />
                    )}
                    {evidence.status === 'optional' && (
                      <AlertCircle className="w-4 h-4 text-yellow-500" />
                    )}
                    {evidence.status === 'unavailable' && (
                      <XCircle className="w-4 h-4 text-gray-400" />
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-gray-500 mt-2">
              ⚠️ 截图需要浏览器扩展支持 · 时间线功能暂不可用
            </p>
          </div>
        </div>

        {/* 提交按钮 */}
        <div className="p-4 bg-gray-50 border-t border-gray-200">
          <button
            disabled={!feedbackText.trim()}
            className="w-full px-4 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed font-medium flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" />
            提交反馈
          </button>
        </div>
      </div>
    );
  };

  // 调查模式 - 深度问题调查
  const InvestigateMode = () => {
    const [investigateTab, setInvestigateTab] = useState('issues');

    return (
      <div className="flex flex-col h-full">
        <div className="flex border-b border-gray-200 bg-white px-2">
          {[
            { id: 'issues', label: 'Issues', icon: Bug },
            { id: 'audit', label: '审计', icon: Activity },
            { id: 'timeline', label: '时间线', icon: Clock },
            { id: 'recording', label: '录制', icon: Play }
          ].map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setInvestigateTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2.5 border-b-2 transition-colors text-sm ${
                  investigateTab === tab.id
                    ? 'border-blue-500 text-blue-600 font-medium'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {investigateTab === 'issues' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-semibold text-gray-900">已保存的 Issues</h4>
                <button className="text-xs text-blue-600 hover:text-blue-700 flex items-center gap-1">
                  <ExternalLink className="w-3 h-3" />
                  在工作台打开
                </button>
              </div>

              {[
                { id: '1', type: 'bug', title: '提交按钮在禁用状态下仍可点击', component: 'SubmitButton', time: '5分钟前', status: 'open' },
                { id: '2', type: 'suggestion', title: '表单布局在小屏幕下间距不一致', component: 'FormLayout', time: '1小时前', status: 'open' },
                { id: '3', type: 'question', title: '这个组件的加载状态是如何触发的？', component: 'DataTable', time: '昨天', status: 'resolved' }
              ].map(issue => (
                <div key={issue.id} className="p-3 bg-white border border-gray-200 rounded-lg hover:border-blue-300 hover:shadow-sm cursor-pointer transition-all">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5">
                      {issue.type === 'bug' ? (
                        <Bug className="w-4 h-4 text-red-500" />
                      ) : issue.type === 'suggestion' ? (
                        <Sparkles className="w-4 h-4 text-blue-500" />
                      ) : (
                        <HelpCircle className="w-4 h-4 text-yellow-500" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h5 className="text-sm font-medium text-gray-900 mb-1">{issue.title}</h5>
                      <div className="flex items-center gap-2 text-xs text-gray-600">
                        <span className="font-mono">{issue.component}</span>
                        <span>·</span>
                        <span>{issue.time}</span>
                      </div>
                      <div className="mt-2">
                        <span className={`px-2 py-0.5 text-xs rounded-full ${
                          issue.status === 'open' 
                            ? 'bg-yellow-100 text-yellow-700' 
                            : 'bg-green-100 text-green-700'
                        }`}>
                          {issue.status === 'open' ? '未解决' : '已解决'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {investigateTab === 'audit' && (
            <div className="space-y-4">
              <div>
                <h4 className="text-sm font-semibold text-gray-900 mb-3">运行质量检查</h4>
                <div className="space-y-2">
                  <button className="w-full p-3 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-lg hover:from-blue-100 hover:to-indigo-100 transition-all text-left">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Activity className="w-5 h-5 text-blue-600" />
                        <div>
                          <p className="text-sm font-medium text-gray-900">检查当前组件</p>
                          <p className="text-xs text-gray-600">运行可访问性、性能和最佳实践检查</p>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-blue-600" />
                    </div>
                  </button>

                  <button className="w-full p-3 bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-lg hover:from-green-100 hover:to-emerald-100 transition-all text-left">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Activity className="w-5 h-5 text-green-600" />
                        <div>
                          <p className="text-sm font-medium text-gray-900">检查整个页面</p>
                          <p className="text-xs text-gray-600">全面扫描页面质量问题</p>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-green-600" />
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-gray-900 mb-3">最近的检查结果</h4>
                <div className="p-4 bg-gray-50 rounded-lg text-center text-sm text-gray-500">
                  暂无检查记录
                </div>
              </div>
            </div>
          )}

          {investigateTab === 'timeline' && (
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-gray-900 mb-3">操作时间线</h4>
              
              <div className="space-y-2">
                {[
                  { time: '14:32:15', event: '组件选择', detail: 'SubmitButton', type: 'select' },
                  { time: '14:32:18', event: '状态读取', detail: 'disabled: false', type: 'read' },
                  { time: '14:32:25', event: '创建反馈', detail: 'Issue #42', type: 'create' },
                  { time: '14:31:50', event: '组件选择', detail: 'FormContainer', type: 'select' }
                ].map((item, idx) => (
                  <div key={idx} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className={`w-2 h-2 rounded-full ${
                        item.type === 'create' ? 'bg-green-500' :
                        item.type === 'read' ? 'bg-blue-500' : 'bg-gray-400'
                      }`} />
                      {idx < 3 && <div className="w-px h-8 bg-gray-200" />}
                    </div>
                    <div className="flex-1 pb-4">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-medium text-gray-900">{item.event}</span>
                        <span className="text-xs text-gray-500">{item.time}</span>
                      </div>
                      <p className="text-xs text-gray-600">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {investigateTab === 'recording' && (
            <div className="space-y-4">
              <div>
                <h4 className="text-sm font-semibold text-gray-900 mb-3">录制操作过程</h4>
                <p className="text-xs text-gray-600 mb-4">
                  记录你的操作步骤，帮助开发者理解问题如何复现
                </p>

                <button className="w-full px-4 py-3 bg-red-500 text-white rounded-lg hover:bg-red-600 font-medium flex items-center justify-center gap-2">
                  <Play className="w-5 h-5" />
                  开始录制
                </button>
              </div>

              <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <p className="text-xs text-blue-700">
                  💡 录制功能需要 Journey 服务支持。录制将包含你的操作、页面变化和关键时刻标记。
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // 主渲染
  return (
    <div 
      className={`fixed ${isPinned ? 'top-4 right-4' : 'bottom-4 right-4'} ${
        isMinimized ? 'w-64' : 'w-96'
      } bg-white rounded-xl shadow-2xl border border-gray-200 overflow-hidden transition-all duration-300 ${
        !isPinned && 'max-h-[600px]'
      } flex flex-col`}
    >
      <QuickActionBar />
      
      {!isMinimized && (
        <>
          <ContextCard />
          
          <div className="flex-1 overflow-hidden">
            {mode === 'observe' && <ObserveMode />}
            {mode === 'inspect' && <InspectMode />}
            {mode === 'feedback' && <FeedbackMode />}
            {mode === 'investigate' && <InvestigateMode />}
          </div>
        </>
      )}
    </div>
  );
};

export default DancingAIRuntimeUI;