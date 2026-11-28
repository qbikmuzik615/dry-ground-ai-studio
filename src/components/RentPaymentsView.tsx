import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Eye,
  Info,
  Loader2,
  Plus,
  Receipt,
  Sparkles,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { canReconcileInvoice, formatCurrencyCents } from '../utils/recoveryLogic';
import {
  formatVenmoHandle,
  parseDollarsToCents,
  sanitizeCurrencyInput,
} from '../utils/validation';

interface InvoiceItem {
  id: number;
  userId: number;
  houseId: number | null;
  residentName: string;
  label: string;
  amountCents: number;
  dueDate: string;
  status: 'open' | 'reported' | 'reconciled' | 'overdue';
  reportedMethod: string | null;
  reportedReference: string | null;
  receiptUploadId?: number | null;
  reportedAt: string | null;
  reconciledAt: string | null;
}

interface ResidentOption {
  id: number;
  displayName: string;
  houseName: string;
}

interface ParsedReceiptDraft {
  fileName: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/jpg' | 'image/webp' | 'application/pdf';
  dataBase64: string;
  previewUrl: string;
  amountDollars: string;
  method: 'Venmo' | 'Zelle' | 'Cash App' | 'Money Order' | 'Other';
  recipientHandle: string;
  transactionId: string;
  paymentDate: string;
  memo: string;
  targetInvoiceId: string;
  aiSummary: string;
}

interface ReceiptPreviewModalData {
  fileName: string;
  mimeType: string;
  dataUrl: string;
  sha256Hash: string;
}

export const RentPaymentsView: React.FC = () => {
  const { user, house, showToast } = useApp();
  const canReconcile = user ? canReconcileInvoice(user.role) : false;

  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [residents, setResidents] = useState<ResidentOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [reportingId, setReportingId] = useState<number | null>(null);
  const [reportMethod, setReportMethod] = useState<
    'Venmo' | 'Zelle' | 'Cash App' | 'Money Order' | 'Other'
  >('Venmo');
  const [reportRef, setReportRef] = useState('');

  // Venmo / Payment Screenshot AI OCR Upload State
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [submittingReceipt, setSubmittingReceipt] = useState(false);
  const [receiptDraft, setReceiptDraft] = useState<ParsedReceiptDraft | null>(null);

  // Receipt Preview Modal (for both resident owner and Admin/Finance)
  const [previewModal, setPreviewModal] = useState<ReceiptPreviewModalData | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<number | null>(null);

  // Finance/Admin invoice creation
  const [newUserId, setNewUserId] = useState<number>(0);
  const [newLabel, setNewLabel] = useState('Weekly Program Rent');
  const [newAmountDollars, setNewAmountDollars] = useState('215.00');
  const [newDueDate, setNewDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  const loadLedger = async () => {
    setLoading(true);
    try {
      const invRes = await apiFetch<{ invoices: InvoiceItem[] }>('/api/invoices');
      setInvoices(invRes.invoices || []);
      if (canReconcile) {
        const resList = await apiFetch<{ residents: ResidentOption[] }>('/api/residents');
        setResidents(resList.residents || []);
        if (!newUserId && resList.residents?.length) {
          setNewUserId(resList.residents[0].id);
        }
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to load rent ledger.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLedger();
  }, [canReconcile]);

  const myOpenInvoices = invoices.filter(
    (i) => i.userId === user?.id && (i.status === 'open' || i.status === 'overdue')
  );

  const handleReceiptFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      showToast('Screenshot must be 8 MB or smaller (PNG, JPG, WebP, or PDF).', 'error');
      e.target.value = '';
      return;
    }

    const mime = (file.type || 'image/png') as ParsedReceiptDraft['mimeType'];
    const allowed: ParsedReceiptDraft['mimeType'][] = [
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
      'application/pdf',
    ];
    if (!allowed.includes(mime)) {
      showToast('Please upload a PNG, JPG, WebP, or PDF payment screenshot.', 'error');
      e.target.value = '';
      return;
    }

    setScanningReceipt(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      let parsedAmount = myOpenInvoices[0]
        ? (myOpenInvoices[0].amountCents / 100).toFixed(2)
        : '215.00';
      let parsedMethod: ParsedReceiptDraft['method'] = 'Venmo';
      let parsedHandle = house?.venmoHandle || '@DryGroundRecovery';
      let parsedTxId = '';
      let parsedDate = new Date().toISOString().slice(0, 10);
      let parsedMemo = '';
      let aiSummary = 'Screenshot ready. Confirm the details below before posting to your ledger.';

      if (mime !== 'application/pdf') {
        try {
          const ocrRes = await apiFetch<{
            receipt: {
              amountDollars: number;
              method: ParsedReceiptDraft['method'];
              recipientHandle: string;
              transactionId: string;
              paymentDate: string;
              memo: string;
              summary: string;
            };
          }>('/api/ai/parse-receipt', {
            method: 'POST',
            body: JSON.stringify({
              mimeType: mime,
              dataBase64: dataUrl,
            }),
          });
          if (ocrRes.receipt) {
            if (ocrRes.receipt.amountDollars > 0) {
              parsedAmount = ocrRes.receipt.amountDollars.toFixed(2);
            }
            parsedMethod = ocrRes.receipt.method || 'Venmo';
            if (ocrRes.receipt.recipientHandle) {
              parsedHandle = formatVenmoHandle(ocrRes.receipt.recipientHandle) || parsedHandle;
            }
            parsedTxId = ocrRes.receipt.transactionId || '';
            parsedDate = ocrRes.receipt.paymentDate || parsedDate;
            parsedMemo = ocrRes.receipt.memo || '';
            aiSummary = ocrRes.receipt.summary || 'Payment receipt scraped automatically.';
            showToast('Payment screenshot scanned! Verify extracted details and submit.', 'success');
          }
        } catch {
          showToast(
            'Screenshot attached. Auto-scan was unavailable—please confirm the payment fields below.',
            'info'
          );
        }
      }

      setReceiptDraft({
        fileName: file.name,
        mimeType: mime,
        dataBase64: dataUrl,
        previewUrl: dataUrl,
        amountDollars: sanitizeCurrencyInput(parsedAmount),
        method: parsedMethod,
        recipientHandle: parsedHandle,
        transactionId: parsedTxId,
        paymentDate: parsedDate,
        memo: parsedMemo,
        targetInvoiceId: myOpenInvoices[0] ? String(myOpenInvoices[0].id) : '',
        aiSummary,
      });
    } catch (err: any) {
      showToast(err?.message || 'Unable to read screenshot file.', 'error');
    } finally {
      setScanningReceipt(false);
      e.target.value = '';
    }
  };

  const handleSubmitReceiptDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptDraft) return;
    const cents = parseDollarsToCents(receiptDraft.amountDollars);
    if (!cents) {
      showToast('Enter a valid dollar amount between $1.00 and $5,000.00.', 'error');
      return;
    }
    const refText = receiptDraft.transactionId.trim() || `${receiptDraft.method} Screenshot`;
    if (refText.length < 2) {
      showToast('Enter the Venmo/payment confirmation ID or reference.', 'error');
      return;
    }

    setSubmittingReceipt(true);
    try {
      await apiFetch('/api/invoices/submit-receipt', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: receiptDraft.targetInvoiceId ? Number(receiptDraft.targetInvoiceId) : null,
          amountCents: cents,
          method: receiptDraft.method,
          reference: `${refText}${receiptDraft.recipientHandle ? ` (${receiptDraft.recipientHandle})` : ''}`,
          paymentDate: receiptDraft.paymentDate,
          memo: receiptDraft.memo.trim(),
          fileName: receiptDraft.fileName,
          mimeType: receiptDraft.mimeType,
          dataBase64: receiptDraft.dataBase64,
        }),
      });
      showToast(
        'Receipt posted to your ledger and sent to Dry Ground Finance for reconciliation!',
        'success'
      );
      setReceiptDraft(null);
      await loadLedger();
    } catch (err: any) {
      showToast(err?.message || 'Unable to submit payment receipt.', 'error');
    } finally {
      setSubmittingReceipt(false);
    }
  };

  const openReceiptPreview = async (uploadId: number) => {
    setLoadingPreviewId(uploadId);
    try {
      const res = await apiFetch<{ upload: ReceiptPreviewModalData }>(
        `/api/uploads/${uploadId}/preview`
      );
      setPreviewModal(res.upload);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load payment receipt image.', 'error');
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleReportPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingId) return;
    try {
      await apiFetch(`/api/invoices/${reportingId}/report`, {
        method: 'POST',
        body: JSON.stringify({ method: reportMethod, reference: reportRef }),
      });
      showToast('External payment reported. Finance staff will verify and reconcile.', 'success');
      setReportingId(null);
      setReportRef('');
      await loadLedger();
    } catch (err: any) {
      showToast(err?.message || 'Unable to report payment.', 'error');
    }
  };

  const handleConfirmReconcile = async (invoiceId: number) => {
    try {
      await apiFetch(`/api/invoices/${invoiceId}/confirm`, { method: 'POST' });
      showToast('Invoice marked as reconciled and resident notified.', 'success');
      await loadLedger();
    } catch (err: any) {
      showToast(err?.message || 'Unable to reconcile invoice.', 'error');
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseDollarsToCents(newAmountDollars);
    if (!newUserId || !cents) {
      showToast('Enter a valid resident and dollar amount (e.g. 215.00).', 'error');
      return;
    }
    try {
      await apiFetch('/api/invoices', {
        method: 'POST',
        body: JSON.stringify({
          userId: newUserId,
          label: newLabel,
          amountCents: cents,
          dueDate: newDueDate,
        }),
      });
      showToast('Invoice added to resident ledger.', 'success');
      await loadLedger();
    } catch (err: any) {
      showToast(err?.message || 'Unable to create invoice.', 'error');
    }
  };

  const openTotalCents = invoices
    .filter((i) => i.status === 'open' || i.status === 'overdue')
    .reduce((acc, i) => acc + i.amountCents, 0);
  const reportedTotalCents = invoices
    .filter((i) => i.status === 'reported')
    .reduce((acc, i) => acc + i.amountCents, 0);
  const reconciledTotalCents = invoices
    .filter((i) => i.status === 'reconciled')
    .reduce((acc, i) => acc + i.amountCents, 0);

  const venmoHandle = house?.venmoHandle || '@DryGroundRecovery';

  return (
    <div className="space-y-6">
      <div>
        <div className="eyebrow-label">Weekly Program Fees · Due Fridays at 8:00 PM</div>
        <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
          Rent & Payment Ledger.
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
          Weekly program rent is $200–$225/week depending on residence. Pay via Venmo or an approved
          method, then upload your payment screenshot to auto-scan and log it directly into your
          ledger and Finance’s reconciliation queue.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl p-5 bg-[var(--tint-amber)] border border-[var(--border-subtle)]">
          <div className="text-xs font-semibold text-[var(--text-secondary)]">Open Balance</div>
          <div className="font-mono-num text-3xl font-bold mt-1">
            {formatCurrencyCents(openTotalCents)}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-1">Due Friday 8:00 PM</div>
        </div>
        <div className="rounded-2xl p-5 bg-[var(--tint-sky)] border border-[var(--border-subtle)]">
          <div className="text-xs font-semibold text-[var(--text-secondary)]">
            Reported (Pending Staff Review)
          </div>
          <div className="font-mono-num text-3xl font-bold mt-1">
            {formatCurrencyCents(reportedTotalCents)}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-1">Awaiting finance confirmation</div>
        </div>
        <div className="rounded-2xl p-5 bg-[var(--tint-sage)] border border-[var(--border-subtle)]">
          <div className="text-xs font-semibold text-[var(--text-secondary)]">Reconciled</div>
          <div className="font-mono-num text-3xl font-bold mt-1 text-[var(--accent-primary)]">
            {formatCurrencyCents(reconciledTotalCents)}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-1">Verified by Dry Ground Finance</div>
        </div>
      </div>

      {/* Verified Venmo Handoff Card */}
      <div className="surface-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)] flex items-center gap-1.5">
            <Wallet className="w-4 h-4" />
            Official External Payment Handoff
          </div>
          <div className="text-sm font-semibold">
            Venmo Handle: <span className="font-mono-num">{venmoHandle}</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] flex items-start gap-1.5 max-w-xl">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--text-muted)]" />
            <span>
              Include your full name and house in the Venmo note, take a screenshot of the completed
              receipt, and upload it below so it automatically posts to your ledger and Admin/Finance.
            </span>
          </p>
        </div>
        <a
          href={`https://venmo.com/${venmoHandle.replace(/^@/, '')}`}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-primary px-4 py-2.5 text-xs inline-flex items-center justify-center gap-1.5 shrink-0"
        >
          <span>Open Venmo ({venmoHandle})</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Resident Venmo / Receipt Screenshot Auto-Scan Card */}
      {user?.role === 'resident' && (
        <div className="surface-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-warm)] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Auto-Scan Venmo or Payment Receipt
              </div>
              <h2 className="font-serif-display text-xl font-semibold mt-0.5">
                Upload Payment Screenshot to Log Rent
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Upload your Venmo, Zelle, Cash App, or Money Order receipt screenshot. We scrape the
                amount, date, and confirmation ID automatically and insert it into both your ledger
                and Finance’s reconciliation queue.
              </p>
            </div>
            <label className="btn-primary px-4 py-2.5 text-xs inline-flex items-center justify-center gap-2 cursor-pointer shrink-0">
              {scanningReceipt ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>{scanningReceipt ? 'Scanning Receipt...' : 'Upload Payment Screenshot'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={handleReceiptFileSelect}
                className="hidden"
              />
            </label>
          </div>

          {receiptDraft && (
            <form
              onSubmit={handleSubmitReceiptDraft}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  {receiptDraft.mimeType !== 'application/pdf' ? (
                    <img
                      src={receiptDraft.previewUrl}
                      alt="Uploaded payment screenshot"
                      className="w-16 h-16 rounded-xl object-cover border border-[var(--border-subtle)] bg-white"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-center text-xs font-semibold">
                      PDF
                    </div>
                  )}
                  <div>
                    <div className="text-sm font-semibold">{receiptDraft.fileName}</div>
                    <div className="text-xs text-[var(--accent-primary)]">{receiptDraft.aiSummary}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptDraft(null)}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
                  aria-label="Discard uploaded screenshot"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Amount Paid ($ USD)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={receiptDraft.amountDollars}
                    onChange={(e) =>
                      setReceiptDraft({
                        ...receiptDraft,
                        amountDollars: sanitizeCurrencyInput(e.target.value),
                      })
                    }
                    placeholder="215.00"
                    className="input-field font-mono-num"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Payment App / Method</label>
                  <select
                    value={receiptDraft.method}
                    onChange={(e) =>
                      setReceiptDraft({
                        ...receiptDraft,
                        method: e.target.value as ParsedReceiptDraft['method'],
                      })
                    }
                    className="input-field"
                  >
                    <option value="Venmo">Venmo</option>
                    <option value="Zelle">Zelle</option>
                    <option value="Cash App">Cash App</option>
                    <option value="Money Order">Money Order</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Payment Date</label>
                  <input
                    type="date"
                    required
                    value={receiptDraft.paymentDate}
                    onChange={(e) =>
                      setReceiptDraft({ ...receiptDraft, paymentDate: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Confirmation / Transaction ID</label>
                  <input
                    type="text"
                    required
                    value={receiptDraft.transactionId}
                    onChange={(e) =>
                      setReceiptDraft({ ...receiptDraft, transactionId: e.target.value })
                    }
                    placeholder="e.g., Venmo #3928471"
                    className="input-field font-mono-num"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Recipient Handle</label>
                  <input
                    type="text"
                    value={receiptDraft.recipientHandle}
                    onChange={(e) =>
                      setReceiptDraft({
                        ...receiptDraft,
                        recipientHandle: formatVenmoHandle(e.target.value),
                      })
                    }
                    placeholder="@DryGroundRecovery"
                    className="input-field font-mono-num"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Apply To Open Invoice</label>
                  <select
                    value={receiptDraft.targetInvoiceId}
                    onChange={(e) =>
                      setReceiptDraft({ ...receiptDraft, targetInvoiceId: e.target.value })
                    }
                    className="input-field"
                  >
                    <option value="">Create New Ledger Entry</option>
                    {myOpenInvoices.map((inv) => (
                      <option key={inv.id} value={String(inv.id)}>
                        {inv.label} ({formatCurrencyCents(inv.amountCents)} · Due {inv.dueDate})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold">Memo / Note (optional)</label>
                <input
                  type="text"
                  value={receiptDraft.memo}
                  onChange={(e) => setReceiptDraft({ ...receiptDraft, memo: e.target.value })}
                  placeholder="Week of rent, Creekside House"
                  className="input-field"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={submittingReceipt}
                  className="btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-2"
                >
                  {submittingReceipt ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>Confirm & Post to Resident + Finance Ledgers</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptDraft(null)}
                  className="btn-secondary px-4 py-2.5 text-xs"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Finance / Admin Create Invoice Form */}
      {canReconcile && (
        <form onSubmit={handleCreateInvoice} className="surface-card p-5 space-y-4">
          <h2 className="font-serif-display text-lg font-semibold flex items-center gap-2">
            <Plus className="w-4 h-4 text-[var(--accent-primary)]" />
            Issue Weekly Rent or Move-In Invoice
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold">Resident</label>
              <select
                value={newUserId}
                onChange={(e) => setNewUserId(Number(e.target.value))}
                className="input-field"
              >
                {residents.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.displayName} ({r.houseName})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold">Invoice Label</label>
              <input
                type="text"
                required
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Weekly Program Rent"
                className="input-field"
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold">Amount ($ USD)</label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={newAmountDollars}
                onChange={(e) => setNewAmountDollars(sanitizeCurrencyInput(e.target.value))}
                placeholder="215.00"
                className="input-field font-mono-num"
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-semibold">Due Date</label>
              <input
                type="date"
                required
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
          <button type="submit" className="btn-primary px-4 py-2 text-xs">
            Create Invoice
          </button>
        </form>
      )}

      {/* Invoice Ledger List */}
      <div className="surface-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="font-semibold text-sm flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>Invoices & Reconciliation History</span>
          </div>
          <span className="text-xs text-[var(--text-muted)] font-mono-num">
            {invoices.length} records
          </span>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-[var(--text-muted)]">Loading invoices...</div>
        ) : invoices.length === 0 ? (
          <div className="p-6 text-sm text-[var(--text-muted)]">No invoices on file.</div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {invoices.map((inv) => (
              <div key={inv.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm">
                      {inv.label}
                      {user?.role !== 'resident' && (
                        <span className="text-[var(--text-muted)] font-normal">
                          {' '}
                          · {inv.residentName}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5 break-words">
                      Due {inv.dueDate} · Status:{' '}
                      <strong className="uppercase text-[var(--text-primary)]">{inv.status}</strong>
                      {inv.reportedMethod && inv.reportedReference && (
                        <span>
                          {' '}
                          · Reported via {inv.reportedMethod} ({inv.reportedReference})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <span className="font-mono-num text-lg font-bold">
                      {formatCurrencyCents(inv.amountCents)}
                    </span>

                    {inv.receiptUploadId && (
                      <button
                        type="button"
                        disabled={loadingPreviewId === inv.receiptUploadId}
                        onClick={() => openReceiptPreview(inv.receiptUploadId!)}
                        className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
                      >
                        {loadingPreviewId === inv.receiptUploadId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        <span>View Receipt</span>
                      </button>
                    )}

                    {inv.status === 'open' && inv.userId === user?.id && (
                      <button
                        type="button"
                        onClick={() => setReportingId(inv.id)}
                        className="btn-primary px-3.5 py-2 text-xs"
                      >
                        Report Payment
                      </button>
                    )}

                    {canReconcile && inv.status !== 'reconciled' && (
                      <button
                        type="button"
                        onClick={() => handleConfirmReconcile(inv.id)}
                        className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirm Reconciled</span>
                      </button>
                    )}
                  </div>
                </div>

                {reportingId === inv.id && (
                  <form
                    onSubmit={handleReportPayment}
                    className="rounded-xl bg-[var(--bg-subtle)] p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
                  >
                    <select
                      value={reportMethod}
                      onChange={(e) => setReportMethod(e.target.value as any)}
                      className="input-field sm:w-40"
                    >
                      <option value="Venmo">Venmo</option>
                      <option value="Zelle">Zelle</option>
                      <option value="Cash App">Cash App</option>
                      <option value="Money Order">Money Order</option>
                      <option value="Other">Other</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={reportRef}
                      onChange={(e) => setReportRef(e.target.value)}
                      placeholder="Confirmation ID or memo note (e.g., Venmo #8472)"
                      className="input-field flex-1"
                    />
                    <div className="flex gap-2">
                      <button type="submit" className="btn-primary px-4 py-2 text-xs">
                        Submit
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportingId(null)}
                        className="btn-secondary px-3 py-2 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Protected Payment Receipt Preview Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="surface-card max-w-lg w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-sm truncate">{previewModal.fileName}</div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                aria-label="Close receipt preview"
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewModal.mimeType === 'application/pdf' ? (
              <iframe
                src={previewModal.dataUrl}
                title="Payment Receipt PDF"
                className="w-full h-96 rounded-xl border border-[var(--border-subtle)] bg-white"
              />
            ) : (
              <img
                src={previewModal.dataUrl}
                alt="Payment receipt proof"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-white object-contain max-h-[60vh]"
              />
            )}
            <div className="text-[11px] font-mono-num text-[var(--text-muted)] break-all">
              SHA-256 Proof: {previewModal.sha256Hash}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
