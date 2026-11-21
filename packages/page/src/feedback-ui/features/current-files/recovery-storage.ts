/** @aiPurpose Borrow the original recovery owner independently of rendering. */
/** @aiPurpose Preserve drafts and attempts across view unmounts. @aiUsage Storage failures block effects; keys remain exact workspace/address identities. */
export type CurrentFilesRecovery = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** @aiPurpose Access original session storage lazily. @aiUsage Replace through CurrentFilesProvider when the host owns another durable browser session. */
export const browserRecovery: CurrentFilesRecovery = {
  getItem: key => sessionStorage.getItem(key),
  setItem: (key, value) => sessionStorage.setItem(key, value),
  removeItem: key => sessionStorage.removeItem(key),
};
