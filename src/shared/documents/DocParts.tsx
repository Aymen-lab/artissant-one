import { DOC_COPY as C } from "./doc.copy";
import type { DocParty, DocSettings } from "./doc-settings";
import { useDocAssetUrl } from "./use-doc-asset-url";

// Shared pieces of the A4 documents (prototype docs.js `docHTML`): letterhead, stamp, footer.

/**
 * `.d-brand`: with a logo the trade name is already in the mark, so only the legal name (if
 * different) and the contact lines are printed.
 */
export function DocBrand({ settings, party: co }: { settings: DocSettings; party: DocParty }) {
  const logo = useDocAssetUrl(settings.logoPath);
  const contact = (
    <>
      {co.address}
      <br />
      {C.tel(co.phone ?? "")} · {co.email}
      {co.mf && (
        <>
          <br />
          {C.mf(co.mf)}
        </>
      )}
    </>
  );
  return logo ? (
    <div className="d-brand">
      <img src={logo} alt={C.logoAlt(co.name)} />
      <p>
        {co.legal && co.legal !== co.name && (
          <>
            {co.legal}
            <br />
          </>
        )}
        {contact}
      </p>
    </div>
  ) : (
    <div className="d-brand">
      <b>{co.legal || co.name}</b>
      <p>{contact}</p>
    </div>
  );
}

/** "Cachet et signature de l'entreprise" box, with the stamp image when there is one. */
export function DocStamp({ settings }: { settings: DocSettings }) {
  const stamp = useDocAssetUrl(settings.stampPath);
  return (
    <div>
      <span className="d-lab">{C.stamp}</span>
      {stamp && <img src={stamp} alt={C.stampAlt} />}
    </div>
  );
}

/** `.d-ft`: identity, RC, bank and RIB. */
export function DocFooter({ settings: s, party: co }: { settings: DocSettings; party: DocParty }) {
  return (
    <footer className="d-ft">
      <span>
        {co.legal || co.name} · {co.address}
        {co.mf ? ` · ${C.mf(co.mf)}` : ""}
        {s.rc ? ` · ${C.rc(s.rc)}` : ""}
        {(s.bank || s.rib) && (
          <>
            <br />
            {s.bank ? C.bank(s.bank) : ""}
            {s.rib ? `${s.bank ? " · " : ""}${C.rib(s.rib)}` : ""}
          </>
        )}
      </span>
      <span className="d-pg">{C.page}</span>
    </footer>
  );
}
