# Console copy provenance duplication

Owner decision: inspection-tori; resolved in the original Composer owner under [the current Task](../../../../.controller/tasks/inspection-context-scenarios.md) and [Media report](../../../../.controller/tasks/inspection-context-scenarios/media-console.md).

The real mixed clipboard [prompt](../../../../.tools/inspection-development/examples/self-feedback/.local/evidence/media-console-1793423121513/prompt.txt) repeats Console page URL and capture time in the resource envelope and again in the self-contained text summary. Console bytes must retain their provenance when independently downloaded. Consider whether the Console summary should avoid repeating that envelope while retaining the original downloadable bytes. The Media worker has not changed Composer/formatter.

The Console owner's separate correction puts errors before collection metadata, removes only an exactly repeated stack heading, and keeps routine limitations in the original text without duplicating them as missing-coverage gaps. It does not remove actual coverage limitations or original resource bytes.

Controller message #44459 confirms that Composer omits its outer Page/Captured values only when the visible Console summary already contains the complete matching lines. The actual clipboard [regression](../../../../.tools/inspection-development/examples/self-feedback/.local/evidence/media-console-1793423742529/result.json) passes `copy-console-provenance-once` and CLI original Console text/byte checks; [prompt](../../../../.tools/inspection-development/examples/self-feedback/.local/evidence/media-console-1793423742529/prompt.txt) retains both facts exactly once in the Console section. Media worker did not edit Composer/formatter.
