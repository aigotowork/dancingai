# Browser without Journey composition

This scenario verifies the 2026-10-30 [assigned retirement](../../../../products/.controller/inspection-page-first/tasks/browser.md): current Browser retains file feedback, original Document selection, Inspection and copy, while Journey recording/Story/execution/reference/handoff are not installed.

- `typecheck.mjs`: actual entry, sidepanel, content and feedback capture roots; rejects archived/Journey/Story source dependencies before reading them. This complements the full package check, which also imports other applications through cross-host tests.
- `browser.mjs`: actual disposable Chrome MV3 extension, ordinary local page, native extension action and sidepanel. The five retired privileged channels have no responders; file-feedback and Inspection connection/registry reads remain available; page senders receive no privileged authority. It checks retained navigation and absence of a recording observer after reload. This has no file-save or capture effect.
- `../experience-browser.mjs`: existing actual API/Runtime/Chrome retention scenario, now also checks retired channels and saved-feedback copy. It retains actual screenshot/file/discussion effects, exact Document drafts, unknown-result no-replay and Worker restart. Requires coherent public API/Runtime dependencies.
- `evidence-20261030/retirement.json`: 77 exact source/test/configuration moves, each compared directly against original bytes. Historical records and screenshots stay at original paths; archives are not runnable packages.
- `evidence-20261030/artifacts.json`: two isolated profile paths, current permissions and absence of all five retired wire identifiers. Shared API clients may still carry independent Workbench Journey URL constants; those are not Browser-installed Journey channels.

Run from `apps/browser` with prepared public dependencies:

```sh
node test/page-first/typecheck.mjs
BROWSER_CURRENT_ARTIFACT=/absolute/fresh/extension BROWSER_CURRENT_EVIDENCE=/absolute/new/evidence node test/page-first/browser.mjs
BROWSER_EXPERIENCE_API_ROOT=/absolute/coordinated/api-package BROWSER_EXPERIENCE_ARTIFACT=/absolute/fresh/extension BROWSER_EXPERIENCE_EVIDENCE=/absolute/new/evidence node test/experience-browser.mjs
```

The optional `BROWSER_EXPERIENCE_API_ROOT` selects a complete API package through its public exports; default is `apps/api`. It does not change shared package links or outputs. Record the exact coordinated package root beside the extension artifact.

The fixed historical `test/journey*` campaign evidence and compact-tools evidence are preserved, with original active driver/configuration leaves under `test/.archive/page-first-journey`. No installed user profile or fixed release is changed. Controller owns shared examples output adoption; Browser candidates use `.local/page-first-20261030` and `.local/page-first-feedback-20261030`.

## Actual retained results

`evidence-20261030/retention-tests.log`: 247 tests passed in 17 files. `typecheck-active.log`: 399 source/declaration files, zero diagnostics. Both build logs pass. `smoke/result.json`: actual Chrome checks pass, all owned processes/profile cleaned. The screenshot has a CDP surface stripe despite the DOM overflow check passing; it is not visual acceptance. Full package check is limited by unrelated Workbench imports (`typecheck-full.log`). The initial API import failure is retained in `browser.log`; coordinated acceptance below resolves this blocker.

### Coordinated API acceptance completed

The earlier API import blockers are resolved by the stable zule package. `api-candidate-browser/result.json` records `pass`, exact API/extension paths, seven substantive checks and successful cleanup. Actual screenshot/text save, original discussion, saved-feedback copy recipe, Runtime component preview/file save, Document fencing and Worker unknown-save recovery without replay all pass. All owned processes, data and profile were cleaned. `320-runtime-feedback.png` was visually inspected and has no stripe or horizontal clipping. The final combined examples adoption remains controller-owned.
