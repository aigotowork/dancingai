/** Failed reads retain their original error and explicit recovery command. */
import {Notice, Button} from '@dancingai/ui';
export function ReadFailure({error,retry,onRestart}:{readonly error:string;readonly retry:()=>void;readonly onRestart?:()=>void}) {
  return <Notice tone="warning" title="读取未完成" role="alert" actions={<Button onClick={onRestart??retry}>{onRestart?'重建列表快照':'重试读取'}</Button>}>{error}</Notice>;
}
