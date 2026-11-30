// T053 (FR-082): concurrency check on the hosted TEST project with two real sessions.
//   1. Two deposits that each fit alone but not together: exactly one succeeds (the cap locks the quote row).
//   2. Two confirmations of the same pending cheque: exactly one succeeds, one event is written.
// The winning cheque is then reversed, so the job's balance is unchanged (the history stays, as designed).
//
// Usage: cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/concurrency-check.mjs
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { assertTestTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OWNER = "owner.atlas@demo.artissant.test";

function connectionString() {
  const { testRef } = loadEnvironments();
  const pooler = readFileSync(join(root, "supabase", ".temp", "pooler-url"), "utf8").trim();
  assertTestTarget(
    { "test.projectRef": testRef, "supabase/.temp/pooler-url": pooler },
    { context: "concurrency" },
  );
  const url = new URL(pooler);
  url.password = process.env.SUPABASE_TEST_DB_PASSWORD ?? "";
  if (!url.password) throw new Error("SUPABASE_TEST_DB_PASSWORD is not set.");
  return url.toString();
}

const cs = connectionString();
const admin = new pg.Client({ connectionString: cs, ssl: { rejectUnauthorized: false } });
await admin.connect();
const { rows: users } = await admin.query("select id from auth.users where email = $1", [OWNER]);
const userId = users[0].id;
const { rows: jobs } = await admin.query(
  `select q.id, coalesce(q.current_contract_amount, q.total)
            - coalesce((select sum(p.amount) from public.payments p where p.quote_id = q.id and p.payment_type = 'deposit'
                        and p.status in ('pending','collected')), 0) as remaining
     from public.quotes q
    where q.company_id = (select company_id from public.profiles where id = $1)
      and q.status = 'accepted' and q.quote_type <> 'amendment' and q.archived_at is null
      and not exists (select 1 from public.invoices i where i.quote_id = q.id and i.cancelled_at is null)
    order by 2 desc limit 1`,
  [userId],
);
if (!jobs.length || Number(jobs[0].remaining) < 10)
  throw new Error("No accepted Atlas job with room for a deposit.");
const quoteId = jobs[0].id;
const amount = Math.round(Number(jobs[0].remaining) * 0.6 * 1000) / 1000;

async function session() {
  const c = new pg.Client({ connectionString: cs, ssl: { rejectUnauthorized: false } });
  await c.connect();
  await c.query("begin");
  await c.query(
    "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
    [JSON.stringify({ sub: userId, role: "authenticated", email: OWNER }), userId],
  );
  await c.query("set local role authenticated");
  return c;
}

async function race(sqlText, params) {
  const a = await session();
  const b = await session();
  const ra = await a.query(sqlText, params).then(
    (r) => ({ ok: true, r }),
    (e) => ({ ok: false, e }),
  );
  // b blocks on a's row lock until a commits.
  const pb = b.query(sqlText, params).then(
    (r) => ({ ok: true, r }),
    (e) => ({ ok: false, e }),
  );
  await new Promise((r) => setTimeout(r, 1500));
  await a.query(ra.ok ? "commit" : "rollback");
  const rb = await pb;
  await b.query(rb.ok ? "commit" : "rollback");
  await a.end();
  await b.end();
  return [ra, rb];
}

let failures = 0;
const check = (label, cond, extra = "") => {
  console.log(`${cond ? "ok  " : "FAIL"} ${label}${extra ? ` (${extra})` : ""}`);
  if (!cond) failures++;
};

// 1. Deposits beyond the remaining amount.
const dep = await race(
  "select public.record_quote_deposit($1, $2, current_date, 'cheque', 'T053', 'T053-CHQ', 'TEST', current_date + 30) as id",
  [quoteId, amount],
);
const winners = dep.filter((x) => x.ok);
check("exactly one concurrent deposit succeeds", winners.length === 1);
check(
  "the other is refused on the cap",
  !dep[1].ok && dep[1].e.detail === "amount_exceeds_remaining",
  dep[1].e?.detail,
);
const paymentId = winners[0]?.r.rows[0].id;

// 2. Two confirmations of the same pending cheque.
const before = await admin.query(
  "select count(*)::int n from public.document_events where document_id = $1",
  [paymentId],
);
const conf = await race("select public.confirm_payment_collection($1, current_date)", [paymentId]);
check("exactly one confirmation succeeds", conf.filter((x) => x.ok).length === 1);
check(
  "the second sees the cheque already collected",
  !conf[1].ok && conf[1].e.detail === "payment_not_pending",
  conf[1].e?.detail,
);
const after = await admin.query(
  "select count(*)::int n from public.document_events where document_id = $1",
  [paymentId],
);
check(
  "one confirmation event written",
  after.rows[0].n - before.rows[0].n === 1,
  `${after.rows[0].n - before.rows[0].n}`,
);

// Clean-up: reverse the collected test cheque so the job's money is unchanged.
const c = await session();
await c.query("select public.reverse_payment($1, 'T053 concurrency check', null)", [paymentId]);
await c.query("commit");
await c.end();
await admin.end();
console.log(failures ? `${failures} check(s) failed` : "all concurrency checks passed");
process.exit(failures ? 1 : 0);
