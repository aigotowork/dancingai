# Current grant projections need executable contracts

The `local-feedback` and `current-feedback` SDKs are active cross-process consumers whose Document/root/project-instance grants differ from full native Feedback Service authority and must remain separate contracts. Their executable contract upgrade is now source-complete in the [grant-adapter handoff](../../../products/.controller/inspection-contract-upgrade/tasks/grant-adapters.md#源码交接); protocol regeneration and integrated validation remain with the final validator.

Exact inventory and write-scope release: [API Task](../../../products/.controller/inspection-contract-upgrade/tasks/api-sdk.md#retained-protocol-inventory-and-scope-release). Controller assigned the independent upgrade to [grant adapters](../../../products/.controller/inspection-contract-upgrade/tasks/grant-adapters.md). The shared build-before-generation order and dependencies are already handled by API; no provider/grant bypass is authorized by this feedback.

The shared current-test selector already includes the new top-level `grant-adapters-contract.test.mjs`. Shared generated-output checks retain the four grant protocol JSON outputs and exclude the two source-owned grant validators.
