import {currentWatchCommand as addCurrentWatchCommand} from '@dancingai/cli/watch';
export function currentWatchCommand(commands) {
  return addCurrentWatchCommand(commands, {loadWatch: () => import('@dancingai/api/sdk/watch')});
}
