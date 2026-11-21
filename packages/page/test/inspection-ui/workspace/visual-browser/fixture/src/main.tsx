/** @aiPurpose Provide a real React component with a harmless explicit geometry/style change. */
import { useState } from "react";
import { createRoot } from "react-dom/client";
/** @aiPurpose Supply a canonical measured target. @aiUsage Click the button between explicit snapshots. */
export function VisualSample() {
  const [wide, setWide] = useState(false);
  return (
    <main>
      <h1>Visual sample</h1>
      <section
        style={{
          width: wide ? 360 : 220,
          height: 120,
          padding: 16,
          backgroundColor: wide ? "rgb(220, 240, 255)" : "rgb(240, 240, 240)",
        }}
      >
        <p>Bounded measurement</p>
        <button onClick={() => setWide((value) => !value)}>Change sample width</button>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<VisualSample />);
