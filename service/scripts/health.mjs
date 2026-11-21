import { get } from 'node:http';

/** Probe the local listener while preserving the hosted API's exact public Host fence. */
export async function checkHealth(publicOrigin, port = 8822, basePath = '/') {
  await new Promise((resolve, reject) => {
    const request = get({ hostname: '127.0.0.1', port, path: basePath.replace(/\/?$/, '/') + 'health',
      headers: { host: new URL(publicOrigin).host }, signal: AbortSignal.timeout(2000),
    }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('error', reject);
      response.on('data', chunk => {
        body += chunk;
        if (body.length > 4096) {
          reject(new Error('Health response too large'));
          response.destroy();
        }
      });
      response.on('end', () => {
        try {
          if (response.statusCode !== 200 || JSON.parse(body).ok !== true) throw new Error('Not healthy');
          resolve();
        } catch (error) { reject(error); }
      });
    });
    request.on('error', reject);
  });
}
