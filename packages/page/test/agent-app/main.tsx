import {createRoot} from 'react-dom/client';
import {DancingAI} from '@dancingai/inspection-page/react';
import {ExplorationApp} from './components';
import {CanvasProbes} from './canvas';
import './style.css';
createRoot(document.getElementById('app')!).render(<><ExplorationApp/><CanvasProbes/><DancingAI frames={false}/></>);
