import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Banknote, Plus, Users } from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { usePageHeader } from "@/shared/components/PageHeader";
import { useShellActions } from "@/shared/components/ShellActions";
import { SHELL_COPY } from "@/routes/-shell.copy";
import { dfmt, tnd } from "@/shared/lib/format";
import { fetchWorkJobs, type WorkJob } from "./work.api";
import {
  WORK_COLUMNS,
  isOnBoard,
  workNext,
  workStage,
  workTab,
  type WorkStage,
} from "./work-board";
import { WORK_COPY as C } from "./work.copy";

const flex = (v: number) => Math.max(0.0001, v);

function JobCard({ job, stage }: { job: WorkJob; stage: WorkStage }) {
  const footer =
    job.plannedDate && stage !== "invoiced" && stage !== "done"
      ? C.pose(dfmt(job.plannedDate))
      : job.fulfilment
        ? `${C.fulfilled[job.fulfilment.kind]} ${dfmt(job.fulfilment.date)}`
        : job.number;
  return (
    <Link
      className="job"
      to="/quotes/$id"
      params={{ id: job.id }}
      search={{ tab: workTab(stage) } as never}
    >
      <b>{job.customer}</b>
      <span className="w">{job.project}</span>
      <div className="moneybar" style={{ margin: "4px 0 0", height: 6 }} aria-hidden="true">
        <i style={{ flex: flex(job.collected), background: "var(--in)" }} />
        <i style={{ flex: flex(job.pending), background: "var(--pend-mark)" }} />
        <i
          style={{ flex: flex(job.contract - job.collected - job.pending), background: "#E5E5E5" }}
        />
      </div>
      <span className="f">
        <span className="muted">{footer}</span>
        <b className="num">{tnd(job.contract)}</b>
      </span>
      {job.openAmendment ? (
        <span className="st info" style={{ width: "fit-content" }}>
          {C.amendmentPending}
        </span>
      ) : (
        <span className="job-next">
          <ArrowRight className="i" aria-hidden="true" />
          {workNext({
            stage,
            invoice: job.invoice,
            advanceRequested: job.advanceRequested,
            advanceRecorded: job.advanceRecorded,
          })}
        </span>
      )}
    </Link>
  );
}

/** Travaux (prototype sales.js `#/travaux`): accepted jobs from production to collection. */
export function WorkPage() {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const { openPayAny } = useShellActions();
  // Prototype `defaultActions` (Paiement / Client / Nouveau devis). The shell only falls back to
  // them when no header is declared, so they are declared here with the shell's own wording.
  usePageHeader({
    title: C.title,
    ownHead: true,
    actions: [
      ...(can("payment.record")
        ? [{ label: SHELL_COPY.defaults.payment, icon: Banknote, onClick: () => openPayAny() }]
        : []),
      { label: SHELL_COPY.defaults.customer, icon: Users, to: "/customers", search: { new: 1 } },
      { label: SHELL_COPY.defaults.newQuote, icon: Plus, to: "/quotes/new", primary: true },
    ],
  });

  const {
    data: jobs = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["work-jobs", cid],
    enabled: !!cid,
    queryFn: () => fetchWorkJobs(cid!),
  });

  const staged = jobs
    .map((job) => ({
      job,
      stage: workStage({
        workStatus: job.workStatus,
        fulfilled: !!job.fulfilment,
        invoiceIssued: !!job.invoice?.issued,
      }),
    }))
    .filter(({ job, stage }) => isOnBoard(stage, job.invoice)) as {
    job: WorkJob;
    stage: WorkStage;
  }[];

  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      {isLoading || error ? (
        <p className="muted" style={error ? { color: "var(--late)" } : undefined}>
          {error ? C.loadError : C.loading}
        </p>
      ) : (
        <div className="board">
          {WORK_COLUMNS.map((col) => {
            const list = staged.filter(({ stage }) => col.stages.includes(stage));
            return (
              <section key={col.key} className="col" aria-label={col.label}>
                <div className="col-h">
                  {col.label}
                  <span className="num">{list.length}</span>
                </div>
                {list.length ? (
                  list.map(({ job, stage }) => <JobCard key={job.id} job={job} stage={stage} />)
                ) : (
                  <p className="muted" style={{ margin: "6px 4px", fontSize: 13 }}>
                    {C.nothing}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}
      <div className="legend" style={{ marginTop: 14 }}>
        <span>
          <i style={{ background: "var(--in)" }} />
          {C.legend.collected}
        </span>
        <span>
          <i style={{ background: "var(--pend-mark)" }} />
          {C.legend.pending}
        </span>
        <span>
          <i style={{ background: "#E5E5E5" }} />
          {C.legend.uncovered}
        </span>
      </div>
    </>
  );
}
