import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Surface} from '@dancingai/ui';
import {installStyles} from '@dancingai/ui/styles';
import {LocalReactPanel} from '../../src/local/react-panel.js';
import {studioStyles} from '../../src/context-workspace/studio-styles.js';
import type {PromptResourceInput} from '../../src/feedback-ui/context-composer/contracts.js';

const resources: PromptResourceInput[] = [], details: unknown[] = [];
function TitleLine() {return <h2>Reading room notes</h2>;}
function ReadingCard() {const [count, setCount] = useState(7); return <article><TitleLine/><p>A quiet room for reading and reviewing ideas.</p><button id="counter" onClick={() => setCount(count + 1)}>Read {count}</button></article>;}
function ReadingRoom() {return <main><h1>Reading room</h1><ReadingCard/></main>;}
const app = document.createElement('div'); app.style.maxWidth = '720px'; document.body.append(app); createRoot(app).render(<ReadingRoom/>);
const host = document.createElement('div'); host.style.zIndex = '2147483001'; host.style.position = 'relative'; host.dataset.dancingaiOverlayRoot = 'react-studio-fixture'; document.body.append(host);
const shadow = host.attachShadow({mode: 'open'}); installStyles(shadow);
const style = document.createElement('style'); style.textContent = studioStyles + '.fixture-panel{--fixture-width:380px;--fixture-height:600px;position:fixed;right:20px;top:20px;width:var(--fixture-width);height:var(--fixture-height);background:var(--hui-surface);border:1px solid var(--hui-border);display:flex;flex-direction:column}.fixture-panel>.dv-studio-panel{height:100%}'; shadow.append(style);
const mount = document.createElement('div'); shadow.append(mount);
createRoot(mount).render(<Surface variant="studio" density="compact"><div className="fixture-panel dv-tool-panels"><LocalReactPanel document={document} active open compact={false} add={async value => {details.push(value);}} addImage={async value => {resources.push(value);}}/></div></Surface>);
Object.assign(window, {reactStudio: {resources, details}});
