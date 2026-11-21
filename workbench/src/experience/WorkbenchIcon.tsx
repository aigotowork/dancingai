/** @aiPurpose Give host navigation one consistent, decorative stroke icon vocabulary. */
const paths = {
  feedback:['M4 4h16v12H9l-5 4V4Z','M8 8h8M8 12h5'],
  materials:['M3 6h7l2 2h9v12H3V6Z','M3 6V3h7l2 3'],
  inspection:['M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z','m16 16 5 5M7 8h7M7 12h4'],
  queue:['M8 5h13M8 12h13M8 19h13','M3 5h1M3 12h1M3 19h1'],
  brand:['m12 3 9 9-9 9-9-9 9-9Z','m8 12 3 3 5-6'],
};
/** @aiPurpose Render a decorative host icon; text owns the accessible name. @aiUsage Place beside a visible label or inside a labelled link/button. */
export function WorkbenchIcon({name}: {name:keyof typeof paths}) {
  return <svg className="workbench-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name].map((path,index) => <path key={index} d={path}/>)}</svg>;
}
