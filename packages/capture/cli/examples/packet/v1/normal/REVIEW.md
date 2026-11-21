# Fixed Packet review

Scope: packet-read-view — COMPLETE

## Packet

    {
      "createdAt": "2026-09-22T01:00:00.000Z",
      "itemIds": [
        "item-annotation-unsaved",
        "item-annotation-deleted",
        "item-annotation-page"
      ],
      "packetId": "packet-cross-source",
      "projectId": "fixture-project",
      "readPolicy": "hybrid",
      "reviewId": "review-cross-source",
      "schemaVersion": "packet/1",
      "sourceSnapshot": [
        {
          "annotationId": "annotation-unsaved",
          "targetRevisionId": "revision-buffer-v2",
          "version": 2
        },
        {
          "annotationId": "annotation-deleted",
          "targetRevisionId": "revision-deleted-base",
          "version": 2
        },
        {
          "annotationId": "annotation-page",
          "targetRevisionId": "revision-dynamic-page",
          "version": 2
        }
      ]
    }

## Slot

    item-annotation-unsaved

    {
      "gaps": [],
      "item": {
        "annotation": {
          "annotationId": "annotation-unsaved",
          "body": {
            "bodyVersionId": "body-unsaved-1",
            "createdAt": "2026-09-22T01:00:00.000Z",
            "createdBy": {
              "actorId": "fixture-user",
              "displayName": "Fixture author",
              "kind": "user"
            },
            "text": "Keep this change from the unsaved buffer."
          },
          "createdAt": "2026-09-22T01:00:00.000Z",
          "createdBy": {
            "actorId": "fixture-user",
            "displayName": "Fixture author",
            "kind": "user"
          },
          "evidenceIds": [
            "evidence-unsaved-buffer"
          ],
          "labels": [],
          "locationStatus": "captured",
          "projectId": "fixture-project",
          "reviewId": "review-cross-source",
          "target": {
            "capturedLabel": "Unsaved total",
            "kind": "text",
            "resourceId": "fixture-unsaved-file",
            "revisionId": "revision-buffer-v2",
            "selectors": [
              {
                "exact": "const total = 2;",
                "type": "text-quote"
              },
              {
                "endLine": 1,
                "side": "single",
                "startLine": 1,
                "type": "line-range"
              }
            ],
            "sourceCapabilities": [
              "buffer",
              "text"
            ],
            "targetId": "target-unsaved"
          },
          "threadId": "thread-unsaved",
          "version": 2,
          "workflow": "submitted"
        },
        "evidence": [
          {
            "completeness": "complete",
            "digest": "sha256:55810060bc57597edb2dd82d08d34c2c3c8486889189c80788f0a0aa06ea7a86",
            "evidenceId": "evidence-unsaved-buffer",
            "mediaType": "text/typescript",
            "revisionId": "revision-buffer-v2",
            "role": "primary"
          }
        ],
        "itemId": "item-annotation-unsaved",
        "target": {
          "capturedLabel": "Unsaved total",
          "kind": "text",
          "resourceId": "fixture-unsaved-file",
          "revisionId": "revision-buffer-v2",
          "selectors": [
            {
              "exact": "const total = 2;",
              "type": "text-quote"
            },
            {
              "endLine": 1,
              "side": "single",
              "startLine": 1,
              "type": "line-range"
            }
          ],
          "sourceCapabilities": [
            "buffer",
            "text"
          ],
          "targetId": "target-unsaved"
        },
        "thread": []
      },
      "itemId": "item-annotation-unsaved",
      "status": "item"
    }

### Evidence

    {
      "itemId": "item-annotation-unsaved",
      "manifest": {
        "byteLength": 29,
        "digest": "sha256:55810060bc57597edb2dd82d08d34c2c3c8486889189c80788f0a0aa06ea7a86",
        "mediaType": "text/typescript",
        "representation": {
          "bom": true,
          "encoding": "utf-8",
          "kind": "text",
          "newline": "crlf"
        }
      },
      "path": "bytes/000000-000000.bin",
      "status": "available-bytes",
      "summary": {
        "completeness": "complete",
        "digest": "sha256:55810060bc57597edb2dd82d08d34c2c3c8486889189c80788f0a0aa06ea7a86",
        "evidenceId": "evidence-unsaved-buffer",
        "mediaType": "text/typescript",
        "revisionId": "revision-buffer-v2",
        "role": "primary"
      }
    }

[Local attachment](bytes/000000-000000.bin)

## Slot

    item-annotation-deleted

    {
      "gaps": [],
      "item": {
        "annotation": {
          "annotationId": "annotation-deleted",
          "body": {
            "bodyVersionId": "body-deleted-1",
            "createdAt": "2026-09-22T01:00:00.000Z",
            "createdBy": {
              "actorId": "fixture-user",
              "displayName": "Fixture author",
              "kind": "user"
            },
            "text": "Confirm this removed behavior is no longer required."
          },
          "createdAt": "2026-09-22T01:00:00.000Z",
          "createdBy": {
            "actorId": "fixture-user",
            "displayName": "Fixture author",
            "kind": "user"
          },
          "evidenceIds": [
            "evidence-deleted-hunk"
          ],
          "labels": [],
          "locationStatus": "partial",
          "projectId": "fixture-project",
          "reviewId": "review-cross-source",
          "target": {
            "capturedLabel": "Deleted legacy implementation",
            "kind": "diff",
            "resourceId": "fixture-deleted-file",
            "revisionId": "revision-deleted-base",
            "selectors": [
              {
                "commit": "fixture-base-commit",
                "path": "src/legacy.ts",
                "side": "base",
                "type": "path"
              },
              {
                "hunk": "@@ -1,2 +0,0 @@\n-export function legacy() {\n-  return 42;\n",
                "newPath": "/dev/null",
                "oldPath": "src/legacy.ts",
                "oldRange": {
                  "endLine": 2,
                  "startLine": 1
                },
                "type": "diff-hunk"
              },
              {
                "endLine": 2,
                "side": "base",
                "startLine": 1,
                "type": "line-range"
              }
            ],
            "sourceCapabilities": [
              "git-diff",
              "base-side"
            ],
            "targetId": "target-deleted"
          },
          "threadId": "thread-deleted",
          "version": 2,
          "workflow": "submitted"
        },
        "evidence": [
          {
            "completeness": "complete",
            "evidenceId": "evidence-deleted-hunk",
            "mediaType": "text/x-diff",
            "revisionId": "revision-deleted-base",
            "role": "primary"
          }
        ],
        "itemId": "item-annotation-deleted",
        "target": {
          "capturedLabel": "Deleted legacy implementation",
          "kind": "diff",
          "resourceId": "fixture-deleted-file",
          "revisionId": "revision-deleted-base",
          "selectors": [
            {
              "commit": "fixture-base-commit",
              "path": "src/legacy.ts",
              "side": "base",
              "type": "path"
            },
            {
              "hunk": "@@ -1,2 +0,0 @@\n-export function legacy() {\n-  return 42;\n",
              "newPath": "/dev/null",
              "oldPath": "src/legacy.ts",
              "oldRange": {
                "endLine": 2,
                "startLine": 1
              },
              "type": "diff-hunk"
            },
            {
              "endLine": 2,
              "side": "base",
              "startLine": 1,
              "type": "line-range"
            }
          ],
          "sourceCapabilities": [
            "git-diff",
            "base-side"
          ],
          "targetId": "target-deleted"
        },
        "thread": []
      },
      "itemId": "item-annotation-deleted",
      "status": "item"
    }

### Evidence

    {
      "content": {
        "kind": "inline-text",
        "text": "Frozen evidence 1/0"
      },
      "itemId": "item-annotation-deleted",
      "status": "available-content",
      "summary": {
        "completeness": "complete",
        "evidenceId": "evidence-deleted-hunk",
        "mediaType": "text/x-diff",
        "revisionId": "revision-deleted-base",
        "role": "primary"
      }
    }

## Slot

    item-annotation-page

    {
      "gaps": [],
      "item": {
        "annotation": {
          "annotationId": "annotation-page",
          "body": {
            "bodyVersionId": "body-page-1",
            "createdAt": "2026-09-22T01:00:00.000Z",
            "createdBy": {
              "actorId": "fixture-user",
              "displayName": "Fixture author",
              "kind": "user"
            },
            "text": "The Review action is ambiguous after list reordering."
          },
          "createdAt": "2026-09-22T01:00:00.000Z",
          "createdBy": {
            "actorId": "fixture-user",
            "displayName": "Fixture author",
            "kind": "user"
          },
          "evidenceIds": [
            "evidence-page-text",
            "evidence-page-environment",
            "evidence-missing-screenshot"
          ],
          "labels": [],
          "locationStatus": "partial",
          "projectId": "fixture-project",
          "reviewId": "review-cross-source",
          "target": {
            "capturedLabel": "Review action in repeated order list",
            "kind": "element",
            "resourceId": "fixture-dynamic-page",
            "revisionId": "revision-dynamic-page",
            "selectors": [
              {
                "role": "button",
                "testId": "order-row",
                "textQuote": "Review",
                "type": "dom"
              },
              {
                "exact": "Review",
                "type": "text-quote"
              },
              {
                "coordinate": "viewport-css-px",
                "height": 40,
                "type": "rect",
                "width": 200,
                "x": 10,
                "y": 50
              }
            ],
            "sourceCapabilities": [
              "dom",
              "text",
              "viewport"
            ],
            "targetId": "target-dynamic-row"
          },
          "threadId": "thread-page",
          "version": 2,
          "workflow": "submitted"
        },
        "evidence": [
          {
            "completeness": "complete",
            "evidenceId": "evidence-page-text",
            "mediaType": "text/plain",
            "revisionId": "revision-dynamic-page",
            "role": "primary"
          },
          {
            "completeness": "complete",
            "evidenceId": "evidence-page-environment",
            "mediaType": "application/json",
            "revisionId": "revision-dynamic-page",
            "role": "environment"
          },
          {
            "completeness": "complete",
            "evidenceId": "evidence-missing-screenshot",
            "mediaType": "image/png",
            "revisionId": "revision-dynamic-page",
            "role": "visual"
          }
        ],
        "itemId": "item-annotation-page",
        "target": {
          "capturedLabel": "Review action in repeated order list",
          "kind": "element",
          "resourceId": "fixture-dynamic-page",
          "revisionId": "revision-dynamic-page",
          "selectors": [
            {
              "role": "button",
              "testId": "order-row",
              "textQuote": "Review",
              "type": "dom"
            },
            {
              "exact": "Review",
              "type": "text-quote"
            },
            {
              "coordinate": "viewport-css-px",
              "height": 40,
              "type": "rect",
              "width": 200,
              "x": 10,
              "y": 50
            }
          ],
          "sourceCapabilities": [
            "dom",
            "text",
            "viewport"
          ],
          "targetId": "target-dynamic-row"
        },
        "thread": []
      },
      "itemId": "item-annotation-page",
      "status": "item"
    }

### Evidence

    {
      "content": {
        "kind": "inline-text",
        "text": "Frozen evidence 2/0"
      },
      "itemId": "item-annotation-page",
      "status": "available-content",
      "summary": {
        "completeness": "complete",
        "evidenceId": "evidence-page-text",
        "mediaType": "text/plain",
        "revisionId": "revision-dynamic-page",
        "role": "primary"
      }
    }

### Evidence

    {
      "content": {
        "kind": "inline-text",
        "text": "Frozen evidence 2/1"
      },
      "itemId": "item-annotation-page",
      "status": "available-content",
      "summary": {
        "completeness": "complete",
        "evidenceId": "evidence-page-environment",
        "mediaType": "application/json",
        "revisionId": "revision-dynamic-page",
        "role": "environment"
      }
    }

### Evidence

    {
      "content": {
        "kind": "inline-text",
        "text": "Frozen evidence 2/2"
      },
      "itemId": "item-annotation-page",
      "status": "available-content",
      "summary": {
        "completeness": "complete",
        "evidenceId": "evidence-missing-screenshot",
        "mediaType": "image/png",
        "revisionId": "revision-dynamic-page",
        "role": "visual"
      }
    }
