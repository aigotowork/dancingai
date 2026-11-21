/** Same-origin ancestors can perform a user-requested download/clipboard action for an embedded workspace.
 * Never crosses an inaccessible origin or moves its Notes/storage owner. */
export function browserActionDocument(document: Document): Document {
  let current = document;
  for (let depth = 0; depth < 32; depth++) {
    const view = current.defaultView;
    if (!view || view.parent === view) break;
    try {const parent = view.parent.document; if (!parent.documentElement) break; current = parent;} catch {break;}
  }
  return current;
}
