# Cloudflare Feedback storage

Use `@dancingai/feedback/storage/cloudflare` with the Worker bindings
`FEEDBACK_DB` (D1) and `FEEDBACK_BYTES` (private R2). Apply the migrations in
`deploy/cloudflare/migrations` before opening the service. Both factories take the
same stable `{serverId, spaceId}`; changing either value selects a different
storage namespace. The stores borrow the bindings and need no close step.

D1 stores ordinary JSON metadata and JSON-encoded body text. A document may
use up to 1,000,000 UTF-8 bytes across those two encoded values. The migration
enforces the same limit. Creates require absence. Updates preserve unrelated
fields using a conditional write to the version read; a confirmed conflict can
read and apply the patch afresh. Deletes require a matching address in the same
scope. An unconfirmed mutation is reported as `effect: 'unknown'`; the adapter
does not replay it.

Inventory filters run before BINARY address ordering and pagination. A page
can return fewer than the requested number of rows to stay within a 4 MiB
storage payload budget; callers follow `nextOffset` until `complete`. Separate
pages can observe intervening edits. Annotation scans retain keys whose bodies
do not fit the read budget, and a document fingerprint describes only the
document read. Neither operation creates an observation session or a stable
generation across requests.

R2 uses a stable hashed object key for each scope and logical address.
Conditional PUT provides atomic exclusive create, including for empty objects.
Reads enforce the smaller of the supplied byte budget and 32 MiB before
buffering the body; Feedback's own limits may be lower. The adapter provides no
public URL or bucket access policy. It cannot make D1 and R2 commits atomic;
the Worker coordinates complete Feedback writes for each authority and retains
the existing original request recovery semantics.

Run `node --test packages/feedback/test/storage/cloudflare.test.mjs` from the
root workspace. It applies the actual migration with Wrangler `--local` and
uses isolated workerd bindings and temporary persistence for D1 and R2.
