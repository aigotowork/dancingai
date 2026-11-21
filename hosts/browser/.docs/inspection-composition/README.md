# Browser component reading evidence

[Task](../../../../.controller/tasks/v1-migration/browser-inspection-composition.md) owns the model,
source audit and completion boundary. [Verification](verification.json) records 107 distinct
focused cases, strict public declarations/app typing and builds. [Actual browser result](browser-result.json)
records Chrome153 / Node24.21 local FileStorage, exact Chrome/Content/Runtime identity and seven
journey groups; its raw received Runtime requests distinguish real producer reads from unit races.

[Inputs](inputs.json) identify the exact verified extension archive and selected source/public
component input archive. The extension files match the bytes loaded in the accepted disposable
Chrome run. These task captures do not replace the earlier immutable r7 product inputs. Worker
registration/Document/target-session source fingerprints remain unchanged in [audit](source-audit.json).

`narrow-state.png` shows the real 360px named state after explicit re-read. The driver uses real
mouse events for focus and explicit configuration acknowledgement before connecting. The earlier
configuration driver race remains documented in `attempt-configuration.json/png`; it was not a
producer failure. All attempt results explicitly report cleanup. Final owned staging cleanup is
in [staging](staging.json).

Authenticated connections, native messaging, generic feedback/capture mutation and operation
acceptance are outside this component-reading slice. Saved Issue and pinned draft behavior remains
browser-owned and existing target/Review regressions continue to pass.
