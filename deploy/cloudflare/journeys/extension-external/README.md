# Downloaded extension and external CI acceptance

Use the shared candidate runner from a disposable checkout. It needs Node.js 24.21–24.x,
the root lockfile, Google Chrome with the native DevTools extension commands, Xvfb and
`unzip`. The fixture starts a loopback Worker and creates two synthetic projects via the
account API. Each test serves its own business page, and the manager signs in from a
separate browser context.

```sh
pnpm install --frozen-lockfile
export DANCINGAI_RELEASE_SHA="$(git rev-parse HEAD)"
export DANCINGAI_WORKBENCH_BUILD_ID="$DANCINGAI_RELEASE_SHA-local-1"
export CHROME_EXECUTABLE="$(command -v google-chrome)"
export WRANGLER_SEND_METRICS=false
pnpm build:deploy
node deploy/cloudflare/prepare-assets.mjs
worker_dir="$(mktemp -d)"
pnpm exec wrangler deploy --dry-run --autoconfig=false --outdir "$worker_dir" \
  --config deploy/cloudflare/wrangler.ci.toml --env=dev
export DANCINGAI_FROZEN_WORKER="$worker_dir/worker.js"
xvfb-run -a node deploy/cloudflare/journeys/run.mjs extension-external
```

- **E2** fails on a different download, a missing native action, a second toolbar or
  lost draft, a failed connection or selection, or a saved record whose receipt,
  body or original HTML JSON attachment cannot be reopened. The page submits with
  the project token and shows the saved status; the same token opens the saved record
  from Workbench. The separate two-origin reference journey uses that candidate ZIP,
  captures real DOM and screenshot originals, and checks selected bytes, draft
  recovery, no writes before submit and exactly one saved feedback.
- **I4** fails if the published manifest and browser disagree about the bundle, the
  map becomes public, the selected HTML generates no matching stack position, or
  the management page and downloaded SDK cannot read the mapped original.

To check that the I4 location assertion catches an omitted publication, keep the
same prepared candidate and run:

```sh
xvfb-run -a node --input-type=module <<'JS'
import {loadCandidate} from './deploy/cloudflare/journeys/candidate.mjs';
import {withLocalFixture} from './deploy/cloudflare/journeys/local-fixture.mjs';
import {proveExternalSourceRecovery} from './deploy/cloudflare/journeys/extension-external.mjs';
const candidate = loadCandidate();
const t = {diagnostic: console.log};
await withLocalFixture(candidate, fixture => proveExternalSourceRecovery({t, fixture, candidate}));
JS
```

This proof first checks that the exact location assertion rejects the saved
feedback with `missing-build`. It then publishes the original JS/map pair and
reopens the same feedback, confirming the location and unchanged request receipt
without another build or submission. It emits diagnostics, not a release receipt.
Coverage is local Linux Chrome, unpacked MV3 loading, and the documented standalone
project CLI/SDK download. It does not cover store installation, other browsers,
npm/CDN distribution, or any deployed project.
