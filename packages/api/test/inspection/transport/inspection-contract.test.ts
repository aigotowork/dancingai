import {describe, expect, it} from 'vitest';
import {createInspectionCaller, createInspectionClient, type DevtoolsTransport} from '../../../src/inspection/transport/index.js';
const request = {sessionId: 'original', params: {componentId: 'component', operationId: 'operation', discoveryRevision: 'revision', args: [], confirmed: true}};
describe('Inspection native request bindings', () => {
  it('forwards a no-parameter operation once and omits params', async () => {
    const calls: unknown[] = [];
    const caller = createInspectionCaller({async request(input) {calls.push(input); return {sessions: []};}});
    expect(await caller['server.list_sessions']({})).toEqual({sessions: []});
    expect(calls).toEqual([{method: 'server.list_sessions'}]);
  });
  it('rejects target mismatch even when the structural result schema accepts it', async () => {
    const caller = createInspectionCaller({async request() {return {componentId: 'another', source: null};}});
    await expect(caller.get_component_source({sessionId: 'original', params: {componentId: 'component'}})).rejects.toMatchObject({code: 'INVALID_MESSAGE'});
  });
  it('preserves original mutation identity and does not replay after interruption', async () => {
    let calls = 0;
    const caller = createInspectionCaller({async request() {calls++; throw Object.assign(new Error('closed'), {code: 'CONNECTION_CLOSED'});}});
    await expect(caller.invoke_component_operation(request)).rejects.toMatchObject({code: 'OUTCOME_UNKNOWN', data: {originalRequest: {method: 'invoke_component_operation', ...request}}});
    expect(calls).toBe(1);
  });
  it('preserves explicit remote refusals', async () => {
    const refusal = Object.assign(new Error('denied'), {code: 'AUTHORIZATION_DENIED'});
    const transport = {async request() {throw refusal;}, getConnectionSnapshot() {return {status: 'connected', failure: null};}} as unknown as DevtoolsTransport;
    await expect(createInspectionClient(transport).invoke_component_operation(request)).rejects.toBe(refusal);
  });
});

describe('same admission result across caller bindings', () => {
  it('rejects invalid finite input before either provider is invoked', async () => {
    let calls = 0;
    const provider = {async request() {calls++; return {};}};
    const transport = {...provider, getConnectionSnapshot() {return {status: 'connected', failure: null};}} as unknown as DevtoolsTransport;
    const input = {sessionId: 'original', params: {limit: 201}};
    await expect(createInspectionCaller(provider).get_page_snapshot(input)).rejects.toMatchObject({code: 'INVALID_PARAMS'});
    await expect(createInspectionClient(transport).get_page_snapshot(input)).rejects.toMatchObject({code: 'INVALID_PARAMS'});
    expect(calls).toBe(0);
  });
});
