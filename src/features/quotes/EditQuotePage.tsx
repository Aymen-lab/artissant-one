import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Info, Lock, X } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { BDrawer } from "@/shared/components/BDrawer";
import { PageHeader } from "@/shared/components/PageHeader";
import { tnd } from "@/shared/lib/format";
import { QuoteForm } from "./QuoteForm";
import { QUOTE_EDITOR_COPY as C } from "./quote-editor.copy";
import { startQuoteRevision } from "./quote-revisions.api";
import {
  createAmendment,
  fetchQuoteCustomers,
  fetchQuoteDetail,
  getQuoteWithLines,
  updateQuoteWithLines,
} from "./quotes.api";
import type { QuoteFormValues } from "./quote.types";

/** Prototype "#/devis/:id/modifier": the editor, read-only with a banner once the quote is sent. */
export function EditQuotePage({ quoteId }: { quoteId: string }) {
  const { profile, loading: authLoading, can } = useAuth();
  const cid = profile?.company_id;
  const qc = useQueryClient();
  const nav = useNavigate();
  const [amendOpen, setAmendOpen] = useState(false);
  const [working, setWorking] = useState(false);

  const { data: customers = [] } = useQuery({
    queryKey: ["customers", cid],
    enabled: !!cid,
    queryFn: async () => fetchQuoteCustomers(cid!),
  });

  const {
    data: quote,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["quote-edit", quoteId],
    enabled: !!cid,
    queryFn: async () => getQuoteWithLines(quoteId),
  });

  // Number and total for the bar and banners (same cache as the quote page).
  const { data: detail } = useQuery({
    queryKey: ["quote", quoteId],
    enabled: !!cid,
    queryFn: () => fetchQuoteDetail(quoteId, cid!),
  });

  if (authLoading || isLoading || !cid || error || !quote) {
    const message =
      authLoading || isLoading ? C.loading : !cid ? C.noCompany : error ? C.loadError : C.notFound;
    return (
      <>
        <PageHeader
          title={C.editFallback}
          ownHead
          crumbs={[{ label: C.crumbQuotes, to: "/quotes" }, { label: C.crumbEdit }]}
          actions={[{ label: C.cancel, icon: X, to: "/quotes" }]}
        />
        <h1>{C.editFallback}</h1>
        <p
          className="muted"
          role={authLoading || isLoading ? "status" : "alert"}
          style={error ? { color: "var(--late)" } : undefined}
        >
          {message}
        </p>
      </>
    );
  }

  const number = (detail?.q?.quote_number as string | undefined) ?? "";
  const isAmendment = quote.quoteType === "amendment";
  const caseId = (isAmendment && quote.parentQuoteId) || quoteId;
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["quote", quoteId] });
    void qc.invalidateQueries({ queryKey: ["quote-edit", quoteId] });
    void qc.invalidateQueries({ queryKey: ["quotes"] });
    void qc.invalidateQueries({ queryKey: ["dashboard-actions", cid] });
  };

  const lockedState = quote.archivedAt
    ? "archived"
    : quote.hasInvoice
      ? "invoiced"
      : quote.status === "accepted"
        ? "accepted"
        : quote.status !== "draft"
          ? "sent"
          : null;

  const newRevision = async () => {
    setWorking(true);
    try {
      const revision = await startQuoteRevision(quoteId);
      toast(C.locked.revisionCreated);
      invalidate();
      if (revision.id && revision.id !== quoteId) {
        nav({ to: "/quotes/$id/edit", params: { id: revision.id } });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : C.locked.revisionFailed);
    } finally {
      setWorking(false);
    }
  };

  const amend = async () => {
    setWorking(true);
    try {
      const newId = await createAmendment(caseId);
      setAmendOpen(false);
      toast(C.amendDrawer.created);
      void qc.invalidateQueries({ queryKey: ["quote", caseId] });
      void qc.invalidateQueries({ queryKey: ["quote-amendments", caseId] });
      void qc.invalidateQueries({ queryKey: ["quotes"] });
      nav({ to: "/quotes/$id/edit", params: { id: newId } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : C.amendDrawer.failed);
    } finally {
      setWorking(false);
    }
  };

  const L = C.locked;
  const lockText = {
    archived: [L.archivedTitle, L.archivedText],
    invoiced: [L.invoicedTitle, L.invoicedText],
    accepted: [L.acceptedTitle, L.acceptedText],
    sent: [L.sentTitle, L.sentText],
  } as const;
  const banner = lockedState && (
    <div className="banner warn">
      <Lock className="i" aria-hidden="true" />
      <div className="grow">
        <b>{lockText[lockedState][0]}</b>
        {lockText[lockedState][1]}
      </div>
      {lockedState === "sent" && can("quote.revise") && (
        <button type="button" className="btn" disabled={working} onClick={newRevision}>
          {L.newRevision}
        </button>
      )}
      {lockedState === "accepted" && can("amendment.propose") && (
        <button type="button" className="btn" onClick={() => setAmendOpen(true)}>
          {L.amend}
        </button>
      )}
    </div>
  );

  const submit = async (values: QuoteFormValues) => {
    const updated = await updateQuoteWithLines({ quoteId, values });
    invalidate();
    if (caseId !== quoteId) void qc.invalidateQueries({ queryKey: ["quote", caseId] });
    return updated;
  };

  const A = C.amendDrawer;
  return (
    <>
      <QuoteForm
        key={`${quote.id}:${quote.status}`}
        mode="edit"
        companyId={cid}
        customers={customers}
        initialValues={quote}
        heading={isAmendment ? C.amendmentTitle(number) : C.editTitle(number)}
        crumbs={[
          { label: C.crumbQuotes, to: "/quotes" },
          { label: number || C.editFallback, to: "/quotes/$id", params: { id: caseId } },
          { label: C.crumbEdit },
        ]}
        cancelTo={{ to: "/quotes/$id", params: { id: caseId } }}
        doneQuoteId={caseId}
        locked={!!lockedState}
        customerLocked={isAmendment}
        banner={banner}
        onSubmit={submit}
      />
      <BDrawer
        open={amendOpen}
        onOpenChange={setAmendOpen}
        title={A.title}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setAmendOpen(false)}>
              {C.cancel}
            </button>
            <button type="button" className="btn btn-dark" disabled={working} onClick={amend}>
              {A.confirm}
            </button>
          </>
        }
      >
        <p style={{ margin: "0 0 12px" }}>{A.text}</p>
        <div className="banner info" style={{ margin: 0 }}>
          <Info className="i" aria-hidden="true" />
          <div className="grow">{A.contract(tnd(detail?.q?.total as number | undefined))}</div>
        </div>
      </BDrawer>
    </>
  );
}
