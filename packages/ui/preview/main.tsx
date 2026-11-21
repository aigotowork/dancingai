import { createRoot } from 'react-dom/client';
import { FoundationScene, StateMatrix } from './Scenes.js';
import { installStyles, uiStyles } from '../src/styles/install.js';
import './preview.css';

const lease = installStyles(document);
const mount = document.querySelector('#preview')!;
const scene = new URL(location.href).searchParams.get('scene') ?? 'workbench';
let root;
let shadowLease: ReturnType<typeof installStyles> | undefined;
let closedRoot: ShadowRoot | undefined;
if (scene === 'shadow') {
  const shadowHost = document.createElement('div');
  shadowHost.id = 'closed-shadow-host';
  mount.append(shadowHost);
  closedRoot = shadowHost.attachShadow({ mode: 'closed' });
  shadowLease = installStyles(closedRoot);
  const previewStyles = document.createElement('link');
  previewStyles.rel = 'stylesheet';
  previewStyles.href = '/main.css';
  closedRoot.append(previewStyles);
  const target = document.createElement('div');
  closedRoot.append(target);
  root = createRoot(target);
  root.render(<FoundationScene layout="runtime" />);
} else {
  root = createRoot(mount);
  root.render(scene === 'matrix' ? <StateMatrix /> : <FoundationScene layout={scene === 'extension' ? 'extension' : 'workbench'} />);
}

// Test-only bridge; production entry has no global or ShadowRoot discovery.
Object.assign(window, { foundationTest: {
  closedRoot,
  css: uiStyles,
  installStyles,
  cleanup() { root.unmount(); shadowLease?.release(); lease.release(); },
} });
