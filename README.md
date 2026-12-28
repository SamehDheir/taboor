# taboor

See which jobs will get stuck in your BullMQ queue **before** you deploy.

_taboor (طابور) is Arabic for "queue"._

## Why

You add a required field, deploy, and jobs queued a minute ago start failing.

Taboor compares your job schemas with saved snapshots and tells you first:

```text
  email.send
  old jobs  ■ ■ ■ ──✕  new worker
      locale: required field added

  stuck: 1 of 1. Don't deploy yet.
```

## Demo

See Taboor in action: clean schema checks, new job warnings, and breaking changes detected before deployment.

![Taboor CLI Demo showing clean checks, warnings, and breaking changes](./assets/taboor-demo.gif)

## Install

```bash
npm install -D taboor
```

Requires Node.js 22+ and Zod 4.2+.

## Usage

**1. Export your schemas, keyed by job name** (`src/jobs.ts`):

```ts
import { z } from "zod";

export default {
  "email.send": z.object({ to: z.string() }),
};
```

Use the same schemas in your producers and workers.

### Single Snapshot Workflow

```bash
npx taboor snapshot --jobs src/jobs.ts
```

**3. Check your changes before deploying:**

```bash
npx taboor check --jobs src/jobs.ts
```

After deploying a compatible change, update the saved snapshot again.

This workflow preserves the existing single-snapshot behavior.

### Historical Snapshots

Taboor also supports multiple historical snapshots. This is useful when old jobs remain in your BullMQ queue and may be retried after several deployments.

**1. Create a historical snapshot:**

```bash
npx taboor snapshot \
  --jobs src/jobs.ts \
  --history-dir .taboor/history \
  --snapshot-id v1.0.0
```

**2. Save another snapshot after a subsequent deployment:**

```bash
npx taboor snapshot \
  --jobs src/jobs.ts \
  --history-dir .taboor/history \
  --snapshot-id v1.1.0
```

Each snapshot is stored as a separate JSON file:

```text
.taboor/
└── history/
    ├── v1.0.0.json
    └── v1.1.0.json
```

**3. Check the current schemas against historical snapshots using rolling mode:**

```bash
npx taboor check \
  --jobs src/jobs.ts \
  --history-dir .taboor/history \
  --mode rolling
```

Taboor checks all retained historical snapshots and reports the source snapshot responsible for each compatibility issue.

**Drain-old mode:**

```bash
npx taboor check \
  --jobs src/jobs.ts \
  --history-dir .taboor/history \
  --mode drain-old
```

### Historical Snapshot Retention

Taboor uses manual retention.

- Every valid JSON snapshot in the configured history directory participates in compatibility checks.
- Snapshots are never deleted automatically.
- Users are responsible for removing old snapshots when no retained or retryable jobs depend on them.
- Historical snapshots are regular JSON files and can be tracked in Git.
- Taboor does not automatically execute Git operations.
- Corrupted or unsupported `.json` snapshots cause checks to fail instead of being silently skipped.

**Important:** Create snapshots in deployment order. Historical snapshots are ordered by their `createdAt` timestamp. If timestamps are identical, snapshot IDs provide a deterministic tie-breaker. Do not rely on semantic version sorting to determine deployment order.

## What it catches

| Change                          | Result                            |
| ------------------------------- | --------------------------------- |
| Required field added or removed | fails                             |
| Optional or default field added | passes (except on strict objects) |
| Field type changed              | fails                             |
| Enum values added or removed    | fails                             |
| Job removed                     | fails                             |
| New job                         | warning: deploy workers first     |

## Options

| Option                      | Default              | Description                                    |
| --------------------------- | -------------------- | ---------------------------------------------- |
| `--jobs <file>`             | `jobs.ts`            | Jobs schema file                               |
| `--snapshot <file>`         | `jobs.snapshot.json` | Legacy snapshot file                           |
| `--history-dir <directory>` | —                    | Historical snapshots directory                 |
| `--snapshot-id <id>`        | —                    | Historical snapshot ID (snapshot command only) |
| `--mode <mode>`             | `rolling`            | Compatibility mode                             |

### Modes

**Single Snapshot Workflow**

- `rolling`: old and new workers run side by side.
- `drain-old`: all workers restart at once, so only already queued jobs matter.

**Historical Snapshot Workflow**

- `rolling`: checks backward compatibility against all retained historical snapshots and forward compatibility against the latest historical snapshot. New-job warnings are reported once.
- `drain-old`: checks backward compatibility against all retained historical snapshots. Forward compatibility issues and new-job warnings are ignored because old workers are expected to stop running.

### Help and Version

Display CLI usage:

```bash
npx taboor --help
```

Or use the shorthand:

```bash
npx taboor -h
```

Display the installed package version:

```bash
npx taboor --version
```

Or use the shorthand:

```bash
npx taboor -v
```

### Exit Codes

| Code | Meaning                            |
| ---- | ---------------------------------- |
| `0`  | Compatible or warnings only        |
| `1`  | Breaking changes detected          |
| `2`  | Invalid arguments or runtime error |

## In CI

For the legacy single-snapshot workflow:

```yaml
- run: npm ci
- run: npx taboor check --jobs src/jobs.ts
```

For historical compatibility checks:

```yaml
- run: npm ci
- run: npx taboor check --jobs src/jobs.ts --history-dir .taboor/history --mode rolling
```

Make sure the historical snapshot files are available in the CI checkout.

## Limits

- Unions and constraint changes (such as `min` or `max`) are flagged for manual review.
- `.refine()` and `.transform()` logic is not checked.
- Historical compatibility depends on the snapshots retained in the configured directory. Taboor does not inspect Redis or determine whether old BullMQ jobs still exist.
- A historical snapshot only represents the schema captured when it was created.

## License

MIT
