import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { COMPANY_LOGO_DATA_URL } from "../constants/companyLogo";
import { TransactionDoc } from "./transactionApi";

function formatINR(val?: number): string {
  return `₹${Math.round(Number(val) || 0).toLocaleString("en-IN")}`;
}

function escapeHtml(str: any): string {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildTransactionReceiptHtml(tx: TransactionDoc): string {
  const receiptNo = `RCPT-${tx.transactionId || tx._id.slice(-6).toUpperCase()}`;
  const partyName = tx.customerName || tx.employeeName || "Customer / Employee";
  const purpose = tx.projectName || tx.description || tx.transactionType || "Payment";
  const agreed = Number(tx.agreedAmount) > 0 ? Number(tx.agreedAmount) : Number(tx.amount || 0);
  const paid = Number(tx.amount || 0);
  const remaining = Math.max(0, Number(tx.remainingBalance ?? agreed - paid));
  const payDate = new Date(tx.transactionDate || tx.createdAt || Date.now()).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const partials = Array.isArray(tx.partialPayments) ? tx.partialPayments : [];
  const historyRows =
    partials.length > 0
      ? partials
          .map(
            (p, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${new Date(p.paymentDate || Date.now()).toLocaleDateString("en-IN")}</td>
        <td>${escapeHtml(p.paymentMethod || tx.paymentMethod)}</td>
        <td>${escapeHtml(p.referenceId || "—")}</td>
        <td style="text-align:right;font-weight:700;">${formatINR(p.amount)}</td>
      </tr>`
          )
          .join("")
      : `<tr>
        <td>1</td>
        <td>${payDate}</td>
        <td>${escapeHtml(tx.paymentMethod)}</td>
        <td>${escapeHtml(tx.referenceId || "—")}</td>
        <td style="text-align:right;font-weight:700;">${formatINR(paid)}</td>
      </tr>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: Helvetica, Arial, sans-serif; color: #1e293b; margin: 24px; }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #7A131A; padding-bottom: 14px; margin-bottom: 18px; }
  .logo { height: 48px; object-fit: contain; }
  .title { font-size: 20px; font-weight: 800; color: #7A131A; text-align: right; }
  .sub { font-size: 11px; color: #64748b; text-align: right; }
  .grid { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  .grid td { padding: 7px 10px; border: 1px solid #e2e8f0; font-size: 12px; }
  .lbl { background: #f8fafc; font-weight: 700; color: #475569; width: 32%; }
  .summary { width: 100%; border-collapse: collapse; margin-top: 12px; }
  .summary th { background: #7A131A; color: #fff; padding: 8px; font-size: 11px; text-align: left; }
  .summary td { padding: 8px; border: 1px solid #e2e8f0; font-size: 12px; }
  .footer { margin-top: 26px; font-size: 11px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 10px; }
</style>
</head>
<body>
  <div class="header">
    <div><img src="${COMPANY_LOGO_DATA_URL}" class="logo" /></div>
    <div>
      <div class="title">PAYMENT RECEIPT</div>
      <div class="sub">Receipt No: ${escapeHtml(receiptNo)} | Tx ID: ${escapeHtml(tx.transactionId)}</div>
    </div>
  </div>

  <table class="grid">
    <tr><td class="lbl">Client / Employee</td><td>${escapeHtml(partyName)}</td></tr>
    <tr><td class="lbl">Project / Purpose</td><td>${escapeHtml(purpose)}</td></tr>
    <tr><td class="lbl">Payment Date</td><td>${payDate}</td></tr>
    <tr><td class="lbl">Payment Method</td><td>${escapeHtml(tx.paymentMethod)}</td></tr>
    <tr><td class="lbl">Payment Status</td><td><strong>${escapeHtml(tx.status)}</strong></td></tr>
    <tr><td class="lbl">Total Agreed Amount</td><td>${formatINR(agreed)}</td></tr>
    <tr><td class="lbl">Amount Paid</td><td><strong style="color:#15803D;">${formatINR(paid)}</strong></td></tr>
    <tr><td class="lbl">Remaining Balance</td><td><strong style="color:#B91C1C;">${formatINR(remaining)}</strong></td></tr>
  </table>

  <div style="font-weight:700; font-size:13px; color:#7A131A; margin-bottom:6px;">Payment History</div>
  <table class="summary">
    <thead>
      <tr>
        <th>#</th>
        <th>Date</th>
        <th>Method</th>
        <th>Reference ID</th>
        <th style="text-align:right;">Amount</th>
      </tr>
    </thead>
    <tbody>${historyRows}</tbody>
  </table>

  <div class="footer">Altera Interior & Architecture • System-generated Payment Receipt</div>
</body>
</html>`;
}

export async function downloadTransactionReceiptPdf(tx: TransactionDoc): Promise<void> {
  const html = buildTransactionReceiptHtml(tx);
  const { uri } = await Print.printToFileAsync({ html });
  const fileName = `Receipt_${tx.transactionId || tx._id.slice(-6)}.pdf`;
  const destUri = `${FileSystem.documentDirectory}${fileName}`;
  await FileSystem.copyAsync({ from: uri, to: destUri });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(destUri, {
      mimeType: "application/pdf",
      dialogTitle: `Share Receipt ${tx.transactionId}`,
      UTI: "com.adobe.pdf",
    });
  }
}
