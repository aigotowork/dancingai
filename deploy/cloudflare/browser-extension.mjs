/** Package only the files installed by the Chromium launcher. */
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const run = promisify(execFile);
export async function stageBrowserExtension(archive) {
  const staging = await mkdtemp(join(tmpdir(), 'dancingai-extension-'));
  const directory = join(staging, 'dancingai-browser-extension');
  try {
    await run(process.execPath, [fileURLToPath(new URL('../../hosts/browser/scripts/build.mjs', import.meta.url)), directory]);
    await writeFile(join(directory, '安装说明.txt'), `DancingAI · Chrome / Edge

1. 解压下载的 ZIP，保留 dancingai-browser-extension 文件夹。
2. 打开 chrome://extensions/（Edge 用 edge://extensions/），启用开发者模式。
3. 点击「加载已解压的扩展程序」，选择包含 manifest.json 的文件夹。
4. 在要检查的网页上点击 DancingAI 扩展图标。跨站参考也是点击一次扩展图标，来源页和项目页各点一次。需要连接项目时，可在扩展选项中填写项目地址，在网页反馈面板输入项目 submit 凭据。
`);
    await mkdir(dirname(archive), {recursive: true});
    const files = ['manifest.json', 'background.js', 'page.js', 'options/index.html', 'options/index.js',
      'options/style.css', 'options/tokens.css', 'reference/index.html', 'reference/index.js',
      'reference/style.css', 'reference/relay.js', '安装说明.txt'];
    await run('zip', ['-X', '-q', archive, ...files.map(file => 'dancingai-browser-extension/' + file)], {cwd: staging});
  } finally {await rm(staging, {recursive: true, force: true});}
}
