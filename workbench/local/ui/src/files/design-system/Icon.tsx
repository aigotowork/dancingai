/** @aiPurpose Supply one compact stroke-icon vocabulary for workbench navigation and actions. */
import type { SVGProps } from 'react';

const paths = {
  workspace: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  runs: <><circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4Z"/></>,
  comments: <><path d="M20 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2v-10A8.5 8.5 0 1 1 20 11.5Z"/><path d="M7 9h8M7 13h5"/></>,
  back: <path d="m14 6-6 6 6 6M8 12h13"/>,
  folder: <path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3Z"/>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.5"/></>,
  chevron: <path d="m9 5 7 7-7 7"/>,
} as const;

/** @aiPurpose Render a decorative icon whose adjacent control owns its accessible name. @aiUsage Choose a semantic name and supply labels on the containing action. */
export function Icon({name, ...props}: SVGProps<SVGSVGElement> & {name: keyof typeof paths}) {
  return <svg {...props} className={`gw-icon ${props.className ?? ''}`} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
