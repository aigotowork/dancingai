/** @aiPurpose Provide genuine component hierarchy and named state for disposable browser Inspection acceptance. */
import { useState } from "react";
import { createRoot } from "react-dom/client";
/** @aiPurpose Supply a nested current state target. @aiUsage Read through the explicitly registered browser Document. */
export function InspectionChild() {
  const [reviewCount, setReviewCount] = useState(7);
  return (
    <section>
      <h2>Inspection child</h2>
      <p>Review count: {reviewCount}</p>
      <button type="button" onClick={() => setReviewCount((value) => value + 1)}>
        Increment review count
      </button>
    </section>
  );
}
/** @aiPurpose Supply the explicit root and branch navigation target. @aiUsage Mount only in the owned fixture page. */
export function InspectionSample() {
  const [reviewTitle] = useState("Original document evidence");
  return (
    <main>
      <h1>Browser inspection sample</h1>
      <p>{reviewTitle}</p>
      <InspectionChild />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<InspectionSample />);
