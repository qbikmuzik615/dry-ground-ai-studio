import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileCheck2,
  FlaskConical,
  Loader2,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Thermometer,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import {
  buildNarrDailyComplianceCsv,
  computeCurfewSummary,
  createAllNegativePanels,
  type CurfewStatus,
  evaluateUa12Panel,
  getCurfewTargetForDate,
  type NarrComplianceExportRow,
  UA_12_PANEL_SUBSTANCES,
  type UaDetermination,
  type UaStripResult,
  type UaSubstance,
  validateSpecimenTemperature,
} from '../utils/companionOpsHelpers';

interface StaffResidentRow {
  id: number;
  displayName: string;
  houseId: number | null;
  houseName: string;
  bedLabel: string;
  phone: string;
  status: string;
}

interface CurfewLogRow {
  id: number;
  residentId: number;
  residentName: string;
  bedLabel: string;
  houseId: number | null;
  houseName: string;
  status: CurfewStatus;
  method: string;
  etaNote: string;
  notes: string;
  verifiedAt: string;
  sealHash: string;
  loggedBy: string;
}

interface UaScreenRow {
  id: number;
  residentId: number;
  residentName: string;
  houseId: number | null;
  houseName: string;
  tempF: number;
  tempValid: boolean;
  panels: Record<UaSubstance, UaStripResult>;
  determination: UaDetermination;
  positiveAnalytes: UaSubstance[];
  requiresGcmsSafeHarbor: boolean;
  collectorName: string;
  witnessName: string;
  lotNumber: string;
  notes: string;
  screenedAt: string;
  custodyHash: string;
}

interface ShiftHandoverRow {
  id: number;
  houseId: number | null;
  houseName: string;
  shiftLabel: string;
  note: string;
  priority: 'normal' | 'attention';
  loggedAt: string;
  loggedBy: string;
}

export const StaffCurfewUaView: React.FC = () => {
  const { user, houses, showToast } = useApp();
  const [loading, setLoading] = useState(true);
  const [residents, setResidents] = useState<StaffResidentRow[]>([]);
  const [curfewLogs, setCurfewLogs] = useState<CurfewLogRow[]>([]);
  const [uaScreens, setUaScreens] = useState<UaScreenRow[]>([]);
  const [shiftHandovers, setShiftHandovers] = useState<ShiftHandoverRow[]>([]);

  const [activeTab, setActiveTab] = useState<'curfew' | 'ua' | 'handover'>('curfew');
  const [curfewFilter, setCurfewFilter] = useState<'all' | 'checked_in' | 'pending' | 'excused'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [nowTick, setNowTick] = useState(() => new Date());

  // Log Curfew Modal state
  const [curfewModalResident, setCurfewModalResident] = useState<StaffResidentRow | null>(null);
  const [curfewStatus, setCurfewStatus] = useState<CurfewStatus>('checked_in');
  const [curfewMethod, setCurfewMethod] = useState<
    'Visual In-Person' | 'Geo-Fence GPS' | 'Keycard QR' | 'Approved Pass'
  >('Visual In-Person');
  const [curfewEta, setCurfewEta] = useState('');
  const [curfewNotes, setCurfewNotes] = useState('');
  const [savingCurfew, setSavingCurfew] = useState(false);

  // Record 12-Panel UA Modal state
  const [uaModalOpen, setUaModalOpen] = useState(false);
  const [uaResidentId, setUaResidentId] = useState<number>(0);
  const [uaTempF, setUaTempF] = useState<string>('97.4');
  const [uaPanels, setUaPanels] = useState<Record<UaSubstance, UaStripResult>>(() =>
    createAllNegativePanels()
  );
  const [uaRefused, setUaRefused] = useState(false);
  const [uaWitness, setUaWitness] = useState('Marcus Reed (House Mgr)');
  const [uaLotNumber, setUaLotNumber] = useState('CLIA-12P-2026B');
  const [uaNotes, setUaNotes] = useState('');
  const [savingUa, setSavingUa] = useState(false);

  // Custody certificate modal
  const [selectedCustodyScreen, setSelectedCustodyScreen] = useState<UaScreenRow | null>(null);

  // Shift Handover form
  const [handoverHouseId, setHandoverHouseId] = useState<number>(houses[0]?.id ?? 1);
  const [handoverShift, setHandoverShift] = useState('Evening Curfew Shift (6 PM – 11 PM)');
  const [handoverPriority, setHandoverPriority] = useState<'normal' | 'attention'>('normal');
  const [handoverNote, setHandoverNote] = useState('');
  const [savingHandover, setSavingHandover] = useState(false);

  const loadLedger = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        residents: StaffResidentRow[];
        curfewLogs: CurfewLogRow[];
        uaScreens: UaScreenRow[];
        shiftHandovers: ShiftHandoverRow[];
      }>('/api/staff/curfew-ua');
      setResidents(data.residents || []);
      setCurfewLogs(data.curfewLogs || []);
      setUaScreens(data.uaScreens || []);
      setShiftHandovers(data.shiftHandovers || []);
      if (data.residents?.length && !uaResidentId) {
        setUaResidentId(data.residents[0].id);
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to load Curfew Muster & UA ledger.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLedger();
    const interval = window.setInterval(() => setNowTick(new Date()), 60000);
    return () => window.clearInterval(interval);
  }, []);

  const curfewClock = useMemo(() => getCurfewTargetForDate(nowTick), [nowTick]);

  // Latest curfew status per resident for tonight's muster
  const latestCurfewByResident = useMemo(() => {
    const map = new Map<number, CurfewLogRow>();
    for (const log of curfewLogs) {
      if (!map.has(log.residentId)) {
        map.set(log.residentId, log);
      }
    }
    return map;
  }, [curfewLogs]);

  const rosterWithCurfew = useMemo(() => {
    return residents.map((r) => {
      const log = latestCurfewByResident.get(r.id) || null;
      const status: CurfewStatus = log ? log.status : 'pending';
      return { resident: r, log, status };
    });
  }, [residents, latestCurfewByResident]);

  const curfewSummary = useMemo(
    () => computeCurfewSummary(rosterWithCurfew.map((row) => ({ status: row.status }))),
    [rosterWithCurfew]
  );

  const filteredCurfewRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rosterWithCurfew.filter((row) => {
      if (curfewFilter === 'checked_in' && row.status !== 'checked_in') return false;
      if (curfewFilter === 'pending' && row.status !== 'pending' && row.status !== 'late') return false;
      if (curfewFilter === 'excused' && row.status !== 'excused') return false;
      if (q) {
        return (
          row.resident.displayName.toLowerCase().includes(q) ||
          row.resident.houseName.toLowerCase().includes(q) ||
          row.resident.bedLabel.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rosterWithCurfew, curfewFilter, searchQuery]);

  const parsedTemp = Number(uaTempF);
  const tempCheck = validateSpecimenTemperature(parsedTemp);
  const uaPreviewEval = evaluateUa12Panel(uaPanels, parsedTemp, uaRefused);

  const openCurfewModal = (resident: StaffResidentRow, presetStatus: CurfewStatus = 'checked_in') => {
    setCurfewModalResident(resident);
    setCurfewStatus(presetStatus);
    setCurfewMethod(presetStatus === 'excused' ? 'Approved Pass' : 'Visual In-Person');
    setCurfewEta('');
    setCurfewNotes('');
  };

  const handleSaveCurfew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!curfewModalResident) return;
    setSavingCurfew(true);
    try {
      await apiFetch('/api/staff/curfew', {
        method: 'POST',
        body: JSON.stringify({
          residentId: curfewModalResident.id,
          status: curfewStatus,
          method: curfewMethod,
          etaNote: curfewEta,
          notes: curfewNotes,
        }),
      });
      showToast(`Curfew logged for ${curfewModalResident.displayName}.`, 'success');
      setCurfewModalResident(null);
      await loadLedger();
    } catch (err: any) {
      showToast(err?.message || 'Unable to log curfew check-in.', 'error');
    } finally {
      setSavingCurfew(false);
    }
  };

  const handleSaveUa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uaResidentId) {
      showToast('Select a resident first.', 'error');
      return;
    }
    if (!Number.isFinite(parsedTemp)) {
      showToast('Enter a valid specimen temperature in °F.', 'error');
      return;
    }
    setSavingUa(true);
    try {
      await apiFetch('/api/staff/ua-screen', {
        method: 'POST',
        body: JSON.stringify({
          residentId: uaResidentId,
          tempF: parsedTemp,
          panels: uaPanels,
          refusedOrDilute: uaRefused,
          witnessName: uaWitness.trim(),
          lotNumber: uaLotNumber.trim(),
          notes: uaNotes.trim(),
        }),
      });
      showToast('Rapid 12-Panel UA screen sealed with SHA-256 chain of custody.', 'success');
      setUaModalOpen(false);
      setUaPanels(createAllNegativePanels());
      setUaTempF('97.4');
      setUaRefused(false);
      setUaNotes('');
      await loadLedger();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save UA screening.', 'error');
    } finally {
      setSavingUa(false);
    }
  };

  const handleSaveHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverNote.trim()) return;
    setSavingHandover(true);
    try {
      await apiFetch('/api/staff/shift-handover', {
        method: 'POST',
        body: JSON.stringify({
          houseId: user?.role === 'manager' ? user.houseId : handoverHouseId,
          shiftLabel: handoverShift,
          priority: handoverPriority,
          note: handoverNote.trim(),
        }),
      });
      showToast('Shift handover note logged for incoming house staff.', 'success');
      setHandoverNote('');
      await loadLedger();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save shift handover note.', 'error');
    } finally {
      setSavingHandover(false);
    }
  };

  const handleExportNarrCsv = () => {
    const exportRows: NarrComplianceExportRow[] = [
      ...curfewLogs.map((c) => ({
        category: 'CURFEW' as const,
        timestamp: c.verifiedAt,
        houseName: c.houseName,
        residentName: c.residentName,
        statusOrDetermination: c.status.toUpperCase(),
        verificationMethod: c.method,
        custodyHash: c.sealHash,
        notes: [c.etaNote, c.notes].filter(Boolean).join(' · '),
      })),
      ...uaScreens.map((u) => ({
        category: 'UA_12_PANEL' as const,
        timestamp: u.screenedAt,
        houseName: u.houseName,
        residentName: u.residentName,
        statusOrDetermination:
          u.positiveAnalytes.length > 0
            ? `${u.determination} (${u.positiveAnalytes.join('/')})`
            : u.determination,
        verificationMethod: `${u.tempF.toFixed(1)}°F · Witness: ${u.witnessName}`,
        custodyHash: u.custodyHash,
        notes: u.notes,
      })),
      ...shiftHandovers.map((h) => ({
        category: 'SHIFT_HANDOVER' as const,
        timestamp: h.loggedAt,
        houseName: h.houseName,
        residentName: h.loggedBy,
        statusOrDetermination: h.priority.toUpperCase(),
        verificationMethod: h.shiftLabel,
        custodyHash: '',
        notes: h.note,
      })),
    ];

    const csv = buildNarrDailyComplianceCsv(exportRows);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DryGround-NARR-Curfew-UA-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('NARR Level 3 Daily Curfew & UA Audit CSV downloaded.', 'success');
  };

  // Strict UI-level safeguard (backend also enforces requireRoles('admin', 'manager'))
  if (user?.role !== 'admin' && user?.role !== 'manager') {
    return (
      <div className="surface-card p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-[var(--accent-warm)] mx-auto" />
        <h2 className="font-serif-display text-xl font-semibold">Staff Access Required</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Nightly Curfew Muster and Rapid 12-Panel UA ledgers are restricted to authorized House
          Managers and Administrators.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Top Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">NARR Level 3 Operations · Staff Only</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            Curfew Muster & 12-Panel UA.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
            Verify nightly headcount before {curfewClock.curfewLabel}, log dual-witness rapid
            12-panel urine screenings with temperature integrity, and hand off shift notes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (residents.length && !uaResidentId) setUaResidentId(residents[0].id);
              setUaModalOpen(true);
            }}
            className="btn-primary px-4 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <FlaskConical className="w-4 h-4" />
            <span>Record 12-Panel UA</span>
          </button>
          <button
            type="button"
            onClick={handleExportNarrCsv}
            className="btn-secondary px-4 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Export NARR Audit CSV</span>
          </button>
        </div>
      </div>

      {/* KPI & Live Curfew Countdown Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="surface-card p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[var(--accent-warm)]" />
            <span>Tonight’s Curfew</span>
          </div>
          <div className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
            {curfewClock.curfewLabel}
          </div>
          <div className="text-xs text-[var(--text-secondary)] font-mono-num">
            {curfewClock.remainingLabel}
          </div>
        </div>

        <div className="surface-card p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>Accounted For</span>
          </div>
          <div className="font-mono-num text-2xl font-bold text-[var(--accent-primary)]">
            {curfewSummary.checkedIn + curfewSummary.excused}/{curfewSummary.total}
          </div>
          <div className="text-xs text-[var(--text-secondary)] font-mono-num">
            {curfewSummary.complianceRatePercent}% muster rate
          </div>
        </div>

        <div className="surface-card p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            <span>Pending Check-In</span>
          </div>
          <div className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
            {curfewSummary.pending + curfewSummary.late}
          </div>
          <div className="text-xs text-[var(--text-secondary)]">
            {curfewSummary.excused} approved pass(es)
          </div>
        </div>

        <div className="surface-card p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>12-Panel UA Ledger</span>
          </div>
          <div className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
            {uaScreens.length}
          </div>
          <div className="text-xs text-[var(--text-secondary)]">
            {uaScreens.filter((u) => u.requiresGcmsSafeHarbor).length} GC/MS safe harbor
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap sm:inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)] gap-1 max-w-full">
          {[
            { id: 'curfew' as const, label: `Curfew Muster (${residents.length})` },
            { id: 'ua' as const, label: `12-Panel UA (${uaScreens.length})` },
            { id: 'handover' as const, label: `Shift Handover (${shiftHandovers.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex-1 sm:flex-none px-3 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === 'curfew' && (
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search resident, bed, or house..."
              className="input-field !pl-9 !py-2 !text-xs"
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="surface-card p-10 text-center text-sm text-[var(--text-muted)]">
          Loading NARR compliance ledgers...
        </div>
      ) : activeTab === 'curfew' ? (
        <section className="surface-card overflow-hidden">
          <div className="p-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Residents' },
                  { id: 'checked_in', label: 'Checked In' },
                  { id: 'pending', label: 'Pending / Late' },
                  { id: 'excused', label: 'Passes / Excused' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCurfewFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    curfewFilter === f.id
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              Weeknights 10:00 PM · Weekends 11:00 PM
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-4 font-semibold">Resident & Bed</th>
                  <th className="py-3 px-4 font-semibold">House</th>
                  <th className="py-3 px-4 font-semibold">Curfew Status</th>
                  <th className="py-3 px-4 font-semibold">Verification / ETA</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredCurfewRoster.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-[var(--text-muted)]">
                      No residents match this curfew filter.
                    </td>
                  </tr>
                ) : (
                  filteredCurfewRoster.map(({ resident, log, status }) => (
                    <tr
                      key={resident.id}
                      className="hover:bg-[var(--bg-subtle)]/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {resident.displayName}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                          {resident.bedLabel}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[var(--text-secondary)]">
                        {resident.houseName}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 font-semibold ${
                            status === 'checked_in'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : status === 'excused'
                              ? 'text-sky-700 dark:text-sky-400'
                              : status === 'late'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {status === 'checked_in'
                            ? 'Checked In'
                            : status === 'excused'
                            ? 'Approved Pass'
                            : status === 'late'
                            ? 'Late / Follow-Up'
                            : 'Awaiting Muster'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[var(--text-secondary)]">
                        {log ? (
                          <div>
                            <div className="font-medium text-[var(--text-primary)]">
                              {log.method}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                              {new Date(log.verifiedAt).toLocaleTimeString([], {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                              {log.etaNote ? ` · ${log.etaNote}` : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[var(--text-muted)]">Not yet verified tonight</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openCurfewModal(resident, 'checked_in')}
                            className="btn-primary px-3 py-1.5 text-[11px]"
                          >
                            {status === 'checked_in' ? 'Update' : 'Log Check-In'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openCurfewModal(resident, 'excused')}
                            className="btn-secondary px-2.5 py-1.5 text-[11px]"
                          >
                            Pass
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : activeTab === 'ua' ? (
        <section className="surface-card overflow-hidden">
          <div className="p-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Rapid 12-Panel UA Screening Ledger</h2>
              <p className="text-xs text-[var(--text-muted)]">
                CLIA-waived 12-panel matrix (OPI, COC, AMP, mAMP, THC, BZO, BAR, MTD, OXY, BUP, FEN,
                EtG) with dual-witness SHA-256 chain of custody.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setUaModalOpen(true)}
              className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New UA Screen</span>
            </button>
          </div>

          {uaScreens.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <FlaskConical className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
              <div className="text-sm font-semibold">No 12-panel UA screens recorded yet</div>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                Record random or intake rapid 12-panel screens with specimen temperature check
                (90°F–100°F) and dual-witness chain of custody.
              </p>
              <button
                type="button"
                onClick={() => setUaModalOpen(true)}
                className="btn-primary px-4 py-2 text-xs"
              >
                Log First 12-Panel UA
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-3 px-4 font-semibold">Resident</th>
                    <th className="py-3 px-4 font-semibold">Temp Strip</th>
                    <th className="py-3 px-4 font-semibold">Determination</th>
                    <th className="py-3 px-4 font-semibold">Collector / Witness</th>
                    <th className="py-3 px-4 font-semibold text-right">Chain of Custody</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {uaScreens.map((screen) => (
                    <tr key={screen.id} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {screen.residentName}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                          {screen.houseName} · {new Date(screen.screenedAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-num">
                        <span
                          className={
                            screen.tempValid
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : 'text-red-700 dark:text-red-400 font-semibold'
                          }
                        >
                          {screen.tempF.toFixed(1)}°F
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div
                          className={`font-semibold ${
                            screen.determination === 'Negative'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : screen.determination === 'Presumptive Positive'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {screen.determination}
                        </div>
                        {screen.positiveAnalytes.length > 0 && (
                          <div className="text-[11px] font-mono-num text-amber-700 dark:text-amber-400">
                            Flagged: {screen.positiveAnalytes.join(', ')} · GC/MS Safe Harbor
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[var(--text-secondary)]">
                        <div>{screen.collectorName}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Witness: {screen.witnessName}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedCustodyScreen(screen)}
                          className="btn-secondary px-3 py-1.5 text-[11px] inline-flex items-center gap-1"
                        >
                          <FileCheck2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                          <span>Inspect Seal</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form onSubmit={handleSaveHandover} className="lg:col-span-5 surface-card p-5 space-y-4">
            <div>
              <div className="eyebrow-label">Staff Shift Continuity</div>
              <h2 className="font-serif-display text-xl font-semibold mt-0.5">
                Log Shift Handover Note
              </h2>
            </div>

            {user.role === 'admin' && (
              <div className="space-y-1">
                <label className="text-xs font-semibold">House</label>
                <select
                  value={handoverHouseId}
                  onChange={(e) => setHandoverHouseId(Number(e.target.value))}
                  className="input-field"
                >
                  {houses.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-semibold">Shift Window</label>
              <input
                type="text"
                required
                value={handoverShift}
                onChange={(e) => setHandoverShift(e.target.value)}
                className="input-field"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Priority</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setHandoverPriority('normal')}
                  className={`py-2 rounded-xl border text-xs font-semibold ${
                    handoverPriority === 'normal'
                      ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  Standard Handover
                </button>
                <button
                  type="button"
                  onClick={() => setHandoverPriority('attention')}
                  className={`py-2 rounded-xl border text-xs font-semibold ${
                    handoverPriority === 'attention'
                      ? 'bg-amber-700 text-white border-amber-700'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  Needs Morning Follow-Up
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Operational Note</label>
              <textarea
                rows={4}
                required
                value={handoverNote}
                onChange={(e) => setHandoverNote(e.target.value)}
                placeholder="e.g., All 6 residents verified in before 10 PM; kitchen chore checked; Bed 4 has approved work pass until 11:15 PM..."
                className="input-field resize-y"
              />
            </div>

            <button
              type="submit"
              disabled={savingHandover}
              className="btn-primary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2"
            >
              {savingHandover ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardCheck className="w-4 h-4" />}
              <span>Save Shift Handover</span>
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <h2 className="font-serif-display text-xl font-semibold">Recent Shift Handovers</h2>
            {shiftHandovers.length === 0 ? (
              <div className="surface-card p-6 text-sm text-[var(--text-muted)]">
                No shift handover notes logged yet. Add a summary for the incoming House Manager.
              </div>
            ) : (
              shiftHandovers.map((h) => (
                <div
                  key={h.id}
                  className={`surface-card p-4 space-y-2 ${
                    h.priority === 'attention' ? 'border-amber-500/50 bg-[var(--tint-amber)]/35' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {h.houseName} · {h.shiftLabel}
                    </span>
                    <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {new Date(h.loggedAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{h.note}</p>
                  <div className="text-[11px] text-[var(--text-muted)]">Logged by {h.loggedBy}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* LOG CURFEW CHECK-IN MODAL */}
      {curfewModalResident && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form onSubmit={handleSaveCurfew} className="surface-card w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="eyebrow-label">Curfew Verification</div>
                <h3 className="font-serif-display text-xl font-semibold mt-0.5">
                  {curfewModalResident.displayName}
                </h3>
                <div className="text-xs text-[var(--text-muted)]">
                  {curfewModalResident.houseName} · {curfewModalResident.bedLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCurfewModalResident(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Muster Status</label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'checked_in', label: 'Checked In' },
                    { id: 'excused', label: 'Approved Pass' },
                    { id: 'late', label: 'Late / Follow-Up' },
                    { id: 'pending', label: 'Pending' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCurfewStatus(opt.id)}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold ${
                      curfewStatus === opt.id
                        ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Verification Method</label>
              <select
                value={curfewMethod}
                onChange={(e) => setCurfewMethod(e.target.value as any)}
                className="input-field"
              >
                <option value="Visual In-Person">Visual In-Person</option>
                <option value="Geo-Fence GPS">Geo-Fence GPS</option>
                <option value="Keycard QR">Keycard QR</option>
                <option value="Approved Pass">Approved Pass</option>
              </select>
            </div>

            {curfewStatus === 'excused' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Approved ETA / Pass Details</label>
                <input
                  type="text"
                  value={curfewEta}
                  onChange={(e) => setCurfewEta(e.target.value)}
                  placeholder="e.g., Late work shift — ETA 11:30 PM"
                  className="input-field"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">House Manager Notes (Optional)</label>
              <textarea
                rows={2}
                value={curfewNotes}
                onChange={(e) => setCurfewNotes(e.target.value)}
                placeholder="Any check-in observation..."
                className="input-field resize-y"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setCurfewModalResident(null)}
                className="btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCurfew}
                className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                {savingCurfew ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>Save Curfew Record</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RECORD 12-PANEL UA MODAL */}
      {uaModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveUa}
            className="surface-card w-full max-w-2xl p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="eyebrow-label">CLIA-Waived Rapid Cup · Dual-Witness Custody</div>
                <h3 className="font-serif-display text-2xl font-semibold mt-0.5">
                  Record Rapid 12-Panel UA Screen
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUaModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Resident</label>
                <select
                  value={uaResidentId}
                  onChange={(e) => setUaResidentId(Number(e.target.value))}
                  className="input-field"
                >
                  {residents.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.displayName} ({r.houseName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold flex items-center gap-1">
                  <Thermometer className="w-3.5 h-3.5 text-[var(--accent-warm)]" />
                  <span>Specimen Temperature (°F)</span>
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={uaTempF}
                  onChange={(e) => setUaTempF(e.target.value)}
                  className="input-field font-mono-num"
                />
                <div
                  className={`text-[11px] font-semibold ${
                    tempCheck.valid
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {tempCheck.label}
                </div>
              </div>
            </div>

            {/* 12-Panel Rapid Strip Matrix */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  12-Panel Strip Matrix (Tap any analyte to toggle Negative / Presumptive Positive)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setUaPanels(createAllNegativePanels());
                    setUaRefused(false);
                  }}
                  className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                >
                  Mark All Negative (-)
                </button>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {UA_12_PANEL_SUBSTANCES.map((code) => {
                  const isPos = uaPanels[code] === 'pos';
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() =>
                        setUaPanels((prev) => ({
                          ...prev,
                          [code]: prev[code] === 'pos' ? 'neg' : 'pos',
                        }))
                      }
                      className={`py-2.5 px-3 rounded-xl border font-mono-num text-xs font-bold flex items-center justify-between transition ${
                        isPos
                          ? 'bg-red-700 text-white border-red-700'
                          : 'bg-[var(--tint-sage)]/60 text-[var(--text-primary)] border-[var(--border-subtle)] hover:border-[var(--accent-primary)]'
                      }`}
                    >
                      <span>{code}</span>
                      <span>{isPos ? 'POS (+)' : 'NEG (-)'}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={uaRefused}
                onChange={(e) => setUaRefused(e.target.checked)}
              />
              <span>Specimen dilute, adulterated, or resident declined test</span>
            </label>

            {/* Live Determination + Safe Harbor Banner */}
            <div
              className={`rounded-xl p-3.5 border text-xs space-y-1 ${
                uaPreviewEval.determination === 'Negative'
                  ? 'bg-[var(--tint-sage)] border-emerald-500/30'
                  : 'bg-[var(--tint-amber)] border-amber-600/40'
              }`}
            >
              <div className="font-semibold text-[var(--text-primary)]">
                Auto-Determination: {uaPreviewEval.determination}
                {uaPreviewEval.positiveAnalytes.length > 0
                  ? ` (${uaPreviewEval.positiveAnalytes.join(', ')})`
                  : ''}
              </div>
              {uaPreviewEval.requiresGcmsSafeHarbor && (
                <p className="text-[var(--text-secondary)]">
                  NARR Level 3 Safe Harbor Protocol: Seal split specimen for GC/MS lab confirmation
                  and notify Administrator before any housing action.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Witness Name (Dual Custody)</label>
                <input
                  type="text"
                  required
                  value={uaWitness}
                  onChange={(e) => setUaWitness(e.target.value)}
                  className="input-field"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Cup Lot Number</label>
                <input
                  type="text"
                  value={uaLotNumber}
                  onChange={(e) => setUaLotNumber(e.target.value)}
                  className="input-field font-mono-num"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Chain of Custody Notes (Optional)</label>
              <textarea
                rows={2}
                value={uaNotes}
                onChange={(e) => setUaNotes(e.target.value)}
                placeholder="Prescribed medications verified, lab courier ID, or follow-up notes..."
                className="input-field resize-y"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setUaModalOpen(false)}
                className="btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingUa}
                className="btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-1.5"
              >
                {savingUa ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                <span>Seal & Save 12-Panel UA</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CHAIN OF CUSTODY CERTIFICATE VIEWER MODAL */}
      {selectedCustodyScreen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-card w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="eyebrow-label">Cryptographic Chain of Custody</div>
                <h3 className="font-serif-display text-xl font-semibold mt-0.5">
                  {selectedCustodyScreen.residentName} · {selectedCustodyScreen.determination}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustodyScreen(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-[var(--bg-subtle)] rounded-xl p-3.5">
              <div>
                <div className="text-[var(--text-muted)]">Collector</div>
                <div className="font-semibold">{selectedCustodyScreen.collectorName}</div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Second Witness</div>
                <div className="font-semibold">{selectedCustodyScreen.witnessName}</div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Specimen Temp</div>
                <div className="font-mono-num font-semibold">{selectedCustodyScreen.tempF.toFixed(1)}°F</div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Cup Lot #</div>
                <div className="font-mono-num font-semibold">{selectedCustodyScreen.lotNumber}</div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5 font-mono-num text-[11px]">
              {UA_12_PANEL_SUBSTANCES.map((code) => {
                const val = selectedCustodyScreen.panels?.[code] ?? 'neg';
                return (
                  <div
                    key={code}
                    className={`px-2 py-1.5 rounded-lg text-center font-semibold ${
                      val === 'pos'
                        ? 'bg-red-700 text-white'
                        : 'bg-[var(--tint-sage)] text-[var(--text-primary)]'
                    }`}
                  >
                    {code}: {val === 'pos' ? '+' : '−'}
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] p-3 text-[11px] font-mono-num break-all text-[var(--text-muted)]">
              <strong className="text-[var(--text-primary)] block mb-1">SHA-256 Custody Digest</strong>
              {selectedCustodyScreen.custodyHash}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedCustodyScreen(null)}
                className="btn-primary px-4 py-2 text-xs"
              >
                Close Certificate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
