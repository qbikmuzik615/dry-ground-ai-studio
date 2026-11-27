import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  FileSignature,
  Plus,
  ScrollText,
  ShieldAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { formatCurrencyCents } from '../utils/recoveryLogic';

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
  const { user, house, setActiveView, showToast } = useApp();
  const [dash, setDash] = useState<StaffDashboardResponse | null>(null);
  const [residents, setResidents] = useState<ResidentRosterItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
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
  }, [showToast]);

  const roleTitle =
    user?.role === 'admin'
      ? 'Administrator · All 3 Nashville Homes'
      : user?.role === 'finance'
      ? 'Finance · Billing & Reconciliation'
      : `House Manager · ${house?.name || 'Assigned Residence'}`;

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
          <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
            <h2 className="font-serif-display text-lg font-semibold">
              Residents ({residents.length})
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
                {residents.slice(0, 8).map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--bg-subtle)]/40">
                    <td className="px-5 py-3 font-semibold whitespace-nowrap">{r.displayName}</td>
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
                ))}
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
                  onClick={() => setActiveView('community')}
                  className="btn-secondary w-full py-2.5 text-xs"
                >
                  Post House Announcement
                </button>
              </>
            )}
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
    void loadData();
  }, []);

  const handleAddResident = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/residents', {
        method: 'POST',
        body: JSON.stringify({
          displayName: newName,
          email: newEmail,
          houseId: newHouseId,
          bedLabel: newBed,
          phone: newPhone,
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
                  <div className="text-xs text-[var(--text-muted)]">{r.phone || r.email}</div>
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
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Phone number (optional)"
              className="input-field"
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
                className="input-field"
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
                className="input-field"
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
  const { showToast } = useApp();
  const [byHouse, setByHouse] = useState<ReportHouseRow[]>([]);
  const [openGrievances, setOpenGrievances] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ byHouse: ReportHouseRow[]; openConfidentialGrievances: number | null }>('/api/reports')
      .then((res) => {
        setByHouse(res.byHouse || []);
        setOpenGrievances(res.openConfidentialGrievances);
      })
      .catch((err) => showToast(err?.message || 'Unable to load reports.', 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

  return (
    <div className="space-y-6">
      <div>
        <div className="eyebrow-label">Compliance & Operations Reporting</div>
        <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
          House Reports.
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Occupancy, meeting sheet verification rates, and rent reconciliation by residence. Private
          resident check-in journals are never included in operational reports.
        </p>
      </div>

      {openGrievances !== null && (
        <div className="surface-card p-4 flex items-center gap-3 bg-[var(--tint-lavender)] text-sm">
          <ClipboardList className="w-5 h-5 text-[var(--accent-primary)]" />
          <span>
            Central Admin Confidential Grievance Queue:{' '}
            <strong className="font-mono-num">{openGrievances}</strong> open item(s).
          </span>
        </div>
      )}

      {loading ? (
        <div className="surface-card p-6 text-sm text-[var(--text-muted)]">Generating report...</div>
      ) : (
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
      )}
    </div>
  );
};

/* ===========================
   4. ADMIN AUDIT TRAIL VIEW
   =========================== */
export const StaffAuditView: React.FC = () => {
  const { showToast } = useApp();
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ logs: AuditLogRow[] }>('/api/audit')
      .then((res) => setLogs(res.logs || []))
      .catch((err) => showToast(err?.message || 'Unable to load audit log.', 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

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
