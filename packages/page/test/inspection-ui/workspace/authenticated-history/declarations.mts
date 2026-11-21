/** Built public declaration consumer: no source aliases or private Console state. */
import type {DevtoolsTransport} from '@dancingai/api/inspection/transport';
import {createAuthenticatedHistoryReader, type ReviewHistoryConnection} from '@dancingai/inspection-page/inspection-ui/workspace/authenticated-history';
import {ReviewHistoryWorkspace, type ReviewHistoryWorkspaceProps} from '@dancingai/inspection-page/inspection-ui/workspace/react';
declare const transport: DevtoolsTransport;
const reader=createAuthenticatedHistoryReader({transport});
const snapshot=reader.getState();
const connection: ReviewHistoryConnection=snapshot.connection;
const props: ReviewHistoryWorkspaceProps={connection,history:snapshot.history,commands:reader.commands,narrow:false,active:true};
void ReviewHistoryWorkspace; void props;
reader.dispose();
