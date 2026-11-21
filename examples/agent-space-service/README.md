# Agent Space with persistent feedback

Build Agent Space with `/space/` as its base and its current vendored Page browser artifact, then serve that build using DancingAI's public Node binding:

```sh
AGENT_SPACE_ORIGIN=http://192.168.2.178:18976 node examples/agent-space-service/server.mjs /absolute/agent-space-build
```

The same listener serves `/space/`, `/dancingai/` and `/dancingai/ui/`. Feedback and attachments persist in `.local/agent-space/dancingai/` in this checkout; `AGENT_SPACE_FEEDBACK_DATA` selects another durable directory. Preserve it across rebuilds and restarts. `AGENT_SPACE_HOST` and `AGENT_SPACE_PORT` select the listener. This is the existing dedicated public local service, intended for private-network development.

Agent Space mounts the public browser API with `/dancingai/` as its endpoint; an optional `meta[name="dancingai-endpoint"]` can select an existing service. Static hosting alone does not provide saving. This example only embeds the feedback backend, never AgentX's native operations or a replacement AgentX daemon.

Runtime use: open **React / Runtime Inspection**, select **Agent Space** as the source, click **点选页面对象**, then point at the actual person/furniture and click. Picking previews bounds and suppresses the object's business action. **数据** shows the observation; the waveform button starts 200ms live sampling, pause retains the sample. **浏览对象** is a secondary discovery path. The existing object/data panel remains available for nonvisual API inspection.


The feedback panel includes **反馈连接**: edit the service base address, connect/reconnect, disconnect or select a writable space. A sole writable space is selected on admission, before any upload or send. Explicit successful choices persist as endpoint and spaceId only in `localStorage["dancingai.feedback.connection.v1"]`; host-managed authentication configuration remains authoritative. Unknown submission results retain their original endpoint/actor/space journal and cannot be redirected by settings.

**复制给 AI** embeds valid UTF-8 text/JSON directly (up to 128 KiB per material, 256 KiB combined) and does not require a service for those materials. Binary files/images and larger materials still require real service attachment links. HTTP clipboard failures expose prepared complete text for manual copying. No feedback is submitted by copying.

Agent Space data begins with activity, animation, state and position from the last presented frame. Actor sprite frames use the same calculation as rendering. BigBoss represents a static human mailbox; its animation field exposes the separate decorative cat's activity/pose/facing/feet/lift/yarn, explicitly distinguished from native Agent work. Start live observation to sample changes; resting/static poses can correctly remain unchanged. Semantic object sources explicitly associate the projection, renderer and behavior owners with maintained file/line locations; they are not native-instance creation traces.
