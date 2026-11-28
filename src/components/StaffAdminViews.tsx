import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSignature,
  FileSpreadsheet,
  Plus,
  ScrollText,
  Search,
  Send,
  ShieldAlert,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadStaffReportCsv } from '../lib/api';
import type {
  AttendanceRecordExportRow,
  ResidentActivityExportRow,
} from '../utils/csvExport';
import { formatCurrencyCents } from '../utils/recoveryLogic';
import { formatUsPhone, isValidUsPhone, toTelHref } from '../utils/validation';

interface StaffDashboardResponse {
  role: string;
  kpis: {
    residentCount: number;
    pendingMeetings: number;
    openRequests: number;
    openGrievances: number;
    unreconciledInvoices: number;
    pendingIntakes: number;
    weeklyCheckinsCount: number;
  };
}

interface ResidentRosterItem {
  id: number;
  displayName: string;
  email: string;
  phone: string;
  houseId: number | null;
  houseName: string;
  bedLabel: string;
  moveInDate: string | null;
  employmentStatus: string;
  sponsorName: string;
  status: string;
  weeklyCheckinSubmitted: boolean;
}

interface ChoreItem {
  id: number;
  assigneeName: string;
  title: string;
  area: string;
  dueDate: string;
  status: string;
}

interface ReportHouseRow {
  houseId: number;
  houseName: string;
  address: string;
  residentCount: number;
  bedCapacity: number;
  meetingsLogged: number;
  meetingsVerified: number;
  verificationRate: number;
  collectedCents: number;
  outstandingCents: number;
}

interface AuditLogRow {
  id: number;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: number | null;
  summary: string;
  createdAt: string;
}

/* ===========================
   1. STAFF OVERVIEW DASHBOARD
   =========================== */
export const StaffOverviewView: React.FC = () => {
  const { user, house, houses, setActiveView, showToast } = useApp();
  const [dash, setDash] = useState<StaffDashboardResponse | null>(null);
  const [residents, setResidents] = useState<ResidentRosterItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedHouseId, setSelectedHouseId] = useState<string>('all');
  const [residentSearch, setResidentSearch] = useState('');

  // Push Announcement Modal
  const [pushModalOpen, setPushModalOpen] = useState(false);
  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [pushCategory, setPushCategory] = useState<'announcement' | 'meeting' | 'operations' | 'urgent'>('announcement');
  const [pushHouseId, setPushHouseId] = useState<string>('all');
  const [sendingPush, setSendingPush] = useState(false);

  useEffect(() => {
    if (!user || user.role === 'resident') return;
    void Promise.all([
      apiFetch<StaffDashboardResponse>('/api/dashboard'),
      apiFetch<{ residents: ResidentRosterItem[] }>('/api/residents'),
    ])
      .then(([d, r]) => {
        setDash(d);
        setResidents(r.residents || []);
      })
      .catch((err) => showToast(err?.message || 'Unable to load operations overview.', 'error'))
      .finally(() => setLoading(false));
  }, [showToast, user]);

  const filteredResidents = useMemo(() => {
    const q = residentSearch.trim().toLowerCase();
    return residents.filter((r) => {
      if (selectedHouseId !== 'all' && String(r.houseId) !== selectedHouseId) return false;
      if (!q) return true;
      return (
        r.displayName.toLowerCase().includes(q) ||
        r.houseName.toLowerCase().includes(q) ||
        (r.bedLabel || '').toLowerCase().includes(q)
      );
    });
  }, [residents, residentSearch, selectedHouseId]);

  if (!user || user.role === 'resident') return null;

  const roleTitle =
    user?.role === 'admin'
      ? 'Administrator · All 3 Nashville Homes'
      : user?.role === 'finance'
      ? 'Finance · Billing & Reconciliation'
      : `House Manager · ${house?.name || 'Assigned Residence'}`;

  const handleSendPushAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pushTitle.trim() || !pushBody.trim()) return;
    setSendingPush(true);
    try {
      await apiFetch('/api/push/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          title: pushTitle.trim(),
          body: pushBody.trim(),
          category: pushCategory,
          houseId:
            user.role === 'manager'
              ? user.houseId
              : pushHouseId === 'all'
              ? null
              : Number(pushHouseId),
        }),
      });
      setPushTitle('');
      setPushBody('');
      setPushModalOpen(false);
      showToast('Announcement posted and push notifications dispatched.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Unable to send announcement.', 'error');
    } finally {
      setSendingPush(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">{roleTitle}</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            House overview.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Operational records stay separate from private reflections, AI Companion sessions, and
            optional recovery chips.
          </p>
        </div>
        {user.role !== 'manager' && houses.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="overview-house-filter" className="sr-only">
              Filter by residence
            </label>
            <select
              id="overview-house-filter"
              value={selectedHouseId}
              onChange={(e) => setSelectedHouseId(e.target.value)}
              className="input-field sm:w-52 text-xs font-semibold"
            >
              <option value="all">All {houses.length} homes</option>
              {houses.map((h) => (
                <option key={h.id} value={String(h.id)}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* 4 Tinted Haven KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setActiveView('staff-roster')}
          className="text-left rounded-2xl p-5 bg-[var(--tint-sage)] border border-[var(--border-subtle)] hover:opacity-95 transition"
        >
          <Users className="w-5 h-5 text-[var(--accent-primary)]" />
          <div className="font-mono-num text-3xl font-bold mt-2">
            {loading ? '—' : dash?.kpis.residentCount ?? 0}
          </div>
          <div className="text-xs font-semibold mt-0.5">Active Residents</div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {user?.role === 'manager' ? house?.name : 'Across 3 homes'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('intake')}
          className="text-left rounded-2xl p-5 bg-[var(--tint-amber)] border border-[var(--border-subtle)] hover:opacity-95 transition"
        >
          <FileSignature className="w-5 h-5 text-[var(--accent-warm)]" />
          <div className="font-mono-num text-3xl font-bold mt-2">
            {loading ? '—' : dash?.kpis.pendingIntakes ?? 0}
          </div>
          <div className="text-xs font-semibold mt-0.5">Pending Intakes</div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {dash?.kpis.pendingMeetings ?? 0} meetings to verify
          </div>
        </button>

        <div className="rounded-2xl p-5 bg-[var(--tint-sky)] border border-[var(--border-subtle)]">
          <CalendarCheck className="w-5 h-5 text-[var(--accent-primary)]" />
          <div className="font-mono-num text-3xl font-bold mt-2">
            {loading ? '—' : dash?.kpis.weeklyCheckinsCount ?? 0}
          </div>
          <div className="text-xs font-semibold mt-0.5">Weekly Check-Ins</div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            Submission count only (journals private)
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveView(user?.role === 'finance' ? 'rent' : 'support')}
          className="text-left rounded-2xl p-5 bg-[var(--tint-lavender)] border border-[var(--border-subtle)] hover:opacity-95 transition"
        >
          <ShieldAlert className="w-5 h-5 text-[var(--accent-primary)]" />
          <div className="font-mono-num text-3xl font-bold mt-2">
            {loading
              ? '—'
              : user?.role === 'finance'
              ? dash?.kpis.unreconciledInvoices ?? 0
              : dash?.kpis.openRequests ?? 0}
          </div>
          <div className="text-xs font-semibold mt-0.5">
            {user?.role === 'finance' ? 'Open Invoices' : 'Open Requests'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {user?.role === 'admin'
              ? `${dash?.kpis.openGrievances ?? 0} confidential grievance(s)`
              : user?.role === 'finance'
              ? 'Awaiting reconciliation'
              : 'House queue'}
          </div>
        </button>
      </div>

      {/* Main Split: Roster Snapshot + Needs Attention / Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 surface-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-serif-display text-lg font-semibold">
                Residents ({filteredResidents.length})
              </h2>
              <button
                type="button"
                onClick={() => setActiveView('staff-roster')}
                className="text-xs font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
              >
                <span>Full roster</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="relative sm:w-56">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={residentSearch}
                onChange={(e) => setResidentSearch(e.target.value)}
                placeholder="Search residents..."
                aria-label="Search residents"
                className="input-field pl-9 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-[var(--bg-subtle)]/70 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                <tr>
                  <th className="px-5 py-3 whitespace-nowrap">Resident</th>
                  <th className="px-4 py-3 whitespace-nowrap">House / Bed</th>
                  <th className="px-4 py-3 whitespace-nowrap">Move-In</th>
                  <th className="px-4 py-3 whitespace-nowrap">Weekly Check-In</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredResidents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-6 text-center text-xs text-[var(--text-muted)]">
                      No residents match the current search or house filter.
                    </td>
                  </tr>
                ) : (
                  filteredResidents.slice(0, 8).map((r) => {
                    const initials = r.displayName
                      .split(/\s+/)
                      .map((p) => p.charAt(0))
                      .join('')
                      .slice(0, 2)
                      .toUpperCase();
                    return (
                      <tr key={r.id} className="hover:bg-[var(--bg-subtle)]/40">
                        <td className="px-5 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold text-[11px] flex items-center justify-center shrink-0">
                              {initials}
                            </span>
                            <span className="font-semibold">{r.displayName}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[var(--text-secondary)]">
                          {r.houseName}
                          {r.bedLabel ? ` · ${r.bedLabel}` : ''}
                        </td>
                        <td className="px-4 py-3 font-mono-num text-xs text-[var(--text-muted)] whitespace-nowrap">
                          {r.moveInDate || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          {r.weeklyCheckinSubmitted ? (
                            <span className="text-[var(--accent-primary)] font-semibold">
                              Submitted
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">Pending</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs uppercase font-semibold text-[var(--text-secondary)] whitespace-nowrap">
                          {r.status.replace('_', ' ')}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="surface-card p-5 space-y-3">
            <h2 className="font-serif-display text-lg font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[var(--accent-warm)]" />
              <span>Needs attention</span>
            </h2>
            <div className="space-y-2 text-xs">
              {(dash?.kpis.pendingIntakes ?? 0) > 0 && user?.role !== 'finance' && (
                <button
                  type="button"
                  onClick={() => setActiveView('intake')}
                  className="w-full text-left rounded-xl bg-[var(--tint-amber)] p-3 flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold">
                      {dash?.kpis.pendingIntakes} pending intake review
                    </div>
                    <div className="text-[var(--text-muted)]">Verify ID, handbook & screen</div>
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}
              {(dash?.kpis.pendingMeetings ?? 0) > 0 && user?.role !== 'finance' && (
                <button
                  type="button"
                  onClick={() => setActiveView('meetings')}
                  className="w-full text-left rounded-xl bg-[var(--tint-sage)] p-3 flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold">
                      {dash?.kpis.pendingMeetings} meeting sheet(s) awaiting sign-off
                    </div>
                    <div className="text-[var(--text-muted)]">Verify chair signatures</div>
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}
              {user?.role === 'admin' && (dash?.kpis.openGrievances ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveView('support')}
                  className="w-full text-left rounded-xl bg-red-500/10 border border-red-500/20 p-3 flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold text-red-700 dark:text-red-300">
                      {dash?.kpis.openGrievances} Confidential Grievance(s)
                    </div>
                    <div className="text-[var(--text-muted)]">Admin-only review queue</div>
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}
              {(dash?.kpis.unreconciledInvoices ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveView('rent')}
                  className="w-full text-left rounded-xl bg-[var(--tint-sky)] p-3 flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold">
                      {dash?.kpis.unreconciledInvoices} invoice(s) awaiting reconciliation
                    </div>
                    <div className="text-[var(--text-muted)]">Review external Venmo reports</div>
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}
            </div>
          </div>

          <div className="surface-card p-5 space-y-2.5">
            <h2 className="font-serif-display text-lg font-semibold">Quick actions</h2>
            {user?.role !== 'finance' && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveView('intake')}
                  className="btn-primary w-full py-2.5 text-xs"
                >
                  Review Intakes & Signed PDFs
                </button>
                <button
                  type="button"
                  onClick={() => setPushModalOpen(true)}
                  className="btn-secondary w-full py-2.5 text-xs inline-flex items-center justify-center gap-1.5"
                >
                  <BellRing className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Send Push Announcement</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setActiveView('staff-reports')}
              className="btn-secondary w-full py-2.5 text-xs inline-flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Export Reports (CSV)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('rent')}
              className="btn-secondary w-full py-2.5 text-xs"
            >
              Open Rent Ledger
            </button>
          </div>
        </div>
      </div>

      {/* Push Announcement Modal */}
      {pushModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="push-modal-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSendPushAnnouncement}
            className="surface-card w-full max-w-lg p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
              <h3 id="push-modal-title" className="font-serif-display text-xl font-semibold flex items-center gap-2">
                <BellRing className="w-5 h-5 text-[var(--accent-primary)]" />
                <span>Send Push Announcement</span>
              </h3>
              <button
                type="button"
                onClick={() => setPushModalOpen(false)}
                aria-label="Close push announcement dialog"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Posts to the Community Bulletin and dispatches an immediate Web Push notification to
              subscribed resident devices.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {user.role === 'admin' ? (
                <div className="space-y-1">
                  <label htmlFor="push-house-select" className="text-xs font-semibold">
                    Target Residence
                  </label>
                  <select
                    id="push-house-select"
                    value={pushHouseId}
                    onChange={(e) => setPushHouseId(e.target.value)}
                    className="input-field text-xs"
                  >
                    <option value="all">All Nashville Homes</option>
                    {houses.map((h) => (
                      <option key={h.id} value={String(h.id)}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-xs font-semibold">Target Residence</div>
                  <div className="input-field text-xs bg-[var(--bg-subtle)]">
                    {house?.name || 'Assigned Residence'}
                  </div>
                </div>
              )}
              <div className="space-y-1">
                <label htmlFor="push-cat-select" className="text-xs font-semibold">
                  Category
                </label>
                <select
                  id="push-cat-select"
                  value={pushCategory}
                  onChange={(e) =>
                    setPushCategory(e.target.value as 'announcement' | 'meeting' | 'operations' | 'urgent')
                  }
                  className="input-field text-xs"
                >
                  <option value="announcement">Announcement</option>
                  <option value="meeting">House Meeting Reminder</option>
                  <option value="operations">House Operations</option>
                  <option value="urgent">Urgent Notice</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="push-title-input" className="text-xs font-semibold">
                Alert Title
              </label>
              <input
                id="push-title-input"
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={pushTitle}
                onChange={(e) => setPushTitle(e.target.value)}
                placeholder="e.g., Sunday 6:00 PM House Meeting Reminder"
                className="input-field"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="push-body-input" className="text-xs font-semibold">
                Message
              </label>
              <textarea
                id="push-body-input"
                required
                minLength={5}
                maxLength={400}
                rows={3}
                value={pushBody}
                onChange={(e) => setPushBody(e.target.value)}
                placeholder="Share clear timing, meeting details, or house updates..."
                className="input-field"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPushModalOpen(false)}
                className="btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingPush}
                className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingPush ? 'Sending...' : 'Send Push Alert'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Intake Workflow Strip */}
      <div className="surface-card p-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">
          Standard Intake & Verification Workflow
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>1. Verify Photo ID & Contact Info</span>
            </div>
            <p className="text-[var(--text-secondary)]">
              Confirm emergency contact, employment plan, and private ID upload (no SSN collected).
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>2. Review Signed Handbook</span>
            </div>
            <p className="text-[var(--text-secondary)]">
              Confirm active Handbook v1.1 e-signature and supervised intake screening.
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>3. Archive Signed PDF Packet</span>
            </div>
            <p className="text-[var(--text-secondary)]">
              Download the SHA-256 certified PDF packet (with consented ID attachment) for house
              records.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ===========================
   2. RESIDENTS & CHORES VIEW
   =========================== */
export const StaffRosterChoresView: React.FC = () => {
  const { user, houses, showToast } = useApp();
  const isAdmin = user?.role === 'admin';
  const canAssignChores = user?.role === 'admin' || user?.role === 'manager';

  const [residents, setResidents] = useState<ResidentRosterItem[]>([]);
  const [chores, setChores] = useState<ChoreItem[]>([]);
  const [search, setSearch] = useState('');

  // Add Resident (Admin only)
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newHouseId, setNewHouseId] = useState<number>(houses[0]?.id || 1);
  const [newBed, setNewBed] = useState('');
  const [newPhone, setNewPhone] = useState('');

  // Assign Chore
  const [choreAssigneeId, setChoreAssigneeId] = useState<number>(0);
  const [choreTitle, setChoreTitle] = useState('');
  const [choreArea, setChoreArea] = useState('Kitchen & Common Area');
  const [choreDue, setChoreDue] = useState(() => new Date().toISOString().slice(0, 10));

  const loadData = async () => {
    try {
      const [resList, choreList] = await Promise.all([
        apiFetch<{ residents: ResidentRosterItem[] }>('/api/residents'),
        user?.role === 'finance'
          ? Promise.resolve({ chores: [] })
          : apiFetch<{ chores: ChoreItem[] }>('/api/chores'),
      ]);
      setResidents(resList.residents || []);
      setChores(choreList.chores || []);
      if (!choreAssigneeId && resList.residents?.length) {
        setChoreAssigneeId(resList.residents[0].id);
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to load roster.', 'error');
    }
  };

  useEffect(() => {
    if (!user || user.role === 'resident') return;
    void loadData();
  }, [user]);

  if (!user || user.role === 'resident') return null;

  const handleAddResident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPhone.trim() && !isValidUsPhone(newPhone)) {
      showToast('Enter a valid 10-digit US phone number, e.g. (615) 555-0199.', 'error');
      return;
    }
    try {
      await apiFetch('/api/residents', {
        method: 'POST',
        body: JSON.stringify({
          displayName: newName,
          email: newEmail,
          houseId: newHouseId,
          bedLabel: newBed,
          phone: newPhone.trim() ? formatUsPhone(newPhone) : '',
        }),
      });
      setNewName('');
      setNewEmail('');
      setNewBed('');
      setNewPhone('');
      showToast('Resident added to house roster.', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Unable to add resident.', 'error');
    }
  };

  const handleAssignChore = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/chores', {
        method: 'POST',
        body: JSON.stringify({
          assigneeId: choreAssigneeId,
          title: choreTitle,
          area: choreArea,
          dueDate: choreDue,
        }),
      });
      setChoreTitle('');
      showToast('Chore assigned.', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Unable to assign chore.', 'error');
    }
  };

  const filtered = residents.filter(
    (r) =>
      r.displayName.toLowerCase().includes(search.toLowerCase()) ||
      r.houseName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">House Operations</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            Residents & Chores.
          </h1>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search resident or house..."
          className="input-field sm:w-64"
        />
      </div>

      {/* Roster Table */}
      <div className="surface-card overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="bg-[var(--bg-subtle)]/70 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            <tr>
              <th className="px-5 py-3">Resident</th>
              <th className="px-4 py-3">House / Bed</th>
              <th className="px-4 py-3">Sponsor</th>
              <th className="px-4 py-3">Employment</th>
              <th className="px-4 py-3">Check-In</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {filtered.map((r) => (
              <tr key={r.id}>
                <td className="px-5 py-3">
                  <div className="font-semibold">{r.displayName}</div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {r.phone ? (
                      <a href={toTelHref(r.phone)} className="text-[var(--accent-primary)] hover:underline">
                        {formatUsPhone(r.phone) || r.phone}
                      </a>
                    ) : (
                      r.email
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 text-[var(--text-secondary)]">
                  {r.houseName} {r.bedLabel ? `· ${r.bedLabel}` : ''}
                </td>
                <td className="px-4 py-3 text-xs">{r.sponsorName || 'Pending (14d standard)'}</td>
                <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                  {r.employmentStatus || '—'}
                </td>
                <td className="px-4 py-3 text-xs font-semibold">
                  {r.weeklyCheckinSubmitted ? (
                    <span className="text-[var(--accent-primary)]">Submitted</span>
                  ) : (
                    <span className="text-[var(--text-muted)]">Pending</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {isAdmin && (
          <form onSubmit={handleAddResident} className="surface-card p-6 space-y-3">
            <h2 className="font-serif-display text-lg font-semibold flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[var(--accent-primary)]" />
              Add New Resident
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Full name"
                className="input-field"
              />
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Email address"
                className="input-field"
              />
              <select
                value={newHouseId}
                onChange={(e) => setNewHouseId(Number(e.target.value))}
                className="input-field"
              >
                {houses.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newBed}
                onChange={(e) => setNewBed(e.target.value)}
                placeholder="Bed (e.g., Room 2 · Lower)"
                className="input-field"
              />
            </div>
            <input
              type="tel"
              inputMode="tel"
              value={newPhone}
              onChange={(e) => setNewPhone(formatUsPhone(e.target.value))}
              placeholder="Phone number (615) 555-0199"
              className="input-field font-mono-num"
            />
            <button type="submit" className="btn-primary px-4 py-2 text-xs">
              Add Resident
            </button>
          </form>
        )}

        {canAssignChores && (
          <form onSubmit={handleAssignChore} className="surface-card p-6 space-y-3">
            <h2 className="font-serif-display text-lg font-semibold flex items-center gap-2">
              <Plus className="w-4 h-4 text-[var(--accent-primary)]" />
              Assign House Chore
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={choreAssigneeId}
                onChange={(e) => setChoreAssigneeId(Number(e.target.value))}
                className="input-field min-w-0"
              >
                {residents.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.displayName} ({r.houseName})
                  </option>
                ))}
              </select>
              <input
                type="date"
                required
                value={choreDue}
                onChange={(e) => setChoreDue(e.target.value)}
                className="input-field min-w-0"
              />
            </div>
            <input
              type="text"
              required
              value={choreTitle}
              onChange={(e) => setChoreTitle(e.target.value)}
              placeholder="Chore description (e.g., Sweep front porch & take trash to curb)"
              className="input-field"
            />
            <input
              type="text"
              required
              value={choreArea}
              onChange={(e) => setChoreArea(e.target.value)}
              placeholder="House area"
              className="input-field"
            />
            <button type="submit" className="btn-primary px-4 py-2 text-xs">
              Assign Chore
            </button>
          </form>
        )}
      </div>

      {canAssignChores && chores.length > 0 && (
        <div className="surface-card p-5 space-y-3">
          <h2 className="font-serif-display text-lg font-semibold">Active House Chores</h2>
          <div className="divide-y divide-[var(--border-subtle)] text-xs sm:text-sm">
            {chores.map((c) => (
              <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <span className="font-semibold">{c.title}</span>
                  <span className="text-[var(--text-muted)]">
                    {' '}
                    · {c.assigneeName} · {c.area} · Due {c.dueDate}
                  </span>
                </div>
                <span className="text-xs font-semibold uppercase text-[var(--accent-primary)]">
                  {c.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ===========================
   3. OPERATIONAL REPORTS VIEW
   =========================== */
export const StaffReportsView: React.FC = () => {
  const { user, house, houses, showToast } = useApp();
  const [byHouse, setByHouse] = useState<ReportHouseRow[]>([]);
  const [activityRows, setActivityRows] = useState<ResidentActivityExportRow[]>([]);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRecordExportRow[]>([]);
  const [openGrievances, setOpenGrievances] = useState<number | null>(null);
  const [selectedHouseId, setSelectedHouseId] = useState<string>('all');
  const [previewTab, setPreviewTab] = useState<'activity' | 'attendance'>('activity');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [exportingType, setExportingType] = useState<'combined' | 'activity' | 'attendance' | null>(null);

  const numericHouseFilter =
    user?.role === 'manager'
      ? user.houseId
      : selectedHouseId === 'all'
      ? null
      : Number(selectedHouseId);

  useEffect(() => {
    if (!user || user.role === 'resident') return;
    setLoading(true);
    const query = numericHouseFilter ? `?houseId=${numericHouseFilter}` : '';
    apiFetch<{
      byHouse: ReportHouseRow[];
      activityRows: ResidentActivityExportRow[];
      attendanceRows: AttendanceRecordExportRow[];
      openConfidentialGrievances: number | null;
    }>(`/api/reports${query}`)
      .then((res) => {
        setByHouse(res.byHouse || []);
        setActivityRows(res.activityRows || []);
        setAttendanceRows(res.attendanceRows || []);
        setOpenGrievances(res.openConfidentialGrievances);
      })
      .catch((err) => showToast(err?.message || 'Unable to load reports.', 'error'))
      .finally(() => setLoading(false));
  }, [numericHouseFilter, showToast, user]);

  const filteredActivity = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activityRows;
    return activityRows.filter(
      (r) =>
        r.residentName.toLowerCase().includes(q) ||
        r.houseName.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
    );
  }, [activityRows, searchQuery]);

  const filteredAttendance = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return attendanceRows;
    return attendanceRows.filter(
      (a) =>
        a.residentName.toLowerCase().includes(q) ||
        a.meetingName.toLowerCase().includes(q) ||
        a.fellowship.toLowerCase().includes(q) ||
        a.houseName.toLowerCase().includes(q)
    );
  }, [attendanceRows, searchQuery]);

  if (!user || user.role === 'resident') return null;

  const handleExportCsv = async (type: 'combined' | 'activity' | 'attendance') => {
    setExportingType(type);
    try {
      const fileName = await downloadStaffReportCsv(type, numericHouseFilter);
      showToast(`Exported ${fileName}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Unable to export CSV file.', 'error');
    } finally {
      setExportingType(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + CSV Export Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="eyebrow-label">Compliance & Operations Reporting</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            House Reports.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
            Occupancy, meeting sheet verification rates, and rent reconciliation by residence.
            Private resident check-in journals and personal sobriety counters are never included in
            operational reports or CSV exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {user.role !== 'manager' && houses.length > 0 ? (
            <select
              aria-label="Filter report by house"
              value={selectedHouseId}
              onChange={(e) => setSelectedHouseId(e.target.value)}
              className="input-field w-auto min-w-[165px] py-2 text-xs font-semibold"
            >
              <option value="all">All {houses.length} Homes</option>
              {houses.map((h) => (
                <option key={h.id} value={String(h.id)}>
                  {h.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-semibold text-[var(--text-secondary)] px-2">
              Scope: {house?.name || 'Assigned Residence'}
            </span>
          )}

          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => handleExportCsv('combined')}
            className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>
              {exportingType === 'combined'
                ? 'Exporting CSV...'
                : 'Export Activity & Attendance CSV'}
            </span>
          </button>
        </div>
      </div>

      {/* Dedicated Single-Dataset CSV Exports */}
      <div className="surface-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <FileSpreadsheet className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              CSV Export Downloads
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Download spreadsheets formatted for Excel and Google Sheets ({activityRows.length}{' '}
              resident activity rows · {attendanceRows.length} attendance records).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => handleExportCsv('activity')}
            className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>
              {exportingType === 'activity' ? 'Exporting...' : 'Resident Activity CSV'}
            </span>
          </button>
          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => handleExportCsv('attendance')}
            className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>
              {exportingType === 'attendance' ? 'Exporting...' : 'Attendance Records CSV'}
            </span>
          </button>
        </div>
      </div>

      {openGrievances !== null && (
        <div className="surface-card p-4 flex items-center gap-3 bg-[var(--tint-lavender)] text-sm">
          <ClipboardList className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
          <span>
            Central Admin Confidential Grievance Queue:{' '}
            <strong className="font-mono-num">{openGrievances}</strong> open item(s).
          </span>
        </div>
      )}

      {loading ? (
        <div className="surface-card p-6 text-sm text-[var(--text-muted)]">Generating report...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {byHouse.map((row) => (
              <div key={row.houseId} className="surface-card p-5 space-y-4">
                <div>
                  <h2 className="font-serif-display text-xl font-semibold">{row.houseName}</h2>
                  <div className="text-xs text-[var(--text-muted)]">{row.address}</div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                    <div className="text-[var(--text-muted)]">Occupancy</div>
                    <div className="font-mono-num text-lg font-bold mt-0.5">
                      {row.residentCount}/{row.bedCapacity}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                    <div className="text-[var(--text-muted)]">Meeting Verified</div>
                    <div className="font-mono-num text-lg font-bold mt-0.5">
                      {row.verificationRate}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-[var(--tint-sage)] p-3">
                    <div className="text-[var(--text-muted)]">Rent Reconciled</div>
                    <div className="font-mono-num text-base font-bold mt-0.5 text-[var(--accent-primary)]">
                      {formatCurrencyCents(row.collectedCents)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[var(--tint-amber)] p-3">
                    <div className="text-[var(--text-muted)]">Outstanding</div>
                    <div className="font-mono-num text-base font-bold mt-0.5">
                      {formatCurrencyCents(row.outstandingCents)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Interactive Preview Table of Exportable Activity & Attendance Data */}
          <section className="surface-card overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-xl w-fit">
                <button
                  type="button"
                  onClick={() => setPreviewTab('activity')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    previewTab === 'activity'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Resident Activity ({filteredActivity.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('attendance')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    previewTab === 'attendance'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Attendance Records ({filteredAttendance.length})
                </button>
              </div>
              <div className="relative sm:w-64">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter rows before export..."
                  aria-label="Filter report rows"
                  className="input-field pl-9 py-1.5 text-xs"
                />
              </div>
            </div>

            {previewTab === 'activity' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-[var(--bg-subtle)]/70 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <tr>
                      <th className="px-5 py-3 whitespace-nowrap">Resident</th>
                      <th className="px-4 py-3 whitespace-nowrap">House / Bed</th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">Meetings</th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">Chores</th>
                      <th className="px-4 py-3 whitespace-nowrap">Check-In</th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">Rent Reconciled</th>
                      <th className="px-4 py-3 whitespace-nowrap text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredActivity.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-6 text-center text-xs text-[var(--text-muted)]">
                          No resident activity rows found for this scope.
                        </td>
                      </tr>
                    ) : (
                      filteredActivity.map((r) => (
                        <tr key={r.residentId} className="hover:bg-[var(--bg-subtle)]/40">
                          <td className="px-5 py-3 font-semibold whitespace-nowrap">
                            {r.residentName}
                          </td>
                          <td className="px-4 py-3 text-[var(--text-secondary)] whitespace-nowrap">
                            {r.houseName}
                            {r.bedLabel ? ` · ${r.bedLabel}` : ''}
                          </td>
                          <td className="px-4 py-3 font-mono-num text-right whitespace-nowrap">
                            {r.meetingsVerified}/{r.meetingsLogged} ({r.verificationRatePct}%)
                          </td>
                          <td className="px-4 py-3 font-mono-num text-right whitespace-nowrap">
                            {r.choresCompleted}/{r.choresAssigned}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            {r.weeklyCheckinSubmitted ? (
                              <span className="text-[var(--accent-primary)] font-semibold">
                                Submitted
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">Pending</span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono-num text-right whitespace-nowrap text-[var(--accent-primary)]">
                            {formatCurrencyCents(r.rentReconciledCents)}
                          </td>
                          <td className="px-4 py-3 font-mono-num text-right whitespace-nowrap">
                            {formatCurrencyCents(r.rentOutstandingCents)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-[var(--bg-subtle)]/70 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <tr>
                      <th className="px-5 py-3 whitespace-nowrap">Date & Time</th>
                      <th className="px-4 py-3 whitespace-nowrap">Resident</th>
                      <th className="px-4 py-3 whitespace-nowrap">Meeting</th>
                      <th className="px-4 py-3 whitespace-nowrap">Proof</th>
                      <th className="px-4 py-3 whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filteredAttendance.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-6 text-center text-xs text-[var(--text-muted)]">
                          No attendance records found for this scope.
                        </td>
                      </tr>
                    ) : (
                      filteredAttendance.slice(0, 30).map((a) => (
                        <tr key={a.recordId} className="hover:bg-[var(--bg-subtle)]/40">
                          <td className="px-5 py-3 font-mono-num text-xs whitespace-nowrap">
                            {a.meetingDate} · {a.meetingTime}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-semibold">{a.residentName}</div>
                            <div className="text-[11px] text-[var(--text-muted)]">{a.houseName}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold">
                              {a.fellowship} · {a.meetingName}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">{a.location}</div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                            {a.gpsCheckedIn ? 'GPS' : 'Manual'} ·{' '}
                            {a.chairSigned ? 'Signed' : 'No Sig'}
                          </td>
                          <td className="px-4 py-3 text-xs uppercase font-semibold whitespace-nowrap">
                            <span
                              className={
                                a.status === 'verified'
                                  ? 'text-[var(--accent-primary)]'
                                  : 'text-[var(--accent-warm)]'
                              }
                            >
                              {a.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};

/* ===========================
   4. ADMIN AUDIT TRAIL VIEW
   =========================== */
export const StaffAuditView: React.FC = () => {
  const { user, showToast } = useApp();
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user || user.role !== 'admin') return;
    apiFetch<{ logs: AuditLogRow[] }>('/api/audit')
      .then((res) => setLogs(res.logs || []))
      .catch((err) => showToast(err?.message || 'Unable to load audit log.', 'error'))
      .finally(() => setLoading(false));
  }, [showToast, user]);

  if (!user || user.role !== 'admin') return null;

  return (
    <div className="space-y-6">
      <div>
        <div className="eyebrow-label">Administrator Compliance Trail</div>
        <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
          Audit Log.
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Append-only record of e-signatures, handbook publications, intake reviews, rent
          reconciliations, and confidential grievance filings.
        </p>
      </div>

      <div className="surface-card overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-[var(--text-muted)]">Loading audit trail...</div>
        ) : logs.length === 0 ? (
          <div className="p-6 text-sm text-[var(--text-muted)]">No audit entries yet.</div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {logs.map((entry) => (
              <div key={entry.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
                <div className="flex items-start gap-3">
                  <ScrollText className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{entry.summary}</div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {entry.action} · By {entry.actorName} ({entry.actorRole})
                    </div>
                  </div>
                </div>
                <div className="font-mono-num text-xs text-[var(--text-muted)] shrink-0">
                  {new Date(entry.createdAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
