/** @aiPurpose Produce harmless ref effects, real geometry changes and a genuine missing-alt Audit finding. */
import { useImperativeHandle, useRef, useState } from "react";
(window as any).effects = { local: 0, mutation: 0 };
/** @aiPurpose Supply one ordinary selected business component.
 * @aiUsage Operator changes width or invokes existing classified ref methods; all state is disposable. */
export function InvestigationSample({ ref }: { ref: React.Ref<unknown> }) {
  const [value, setValue] = useState(0), [submitted, setSubmitted] = useState(0), [wide, setWide] = useState(false);
  const current = useRef(0);
  useImperativeHandle(ref, () => ({
    setValue(next: number) { (window as any).effects.local++; current.current = next; setValue(next); return next; },
    submit() { (window as any).effects.mutation++; setSubmitted((window as any).effects.mutation); return (window as any).effects.mutation; },
  }), []);
  return <main style={{ width: wide ? 440 : 280, padding: 20, background: wide ? "#dcefff" : "#eeeeee" }}>
    <h1>Investigation sample</h1><p>Value: {value}</p><p>Confirmed effects: {submitted}</p>
    <img width="80" height="60" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2280%22 height=%2260%22%3E%3Crect width=%2280%22 height=%2260%22 fill=%22%23007788%22/%3E%3C/svg%3E" />
    <button onClick={() => setWide(v => !v)}>Change sample width</button>
  </main>;
}
