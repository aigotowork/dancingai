# Original historical reading

`@dancingai/feedback-ui/history-reading` exports `FeedbackHistoryWorkspace` and its canonical [props and complete locator](contracts.ts). Supply the public `FeedbackHistoryClient`, current locator and host `href` function beneath a shared `Surface` with `@dancingai/ui/styles.css` loaded. The feature has no router, app imports, provider acquisition or mutations.

The host preserves project/kind/id/version/fixed item/resource/workflow filters from original deep links. A missing source is an explicit choice, and a stale snapshot never selects a newer one. List links retain original versions; exact reads never substitute latest. Packet slots, frozen replies, capture gaps, original annotation bytes, human decisions and submitted Review members stay distinct. Auxiliary annotation evidence resolves its original evidence revision before requesting bytes. Temporary download URLs are revoked on replacement/unmount.

New current records and fixed `feedback-share/1` reading use their respective public services; this component does not convert old provider history into them. Scope/session/source/locator changes remount read state. The host owns lifetime and browser navigation; metadata authority remains with the selected reader.
