# Cloudflare Worker

The Worker serves the same Portable Feedback and Context contracts as the Node host, with the product Workbench at `/ui/` and at each project’s `/projects/PROJECT/ui/`. D1 keeps records, request receipts and optional account data; private R2 keeps original attachment and Context bytes plus published Source Maps. A Durable Object coordinates writes for each server and project. The root workspace owns Wrangler and the API/Workbench build.

## Local preview

From the repository root:

```sh
pnpm install --frozen-lockfile
export DANCINGAI_WORKBENCH_BUILD_ID=local-source-check
pnpm build:deploy
node deploy/cloudflare/prepare-assets.mjs
```

For an already built checkout, run only the staging command. It copies the packaged Workbench index and browser assets into `deploy/cloudflare/dist/assets`. The Worker injects its own non-secret bootstrap. The packaged public Agent docs are also staged for Workbench links. Build reports and source maps are excluded.

The preview config declares a `feedback` project. Set two distinct, disposable secrets in the ignored `deploy/cloudflare/.dev.vars` file. Each must be at least 32 printable ASCII characters, without spaces or commas.

```dotenv
FEEDBACK_SUBMIT=<random submit credential>
FEEDBACK_MANAGE=<different random manage credential>
```

Apply migrations and run the preview with the same local persistence directory:

```sh
pnpm exec wrangler d1 migrations apply FEEDBACK_DB --local --config deploy/cloudflare/wrangler.toml --persist-to "$PWD/.local/cloudflare"
pnpm exec wrangler dev --local --config deploy/cloudflare/wrangler.toml --persist-to "$PWD/.local/cloudflare"
```

Open [the local project Workbench](http://127.0.0.1:8787/projects/feedback/ui/), open connection settings, and enter the manage token. For SDK calls, use `http://127.0.0.1:8787/projects/feedback/` and pass `Authorization: Bearer …` in the client's `headers`. For a browser on a different origin, add its exact origin to the project's `allowedOrigins` list in `PROJECTS_CONFIG`. If changing the preview port, override `PUBLIC_ORIGIN` to match.

To try account mode, add `DANCINGAI_ADMIN_PASSWORD=<initial password>` to `.dev.vars` and restart the preview against the same local D1 directory. Open [the account console](http://127.0.0.1:8787/ui/) and sign in as `admin`. Use the console to create users, create or edit projects, and rotate project tokens. Open a project from the console to carry the same browser session into its Workbench.

```sh
node --test deploy/cloudflare/e2e.test.mjs
```

Run the asset staging command above first. The check uses disposable Wrangler runtimes and persistence directories to exercise project isolation, restarts, and an account sign-in that carries through to Workbench in Chrome. With the same build ID exported during build and test, Chrome submits both a JSX location and generated coordinates. The test publishes the saved map, then reopens the historical feedback and checks the resolved file, line and column. A separate local website loads the new project's script and submits feedback; the downloaded CLI checks the receipt with the submit token and reads the saved feedback with the manage token from an empty directory. Set `CHROME_EXECUTABLE` if needed. If Wrangler cannot acquire a file watcher on a busy host, run this check with `CHOKIDAR_USEPOLLING=true`.

To run the release gate locally with no cloud credentials, use a clean candidate checkout and keep the build ID unchanged through staging and the required test:

```sh
export DANCINGAI_RELEASE_SHA="$(git rev-parse HEAD)"
export DANCINGAI_WORKBENCH_BUILD_ID="$DANCINGAI_RELEASE_SHA-source-check"
export DANCINGAI_WORKER_REQUIRE_SOURCE_MAPS=1
pnpm build:deploy
node deploy/cloudflare/prepare-assets.mjs
CHOKIDAR_USEPOLLING=true node --test deploy/cloudflare/e2e.test.mjs
```

The gate reports the original receipts and resolved coordinates for disposable projects. It fails if the hidden build inputs are missing or any corresponding public map is served. This is an isolated Worker and browser acceptance result; it does not create or read feedback on hosted dev or production.

## GitHub Actions deployments

| Branch | GitHub environment | Wrangler target | Workbench |
| --- | --- | --- | --- |
| `main` | `production` | `dancingai-feedback-v5` (top level) | [Production](https://dancingai.aigotowork.work/ui/) |
| `dev` | `development` | `dancingai-dev` (`--env dev`) | [Test](https://dancingai-dev.aigotowork.work/ui/) |

The Worker asset bundle contains the packaged Workbench, browser script, project CLI and React/Vite kit assembled by [`prepare-assets.mjs`](prepare-assets.mjs). Each deployment build must produce and stage its own matching set from the same checkout; retain the reviewed candidate output rather than overwriting assets used by a different running validation.

[Cloudflare Worker](../../.github/workflows/cloudflare.yml) builds and checks pull requests targeting either branch without deployment credentials. A push to dev builds and deploys development; dev can also be selected for a manual rerun. Production starts only after a same-repository dev-to-main PR is merged and that exact dev revision has passed development deployment. Both routes apply pending D1 migrations and check the live descriptor, Workbench and project authorization.

CI publishes the private Workbench build after deployment and before the read-only smoke check. The smoke check verifies the live Workbench bootstrap and compares the project's served script, CLI, llms.txt and quickstart with this build's staged bytes. In account mode it checks the account boundary without requiring any project to stay active. To also verify a project's script, CLI download and unauthenticated API boundary, set the `DANCINGAI_EXPECTED_PROJECT_ID` Actions variable to a project the environment deliberately keeps active. The same variable can be passed to `node deploy/cloudflare/verify-deployment.mjs HTTPS_ENDPOINT SERVER_ID` for a manual check. In legacy mode the verifier checks the configured project (default `reading-room` in the CI manifest) and its cross-origin upload preflight.

Use [`wrangler.ci.toml`](wrangler.ci.toml) for hosted deployments; `wrangler.toml` is for local preview. Test has a separate Worker, D1 database, private R2 bucket, Durable Object namespace and project credentials. Production keeps its existing route and data. The two Workers use the same secret names; their values are managed separately in Cloudflare. Recurring deployments preserve these secrets.

On `dev`, `WORKBENCH_FEEDBACK_PROJECT_ID = "xdancingai"` sets the default feedback destination for the account console and project Workbench pages. Keep that project active on the dev Worker. Open **Inspection → 反馈 → 反馈连接**, confirm the prefilled project URL, and enter its **submit** token. The toolbar does not use the account session or the project open in the Workbench. The setting contains only the project ID. In GitHub's `development` environment set `DANCINGAI_SOURCE_BUILD_TOKEN` to that project's current **manage** credential.

Production requires its own active Workbench feedback project in the top-level `[vars]` and its own current **manage** bearer as `DANCINGAI_SOURCE_BUILD_TOKEN` in GitHub's `production` environment. Before any migration or deployment, CI rejects missing or invalid setup and reads the protected build catalogue with that bearer. For the first cutover from an old Worker that authenticates the project but returns `unconfigured` for the catalogue, a production owner can explicitly set the temporary environment variable `DANCINGAI_SOURCE_MAP_BOOTSTRAP_VERSION` to the approved old Worker version. CI verifies that exact version serves 100% of traffic; a failed read, wrong credential, or different live version still stops the release. Remove the variable after successful deployment and catalogue readback. Store tokens in environment secrets, never in Wrangler variables or build output.

The dev account host also enables [submit token recovery](../../service/docs/projects.md#recover-a-projects-submit-credential) via its existing private `DANCINGAI_PROJECT_TOKEN_KEY` binding. Project owners and admins can open **设置 → 令牌 → 查看提交令牌**. Preserve the binding across releases. Migrating `0003` and `0004` is additive; a Worker rollback does not reverse these migrations or restore rotated credentials.

Dev rollout `dev-onboarding-20261124T052621Z` deployed Worker version `9727e035-5408-4430-b829-ea2c4eb654f9` from an isolated workspace build. It replaced `db383497-1834-459c-96ea-103ecaa66516`. Verified staged assets against live downloads, used the live Workbench to submit and reconcile request `16078ef5-5877-402f-828b-f0eaf2b81d5c`, and verified tab-session revocation after reload. Before triggering the branch deployment again, reconcile the dev source with this release; the branch head at rollout predated this and the previous onboarding release.

For feedback about the Workbench UI itself, select an element in HTML Inspection and add its context before submitting. Workbench builds record the original repository-relative JSX location of the selected or nearest enclosing marked element, which is saved with the feedback and shown under 源码定位. CI sets `DANCINGAI_WORKBENCH_BUILD_ID` once from the commit, workflow run and attempt. Vite emits hidden maps with the same JS; staging excludes all maps. The account console and every project Workbench load the same scripts from the service's `ui/assets/` path, including any configured base path. This gives generated coordinates one exact URL per script regardless of which project shell was open.

After deployment, CI hashes the live mapped scripts and compares them to the built files, checks that the map URL returns 404, publishes the maps to private R2, and reads back the build summary. If deploy or publication fails, the private GitHub repository retains that run’s exact JS and hidden maps for three days as a recovery artifact. For a delayed upload, reuse those original files and the build ID in the artifact name. An existing feedback record resolves when reopened after publication. For a manual publish, run `node deploy/cloudflare/publish-workbench-source.mjs` with `DANCINGAI_WORKER_ENDPOINT` (service base URL with trailing slash), `DANCINGAI_VERIFY_SELF_PROJECT`, `DANCINGAI_WORKBENCH_BUILD_ID`, `DANCINGAI_WORKBENCH_OUTPUT` (the saved candidate directory), and the private `DANCINGAI_SOURCE_BUILD_TOKEN`. Use the original commit as `GITHUB_SHA` if present in the release manifest. See the [project integration guide](../../docs/guides/source-maps.md) for captures and statuses.

Create a [Cloudflare API token](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/) scoped to the configured account and the `aigotowork.work` zone. Start with the **Edit Cloudflare Workers** template, include account **D1: Edit** for remote migrations, and retain **Workers Scripts: Edit**, **Workers Routes: Edit** and **Zone: Read**. Store the deploy token as an environment secret named `CLOUDFLARE_API_TOKEN` in [`development` and `production`](https://github.com/aigotowork/dancingai/settings/environments). Use the GitHub interface or run each command and enter the token at the hidden prompt:

```sh
gh secret set CLOUDFLARE_API_TOKEN --env development --repo aigotowork/dancingai
gh secret set CLOUDFLARE_API_TOKEN --env production --repo aigotowork/dancingai
```

Keep migrations compatible with the currently serving Worker: D1 migrations run before the code switches, and a Worker rollback does not roll back SQL.

### Recover a missing production closed event

The merged PR's `pull_request_target: closed` run is the preferred path. Before the merge, the release coordinator records the exact main and deployed dev SHAs, PR number, and the production deployment and Worker version IDs at 100% (read with `wrangler deployments status --json` and the production config). Keep the promotion window clear of other production Actions runs and direct Worker deployments.

After the authorized merge, wait for GitHub to register the closed run. Let it finish if it appears. Use **Recover production Worker deployment** only if the closed run did not arrive, or a completed run is known to have stopped before mutation. Before dispatching, confirm:

1. The recorded PR is closed and merged from this repository's `dev` to `main`; its merge is the current `main` tip, its ordered parents are the recorded main and the successfully deployed dev SHA, and its tree matches that dev SHA.
2. The new `main` contains [the dedicated recovery workflow](../../.github/workflows/cloudflare-production-recovery.yml). Select `main` in that workflow. The old main never had this workflow path. **Do not use the Cloudflare Worker workflow's Run workflow button for production.**
3. No closed, legacy main, or other recovery run is queued, waiting, or active. Cloudflare still reports the recorded prior deployment ID and the same sole version at 100%. If a previous run reached migrations or Wrangler and its result is uncertain, stop and reconcile Cloudflare, D1, and the original run first.

Under the existing release authorization, dispatch the dedicated workflow with the recorded values. The `coordinator_clear` input records the coordinator's explicit confirmation:

```sh
gh workflow run cloudflare-production-recovery.yml --repo aigotowork/dancingai --ref main \
  -f release_pr="$release_pr" -f merge_sha="$merge_sha" -f prior_main_sha="$prior_main_sha" \
  -f prior_worker_deployment="$prior_worker_deployment" -f prior_worker_version="$prior_worker_version" \
  -f coordinator_clear=true
```

Both paths use the same `cloudflare-main` lock and `production` environment. CI rechecks the GitHub evidence, the only Worker version serving 100%, and the live Workbench under that lock before migration. The previous Worker must identify the prior main SHA or be the exact approved legacy version. If the intended merge already serves, CI checks its **original** Workbench build ID against the Worker version annotation and stops. If a receipt or map is missing, obtain `workbench-source-recovery-<original-build-id>` from the original run and use its exact files and build ID for the private publication procedure above. A mismatch, missing identity, mixed traffic, changed prior IDs or unavailable API means stop and reconcile. A newly built candidate cannot supply another deployment's missing artifact.

For a successful private dev run, `hosted-dev-candidate-<build-id>` retains the original Workbench bundle (including hidden maps) and staged public assets for one day after the dev smoke check. This artifact supports hosted dev validation independently of production recovery.

Run the admission policy tests without downloading the workspace dependencies:

```sh
node --test deploy/cloudflare/release-policy.test.mjs
```

## Enable the account console

Deploy the account Worker and let the workflow apply `0002_accounts.sql` to the environment's existing D1 database. The Worker continues to accept the legacy project tokens until the account console is enabled. Put a distinct initial password in the Cloudflare Worker secret `DANCINGAI_ADMIN_PASSWORD` for each environment. Keep the existing project manifest and secret values during initialization so that project IDs, tokens and storage continue to work.

Use the environment's `/ui/` to sign in with username `admin`. Check that the existing projects are visible and their legacy credentials still work. Delete the bootstrap secret after the first successful sign-in: the account and password are stored in D1. Updating or re-adding the bootstrap binding does not reset an existing administrator's password. Use the console's password change flow for that.

## Bootstrapping a new hosted Worker

For a new installation, keep a separate config beside the local one, for example the ignored `wrangler.production.local.toml`. Select the production account and set `PUBLIC_ORIGIN` to the exact HTTPS origin with a matching Worker custom domain or route. Replace the placeholder D1 ID/name and the R2 bucket name. Keep the R2 bucket private and retain the four binding names: `FEEDBACK_DB`, `FEEDBACK_BYTES`, `FEEDBACK_WRITES`, and `ASSETS`. Keep the Durable Object class migration and the D1 migration directory. Wrangler applies Durable Object migrations with the Worker version; D1 migrations are separate.

Copy `deploy/cloudflare/wrangler.toml` to `deploy/cloudflare/wrangler.production.local.toml`. Use a new Worker name and empty D1/R2 resources for v5. For a Worker custom domain, add `routes = [{pattern = "feedback.example.com", custom_domain = true}]` at the top level, and set `PUBLIC_ORIGIN` to `https://feedback.example.com`. Keep `workers_dev` and `preview_urls` off if the custom domain is the only intended route. Set `account_id` to the selected account ID.

Configure `PROJECTS_CONFIG` with the server identity and projects. Each project has an `id`, `name`, optional `status` and `allowedOrigins`, and `credentials.submit` and `credentials.manage` containing Worker secret **names**. The list `"allowedOrigins": ["*"]` admits any browser origin to the project's API; the bearer credential is still required. Keep Native Inspection and publish credentials unconfigured. Keep server and project IDs stable: together they select the data namespace and coordination object. Store the matching secret values in a mode `0600` JSON file outside the checkout, as an object keyed by the names in `PROJECTS_CONFIG`.

To enable accounts, add `DANCINGAI_ADMIN_PASSWORD` (8–256 characters) to that private secrets file. For a new installation with no projects to import, set `"projects": []` in `PROJECTS_CONFIG`. To upgrade an existing v5 installation, apply the account migration to its **existing** D1 database and keep the existing R2 bucket, Durable Object binding and server ID. Leave the old project manifest and secret values in place for the first account startup. The Worker atomically creates `admin` and imports those projects under that account, preserving project IDs, existing submit and manage tokens, and feedback. After the first successful sign-in and project readback, D1 is authoritative: remove the bootstrap secret and old project secrets from the Worker deployment, and keep the server identity with an empty projects list. Keep the project's independent CI credential and any configured project token key. Removing or changing the bootstrap secret after initialization does not reset the account password or revert to legacy mode.

The local Worker verification above stops Wrangler and uses separate D1/R2 directories to compare the manifest import plan with the account state. It reads back original receipts, attachment and Context bytes and private Map coordinates after removing the copied manifest credentials, then reopens a pre-import copy in manifest mode. Hosted migration and rollback require a consistent recovery point across D1, R2 and configuration; the local verification does not touch those deployments.

With Wrangler authenticated to the selected account and the production configuration filled in, run from the root:

```sh
pnpm install --frozen-lockfile
pnpm build:deploy
node deploy/cloudflare/prepare-assets.mjs
CONFIG=deploy/cloudflare/wrangler.production.local.toml
pnpm exec wrangler deploy --dry-run --config "$CONFIG"
pnpm exec wrangler d1 migrations apply FEEDBACK_DB --remote --config "$CONFIG"
pnpm exec wrangler deploy --config "$CONFIG" --secrets-file /absolute/private/worker-secrets.json
```

The dry run compiles the Worker and checks the bundle without uploading. The next command applies the SQL migrations to the exact bound D1 database; deployment attaches the Worker, Assets and Durable Object. After deployment, open `https://feedback.example.com/ui/`. In account mode, sign in as `admin` and open a project; in legacy mode connect with a project's manage token. Submit a file and read it back. Keep the returned deployment ID. The local preview does not test the production account, TLS or DNS.

For the `dancingai.aigotowork.work` instance, use `wrangler.ci.toml` and refer to the [production project manifest](../projects.production.json) for project identities. This instance uses the precise Worker route `dancingai.aigotowork.work/*` because the hostname already has a proxied Tunnel record. Do not switch it to a `custom_domain` rule without resolving that DNS ownership separately. The Worker serves Feedback and Context at `/projects/<id>/`; the application pages themselves can remain on their own origins.

## Hosted release journeys

[User journeys, audit evidence and rerun commands](../../.docs/hosted-release-journeys.md) specify which same-candidate flows are required before deployment and promotion. The workflows verify the frozen Worker and its public assets, and record separate public and authorized synthetic evidence from dev.

## Behavior and limits

- The public locator does not enumerate private projects. An explicit project's `service.json` and Portable discovery accept its project bearer or an authorized same-origin account session. The submit credential grants submission and lookup for its own requests. The manage credential grants project reads and permits submission, reply and status updates. A credential for one project grants no access to another or to account management. Admin can manage all projects; other accounts can manage the projects they own. Accounts and bearer grants are checked against the D1 primary, including inside the project write queue.
- Native Inspection, live Runtime connections, host source file access and stable current observation are unavailable. Original coordinates already included in feedback are shown directly. Generated coordinates can be resolved against the exact version and script URL by an authorized project reader.
- CI can post a Source Map build of up to 16 MiB to the project's `api/v1/source-builds` route with its **manage** bearer. R2 stores an immutable object under the service and project storage identity. An identical repeat returns `unchanged`; different content under the same ID returns HTTP 409. Only summaries and resolved positions are readable over HTTP.
- Upload each original through the binary attachment endpoint (up to 8 MiB per object), then submit only its resource reference. Feedback JSON writes are limited to 1 MiB and do not contain attachment data. Request JSON above 200,000 bytes is retained privately in R2 with the D1 journal pointing to it. D1 keeps resource metadata, upload receipts and Feedback receipts; R2 keeps originals. Material URLs use project authorization and contain no credentials. Context images upload separately under the same authority before Context import.
- Use separate request IDs for each upload and for Feedback. If upload acknowledgement is uncertain, check its original upload receipt. If the draft is abandoned, its uploaded objects remain private; there is no automatic reclamation. Back up both D1 and R2 to preserve complete recovery.
- Start protocol v5 with fresh D1, R2 and Durable Object state. Project URLs stay the same. The D1 project journal claims request IDs; larger original JSON lives privately in R2. The binary upload stores attachment bytes separately through the same project queue.
- A bounded Durable Object queue coordinates writes for this authority. D1 and R2 do not share a transaction. If a response is lost, retain the original request and use its existing lookup before taking further action. An uncertain outcome is never automatically replayed. Context imports retain their own canonical result and do not acquire a Portable Feedback request ID.

## Browser extension download

Workbench links to `BASE/tools/dancingai-browser-extension.zip`. Download is public and needs no credentials. Unzip it and load the directory containing `manifest.json` in Chrome or Edge's developer mode. The staging command uses the system `zip` command to package the Chromium launcher from the same candidate's Page build; the archive contains no configuration or project tokens. See [the Git release flow](../../.docs/git-flow.md) for dev validation and production promotion.
