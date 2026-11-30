import { formatDate, PRODUCT_TYPES, UNITS } from "@/shared/lib/format";
import type { DeliveryNote } from "./delivery-notes.types";

export function DeliveryNoteDocument({ note }: { note: DeliveryNote }) {
  const lines = [...(note.delivery_note_lines ?? [])].sort((a, b) => a.sort_order - b.sort_order);

  return (
    <div className="bg-white text-black p-8 print:p-0 rounded-md">
      <div className="flex justify-between gap-6 border-b pb-6">
        <div>
          <div className="text-2xl font-semibold">Bon de livraison / pose</div>
          <div className="text-sm text-gray-500 mt-1">{note.delivery_number}</div>
        </div>
        <div className="text-end text-sm">
          <div>Date: {formatDate(note.delivery_date)}</div>
          {note.invoices?.invoice_number && <div>Facture: {note.invoices.invoice_number}</div>}
          {note.quotes?.quote_number && <div>Devis: {note.quotes.quote_number}</div>}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-6 py-6 text-sm">
        <div>
          <div className="font-semibold mb-1">Client</div>
          <div>{note.customers?.name}</div>
          {note.customers?.phone && <div>{note.customers.phone}</div>}
          {note.customers?.address && <div>{note.customers.address}</div>}
        </div>
        <div>
          <div className="font-semibold mb-1">Adresse de livraison</div>
          <div>{note.delivery_address || note.customers?.address || "-"}</div>
        </div>
      </div>

      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="border-y bg-gray-50">
            <th className="text-start p-2">Description</th>
            <th className="text-start p-2">Dimensions</th>
            <th className="text-end p-2">Quantite livree</th>
            <th className="text-start p-2">Unite</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} className="border-b">
              <td className="p-2">
                <div>{line.description}</div>
                {line.product_type && (
                  <div className="text-xs text-gray-500">
                    {PRODUCT_TYPES[line.product_type] ?? line.product_type}
                  </div>
                )}
              </td>
              <td className="p-2">
                {line.width || line.height ? `${line.width ?? "-"} x ${line.height ?? "-"}` : "-"}
              </td>
              <td className="p-2 text-end">{Number(line.quantity).toLocaleString("fr-FR")}</td>
              <td className="p-2">{line.unit ? (UNITS[line.unit] ?? line.unit) : "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {note.notes && (
        <div className="mt-6 text-sm">
          <div className="font-semibold">Notes</div>
          <div className="whitespace-pre-wrap">{note.notes}</div>
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-12 mt-12 text-sm">
        <div>
          <div>Recu par: {note.received_by || ""}</div>
          <div className="border-b border-black h-16 mt-2" />
        </div>
        <div>
          <div>Signature et cachet</div>
          <div className="border-b border-black h-16 mt-2" />
        </div>
      </div>

      <div className="mt-8 pt-4 border-t text-xs text-gray-500">
        Ce bon confirme les quantites livrees ou posees. Les prix figurent uniquement sur les devis
        et factures.
      </div>
    </div>
  );
}
