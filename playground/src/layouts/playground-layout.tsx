/** @aiPurpose Keep the selected development scene, viewport controls and live subject in one workspace. */
import type {ReactNode} from 'react';

/** @aiPurpose Arrange development navigation and the working subject. @aiUsage Supply named regions; each region retains its own state and actions. */
export function PlaygroundLayout({navigation, toolbar, subject, sample}: {navigation: ReactNode; toolbar: ReactNode; subject: ReactNode; sample: ReactNode}) {
  return <div className="playground-layout"><aside className="playground-navigation">{navigation}</aside><main className="playground-main"><header className="playground-toolbar">{toolbar}</header><div className="playground-workspace"><section className="playground-stage" aria-label="Runtime 开发场景">{subject}</section><aside className="playground-sample" aria-label="选取样例">{sample}</aside></div></main></div>;
}
