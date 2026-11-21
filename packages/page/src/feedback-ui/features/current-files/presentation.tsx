/** @aiPurpose Inject presentation and original recovery storage without transferring domain state to the host. */
import {createContext, useContext} from 'react';
import type {ButtonHTMLAttributes, ComponentType, ReactNode} from 'react';
import {Button as DefaultButton} from '../../design-system/index.js';
import {browserRecovery, type CurrentFilesRecovery} from './recovery-storage.js';
export {browserRecovery, type CurrentFilesRecovery} from './recovery-storage.js';
/** @aiPurpose Let the host select an ordinary button without changing action semantics. @aiUsage Forward disabled, type, children and onClick; variant is a presentation choice only. */
export type CurrentFilesButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {variant?: 'outline'};
const Presentation = createContext<{recovery: CurrentFilesRecovery; button?: ComponentType<CurrentFilesButtonProps>}>({recovery: browserRecovery});

/** @aiPurpose Supply scoped presentation and the original draft/attempt owner. @aiUsage Keep recovery stable across scope changes; objects remain separated by exact original workspace/address keys. */
export function CurrentFilesProvider({children, recovery = browserRecovery, button}: {children: ReactNode; recovery?: CurrentFilesRecovery; button?: ComponentType<CurrentFilesButtonProps>}) {
  return <Presentation.Provider value={{recovery, button}}>{children}</Presentation.Provider>;
}
/** @aiPurpose Read the borrowed recovery owner. @aiUsage The provider owns its lifetime; features never clear another object's entries. */
export function useCurrentFilesRecovery() {return useContext(Presentation).recovery;}
/** @aiPurpose Route domain action presentation through the selected public button slot. @aiUsage This component neither dispatches nor changes effects. */
export function Button(props: CurrentFilesButtonProps) {const View = useContext(Presentation).button ?? DefaultButton; return <View {...props}/>;}
