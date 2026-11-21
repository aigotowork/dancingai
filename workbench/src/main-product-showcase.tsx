/** Isolated reference entry; production does not import this native Mock composition. */
import {createRoot} from 'react-dom/client';
import '@dancingai/ui/styles.css';
import {PrototypePresentationShowcase} from './product/presentation/showcase';
createRoot(document.getElementById('root')!).render(<PrototypePresentationShowcase/>);
