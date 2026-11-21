// src/pages/workspace/selection.ts
import { readVerificationSelection } from "@dancingai/feedback-ui/verification";
import { readScopedAnnotationSelection } from "@dancingai/feedback-ui/resources";
async function readWorkspaceSelection(queries, route, reviewId, membership, retained, signal) {
  if (!route.annotationId) return invalid("\u5C1A\u672A\u9009\u62E9\u6279\u6CE8\u3002");
  if (retained && (retained.projectId !== route.projectId || retained.basis.annotationId !== route.annotationId)) return invalid("\u4FDD\u7559\u7684\u5386\u53F2\u9009\u62E9\u4E0E\u5F53\u524D\u9879\u76EE\u6216\u6279\u6CE8\u4E0D\u5339\u914D\u3002");
  if (route.view === "verification") return readVerificationSelection(queries, route.projectId, { annotationId: route.annotationId, resourceId: route.resourceId, retained }, signal);
  if (route.view !== "review") return readScopedAnnotationSelection(queries, { projectId: route.projectId, annotationId: route.annotationId, resourceId: route.resourceId, workflow: route.workflow }, retained, signal);
  let annotation;
  let basis;
  if (!membership) return invalid("\u8F6E\u6B21\u6210\u5458\u8303\u56F4\u5C1A\u672A\u786E\u8BA4\uFF0C\u8BF7\u91CD\u65B0\u8BFB\u53D6\u3002");
  if (!membership.ok) return membership;
  const { review, members } = membership.value;
  if (review.projectId !== route.projectId || review.reviewId !== reviewId) return invalid("\u8F6E\u6B21\u4E0E\u5F53\u524D\u9879\u76EE\u6216\u6240\u9009\u8F6E\u6B21\u4E0D\u5339\u914D\u3002");
  const memberId = route.annotationId;
  const belongs = review.status === "draft" ? review.annotationIds.includes(memberId) : review.submittedSnapshot?.some((item) => item.annotationId === memberId);
  const member = members.find((value) => value.annotationId === memberId);
  if (!belongs || !member) return invalid("\u6240\u9009\u6279\u6CE8\u4E0D\u5C5E\u4E8E\u5F53\u524D\u8F6E\u6B21\u7684\u6210\u5458\uFF0C\u8BF7\u8FD4\u56DE\u5217\u8868\u6838\u5BF9\u3002");
  if (!member.result.ok) return member.result;
  annotation = member.result.value;
  if (!member.basis || member.basis.annotationId !== annotation.annotationId || member.basis.version !== annotation.version || member.basis.targetRevisionId !== annotation.target.revisionId) return invalid("\u8F6E\u6B21\u6210\u5458\u4E0E\u5176\u89C2\u5BDF\u4F9D\u636E\u4E0D\u5339\u914D\u3002");
  basis = retained?.basis ?? member.basis;
  if (annotation.projectId !== route.projectId || annotation.annotationId !== route.annotationId) return invalid("\u6279\u6CE8\u8FD4\u56DE\u5185\u5BB9\u4E0E\u5F53\u524D\u9879\u76EE\u6216\u6240\u9009\u6279\u6CE8\u4E0D\u5339\u914D\u3002");
  const workflow = route.workflow;
  const movedOutOfList = workflow !== void 0 && annotation.workflow !== workflow;
  if (movedOutOfList && !retained) return invalid("\u6240\u9009\u6279\u6CE8\u4E0D\u7B26\u5408\u5F53\u524D\u72B6\u6001\u7B5B\u9009\uFF0C\u8BF7\u8FD4\u56DE\u5217\u8868\u9009\u62E9\u3002");
  return { ok: true, value: { selection: { projectId: route.projectId, basis }, movedOutOfList, currentWorkflow: annotation.workflow } };
}
function invalid(message) {
  return { ok: false, error: { kind: "client", code: "invalid-response", message } };
}
export {
  readWorkspaceSelection
};
