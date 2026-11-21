import type {IncomingMessage, ServerResponse} from 'node:http';
import type {HttpInput, HttpReply} from './http.js';

export const nodeHeader = (request: IncomingMessage, name: string): string | undefined => {
  const value = request.headers[name];
  return Array.isArray(value) ? value.join(', ') : value;
};
export function nodeHttpInput(request: IncomingMessage): HttpInput {
  return {method: request.method ?? '', header: name => nodeHeader(request, name), body: () => request, discard: () => {request.resume();}};
}
export function sendNodeReply(response: ServerResponse, reply: HttpReply): void {
  response.statusCode = reply.status;
  for (const [name, value] of Object.entries(reply.headers ?? {})) response.setHeader(name, value);
  response.end(reply.body);
}
