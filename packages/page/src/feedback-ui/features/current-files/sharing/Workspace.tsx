/** @aiPurpose Compose domain review/sharing scenes with host-owned navigation and immutable scope fencing. */
import type {FeedbackSharingWorkspaceProps} from './contracts.js';
import {ReviewEditor} from './ReviewEditor.js';
import {ShareComposer} from './ShareComposer.js';
import {FixedReader} from './FixedReader.js';
import './sharing.css';
/** @aiPurpose Open a mutable review, preview an explicit submission or read fixed originals. @aiUsage Host owns client/root, controlled location and pure address allocation; mount under CurrentFilesProvider and Surface. Unmount on revocation. */
export function FeedbackSharingWorkspace(props:FeedbackSharingWorkspaceProps) {
  const {location,client,root}=props;
  const intent=location.kind==='review'?['review',location.address??location.draftKey??'new']:location.kind==='compose'?['compose',location.draftKey]:['fixed',location.address,location.digest];
  const journalKey=`feedback-sharing/1/${JSON.stringify([root.workspace,client.binding.directory,...intent])}`;
  const mountKey=JSON.stringify([client.binding.instanceId,client.binding.bindingId,journalKey,location.kind==='compose'?location.selection:null]);
  return <div className="feedback-sharing" key={mountKey}>{location.kind==='review'?<ReviewEditor {...props} journalKey={journalKey}/>:location.kind==='compose'?<ShareComposer {...props} journalKey={journalKey}/>:<FixedReader {...props}/>}</div>;
}
