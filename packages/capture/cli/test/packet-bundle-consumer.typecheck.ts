/** @aiPurpose Verifies the actual public Packet export/inspection callable types for Product composition. */
import { exportPacketBundle, inspectPacketBundle, PACKET_BUNDLE_LIMITS } from '@icomment/sources/cli';
import type { PacketExportClient, ExportPacketBundleRequest, PacketInspectionReport } from '@icomment/sources/cli';
import type { ProjectClient } from '@dancingai/feedback/clients';
import type { PacketId } from '@dancingai/feedback/history-model';
declare const client: ProjectClient;
declare const packetId: PacketId;
const narrow: PacketExportClient = client;
const request: ExportPacketBundleRequest = { packetId, outputDirectory: '/tmp/new-packet', allowPartial: false, maxBytes: PACKET_BUNDLE_LIMITS.totalBytes };
void exportPacketBundle(request, { client: narrow, signal: new AbortController().signal });
void inspectPacketBundle({ bundleDirectory: '/tmp/old-packet' });
void inspectPacketBundle({ bundleDirectory: '/tmp/old-packet' }).then(({report}) => { const checked: PacketInspectionReport = report; if(checked.integrity === 'verified') void checked.slots; });
// @ts-expect-error Offline inspection does not accept a Client.
void inspectPacketBundle({ bundleDirectory: '/tmp/old-packet' }, { client });
// @ts-expect-error Online export requires the scoped read Client.
void exportPacketBundle(request, {});
// @ts-expect-error Boolean presence is explicit, not a textual fallback.
void exportPacketBundle({ ...request, allowPartial: 'false' }, {client});
