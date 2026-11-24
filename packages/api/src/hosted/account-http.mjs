/** Adapt only account bodies to Fetch; auth lookups must never consume a project body. */
export function accountRequest(request, origin, readBody = false) {
  const headers = new Headers();
  for (let index = 0; index < request.rawHeaders.length; index += 2) {
    if (request.rawHeaders[index].toLowerCase() !== 'cookie') headers.append(request.rawHeaders[index], request.rawHeaders[index + 1]);
  }
  if (request.headers.cookie !== undefined) headers.set('cookie', request.headers.cookie);
  const method = request.method;
  // Fetch forbids some HTTP methods even for header-only authorization lookups.
  const acceptedMethod = ['CONNECT', 'TRACE', 'TRACK'].includes(method) ? 'OTHER' : method;
  const body = readBody && !['GET', 'HEAD'].includes(method)
    ? ReadableStream.from(request.iterator({destroyOnReturn: false})) : undefined;
  return new Request(origin + request.url, {method: acceptedMethod, headers, ...(body ? {body, duplex: 'half'} : {})});
}

export async function sendAccountResponse(request, response, reply) {
  const cookies = reply.headers.getSetCookie();
  for (const [key, value] of reply.headers) if (key !== 'set-cookie') response.setHeader(key, value);
  if (cookies.length) response.setHeader('set-cookie', cookies);
  const body = request.method === 'HEAD' || !reply.body ? undefined : Buffer.from(await reply.arrayBuffer());
  response.writeHead(reply.status).end(body);
  return true;
}
