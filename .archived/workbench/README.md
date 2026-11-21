# Archived Workbench Entry

The default service and local Workbench now use `workbench/src/product/application` and `workbench/src/product/presentation`.

`service-app/` preserves the former service shell for the controlled Feedback preview only. It is not a product entry and is not included in the packaged Workbench. Shared service clients, domain operations and provider code remain under `workbench/src` for current consumers.

The supported Page entry mounts the current Inspection Studio. The former Page renderer has been removed from the checkout.

[`retired-product-native/`](retired-product-native/README.md) keeps the removed standalone Workbench inspection workspace and its view-specific test recipes as a historical snapshot.
