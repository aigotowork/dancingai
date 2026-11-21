/** Detail flow uses the host's single scrolling region. */
export const htmlDetailsLayout = `
.html-inspection-details{min-width:0;display:grid;gap:12px}
.html-inspection-details h4{font-size:13px;font-weight:600;margin:0}
.html-inspection-details .html-properties{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 12px;margin:6px 0 0}
.html-inspection-details dt{color:var(--hui-muted)}
.html-inspection-details dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.html-inspection-details .html-content-toolbar{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.html-inspection-details .html-content-toolbar h4{margin-right:auto}
.html-inspection-details .html-content-depth{font-size:12px;color:var(--hui-muted);white-space:nowrap}
.html-inspection-details pre{margin:6px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,monospace}
.html-inspection-details .html-detail-status{font-size:12px;color:var(--hui-muted);margin:4px 0 0}
.html-inspection-details [role=alert]{color:var(--hui-danger)}
`;
