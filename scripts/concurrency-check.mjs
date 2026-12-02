// Concurrency check on the hosted TEST project with independent database sessions (FR-082, hardening B,
// subscriptions D15).
// Each scenario races two real connections; the first holds its transaction open while the second runs, so
// row locks, unique keys and the canonical lock order (quote -> invoice -> payment) are exercised for real.
//
// Everything runs in an isolated synthetic tenant created for this run (one owner, one customer, a few jobs)
// and removed at the end, so no QA user or demo record is touched. Clean-up runs even when a check fails.
//
// Usage: cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/concurrency-check.mjs
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { assertTestTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RUN = randomUUID().slice(0, 8);
const EMAIL = `concurrency-${RUN}@fixture.artissant.test`;
const HOLD_MS = 1500; // how long the first session keeps its transaction open
const TIMEOUTS = {
  connectionTimeoutMillis: 15_000,
  statement_timeout: 30_000,
  lock_timeout: 15_000,
};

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
const connect = async () => {
  const c = new pg.Client({
    connectionString: cs,
    ssl: { rejectUnauthorized: false },
    ...TIMEOUTS,
  });
  await c.connect();
  return c;
};
const watchdog = setTimeout(() => {
  console.error("[concurrency] aborted after 10 minutes");
  process.exit(2);
}, 10 * 60_000);
watchdog.unref();

const admin = await connect();
let userId;
let companyId;
// Synthetic platform operator for the subscription billing races (MFA session claimed in the JWT).
const operator = { id: randomUUID(), email: `operator-${RUN}@fixture.artissant.test`, aal: "aal2" };
let operatorCreated = false;

// An authenticated session (the synthetic owner by default), inside an open transaction.
async function session(as = { id: userId, email: EMAIL, aal: "aal1" }) {
  const c = await connect();
  await c.query("begin");
  await c.query(
    "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
    [JSON.stringify({ sub: as.id, role: "authenticated", email: as.email, aal: as.aal }), as.id],
  );
  await c.query("set local role authenticated");
  return c;
}

// Runs one statement as the owner and commits.
async function asOwner(sqlText, params = []) {
  const c = await session();
  try {
    const r = await c.query(sqlText, params);
    await c.query("commit");
    return r.rows;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}

const outcome = (p) =>
  p.then(
    (r) => ({ ok: true, rows: r.rows }),
    (e) => ({ ok: false, e }),
  );

// a runs and keeps its transaction open; b starts meanwhile (and usually blocks on a's locks).
async function race(sqlA, paramsA, sqlB = sqlA, paramsB = paramsA, as = undefined) {
  const a = await session(as);
  const b = await session(as);
  try {
    const ra = await outcome(a.query(sqlA, paramsA));
    const pb = outcome(b.query(sqlB, paramsB));
    await new Promise((r) => setTimeout(r, HOLD_MS));
    await a.query(ra.ok ? "commit" : "rollback");
    const rb = await pb;
    await b.query(rb.ok ? "commit" : "rollback");
    return [ra, rb];
  } finally {
    await a.end().catch(() => {});
    await b.end().catch(() => {});
  }
}

let failures = 0;
const check = (label, cond, extra = "") => {
  console.log(`${cond ? "ok  " : "FAIL"} ${label}${extra ? ` (${extra})` : ""}`);
  if (!cond) failures++;
};
const detail = (x) => (x.ok ? "ok" : x.e.detail || x.e.code);
const noDeadlock = (pair) => pair.every((x) => x.ok || x.e.code !== "40P01");

const LINES = (price) =>
  JSON.stringify([
    {
      description: "Porte (concurrency)",
      product_type: "portes",
      unit: "piece",
      quantity: 1,
      unit_price: price,
    },
  ]);

async function newQuote(price) {
  const [q] = await asOwner(
    `select (public.create_quote_with_lines($1, $2, 'Concurrency', null, null, 0, 0, 0, 19, auth.uid(),
             'initial', null, $3::jsonb)).id`,
    [companyId, customerId, LINES(price)],
  );
  return q.id;
}
async function accept(quoteId) {
  const [r] = await asOwner(
    "select (public.offer_quote_revision($1, 'whatsapp', current_date)).id",
    [quoteId],
  );
  await asOwner(
    "select public.record_quote_acceptance($1, current_date, 'in_person', 'Client (concurrency)')",
    [r.id],
  );
}
const one = async (sqlText, params) => (await admin.query(sqlText, params)).rows[0];

let customerId;
try {
  // ------------------------------------------------------------------ isolated tenant
  userId = randomUUID();
  await admin.query(
    `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                             raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
     values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, '', now(),
             '{"provider":"email","providers":["email"]}', '{"full_name":"Concurrency"}', now(), now())`,
    [userId, EMAIL],
  );
  [{ id: companyId }] = await asOwner("select public.create_company_with_owner($1) as id", [
    `Atelier concurrency ${RUN}`,
  ]);
  await admin.query(
    `update public.companies set tax_id = '0000000/A/M/000', legal_name = name, address = 'Sfax', default_tax = 19
     where id = $1`,
    [companyId],
  );
  [{ id: customerId }] = await admin
    .query(
      `insert into public.customers (company_id, name, phone, address, status, risk_level)
     values ($1, 'Client concurrency', '20000099', 'Sfax', 'active', 'low') returning id`,
      [companyId],
    )
    .then((r) => r.rows);

  // ------------------------------------------------------------------ 1. advances beyond the remaining amount
  const q1 = await newQuote(1000);
  await accept(q1);
  const remaining = Number(
    (await one("select total from public.quotes where id = $1", [q1])).total,
  );
  const share = Math.round(remaining * 0.6 * 1000) / 1000;
  const dep = await race(
    "select public.record_quote_deposit($1, $2, current_date, 'cheque', null, 'CHQ-1', 'BIAT', current_date + 30) as id",
    [q1, share],
  );
  check("1. exactly one of two over-cap advances succeeds", dep.filter((x) => x.ok).length === 1);
  check(
    "   the other is refused on the cap",
    detail(dep[1]) === "amount_exceeds_remaining",
    detail(dep[1]),
  );
  const chequeId = dep.find((x) => x.ok)?.rows[0].id;

  // ------------------------------------------------------------------ 2. two confirmations of one cheque
  const ev = "select count(*)::int n from public.document_events where document_id = $1";
  const before = (await one(ev, [chequeId])).n;
  const conf = await race("select public.confirm_payment_collection($1, current_date)", [chequeId]);
  check("2. exactly one confirmation succeeds", conf.filter((x) => x.ok).length === 1);
  check(
    "   the second sees it already collected",
    detail(conf[1]) === "payment_not_pending",
    detail(conf[1]),
  );
  check("   one confirmation event", (await one(ev, [chequeId])).n - before === 1);

  // ------------------------------------------------------------------ 3. two drafts from one accepted quote
  const q2 = await newQuote(2000);
  await accept(q2);
  const inv = await race("select (public.create_invoice_from_quote($1, current_date + 30)).id", [
    q2,
  ]);
  check("3. exactly one invoice draft per job", inv.filter((x) => x.ok).length === 1);
  check(
    "   the second is refused",
    ["invoice_exists", "23505"].includes(detail(inv[1])),
    detail(inv[1]),
  );
  const invoiceId = inv.find((x) => x.ok)?.rows[0].id;
  const total = Number(
    (await one("select total from public.invoices where id = $1", [invoiceId])).total,
  );

  // ------------------------------------------------------------------ 4. a retried request (same request id)
  const key = randomUUID();
  const retry = await race(
    "select (public.create_payment($1, 5, current_date, 'cash', null, null, null, null, $2)).id",
    [invoiceId, key],
  );
  check(
    "4. both deliveries of a retried payment succeed",
    retry.every((x) => x.ok),
  );
  check("   and return the same payment", retry[0].rows?.[0].id === retry[1].rows?.[0].id);
  check(
    "   recorded once",
    (await one("select count(*)::int n from public.payments where client_request_id = $1", [key]))
      .n === 1,
  );

  // ------------------------------------------------------------------ 5. two payments against one balance
  const big = Math.round((total - 5) * 0.6 * 1000) / 1000;
  const pay = await race(
    "select (public.create_payment($1, $2, current_date, 'transfer', null)).id",
    [invoiceId, big],
  );
  check(
    "5. exactly one of two over-balance payments succeeds",
    pay.filter((x) => x.ok).length === 1,
  );
  check(
    "   the other is refused on the balance",
    detail(pay[1]) === "amount_exceeds_remaining",
    detail(pay[1]),
  );

  // ------------------------------------------------------------------ 6. collection undo during another payment
  const [{ id: chq2 }] = await asOwner(
    "select (public.create_payment($1, 10, current_date, 'cheque', null, 'CHQ-2', 'STB', current_date + 10)).id",
    [invoiceId],
  );
  await asOwner("select public.confirm_payment_collection($1, current_date)", [chq2]);
  const mix = await race(
    "select public.revert_payment_collection($1, 'concurrency check')",
    [chq2],
    "select (public.create_payment($1, 3, current_date, 'cash', null)).id",
    [invoiceId],
  );
  check(
    "6. collection undo and a new payment both complete",
    mix.every((x) => x.ok),
    mix.map(detail).join("/"),
  );
  check("   without deadlock", noDeadlock(mix));
  const bal = await one(
    `select i.paid, (select coalesce(sum(p.amount), 0) from public.payments p
                     where p.invoice_id = i.id and p.status = 'collected') as collected
     from public.invoices i where i.id = $1`,
    [invoiceId],
  );
  check(
    "   paid equals collected money afterwards",
    Number(bal.paid) === Number(bal.collected),
    `${bal.paid}/${bal.collected}`,
  );

  // ------------------------------------------------------------------ 7. simultaneous issue of one draft
  const iss = await race("select (public.issue_invoice($1, true)).invoice_number", [invoiceId]);
  check("7. exactly one issue succeeds", iss.filter((x) => x.ok).length === 1);
  check("   the second sees it issued", detail(iss[1]) === "invalid_state", detail(iss[1]));
  check(
    "   one invoice number, one issue event",
    (
      await one(
        "select count(*)::int n from public.document_events where document_id = $1 and event_type = 'issued'",
        [invoiceId],
      )
    ).n === 1,
  );

  // ------------------------------------------------------------------ 8. concurrent amendment acceptance
  const q3 = await newQuote(1500);
  await accept(q3);
  const [{ id: amendment }] = await asOwner("select (public.create_amendment($1)).id", [q3]);
  const [{ id: amRev }] = await asOwner(
    "select (public.offer_quote_revision($1, 'whatsapp', current_date)).id",
    [amendment],
  );
  const am = await race(
    "select public.record_quote_acceptance($1, current_date, 'in_person', 'Client (concurrency)')",
    [amRev],
  );
  check(
    "8. an amendment is accepted exactly once",
    am.filter((x) => x.ok).length === 1,
    am.map(detail).join("/"),
  );
  check(
    "   one acceptance row",
    (
      await one("select count(*)::int n from public.quote_acceptances where revision_id = $1", [
        amRev,
      ])
    ).n === 1,
  );

  // ------------------------------------------------------------------ 9. concurrent document numbering
  const num = await race(
    `select (public.create_quote_with_lines($1, $2, 'N', null, null, 0, 0, 0, 19, auth.uid(), 'initial', null,
             $3::jsonb)).quote_number`,
    [companyId, customerId, LINES(100)],
  );
  check(
    "9. two concurrent quotes both succeed",
    num.every((x) => x.ok),
  );
  check(
    "   with distinct numbers",
    num[0].rows?.[0].quote_number !== num[1].rows?.[0].quote_number,
    num.map((x) => x.rows?.[0].quote_number).join(" / "),
  );

  // ------------------------------------------------------------------ 10. two edits of one draft
  const draft = await newQuote(100);
  const edit = `select (public.update_quote_with_lines($1, $2, 'Edit', null, null, 0, 0, 0, 19, $3::jsonb)).total`;
  const ed = await race(edit, [draft, customerId, LINES(200)], edit, [
    draft,
    customerId,
    LINES(300),
  ]);
  check(
    "10. both edits of one draft complete in sequence",
    ed.every((x) => x.ok),
    ed.map(detail).join("/"),
  );
  const after = await one(
    `select q.subtotal, (select sum(l.total) from public.quote_lines l where l.quote_id = q.id) as lines,
            (select count(*)::int from public.quote_lines l where l.quote_id = q.id) as n
     from public.quotes q where q.id = $1`,
    [draft],
  );
  check(
    "    the draft holds one complete version (no interleaved lines)",
    after.n === 1 && Number(after.subtotal) === Number(after.lines),
    `${after.n} line(s), ${after.subtotal}/${after.lines}`,
  );

  // ------------------------------------------------------------------ 11. two confirmations of one subscription payment
  await admin.query(
    `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                             raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
     values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, '', now(),
             '{"provider":"email","providers":["email"]}', '{"full_name":"Operator"}', now(), now())`,
    [operator.id, operator.email],
  );
  await admin.query(
    "insert into public.platform_admins (user_id, note) values ($1, 'concurrency')",
    [operator.id],
  );
  operatorCreated = true;
  await admin.query(
    "update public.company_subscriptions set trial_ends_at = now() - interval '1 second', trial_started_at = now() - interval '61 days' where company_id = $1",
    [companyId],
  );
  const [{ id: declared }] = await asOwner(
    "select (public.request_subscription_payment('month', 'bank_transfer', 'VIR-C', current_date, null) ->> 'id') as id",
  );
  const sub =
    "select paid_through::text as paid_through from public.company_subscriptions where company_id = $1";
  const confirmations = await race(
    "select public.platform_confirm_payment($1, null)",
    [declared],
    undefined,
    undefined,
    operator,
  );
  check(
    "11. both deliveries of a payment confirmation succeed",
    confirmations.every((x) => x.ok),
    confirmations.map(detail).join("/"),
  );
  const s11 = await one(
    `select (paid_through = current_period_start + interval '1 month') as one_period,
            (select count(*)::int from public.platform_audit_events where action = 'payment.confirmed' and target_id = $2) as events
     from public.company_subscriptions where company_id = $1`,
    [companyId, declared],
  );
  check("    the subscription is extended once", s11.one_period === true);
  check("    one confirmation in the journal", s11.events === 1, String(s11.events));

  // ------------------------------------------------------------------ 12. a retried operator recording (same request id)
  const before12 = (await one(sub, [companyId])).paid_through;
  const rec = randomUUID();
  const record = `select (public.platform_record_payment($1, 'year', 490, 'cash', 'REC-C', current_date, null, $2) ->> 'id') as id`;
  const rec12 = await race(record, [companyId, rec], undefined, undefined, operator);
  check(
    "12. both deliveries of a retried recording succeed",
    rec12.every((x) => x.ok),
    rec12.map(detail).join("/"),
  );
  check("    and return the same payment", rec12[0].rows?.[0].id === rec12[1].rows?.[0].id);
  const s12 = await one(
    `select (select count(*)::int from public.subscription_payments where client_request_id = $2) as n,
            (paid_through = $3::timestamptz + interval '1 year') as extended_once
     from public.company_subscriptions where company_id = $1`,
    [companyId, rec, before12],
  );
  check("    recorded once, one year added", s12.n === 1 && s12.extended_once === true);

  // ------------------------------------------------------------------ 13. two different renewals at the same time
  const before13 = (await one(sub, [companyId])).paid_through;
  const rec13 = await race(
    "select public.platform_record_payment($1, 'month', 49, 'cash', 'A', current_date, null, $2)",
    [companyId, randomUUID()],
    "select public.platform_record_payment($1, 'month', 49, 'cash', 'B', current_date, null, $2)",
    [companyId, randomUUID()],
    operator,
  );
  check(
    "13. two distinct renewals both succeed",
    rec13.every((x) => x.ok) && noDeadlock(rec13),
    rec13.map(detail).join("/"),
  );
  const s13 = await one(
    "select (paid_through = $2::timestamptz + interval '2 months') as both_applied from public.company_subscriptions where company_id = $1",
    [companyId, before13],
  );
  check("    both periods are added in sequence (no lost update)", s13.both_applied === true);
} finally {
  // ------------------------------------------------------------------ clean-up of the synthetic tenant
  if (companyId || userId) {
    await admin.query("begin");
    await admin.query("set local session_replication_role = replica"); // history guards are triggers
    for (const table of [
      "document_events",
      "invoice_advance_allocations",
      "payment_corrections",
      "payment_collection_reversals",
      "payments",
      "invoice_lines",
      "invoices",
      "quote_fulfilments",
      "quote_acceptances",
      "follow_ups",
      "delivery_notes",
      "document_number_counters",
      "products",
    ])
      await admin.query(`delete from public.${table} where company_id = $1`, [companyId]);
    await admin.query(
      "delete from public.quote_lines where quote_id in (select id from public.quotes where company_id = $1)",
      [companyId],
    );
    await admin.query("delete from public.quote_revisions where company_id = $1", [companyId]);
    await admin.query("delete from public.quotes where company_id = $1", [companyId]);
    await admin.query("delete from public.customers where company_id = $1", [companyId]);
    for (const table of [
      "platform_audit_events",
      "platform_company_notes",
      "subscription_promotion_redemptions",
      "subscription_payments",
      "company_subscriptions",
    ])
      await admin.query(`delete from public.${table} where company_id = $1`, [companyId]);
    await admin.query("delete from public.profiles where id = $1", [userId]);
    await admin.query("delete from public.user_roles where company_id = $1", [companyId]);
    await admin.query("delete from public.member_invitations where company_id = $1", [companyId]);
    await admin.query("delete from public.companies where id = $1", [companyId]);
    await admin.query("delete from auth.users where id = $1", [userId]);
    if (operatorCreated) {
      await admin.query("delete from public.platform_admins where user_id = $1", [operator.id]);
      await admin.query("delete from auth.users where id = $1", [operator.id]);
    }
    await admin.query("commit");
    const left = await one(
      `select (select count(*) from public.companies where id = $1) + (select count(*) from public.payments where company_id = $1)
            + (select count(*) from auth.users where id = $2) as n`,
      [companyId, userId],
    );
    check("clean-up removed the synthetic tenant", Number(left.n) === 0);
  }
  await admin.end();
}
console.log(failures ? `${failures} check(s) failed` : "all concurrency checks passed");
process.exit(failures ? 1 : 0);
