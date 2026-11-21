---
schema: task
status: completed
agent: volu
description: Recover original deleted LAN demo data and private operating material without interrupting live processes.
links: [./lan-example.md, ./lan-no-token-styles.md, ./workspace-cleanup-coordination.task.md]
---

Recovery responsibility assigned by luna; no delegation. Scope is original `.local` data and the existing Node PID1161061/Caddy PID696797 only. No source, install, build, restart, port or service-configuration mutations. Current demo repair belongs to dodo through lome; source/install recovery belongs to beni through luna.

Emergency acquisition completed before lifecycle changes: copied every deleted regular file reachable from these processes and inspected descendants (none found at acquisition). Also scanned all accessible `/proc/*/fd` for project `.local` files; only these two processes held recoverable files. Originals remain open and untouched. Protected recovery root: `.recovery-private/2026-11-15-local` (directories0700, acquired files0600); do not publish its contents, environment or private transcripts.

Acquisition manifest includes original PID/fd/path, byte size and SHA256. Raw files: `inspection.sqlite`176128 bytes, WAL3856352, SHM32768, `feedback.sqlite`53248, `dev.log`704314, `proxy.log`10653. Raw acquisition is immutable evidence; SQLite recovery ran against working copies, then SQLite backup produced `inspection-verified.sqlite` and `feedback-verified.sqlite`. Both PRAGMA integrity_check=ok. Feedback has eight documents and two attachment blobs; inspection project/review/credentials retained. Identity-level verification completed; see final findings below.

Original mkcert CA survives outside project at `/home/long/.local/share/mkcert/` (public CA and private key). Original LAN Caddy autosave survives at `/home/long/.config/caddy/autosave.json` and has been preserved privately. Demo admin is disabled: port2019 belongs unrelated system Caddy; its config was initially captured read-only and explicitly is NOT LAN-demo recovery evidence. Original startup script extracted from historical sumo tool write, syntax valid, not executed or installed. Original receipt recovered by read-only process-memory extraction with local sudo; no signals, debugger, process stop or lifecycle changes. The leaf TLS private key was not recovered.

Recovery boundary complete; actual demo restore/start belongs to dodo through lome. luna accepted the original-data/receipt handoff (#2940).


Final findings and handoff (volu, 2026-11-15)

Protected artifact paths, relative to project root:

- `.recovery-private/2026-11-15-local/raw/.local/lan-example/`: untouched emergency file copies, including DB/WAL/SHM and both surviving open logs. Initial manifest retains PID/fd/source path/size/SHA256.
- `.recovery-private/2026-11-15-local/inspection-verified.sqlite` and `feedback-verified.sqlite`: standalone SQLite backup outputs, both integrity_check=ok. Final comparison confirmed all four live DB/WAL/SHM file byte hashes unchanged since emergency acquisition. This supports one stable recovery point rather than relying on integrity_check alone.
- `.recovery-private/2026-11-15-local/reconstructed-original/data/private.json`: semantically restored ORIGINAL receipt. Original runtime/editor bearer values recovered from process memory and independently SHA256-matched to the original credential rows. Original operator secret recovered and accepted by existing service's read-only `server.get_project`, with exact original Host/Origin. Project, review, origins and credential identities are original. JSON formatting is reconstructed; no claim of byte-identical deleted file recovery. No rotation or reseeding occurred. All HTTP probes were project queries; no writes/tickets/mutations requested.
- `.recovery-private/2026-11-15-local/reconstructed-original/data/reading-room.private.json`: reconstructed original consumer configuration using that receipt and original origins. `start.py` extracted from historical sumo's exact write payload and syntax checked without execution. `Caddyfile` reconstructed from that script; `processes.json` records original surviving PIDs. None installed into `.local` or executed.
- `.recovery-private/2026-11-15-local/caddy-lan-autosave.json`: original LAN Caddy autosave copied from `/home/long/.config/caddy/autosave.json`; its three LAN listeners and original TLS paths match demo. Demo admin disabled. `caddy-live-config.json` is explicitly unrelated system-Caddy read-only acquisition, NOT proof of demo config.
- `.recovery-private/2026-11-15-local/reconstructed-original/{rootCA.pem,rootCA-key.pem}`: protected copies of surviving original mkcert CA. Original source remains `/home/long/.local/share/mkcert/`. `tls-cert.pem` captured from live TLS handshake, SHA256 `71bdde6ec1ed3db8edc8ca36ce31ee63d4dd9ae71bdfc52043fa14ae0a85ebd6`; `openssl verify` against original CA succeeds. Caddy still holds usable TLS key in memory; original leaf key file was not recovered. Reissuing a leaf under same surviving CA is technically possible and does not require a new root, but was not performed.
- `.recovery-private/2026-11-15-local/recovery-verification.json`, `identity-verification-private.json`, `final-artifact-manifest.json`: verification, private original data relationships, and SHA256 inventory. All recovery directories0700/files0600. Root is already git-ignored. Process environments and historical tool payloads retained privately; do not publish.

Recovered original feedback facts:

| Original request | Original record | Result |
| --- | --- | --- |
| `ebd8cd6e-c39a-4e48-8122-a1e1143f62db` | `annotations/annotation-f0556be7-9ec1-477a-b450-b664ef8cb675` | saved; exactly one matching record |
| `25c355f7-0e16-441b-8c8a-d3bc068b349c` | `annotations/annotation-d2a83be0-1010-4ec6-9f4d-88f9727ddb9a` | saved; exactly one matching record |
| `e54d462d-7bbb-4704-856b-6f8d510b8ebb` | `annotations/annotation-3770d33c-7430-46fc-b226-f87c916ff813` | saved; exactly one matching record |

All journals retain actor `service:development`; records retain that original author and open status. Eight total feedback documents comprise three records, three journals and two resource metadata documents. Two original blobs (`annotations/blobs/cdd3b45355ef`, `annotations/blobs/1349c8f321aa`) are each3001 bytes; both SHA256 digests and lengths match original resource metadata. They are embedded in feedback SQLite, so no separate filesystem attachment directory is required for this configured storage. Preserved original text and bytes were not rewritten or posted to messages. Inspection snapshot retains one project, one review, 66 bindings, two original credentials, 135 tickets, four mutations and four activities.

Limits/material losses: no deleted leaf TLS private key recovered; original historical screenshots, browser/HTTP/database evidence files and build/test logs without surviving open handles were not recovered as original files. Historical task narratives and tool transcripts survive, but are not replacements for lost original image evidence. No claim of exhaustive recovery of other deleted `.local` directories or byte-identical private receipt. Existing evidence files cannot be regenerated and called originals. Current UI availability, HTTP migration and end-to-end restore verification belong to dodo; this assignment did not claim them. Source, install and build untouched. Neither PID1161061 nor696797 was stopped, restarted, signaled or reconfigured. No new demo instance or empty database created. Scope ended after verified durable original-data handoff; dodo/lome received exact snapshot/private receipt paths and luna accepted contribution.

Receiver confirmation: dodo #2992 copied verified inspection/feedback snapshots and original private receipt byte-for-byte into `.local/lan-http/data` with0600 and a hash manifest. Original protected recovery artifacts were not overwritten. Any HTTP-origin additions apply only to that receiver-owned copy; original Node remains running. Actual restore acceptance remains dodo/lome.
