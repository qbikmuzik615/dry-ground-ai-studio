import React, { useState } from 'react';
import {
  BookOpen,
  Building2,
  Clock,
  Copy,
  ExternalLink,
  HeartHandshake,
  KeyRound,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Save,
  Share2,
  Wifi,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FOUNDER_STORY, RESIDENT_HANDBOOK_V1_1_SECTIONS } from '../data/handbookContent';
import { apiFetch } from '../lib/api';
import { formatCurrencyCents, getCurfewForTenure } from '../utils/recoveryLogic';
import {
  buildAppleMapsDirectionsUrl,
  buildFacebookShareUrl,
  buildGoogleMapsDirectionsUrl,
  DRY_GROUND_CONTACT,
  formatUsPhone,
  isValidUsPhone,
  toTelHref,
} from '../utils/validation';

interface WifiInfo {
  houseName: string;
  wifiSsid: string;
  wifiPassword: string;
}

export const HouseView: React.FC = () => {
  const { user, house, houses, refreshProfile, showToast } = useApp();
  const isStaff = user?.role === 'admin' || user?.role === 'manager';

  const [tab, setTab] = useState<'homes' | 'handbook' | 'story'>('homes');
  const [wifiModal, setWifiModal] = useState<WifiInfo | null>(null);
  const [wifiLoading, setWifiLoading] = useState(false);

  const [editingHouseId, setEditingHouseId] = useState<number | null>(null);
  const [editManagerName, setEditManagerName] = useState('');
  const [editManagerPhone, setEditManagerPhone] = useState('');
  const [editQuietHours, setEditQuietHours] = useState('');
  const [editMeetingSchedule, setEditMeetingSchedule] = useState('');
  const [editWifiSsid, setEditWifiSsid] = useState('');
  const [editWifiPassword, setEditWifiPassword] = useState('');
  const [savingHouse, setSavingHouse] = useState(false);

  const curfew = getCurfewForTenure(user?.moveInDate);

  const copyText = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      showToast(`${label} copied to clipboard.`, 'success');
    } catch {
      showToast(`Copy failed — ${label}: ${val}`, 'info');
    }
  };

  const revealWifi = async (houseId: number) => {
    setWifiLoading(true);
    try {
      const info = await apiFetch<WifiInfo>(`/api/wifi?houseId=${houseId}`);
      setWifiModal(info);
    } catch (err: any) {
      showToast(err?.message || 'Unable to retrieve resident Wi-Fi.', 'error');
    } finally {
      setWifiLoading(false);
    }
  };

  const openHouseEditor = (targetId: number) => {
    const h = houses.find((x) => x.id === targetId);
    if (!h) return;
    setEditingHouseId(h.id);
    setEditManagerName(h.managerName);
    setEditManagerPhone(formatUsPhone(h.managerPhone));
    setEditQuietHours(h.quietHoursSummary);
    setEditMeetingSchedule(h.houseMeetingSchedule);
    setEditWifiSsid('');
    setEditWifiPassword('');
  };

  const saveHouseConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHouseId) return;
    if (!isValidUsPhone(editManagerPhone)) {
      showToast('Enter a valid 10-digit US phone number for the House Manager.', 'error');
      return;
    }
    setSavingHouse(true);
    try {
      const payload: Record<string, string> = {
        managerName: editManagerName,
        managerPhone: formatUsPhone(editManagerPhone),
        quietHoursSummary: editQuietHours,
        houseMeetingSchedule: editMeetingSchedule,
      };
      if (editWifiSsid.trim()) payload.wifiSsid = editWifiSsid.trim();
      if (editWifiPassword.trim()) payload.wifiPassword = editWifiPassword.trim();

      await apiFetch(`/api/houses/${editingHouseId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      showToast('House details updated.', 'success');
      setEditingHouseId(null);
      await refreshProfile();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update house details.', 'error');
    } finally {
      setSavingHouse(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">{DRY_GROUND_CONTACT.organizationName} · Nashville, TN</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            My House, Handbook & Story.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            House directory, protected resident Wi-Fi, complete Resident Handbook v1.1, and our
            founder’s story.
          </p>
        </div>

        <div className="flex gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-xl self-start">
          {(
            [
              ['homes', 'Residences'],
              ['handbook', 'Handbook v1.1'],
              ['story', 'Jon Boucher Story'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                tab === id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'homes' && (
        <div className="space-y-6">
          {/* Curfew Strip for Resident */}
          {user?.role === 'resident' && (
            <div className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[var(--tint-sage)]">
              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold">
                    Your Curfew Tier: {curfew.tierLabel}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Sun–Thu: <strong>{curfew.sunThu}</strong> · Fri–Sat:{' '}
                    <strong>{curfew.friSat}</strong> · Overnight passes:{' '}
                    <strong>
                      {curfew.overnightPassEligible
                        ? 'Eligible (with 24h notice)'
                        : 'Unlocks after 30 days'}
                    </strong>
                  </div>
                </div>
              </div>
              {house && (
                <button
                  type="button"
                  disabled={wifiLoading}
                  onClick={() => revealWifi(house.id)}
                  className="btn-primary px-4 py-2.5 text-xs flex items-center justify-center gap-2 shrink-0"
                >
                  <Wifi className="w-4 h-4" />
                  <span>{wifiLoading ? 'Checking...' : 'Reveal My House Wi-Fi'}</span>
                </button>
              )}
            </div>
          )}

          {/* 3 Nashville Residences */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {houses.map((h) => {
              const isMine = house?.id === h.id;
              const canEdit =
                user?.role === 'admin' || (user?.role === 'manager' && user.houseId === h.id);
              const canViewWifi = user?.role === 'admin' || user?.houseId === h.id;
              const fullAddress = `${h.address}, ${h.cityStateZip}`;
              const originAddress =
                house && house.id !== h.id ? `${house.address}, ${house.cityStateZip}` : undefined;

              return (
                <div
                  key={h.id}
                  className={`surface-card p-5 flex flex-col justify-between gap-4 ${
                    isMine ? 'ring-2 ring-[var(--accent-primary)]' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-warm)]">
                          {isMine ? 'Your Assigned Residence' : 'Nashville Residence'}
                        </div>
                        <h2 className="font-serif-display text-xl font-semibold mt-0.5">
                          {h.name}
                        </h2>
                      </div>
                      <Building2 className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                    </div>

                    <div className="text-xs text-[var(--text-secondary)] space-y-1.5">
                      <div className="flex items-start gap-2">
                        <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" />
                        <span>{fullAddress}</span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Phone className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                        <span>House Manager: {h.managerName} ·</span>
                        <a
                          href={toTelHref(h.managerPhone)}
                          className="font-semibold text-[var(--accent-primary)] hover:underline"
                        >
                          {formatUsPhone(h.managerPhone) || h.managerPhone}
                        </a>
                      </div>
                      <div>Weekly Rent: {formatCurrencyCents(h.weeklyRentCents)}/wk (Fri 8 PM)</div>
                      <div>House Meeting: {h.houseMeetingSchedule}</div>
                      <div>Quiet Hours: {h.quietHoursSummary}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    <a
                      href={buildGoogleMapsDirectionsUrl(fullAddress, originAddress)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Google Maps</span>
                    </a>
                    <a
                      href={buildAppleMapsDirectionsUrl(fullAddress, originAddress)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
                    >
                      <span>Apple Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    {canViewWifi && (
                      <button
                        type="button"
                        onClick={() => revealWifi(h.id)}
                        className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Wi-Fi</span>
                      </button>
                    )}
                    {isStaff && canEdit && (
                      <button
                        type="button"
                        onClick={() => openHouseEditor(h.id)}
                        className="btn-primary px-3 py-2 text-xs"
                      >
                        Edit Config
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Official Dry Ground Contact & Community Bar */}
          <div className="surface-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="eyebrow-label">Official Organization Contact & Community</div>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] italic max-w-2xl">
                “{DRY_GROUND_CONTACT.motto}”
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <a
                href={DRY_GROUND_CONTACT.phoneHref}
                className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{DRY_GROUND_CONTACT.phoneDisplay}</span>
              </a>
              <a
                href={DRY_GROUND_CONTACT.emailHref}
                className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email Dry Ground</span>
              </a>
              <a
                href={DRY_GROUND_CONTACT.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Dry Ground on Facebook</span>
              </a>
            </div>
          </div>

          {/* Staff House Config Editor */}
          {editingHouseId && (
            <form onSubmit={saveHouseConfig} className="surface-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-serif-display text-xl font-semibold">
                  Edit Residence Configuration
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingHouseId(null)}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">House Manager Name</label>
                  <input
                    type="text"
                    required
                    value={editManagerName}
                    onChange={(e) => setEditManagerName(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">House Manager Phone (10-digit US)</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={editManagerPhone}
                    onChange={(e) => setEditManagerPhone(formatUsPhone(e.target.value))}
                    placeholder="(615) 707-3969"
                    className="input-field font-mono-num"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Quiet Hours Summary</label>
                  <input
                    type="text"
                    required
                    value={editQuietHours}
                    onChange={(e) => setEditQuietHours(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Weekly House Meeting Schedule</label>
                  <input
                    type="text"
                    required
                    value={editMeetingSchedule}
                    onChange={(e) => setEditMeetingSchedule(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Update Wi-Fi Network Name (optional)</label>
                  <input
                    type="text"
                    value={editWifiSsid}
                    onChange={(e) => setEditWifiSsid(e.target.value)}
                    placeholder="Leave blank to keep existing"
                    className="input-field"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Update Wi-Fi Password (optional)</label>
                  <input
                    type="text"
                    value={editWifiPassword}
                    onChange={(e) => setEditWifiPassword(e.target.value)}
                    placeholder="Leave blank to keep existing"
                    className="input-field"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingHouse}
                className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
              >
                <Save className="w-4 h-4" />
                <span>{savingHouse ? 'Saving...' : 'Save Residence Config'}</span>
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'handbook' && (
        <div className="space-y-4">
          <div className="surface-card p-5 flex flex-wrap items-center justify-between gap-3 bg-[var(--tint-amber)]">
            <div className="flex items-center gap-3">
              <BookOpen className="w-5 h-5 text-[var(--accent-warm)] shrink-0" />
              <div>
                <div className="font-semibold text-sm">
                  Dry Ground Recovery Resident Handbook · v1.1 (Effective 11.1.26)
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Complete digitized house expectations, curfews, financial policy, and non-tenancy
                  standards.
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {RESIDENT_HANDBOOK_V1_1_SECTIONS.map((sec) => (
              <article key={sec.number} className="surface-card p-5 space-y-2.5">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono-num text-xs font-bold text-[var(--accent-warm)]">
                    SEC {sec.number.padStart(2, '0')}
                  </span>
                  <h2 className="font-serif-display text-lg font-semibold">{sec.title}</h2>
                </div>
                <ul className="space-y-1.5 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                  {sec.body.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
                {sec.policyNote && (
                  <p className="text-xs text-[var(--accent-primary)] bg-[var(--accent-soft)] rounded-lg p-2.5">
                    {sec.policyNote}
                  </p>
                )}
              </article>
            ))}
          </div>
        </div>
      )}

      {tab === 'story' && (
        <div className="max-w-3xl space-y-6">
          <div className="rounded-2xl bg-[var(--bg-sidebar)] text-[#eef4ef] p-7 sm:p-9 space-y-4">
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#d6a371]">
              Our Story · Dry Ground Recovery
            </div>
            <h2 className="font-serif-display text-3xl sm:text-4xl font-semibold leading-tight text-white">
              {FOUNDER_STORY.quote}
            </h2>
            <p className="text-sm sm:text-base text-[#cde0d6] leading-relaxed max-w-2xl">
              {FOUNDER_STORY.subquote}
            </p>
            <p className="text-xs sm:text-sm text-[#e8d5bf] italic leading-relaxed">
              “{DRY_GROUND_CONTACT.motto}”
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <a
                href={DRY_GROUND_CONTACT.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-white/12 hover:bg-white/20 px-4 py-2.5 text-xs font-semibold text-white transition"
              >
                <span>Visit drygroundrecovery.com</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={DRY_GROUND_CONTACT.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-white/12 hover:bg-white/20 px-4 py-2.5 text-xs font-semibold text-white transition"
              >
                <span>Follow on Facebook</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={buildFacebookShareUrl(
                  "Standing firmly on Dry Ground! Proud to be part of Dry Ground Recovery Housing in Nashville, TN. #DryGroundRecovery #RecoveryWorks"
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-[#ad733c] hover:bg-[#95612f] px-4 py-2.5 text-xs font-semibold text-white transition"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Encouragement on Facebook</span>
              </a>
            </div>
          </div>

          <div className="surface-card p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                <HeartHandshake className="w-5 h-5" />
              </div>
              <div>
                <div className="eyebrow-label">{FOUNDER_STORY.founderRole}</div>
                <h3 className="font-serif-display text-2xl font-semibold">
                  {FOUNDER_STORY.founderName}
                </h3>
              </div>
            </div>

            <div className="space-y-3 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
              {FOUNDER_STORY.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Protected Wi-Fi Modal */}
      {wifiModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="surface-card max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <Wifi className="w-5 h-5 text-[var(--accent-primary)]" />
                <span>{wifiModal.houseName} Wi-Fi</span>
              </div>
              <button
                type="button"
                onClick={() => setWifiModal(null)}
                aria-label="Close Wi-Fi modal"
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs text-[var(--text-muted)] block">Network (SSID)</span>
                  <span className="font-mono-num font-semibold break-all">{wifiModal.wifiSsid}</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('Wi-Fi SSID', wifiModal.wifiSsid)}
                  className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1 shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs text-[var(--text-muted)] block">Password</span>
                  <span className="font-mono-num font-semibold break-all">
                    {wifiModal.wifiPassword}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('Wi-Fi Password', wifiModal.wifiPassword)}
                  className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1 shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
              </div>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Resident-only access. Connect to house Wi-Fi before requesting a free Uber WeGo Link
              ride to the bus stop from Resources.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
