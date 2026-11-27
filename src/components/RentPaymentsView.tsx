import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Info,
  Plus,
  Receipt,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { canReconcileInvoice, formatCurrencyCents } from '../utils/recoveryLogic';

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
  reportedAt: string | null;
  reconciledAt: string | null;
}

interface ResidentOption {
  id: number;
  displayName: string;
  houseName: string;
}

export const RentPaymentsView: React.FC = () => {
  const { user, house, showToast } = useApp();
  const canReconcile = user ? canReconcileInvoice(user.role) : false;

  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [residents, setResidents] = useState<ResidentOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [reportingId, setReportingId] = useState<number | null>(null);
  const [reportMethod, setReportMethod] = useState<'Venmo' | 'Zelle' | 'Cash App' | 'Money Order' | 'Other'>('Venmo');
  const [reportRef, setReportRef] = useState('');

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
      showToast('Invoice marked as reconciled.', 'success');
      await loadLedger();
    } catch (err: any) {
      showToast(err?.message || 'Unable to reconcile invoice.', 'error');
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = Math.round(parseFloat(newAmountDollars) * 100);
    if (!newUserId || isNaN(cents) || cents < 100) {
      showToast('Enter a valid resident and dollar amount.', 'error');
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
      showToast('Invoice added to ledger.', 'success');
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
          Weekly rent ranges from $200–$225/week depending on residence and room. Submit external
          payments via Venmo or approved methods, then report your confirmation reference below.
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
              Venmo is an external payment app—payments are not automatically settled inside this
              portal. Include your full name and house in the memo, then click “Report Payment” on
              your invoice so Finance can reconcile it.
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

      {/* Finance / Admin Create Invoice Form */}
      {canReconcile && (
        <form onSubmit={handleCreateInvoice} className="surface-card p-5 space-y-4">
          <h2 className="font-serif-display text-lg font-semibold flex items-center gap-2">
            <Plus className="w-4 h-4 text-[var(--accent-primary)]" />
            Issue Weekly Rent or Move-In Invoice
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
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
            <input
              type="text"
              required
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Invoice label"
              className="input-field"
            />
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={newAmountDollars}
              onChange={(e) => setNewAmountDollars(e.target.value)}
              placeholder="215.00"
              className="input-field font-mono-num"
            />
            <input
              type="date"
              required
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
              className="input-field"
            />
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
                  <div>
                    <div className="font-semibold text-sm">
                      {inv.label}
                      {user?.role !== 'resident' && (
                        <span className="text-[var(--text-muted)] font-normal">
                          {' '}
                          · {inv.residentName}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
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

                  <div className="flex items-center gap-3">
                    <span className="font-mono-num text-lg font-bold">
                      {formatCurrencyCents(inv.amountCents)}
                    </span>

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
    </div>
  );
};
