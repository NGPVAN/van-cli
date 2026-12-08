# van-cli

> **Note:** This project is experimental and under active development, with significant improvements planned throughout 2026. Expect APIs and behavior to evolve. We'd love to hear how you're using it and any feedback you have — please send a note to [sunil.sadasivan@ngpvan.com](mailto:sunil.sadasivan@ngpvan.com).

A CLI wrapper for the NGP VAN API.

## Requirements

- Node.js 24.22.1+ (current Active LTS; Node.js 20 reached EOL on 2026-04-30). 24.22.1 is the minimum for security reasons: earlier 24.x releases are missing the October 2026 Node.js security fixes, so upgrade if you are on one.
- `van auth login`, the `VAN_API_KEY` environment variable, or a profile in `~/.van/config`
- Optional `VAN_APP_NAME` (defaults to `default_user`)

## Setup

Pick one of the following. If multiple are present, an account from `van auth login` (see [Logging in](#logging-in)) is used first, then `--profile` flag > `VAN_PROFILE` env > `VAN_API_KEY` env > the `[default]` profile in `~/.van/config` (or `VAN_CONFIG_PATH`).

### Option 1: Environment variables

```bash
export VAN_API_KEY="your-api-key|1"
export VAN_APP_NAME="your-app-name"

# If the database mode suffix is omitted, van-cli assumes MyCampaign (|1)
export VAN_API_KEY="your-api-key"
```

### Option 2: `van config add`

```bash
van config add mycommittee --api-key "your-api-key|1" --app-name "your-app-name"

# Use it for a single command
van people find --lastName Smith --profile mycommittee

# Or promote it to the [default] section
van config set-default mycommittee
```

`van config add` keeps the API key in the OS secret store (macOS Keychain, Windows DPAPI, or Linux Secret Service via `secret-tool`) and writes only a reference such as `api_key_store = os:<id>` to the config file. Without a secret store, the key is written to the file. A reference only works on the machine and user account that stored the key, so on a new machine run `van config add` again.

### Option 3: Edit `~/.van/config` directly

Create `~/.van/config`. An `api_key` typed into this file is moved into the OS secret store the first time it's used. Files named by `VAN_CONFIG_PATH` are never rewritten, since they may be shared:

```ini
[default]
api_key = your-api-key|1
app_name = your-app-name

[profile mycommittee]
api_key = your-other-api-key|1
app_name = your-app-name
```

## Quickstart: Install and Run the CLI

```bash
# 1) Install dependencies
npm ci

# 2) Build the TypeScript source
npm run build

# 3) Expose the `van` command globally from this repo
npm link

# 4) Set required auth variables in your shell
export VAN_API_KEY="your-api-key|1"
export VAN_APP_NAME="your-app-name"

# or save a profile with: van config add default --api-key "your-api-key|1"

# 5) Confirm the CLI is available
van --help
```

If you prefer to skip `npm link`, you can run the CLI directly from the repo:

```bash
node bin/cli.js --help
```

## Shell completion

Enable tab completion by sourcing the generated script:

```bash
# zsh
eval "$(van completion zsh)"

# bash
eval "$(van completion bash)"
```

To make it persistent, add the command for your shell to `~/.zshrc` or `~/.bashrc`.

## Config files

van-cli reads `VAN_CONFIG_PATH` when set, and `~/.van/config` otherwise. It never reads a `.van/config` from the current directory, so a cloned repository can't supply its own API key. For a project-specific file, point `VAN_CONFIG_PATH` at it.

Example:

```ini
[default]
api_key = your-api-key|1
app_name = your-app-name

[profile prod]
api_key = your-prod-api-key
app_name = prod-app
```

If an API key omits the mode suffix, van-cli assumes MyCampaign (`|1`).

## Logging in

`van auth login` signs in with your ActionID account and stores the session in the OS secret store. A VAN token lasts 4 hours, but the CLI asks VAN again whether you still have CLI access once the last check is 5 minutes old. If an admin turns off CLI access for the committee, or for you, the CLI shows the admin's message and stops within about 5 minutes. If VAN can't be reached, the CLI keeps using the current token until it expires.

`VAN_LOGIN_URL` overrides the login server (default `https://api.securevan.com`). It must use HTTPS.

## Where credentials are stored

| What | Where |
| --- | --- |
| Login tokens (refresh, access, and VAN tokens) | The OS secret store: macOS Keychain, Linux Secret Service (`secret-tool`), or on Windows `~/.van/secrets.json` encrypted with DPAPI for your user account |
| Account details (user, committee, token expiry) | `~/.van/credentials.json`, with no tokens in it |
| API keys from `van config add` | The OS secret store, referenced from `~/.van/config` |

Without a secret store (for example, a Linux server without `secret-tool`), tokens and keys are written to those files instead, readable only by your user. `van auth logout` revokes the refresh token and deletes the stored tokens; `van config remove` deletes a stored API key.

Any program running as your user can read the secret store, including AI assistants you let run the CLI, so only grant that access to tools you trust.

## Scripts

```bash
npm run build
npm test
npm run test:coverage
```

## CLI usage

```bash
van people find --firstName Jane --lastName Doe --top 10 --pretty
van people find --city "Falls Church" --stateOrProvince VA --lastName Smith --top 10 --pretty
van people quick-search --name "John Smith" --top 10 --pretty
van api-key-profiles --pretty
van saved-lists list --top 100
van saved-lists list --folderId 12 --text "Door knock"
van folders list --writableOnly
van export-jobs export-job-types --pretty
van export-jobs create --savedListId 12345 --webhookUrl https://example.com/van-hook --surveyQuestionIds 12,34
van export-jobs get 98765
van changed-entity-exports resources --pretty
van changed-entity-exports create --resourceType Contacts --dateChangedFrom 2026-10-01 --requestedFields Prefix,DateCreated
van changed-entity-exports get 98765 --fields exportJobId,jobStatus,files
van custom-fields list --fields customFieldId,customFieldName,customFieldTypeId
van custom-fields set-value --vanId 101234 --customFieldId 157 --value 42
van custom-fields set-values --vanId 101234 --values 157=42,158=7,160=
```

## Resource support

This package exposes resources through the TypeScript client (`VanApi`) and also ships a CLI (`van`).

### SDK support (full resource surface)

```ts
import { VanApi } from 'van-cli';

const van = new VanApi({ apiKey: process.env.VAN_API_KEY! });
```

- `people`: `get`, `list`, `quickSearch`, `findOrCreate`, `create`, `update`, `delete`, `getAll`
- `activistCodes`: `list`, `get`
- `surveyQuestions`: `list`, `get`
- `events`: `list`, `get`, `create`, `update`, `delete`
- `savedLists`: `list`, `get`
- `exportJobs`: `listExportJobTypes`, `get`, `create`
- `folders`: `list`, `get`
- `canvassResponses`: `create`, `list`, `inputTypes`, `resultCodes`, `contactTypes`
- `contributions`: `list`, `get`, `create`, `update`
- `designations`: `list`, `get`
- `signups`: `list`, `get`, `create`, `update`, `delete`
- `notes`: `list`, `get`, `create`, `update`, `delete`, `categories`
- `scores`: `list`, `get`, `getByPerson`
- `customFields`: `list`, `get`, `getPersonValue`, `setPersonValue`, `setPersonValues`
- `codes`: `supportedEntities`, `list`, `get`, `isDuplicateName`, `create`, `update`, `delete`
- `targets`: `list`, `get`, `create`, `update`, `delete`, `getPeople`, `addPerson`, `removePerson`, `getAll`
- `stories`: `get`, `create`
- `targetedEmails`: `list`, `get`
- `bulkImport`: `list`, `listJobs`, `getJob`, `createJob`, `uploadData`, `startJob`, `cancelJob`, `getJobResults`, `getJobErrors`, `getAllJobs`
- `changedEntityExportJobs`: `listResources`, `listFields`, `listChangeTypes`, `get`, `create`
- `locations`: `list`, `get`, `create`, `findOrCreate`, `delete`
- `eventTypes`: `list`, `get`
- `supporterGroups`: `list`, `get`, `create`, `addPerson`, `removePerson`, `delete`
- `apiKeyProfiles`: `get`

### CLI support (current command coverage)

The CLI currently implements a subset of SDK methods:

- `people`: `expand-fields`, `get`, `list`, `quick-search`, `find-or-create`, `create`, `update`, `delete`
- `activist-codes`: `list`, `get`
- `survey-questions`: `list`, `get`
- `events`: `list`, `expand-fields`, `get`, `create`, `update`, `delete`, `event-types`
- `saved-lists`: `list`, `get`
- `export-jobs`: `export-job-types`, `get`, `create`
- `folders`: `list`, `get`
- `canvass-responses`: `create`, `list`, `input-types`, `result-codes`, `contact-types`
- `notes`: `list`, `get`, `create`, `update`, `delete`, `categories`
- `codes`: `list`, `get`, `supported-entities`, `is-duplicate-name`, `create`, `update`, `delete`, `expand-fields`
- `contributions`: `list`, `get`, `create`, `update`
- `designations`: `expand-fields`, `list`, `get`
- `signups`: `list`, `create`, `update`, `delete`
- `scores`: `list`, `get`, `get-by-person`
- `stories`: `get`, `create`
- `custom-fields`: `list`, `get`, `get-value`, `set-value`, `set-values`
- `locations`: `list`, `get`, `create`, `find-or-create`, `delete`
- `targeted-emails`: `list`, `get`
- `bulk-import`: `list`
- `changed-entity-exports`: `resources`, `fields`, `change-types`, `get`, `create`
- `supporter-groups`: `list`, `get`, `create`, `add-person`, `remove-person`, `delete`
- `targets`: `list`, `get`, `subgroup`
- `api-key-profiles`

## Robustness features

- Retries on transient VAN errors (`429`, `5xx`) with exponential backoff
- Consistent typed API errors (`VanApiError`)
- Request paths are checked before sending: a path segment of `.` or `..`, or an encoded `/`, `?` or `#`, fails with `VanValidationError`, so an ID can't redirect a call to another endpoint
- Pagination helpers (`getPaginated`, `getAllPaginated`)
- Built-in shell completion generator (`van completion zsh|bash`)
- Jest coverage thresholds enforced in CI (`jest.config.cjs`)
