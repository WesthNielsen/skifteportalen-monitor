# Skifteportalen API change monitor

A scheduled GitHub Actions job that sends Discord notifications when Skifteportalen's
[API documentation page](https://domstoldk.euwest01.umbraco.io/selvbetjening/blanketter-og-vejledninger/minskiftesagdk/api-tilslutning-til-skifteportalen/)
or its linked documents change.

## What it watches

- Article text, announcements, deprecations, release dates, link destinations and titles.
- All downloadable article links, including YAML specs, PDFs, integration guides,
  and empty legacy CMS anchors. Collapsed accordion content is included.
- SHA-256 hashes of downloaded bytes, detecting files replaced at the same URL.
- Added/removed links and documents becoming unavailable (404/410) or recovering.

Navigation, footer, scripts, cookie banners, styling and whitespace are excluded
from the article comparison.
The first successful run sends a setup confirmation and establishes the baseline.
Unchanged runs send nothing. Update alerts include document links and bounded
article, PDF text and YAML text diffs; they do not perform semantic OpenAPI
compatibility analysis. YAML diffs preserve indentation and report textual
changes, including formatting and comments.

Optionally, an AI-generated summary follows the raw change messages. It is
based only on the reported excerpts, can be inaccurate, and is not a
compatibility assessment; verify it against the raw changes and source documents.

PDF diffs compare extracted text, not the original files. Scanned pages, images,
form fields, formatting and metadata may not be reflected. An alert says when
text is unavailable or unchanged despite a byte-level change. Diffs show up to
24 changed lines per document, with long lines shortened. PDF and YAML text
files can be compared in the state branch's commit history.

Existing hash-only snapshots acquire PDF and YAML text on the next successful
check. Changes occurring before that check cannot be compared against the old
document: the monitor never saved its text. The new text is saved for subsequent
comparisons.

## Run on GitHub Actions

The workflow in [monitor.yml](./.github/workflows/monitor.yml) runs daily at
**08:07 and 15:07 Copenhagen time**, in winter (CET) and summer (CEST) alike.
GitHub Actions cron only supports UTC, so the workflow schedules both possible
UTC hours for each slot and the monitor skips the run whose cron does not match
the current Copenhagen offset, logging
`Skipping the duplicate Copenhagen daylight-saving schedule`. The workflow can
also be started manually from the repository's **Actions** tab; manual runs are
never skipped. GitHub scheduled workflows may be delayed during busy periods,
so this is not an exact-time alerting service.

1. Push this project to a GitHub repository. A public repository is eligible for
   free standard GitHub-hosted runner usage.
2. In Discord, create a channel webhook under **Edit Channel → Integrations →
   Webhooks**.
3. In the repository, open **Settings → Secrets and variables → Actions** and
   add this **repository secret**:

   | Secret name | Value |
   | --- | --- |
   | `DISCORD_WEBHOOK_URL` | Discord webhook URL |

   Never put the secret values in workflow files, source code, or commits.
4. In **Settings → Actions → General**, make sure workflows are allowed to run.
   The workflow grants its `GITHUB_TOKEN` write access to repository contents so
   it can maintain the state branch. Protect the default branch and only merge
   trusted workflow changes: anyone able to modify and run the workflow could
   potentially expose its secrets.
5. Open **Actions → Skifteportalen monitor → Run workflow** to verify the setup.
   The first successful run sends a setup confirmation and establishes the
   baseline. Check the run's logs for `Skifteportalen monitor: initialized`.
   The workflow creates the `monitor-state` branch and snapshot file
   automatically.

Once the Actions workflow is verified, disable or delete the old Render cron
service to avoid duplicate alerts. The workflow serializes its own scheduled
and manual runs.

### Optional OpenAI summaries

Set up [OpenAI workload identity federation for GitHub Actions](https://developers.openai.com/api/docs/guides/workload-identity-federation/github-actions)
to enable summaries without a long-lived API key:

1. In OpenAI, create a project service account with permission to make model
   requests. Create an OIDC workload identity provider with issuer
   `https://token.actions.githubusercontent.com` and audience
   `https://api.openai.com/v1`, using GitHub OIDC discovery.
2. Create a mapping to that service account. Restrict its claims to this
   repository, your default branch, and this workflow, for example:

   | Claim | Example value (replace repository and branch) |
   | --- | --- |
   | `repository` | `owner/repo` |
   | `ref` | `refs/heads/main` |
   | `workflow_ref` | `owner/repo/.github/workflows/monitor.yml@refs/heads/main` |

   Use exact values matching the actual workflow token; restrict permissions
   to `api.model.request` where supported. Protect the trusted branch and workflow.
3. In GitHub **Settings → Secrets and variables → Actions → Variables**, add
   `OPENAI_IDENTITY_PROVIDER_ID` and `OPENAI_SERVICE_ACCOUNT_ID` with the IDs
   from OpenAI. Optionally set `OPENAI_WIF_AUDIENCE` if you configured a
   different audience; otherwise the above audience is used.
4. The workflow requests short-lived GitHub and OpenAI tokens only when there
   are changes to summarize. Both IDs are needed; a partial configuration
   produces a summary failure warning on a changed run. Verify with a real
   change and check the Actions logs and Discord message.

The workflow no longer uses the `OPENAI_API_KEY` GitHub secret. If you had set
one, revoke the old key and remove the secret after verifying federation.

### State storage and cost

The current comparison baseline is stored on a dedicated `monitor-state` branch.
`.monitor-state/snapshot.json` contains the article and document metadata, and
`.monitor-state/documents/` contains YAML files and extracted PDF text. The
file names include a hash of the source URL to distinguish documents with the
same name. The workflow creates the branch on its first successful run, then
commits an updated snapshot on every successful check, even when nothing changes.
The snapshot and document files are updated in one commit; unchanged document
files are reused. Existing inline PDF text is migrated on the next successful
check.
`checkedAt` records the latest successful check; `lastChangedAt` records when
the monitor last detected a content change. It is `null` until a change is
observed, including for existing snapshots without this field. Unchanged checks
preserve `lastChangedAt` and do not send Discord notifications. Failed checks
do not advance either timestamp.

These commits provide a visible heartbeat, but are not a guarantee against
GitHub's public-repository inactivity policy.

Git retains earlier versions in the branch's commit history. The state contains
public article and document text, URLs, hashes, statuses and check time, but no
credentials or original PDF files. The snapshot is capped below GitHub's 1 MB
Contents API response limit; each document text file is capped at 15 MiB.
Delete the `monitor-state` branch only if you intentionally want to reset the
baseline.

The hosted workflow uses GitHub's automatically provided `GITHUB_TOKEN` with
`contents: write`; no personal access token, external database, or artifact
retention is needed. Optional summaries require the Actions variables above.

Standard GitHub-hosted runners are free for public repositories. Check GitHub's
[Actions billing documentation](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
for current terms.

If summaries are configured, changed runs send the reported change
excerpts (including public document text and links) to OpenAI's Responses API
using `gpt-6-luna`; initialization and unchanged runs make no OpenAI request.
The input is capped at 30,000 Unicode characters and output at 500 tokens; the
summary explicitly flags truncated input. OpenAI usage is billed separately;
see [OpenAI pricing](https://openai.com/api/pricing/). The request disables
Responses API storage (`store: false`); consult OpenAI's data policies for
other retention terms.

### Failure behavior

- Network requests time out after 30 seconds; downloads are capped at 15 MiB each.
  Safe reads retry up to three times on network failures, HTTP 429 or 5xx.
  State writes are not retried automatically to avoid duplicate or conflicting
  commits. Documents are fetched sequentially.
- Linked documents returning 404/410 are recorded and reported, including those
  already unavailable on initialization. Other download failures, empty/HTML
  document responses, missing article/spec sections and corrupt stored state fail
  the run without replacing the baseline.
- PDFs are limited to 200 pages for text extraction. Invalid, encrypted, or
  otherwise unreadable PDFs fail the check rather than silently losing a diff.
- YAML files must be valid UTF-8. Missing or corrupt stored text fails the check;
  concurrent state branch updates also fail rather than overwrite a baseline.
- All raw change messages must reach Discord before the baseline advances. Discord
  rate limits are retried; ambiguous network/server errors are not immediately
  retried because the message may already have arrived.
- An OpenAI or summary delivery failure is logged and a Discord warning is
  attempted. The baseline still advances after raw changes are delivered, even
  if the warning also fails; the missed summary is not retried. OpenAI requests
  are not retried automatically.
- Delivery is **at least once**, not exactly once. Partial delivery, interruption
  or a failed baseline update after delivery can cause duplicate alerts next run.
- Failures exit nonzero and appear in the GitHub Actions run logs; the job also
  attempts a Discord failure alert when configuration is valid. Discord outages
  or invalid credentials can prevent that alert.
- Discord mentions are disabled, link embeds are suppressed, and long messages
  are split below Discord's 2,000-character limit.

Keep tokens in GitHub Actions secrets (or local environment variables). Never
commit a populated `.env`.

## Local development

Requires [Bun](https://bun.sh/) 1.4.2 or newer. The GitHub Actions workflow pins
Bun 1.4.2. Node.js and npm are not required for local development.

```sh
bun install --frozen-lockfile
bun run check
bun run test
bun run build
```

Commit [bun.lock](./bun.lock) alongside dependency changes. Use `bun add` or
`bun add --dev` to update dependencies; GitHub Actions installs from the frozen
lockfile.

Check the real page and every linked document without credentials, state writes,
or Discord messages:

```sh
bun run check:live
```

Compare changed monitored documents in VS Code's diff viewer, without
switching branches:

```sh
bun run diff
```

This fetches the `monitor-state` branch, takes its most recent commit that
changed `.monitor-state/documents/`, and opens an old/new VS Code diff for
every changed document. Documents republished at a new URL (for example
`sagshylde-dist-oas-255` to `sagshylde-dist-oas-320`) are matched to a
predecessor by name; when several predecessors are plausible, an interactive
prompt lets you choose (documents whose link was removed in the same update
are suggested first). Pass a commit hash from the `monitor-state` history to
inspect an older update: `bun run diff <commit>`. The extracted files are
written to a temporary folder; the diffs are textual and do not assess API
compatibility.

To run the actual monitor locally, copy [.env.example](./.env.example) to `.env`,
set the Discord webhook and repository name, and provide a fine-grained GitHub
token scoped to that repository with **Contents: read and write** permission as
`MONITOR_GITHUB_TOKEN`. Optionally set `OPENAI_API_KEY` to enable summaries.
Set `MONITOR_BASE_SHA` to a commit SHA from
`git rev-parse HEAD`, then build and run:

```sh
bun run start
```

Bun automatically loads the local `.env` file. Tests run with Bun's test runner
using its `node:test` compatibility, fake HTTP responses, and an in-memory store;
they never send real Discord or OpenAI messages or require credentials.
