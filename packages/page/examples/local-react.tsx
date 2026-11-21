'use client';
/** Consumer source: render inside the application's existing React root. */
import {useRef, useState} from 'react';
import Inspection, {type InspectionFeedbackServiceOptions, type LocalInspectionPageMount} from '../src/react/index.js';

// Replace with this application's trusted service endpoint. Keep the resource stable.
const service: InspectionFeedbackServiceOptions = {
  endpoint: 'https://app.example.test/team/tools/inspection/',
  credentials: 'same-origin',
};

/** One-line local feedback with bounded optional same-origin service location. */
export function DefaultInspection() {return <Inspection />;}

/** A strictly local consumer never locates or imports the optional service. */
export function LocalOnlyInspection() {return <Inspection service={false} />;}

/** Explicit prefixed service, with the same public lifecycle ports used by a host's login/logout flow. */
export function PrefixedServiceInspection() {
  const mount = useRef<LocalInspectionPageMount | null>(null);
  return <>
    <Inspection service={service} onReady={value => {mount.current = value;}} />
    <button onClick={() => {void mount.current?.refreshService();}}>重新连接反馈服务</button>
    <button onClick={() => mount.current?.disconnectService()}>断开反馈服务</button>
  </>;
}

/** Bind to the application's real session actions; neither action saves or replays feedback. */
export function HostSessionInspection({login, logout}: {login(): Promise<void>; logout(): Promise<void>}) {
  const mount = useRef<LocalInspectionPageMount | null>(null);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  async function changeSession(action: () => Promise<void>, reconnect: boolean) {
    mount.current?.disconnectService(); setBusy(true); setMessage('');
    try {
      await action();
      if (reconnect) await mount.current?.refreshService();
      // Refresh discovers and reconnects once; sending still requires the shared editor action.
    } catch (error) {setMessage(error instanceof Error ? error.message : String(error));}
    finally {setBusy(false);}
  }
  return <>
    <Inspection onReady={value => {mount.current = value;}} />
    <button disabled={busy} onClick={() => {void changeSession(login, true);}}>宿主登录后重新定位</button>
    <button disabled={busy} onClick={() => {void changeSession(logout, false);}}>宿主登出并撤回反馈连接</button>
    <p role="status">{message}</p>
  </>;
}
