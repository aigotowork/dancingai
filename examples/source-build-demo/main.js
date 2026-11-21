import './style.css';

const {endpoint, projectId, buildId} = __SOURCE_BUILD_DEMO__;
const byId = id => document.getElementById(id);
const increment = byId('increment'), pick = byId('pick'), status = byId('state');
let count = 0;
increment.onclick = () => {byId('count').value = String(++count);};
byId('build').textContent = buildId;
byId('catalogue').href = new URL('ui/#/source-builds?' + new URLSearchParams({space: projectId, build: buildId}), endpoint).href;

// Capture this release's script coordinate before loading the hosted tools.
const position = new Error();
const loader = document.createElement('script');
loader.src = new URL('dancingai.js', endpoint).href;
loader.onerror = () => {status.textContent = '无法加载反馈工具';};
loader.onload = async () => {
  try {
    const tools = window.DancingAI.mount({endpoint, mode: 'html', frames: false, sourceBuild: {projectId, buildId}});
    window.DancingAI.markFeedbackSource(increment, position);
    await tools.ready;
    pick.onclick = () => tools.pick();
    pick.disabled = false;
  } catch {
    status.textContent = '无法连接反馈服务';
  }
};
document.head.append(loader);
