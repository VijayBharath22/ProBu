# PostgreSQL migrations

Run `pnpm db:generate` after an approved schema change. Commit reviewed SQL
and Drizzle metadata together. Apply reviewed migrations with `pnpm db:migrate`
using `DATABASE_URL_DIRECT` and the intended PostgreSQL database.

The first migration contains the four Better Auth tables. To reproduce the
upstream schema for comparison without replacing ProBu’s tracked schema, run
the pinned CLI from the root and generate to a scratch path.

```sh
pnpm --filter @probu/api exec auth generate --config scripts/auth-schema.ts --adapter drizzle --dialect postgresql --output /tmp/probu-auth-schema.ts --yes
```

ProBu adds provider identity uniqueness and session and verification expiry
indexes to the generated baseline. Keep applied migrations immutable.
