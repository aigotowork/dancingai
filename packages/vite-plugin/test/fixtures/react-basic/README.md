# React basic inspection example

This ordinary React/Vite app preserves the six-component work-queue fixture, repeated row identity, named review state, native reset/submit operations and unmount/remount controls. Application source imports no Inspection runtime and retains the original source-line oracles in the [preserved design](../../../../v1/dancingai/examples/react-basic/.controller/design.md).

After [development preparation](../../README.md), run from `.tools/inspection-development`:

```sh
corepack pnpm --dir examples/react-basic dev
corepack pnpm --dir examples/react-basic test
corepack pnpm --dir examples/react-basic build
```

The app uses `127.0.0.1:5188`, preview `5189`, and the original default Runtime endpoint `ws://localhost:5177/runtime`. `DANCINGAI_SERVER_URL` selects a different explicitly owned listener. Public Vite configuration selects `@dancingai/inspection-page`; business components remain unchanged. Production emits ordinary business assets with no debug runtime. [Suite usage](../README.md) covers independent service examples and Node profiles.
