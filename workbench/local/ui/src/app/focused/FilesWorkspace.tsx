/** Load the original governance file reader only for explicit #workbench/v1 locations. */
import {App} from '../../files/App';
import type {HostConfiguration} from '../../files/composition/configuration';

export function FilesWorkspace({configuration}: {configuration: HostConfiguration}) {
  return <App configuration={configuration}/>;
}
