# taboor

*taboor (طابور) is Arabic for "queue".*

Fail CI when a job payload change would break jobs still waiting in your BullMQ queue.

## Usage
Export your Zod 4 schemas, keyed by job name (see `examples/jobs.ts`), and use the same schemas in your producers and workers.

```bash
npx taboor snapshot --jobs src/jobs.ts   # commit jobs.snapshot.json
npx taboor check --jobs src/jobs.ts      # exit 0 ok, 1 breaking, 2 error
```

Update the snapshot only after the change is deployed.

`--mode rolling` (default) assumes old and new workers run together. `--mode drain-old` only checks that new workers can read queued jobs.

## Limits
- Zod 4 only.
- Unions and constraint changes are flagged for manual review, so expect some false positives.
- `.refine()` and `.transform()` logic is not visible to the check.
