export function calculatePaymentCeiling({
  invoiceTotal,
  invoicePaid,
  editingPaymentAmount = 0,
}: {
  invoiceTotal: number;
  invoicePaid: number;
  editingPaymentAmount?: number;
}) {
  return Math.max(
    0,
    Number(invoiceTotal || 0) - (Number(invoicePaid || 0) - Number(editingPaymentAmount || 0)),
  );
}

export function wouldOverpayInvoice({
  invoiceTotal,
  activePaidExcludingCurrent,
  amount,
}: {
  invoiceTotal: number;
  activePaidExcludingCurrent: number;
  amount: number;
}) {
  return Number(activePaidExcludingCurrent || 0) + Number(amount || 0) > Number(invoiceTotal || 0);
}
