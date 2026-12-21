# taboor

See which jobs will get stuck in your BullMQ queue **before** you deploy.

_taboor (طابور) is Arabic for "queue"._

## Why

You add a required field, deploy, and jobs queued a minute ago start failing.
taboor compares your job schemas with the last saved version and tells you first:

```
  email.send
  old jobs  ■ ■ ■ ──✕  new worker
      locale: required field added

  stuck: 1 of 1. Don't deploy yet.
```

## Install

```bash
npm install -D taboor
```

Requires Node 20+ and Zod 4.2+.

## Usage

**1. Export your schemas, keyed by job name** (`src/jobs.ts`):

```ts
import { z } from "zod";

export default {
  "email.send": z.object({ to: z.string() }),
};
```

Use the same schemas in your producers and workers.

**2. Save the current shape and commit the file:**

```bash
npx taboor snapshot --jobs src/jobs.ts
```

**3. Check your changes before deploying:**

```bash
npx taboor check --jobs src/jobs.ts
```

After the change is deployed, run `snapshot` again.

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

| Option       | Default              |
| ------------ | -------------------- |
| `--jobs`     | `jobs.ts`            |
| `--snapshot` | `jobs.snapshot.json` |
| `--mode`     | `rolling`            |

- `rolling`: old and new workers run side by side.
- `drain-old`: all workers restart at once, so only already queued jobs matter.

Exit codes: `0` ok, `1` breaking change, `2` error.

## In CI

```yaml
- run: npm ci
- run: npx taboor check --jobs src/jobs.ts
```

## Limits

- Unions and constraint changes (such as `min` or `max`) are flagged for manual review.
- `.refine()` and `.transform()` logic is not checked.

## License

MIT
