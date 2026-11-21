# Built Page HMR style references

Observed while migrating the former Console consumers to canonical Page in the [Workbench Task](../../../products/.controller/inspection-unified/tasks/workbench.md).

Both generated-entry React ordering checks pass, but Vite warns that the existing Page dist retains `import.meta.hot.accept` references to `../v2/styles.js` and `./styles.js` that do not resolve from the bundled files. Actual output: [canonical-page-ordering.log](../../workbench/.artifacts/runs/inspection-unified-kazume-console-retirement/canonical-page-ordering.log).

The checks used existing built public Page assets. This task did not rebuild shared output or establish a production failure. The Page build owner should verify whether bundled HMR dependencies should reference emitted files or be excluded from the built package.
