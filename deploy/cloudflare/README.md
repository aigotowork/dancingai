# Cloudflare Worker

The Worker serves the same Portable Feedback and Context contracts as the Node host, with the product Workbench at `/ui/` and at each project’s `/projects/PROJECT/ui/`. D1 keeps records and request receipts; private R2 keeps original attachment and Context bytes. A Durable Object coordinates complete writes for each configured server and project. The root workspace owns Wrangler and the API/Workbench build.

## Local preview

From the repository root:

```sh
pnpm install --frozen-lockfile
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

```sh
node --test deploy/cloudflare/e2e.test.mjs
```

This uses a disposable Wrangler runtime and persistence directory, restarts it, and signs in to the built Workbench using Chrome. Set `CHROME_EXECUTABLE` if needed. It does not use the preview's data.

## GitHub Actions deployments

| Branch | GitHub environment | Wrangler target | Workbench |
| --- | --- | --- | --- |
| `main` | `production` | `dancingai-feedback-v5` (top level) | [Production](https://dancingai.aigotowork.work/ui/) |
| `dev` | `development` | `dancingai-dev` (`--env dev`) | [Test](https://dancingai-dev.aigotowork.work/ui/) |

[Cloudflare Worker](../../.github/workflows/cloudflare.yml) builds and checks pull requests targeting either branch without deployment credentials. A push, including a merge, builds the matching target, applies pending D1 migrations, deploys, and checks the live descriptor, Workbench and project authorization. You can also run the workflow manually on either branch. Each environment accepts deployments only from its assigned branch.

Use [`wrangler.ci.toml`](wrangler.ci.toml) for hosted deployments; `wrangler.toml` is for local preview. Test has a separate Worker, D1 database, private R2 bucket, Durable Object namespace and project credentials. Production keeps its existing route and data. The two Workers use the same secret names; their values are managed separately in Cloudflare. Recurring deployments preserve these secrets.

Create a [Cloudflare API token](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/) scoped to the configured account and the `aigotowork.work` zone. Start with the **Edit Cloudflare Workers** template, include account **D1: Edit** for remote migrations, and retain **Workers Scripts: Edit**, **Workers Routes: Edit** and **Zone: Read**. Store the deploy token as an environment secret named `CLOUDFLARE_API_TOKEN` in [`development` and `production`](https://github.com/aigotowork/dancingai/settings/environments). Use the GitHub interface or run each command and enter the token at the hidden prompt:

```sh
gh secret set CLOUDFLARE_API_TOKEN --env development --repo aigotowork/dancingai
gh secret set CLOUDFLARE_API_TOKEN --env production --repo aigotowork/dancingai
```

Keep migrations compatible with the currently serving Worker: D1 migrations run before the code switches, and a Worker rollback does not roll back SQL.

## Enable the account console

Deploy the account Worker and let the workflow apply `0002_accounts.sql` to the environment's existing D1 database. The Worker continues to accept the legacy project tokens until the account console is enabled. Put a distinct initial password in the Cloudflare Worker secret `DANCINGAI_ADMIN_PASSWORD` for each environment. Keep the existing project manifest and secret values during initialization so that project IDs, tokens and storage continue to work.

Use the environment's `/ui/` to sign in with username `admin`. Check that the existing projects are visible and their legacy credentials still work. Delete the bootstrap secret after the first successful sign-in: the account and password are stored in D1. Updating or re-adding the bootstrap binding does not reset an existing administrator's password. Use the console's password change flow for that.

## Bootstrapping a new hosted Worker

For a new installation, keep a separate config beside the local one, for example the ignored `wrangler.production.local.toml`. Select the production account and set `PUBLIC_ORIGIN` to the exact HTTPS origin with a matching Worker custom domain or route. Replace the placeholder D1 ID/name and the R2 bucket name. Keep the R2 bucket private and retain the four binding names: `FEEDBACK_DB`, `FEEDBACK_BYTES`, `FEEDBACK_WRITES`, and `ASSETS`. Keep the Durable Object class migration and the D1 migration directory. Wrangler applies Durable Object migrations with the Worker version; D1 migrations are separate.

Copy `deploy/cloudflare/wrangler.toml` to `deploy/cloudflare/wrangler.production.local.toml`. Use a new Worker name and empty D1/R2 resources for v5. For a Worker custom domain, add `routes = [{pattern = "feedback.example.com", custom_domain = true}]` at the top level, and set `PUBLIC_ORIGIN` to `https://feedback.example.com`. Keep `workers_dev` and `preview_urls` off if the custom domain is the only intended route. Set `account_id` to the selected account ID.

Configure `PROJECTS_CONFIG` with the server identity and projects. Each project has an `id`, `name`, optional `status` and `allowedOrigins`, and `credentials.submit` and `credentials.manage` containing Worker secret **names**. Keep Native Inspection and publish credentials unconfigured. Keep server and project IDs stable: together they select the data namespace and coordination object. Store the matching secret values in a mode `0600` JSON file outside the checkout, as an object keyed by the names in `PROJECTS_CONFIG`.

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

The dry run compiles the Worker and checks the bundle without uploading. The next command applies the SQL migration to the exact bound D1 database; deployment attaches the Worker, Assets and Durable Object. After deployment, open the project Workbench at `https://feedback.example.com/projects/feedback/ui/`, sign in with a manage token, submit a file and read it back. Keep the returned deployment ID. The local preview does not test the production account, TLS or DNS.

## Behavior and limits

- The public locator does not enumerate private projects. Select an explicit project endpoint; its `service.json` and Portable discovery require a project bearer. The submit credential grants submission and lookup for its own requests. The manage credential grants project reads and permits submission, reply and status updates. A credential for one project grants no access to another.
- Native Inspection, live runtime connections, source retrieval and publication, and stable current observation are unavailable. The descriptor and discovery report the supported profile. Source coordinates already supplied as Feedback data may still appear in that Feedback.
- Upload each original through the binary attachment endpoint (up to 8 MiB per object), then submit only its resource reference. Feedback JSON writes are limited to 1 MiB and do not contain attachment data. Request JSON above 200,000 bytes is retained privately in R2 with the D1 journal pointing to it. D1 keeps resource metadata, upload receipts and Feedback receipts; R2 keeps originals. Material URLs use project authorization and contain no credentials. Context images upload separately under the same authority before Context import.
- Use separate request IDs for each upload and for Feedback. If upload acknowledgement is uncertain, check its original upload receipt. If the draft is abandoned, its uploaded objects remain private; there is no automatic reclamation. Back up both D1 and R2 to preserve complete recovery.
- Start protocol v5 with fresh D1, R2 and Durable Object state. Project URLs stay the same. The D1 project journal claims request IDs; larger original JSON lives privately in R2. The binary upload stores attachment bytes separately through the same project queue.
- A bounded Durable Object queue coordinates writes for this authority. D1 and R2 do not share a transaction. If a response is lost, retain the original request and use its existing lookup before taking further action. An uncertain outcome is never automatically replayed. Context imports retain their own canonical result and do not acquire a Portable Feedback request ID.
