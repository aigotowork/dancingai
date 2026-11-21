/** Explicit nonsecret deployment policy; keep it identical to native configuration before acquisition. */
export const configuration = Object.freeze({
  extensionId: "knldjmfmopnpolahpmmgbagdohdnhkik",
  nativeHostName: "com.icomment.browser_project",
  limits: Object.freeze({ maxMetadataBytes: 262144, maxBinaryBytes: 8388608, maxInFlight: 8, requestTimeoutMs: 20000, closeTimeoutMs: 3000 }),
  transport: Object.freeze({ maxPacketBytes: 524288, fragmentBytes: 196608, maxEncodedFrameBytes: 16777216, maxQueuedBytes: 33554432, maxQueuedFrames: 24, partialTimeoutMs: 5000 }),
});
