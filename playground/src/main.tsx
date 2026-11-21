/** @aiPurpose Mount the self-development application after Vite installs the single observer Runtime. */
import {createRoot} from 'react-dom/client';
import {installStyles} from '@dancingai/ui/styles';
import {Playground} from './app';
import './styles.css';

const styles = installStyles(document), root = createRoot(document.getElementById('root')!);
root.render(<Playground/>);
if (import.meta.hot) import.meta.hot.dispose(() => {root.unmount(); styles.release();});
