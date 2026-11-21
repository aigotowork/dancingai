/** @aiPurpose Publish exact record reads independently from maintained external-response queries. */
import type {CurrentFilesClient} from './client-contract.js';
import {useEffect, useRef, useState} from 'react';
import type {CurrentDiscussion, CurrentRead} from '@dancingai/feedback/service';

type Reader = Pick<CurrentFilesClient, 'read' | 'responses'>;
/** @aiPurpose Read direct content and independently query reverse replies. @aiUsage Scope replacement fences both reads; only explicit refreshResponses requests index reconciliation. */
export function useFileDiscussion(client: Reader | undefined, address: string, refresh: number) {
  const [record, setRecord] = useState<CurrentDiscussion['record']>();
  const [responses, setResponses] = useState<CurrentDiscussion['responses']>();
  const [error, setError] = useState(''), [responseError, setResponseError] = useState('');
  const [queryRefresh, setQueryRefresh] = useState(0), force = useRef(false);
  useEffect(() => {
    let active = true; setRecord(undefined); setError('');
    if (client) void client.read({address}).then(value => {if (active) setRecord(value);}).catch(cause => {if (active) setError(String(cause.message ?? cause));});
    return () => {active = false;};
  }, [client, address, refresh]);
  useEffect(() => {
    let active = true; setResponses(undefined); setResponseError('');
    const options = force.current ? {refresh: 'force' as const} : {}; force.current = false;
    if (client) void client.responses({address, limit: 100, ...options}).then(value => {if (active) setResponses(value);}).catch(cause => {if (active) setResponseError(String(cause.message ?? cause));});
    return () => {active = false;};
  }, [client, address, refresh, queryRefresh]);
  const embedded = record && !('error' in record) ? record.embeddedResponses ?? [] : [];
  const queried = responses && !('error' in responses) ? responses.items : [];
  const items = [...new Map([...queried, ...embedded].map(item => [item.address, item])).values()].sort(responseOrder);
  return {record, responses, items, error, responseError, refreshResponses() {force.current = true; setQueryRefresh(value => value + 1);}};
}

function responseOrder(a: {address: string; read: CurrentRead}, b: {address: string; read: CurrentRead}) {
  const sequence = (read: CurrentRead) => read.state === 'valid' && typeof read.record.metadata.sequence === 'number' ? read.record.metadata.sequence : Number.MAX_SAFE_INTEGER;
  return sequence(a.read) - sequence(b.read) || a.address.localeCompare(b.address);
}
