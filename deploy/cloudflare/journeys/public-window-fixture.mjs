import {once} from 'node:events';
import {createServer} from 'node:http';

const documents = new Map([
  ['/', {name: 'Parent', detail: 'Parent reservation is ready'}],
  ['/frame', {name: 'Child', detail: 'Child reservation is ready'}],
  ['/replacement', {name: 'Replacement', detail: 'Replacement reservation is ready'}],
]);

export async function servePublicWindowFixture(scriptURL) {
  const server = createServer((request, response) => {
    const subject = documents.get(request.url);
    if (!subject) {response.writeHead(404).end(); return;}
    response.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
    response.end(`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>${subject.name} reservation</title>
<style>
  body { margin: 24px; font: 16px/24px Arial, sans-serif; }
  details { box-sizing: border-box; width: 320px; padding: 16px; background: #1c486f; color: white; }
  p { margin: 0; }
  iframe { display: block; width: 560px; height: 190px; margin-top: 24px; }
</style>
<main>
  <details id="window-subject" data-document="${subject.name}">
    <summary>${subject.name} reservation</summary>
    <p>${subject.detail}</p>
  </details>
  ${request.url === '/' ? '<iframe id="window-child" title="Child reservation" src="/frame"></iframe>' : ''}
</main>
<script src="${scriptURL}"></script>
</html>`);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
