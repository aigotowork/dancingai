# Service composition

Read [usage](README.md), [root instructions](../AGENTS.md) and [migration task](../.controller/tasks/inspection-feedback-migration.md). This directory owns preparation, operator configuration and administration; domain rules stay in packages/api and packages/feedback. Root development and this production recipe use the same createHostedApi and packaged Workbench accessor.

prepare.mjs stages built public tarballs and the [Docker recipe](../deploy/docker/README.md) into a new directory and generates a real npm lock. Production selects SQLite13 independently of root SQLite12; never rebuild source sibling installations. Keep private config/data outside source and Docker contexts. Existing stopped-service administration, immutable issuance identity and unknown-outcome recovery rules remain in force. Deployments and system registration require their own explicit authorization.
