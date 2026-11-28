import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  LayoutGrid,
  Moon,
  Palette,
  Phone,
  Save,
  Shield,
  Sun,
  Type,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import {
  getNotificationPermissionState,
  getPushStatusSummary,
  loadNotificationPrefs,
  PhoneNotificationPrefs,
  PushStatusSummary,
  saveNotificationPrefs,
  sendServerOrDeviceTestPush,
  subscribeCurrentDeviceToPush,
  unsubscribeCurrentDeviceFromPush,
} from '../lib/notifications';
import type { HomeViewStyle, ThemeFamily } from '../types/app';
import { formatUsPhone, isValidUsPhone, toTelHref } from '../utils/validation';
import { PWAInstallButton } from './PWAControls';

const THEMES: Array<{
  id: ThemeFamily;
  name: string;
  tagline: string;
  suggestedView?: HomeViewStyle;
  suggestedDark?: boolean;
  swatches: [string, string, string];
}> = [
  {
    id: 'haven',
    name: 'Haven',
    tagline: 'Warm linen botanical canvas, sunrise hillside, deep forest pine.',
    suggestedView: 'haven',
    swatches: ['#f6f4ee', '#16362e', '#ad733c'],
  },
  {
    id: 'clearview',
    name: 'Clearview',
    tagline: 'Clean & focused alabaster surface, structured cobalt blue & checklist clarity.',
    suggestedView: 'focused',
    swatches: ['#f5f7fb', '#2952a3', '#6d4ec2'],
  },
  {
    id: 'wellness',
    name: 'Wellness',
    tagline: 'Misty pine forest sage palette built for calm long-term growth.',
    suggestedView: 'wellness',
    swatches: ['#f1f6f3', '#1e6b52', '#b97538'],
  },
  {
    id: 'aurora',
    name: 'Aurora',
    tagline: 'Alpine twilight companion theme with serene cyan-indigo accents.',
    suggestedView: 'aurora',
    suggestedDark: true,
    swatches: ['#0b111d', '#38bdf8', '#a78bfa'],
  },
  {
    id: 'waypoint',
    name: 'Waypoint',
    tagline: 'Clean coastal mist, steady slate teal, crisp structured contrast.',
    swatches: ['#f2f7f8', '#0d5b63', '#b56d3d'],
  },
  {
    id: 'solace',
    name: 'Solace',
    tagline: 'Soft twilight lavender, quiet plum sanctuary, gentle evening tone.',
    swatches: ['#f8f6fb', '#52407b', '#b16c56'],
  },
];

const VIEW_STYLES: Array<{
  id: HomeViewStyle;
  name: string;
  description: string;
}> = [
  {
    id: 'haven',
    name: 'Haven Calm',
    description: 'Sunrise hillside banner, recovery progress ring, and structured daily list.',
  },
  {
    id: 'focused',
    name: 'Clean & Focused',
    description: 'System-centric 3×2 icon grid, Intake banner, and interactive onboarding checklist.',
  },
  {
    id: 'wellness',
    name: 'Wellness & Growth',
    description: 'Misty forest header, 3 recovery metric cards, and AI Companion highlight bar.',
  },
  {
    id: 'aurora',
    name: 'Aurora Companion',
    description: 'Immersive twilight AI coach header with quick recovery coaching prompts.',
  },
];

const FONT_SCALES = [100, 110, 125, 140, 150];

export const SettingsView: React.FC = () => {
  const {
    user,
    themeFamily,
    colorMode,
    fontScale,
    homeViewStyle,
    setThemeFamily,
    setColorMode,
    setFontScale,
    setHomeViewStyle,
    refreshProfile,
    showToast,
  } = useApp();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState(formatUsPhone(user?.phone || ''));
  const [sponsorName, setSponsorName] = useState(user?.sponsorName || '');
  const [sponsorPhone, setSponsorPhone] = useState(formatUsPhone(user?.sponsorPhone || ''));
  const [homeGroup, setHomeGroup] = useState(user?.homeGroup || '');
  const [showCounter, setShowCounter] = useState(user?.showRecoveryCounter ?? true);
  const [directoryOptIn, setDirectoryOptIn] = useState(user?.directoryOptIn ?? true);
  const [aiOptIn, setAiOptIn] = useState(user?.aiCompanionOptIn ?? false);
  const [saving, setSaving] = useState(false);

  // Phone / Web Push Notifications state
  const [notifPermission, setNotifPermission] = useState(() => getNotificationPermissionState());
  const [notifPrefs, setNotifPrefs] = useState<PhoneNotificationPrefs>(() => loadNotificationPrefs());
  const [pushStatus, setPushStatus] = useState<PushStatusSummary | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  const refreshPushStatus = async () => {
    const summary = await getPushStatusSummary();
    setPushStatus(summary);
    setNotifPermission(summary.permission);
  };

  useEffect(() => {
    void refreshPushStatus();
  }, []);

  const updateNotifPref = (key: keyof PhoneNotificationPrefs, value: boolean) => {
    const next = { ...notifPrefs, [key]: value };
    setNotifPrefs(next);
    saveNotificationPrefs(next);
    showToast('Push notification preferences updated.', 'success');
  };

  const handleEnablePhoneAlerts = async () => {
    setPushBusy(true);
    try {
      const result = await subscribeCurrentDeviceToPush();
      setNotifPrefs(loadNotificationPrefs());
      await refreshPushStatus();
      if (result.ok) {
        await sendServerOrDeviceTestPush();
        showToast(result.message, 'success');
      } else if (result.mode === 'unsupported') {
        showToast(
          'This browser does not support native push notifications. Install Dry Ground on your phone home screen.',
          'info'
        );
      } else {
        showToast(result.message, 'error');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleUnsubscribePush = async () => {
    setPushBusy(true);
    try {
      const ok = await unsubscribeCurrentDeviceFromPush();
      setNotifPrefs(loadNotificationPrefs());
      await refreshPushStatus();
      showToast(
        ok ? 'Background push alerts paused for this device.' : 'Unable to unsubscribe device.',
        ok ? 'info' : 'error'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestAlert = async () => {
    setPushBusy(true);
    try {
      const res = await sendServerOrDeviceTestPush();
      if (res.ok) {
        showToast(
          res.via === 'web_push'
            ? 'Server Web Push sent to your subscribed device!'
            : 'Test alert delivered via your device Service Worker.',
          'success'
        );
      } else {
        showToast('Please enable push alerts first to send a test notification.', 'info');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone.trim() && !isValidUsPhone(phone)) {
      showToast('Please enter a valid 10-digit US phone number, e.g. (615) 555-0199.', 'error');
      return;
    }
    if (sponsorPhone.trim() && !isValidUsPhone(sponsorPhone)) {
      showToast('Please enter a valid 10-digit US phone number for your sponsor.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          phone: phone.trim() ? formatUsPhone(phone) : '',
          sponsorName: sponsorName.trim(),
          sponsorPhone: sponsorPhone.trim() ? formatUsPhone(sponsorPhone) : '',
          homeGroup: homeGroup.trim(),
          showRecoveryCounter: showCounter,
          directoryOptIn,
          aiCompanionOptIn: aiOptIn,
        }),
      });
      await refreshProfile();
      showToast('Profile and privacy preferences saved.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Unable to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <div className="eyebrow-label">Design Systems, Push Notifications & Privacy</div>
        <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
          Display, Push Alerts & Account Settings.
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Choose your calm visual design system, Resident Home layout style, readable text scale up
          to 150%, background Web Push notifications, and personal privacy controls.
        </p>
      </div>

      {/* Web Push & Device Notifications Card */}
      <section className="surface-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-display text-xl font-semibold flex items-center gap-2">
              <BellRing className="w-5 h-5 text-[var(--accent-primary)]" />
              <span>Web Push & Phone Notifications</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Permission:{' '}
              <strong className="uppercase text-[var(--text-primary)]">{notifPermission}</strong> ·{' '}
              {pushStatus?.subscribedOnDevice
                ? `Background Push subscribed (${pushStatus.serverSubscriptionCount} device${pushStatus.serverSubscriptionCount === 1 ? '' : 's'})`
                : 'Ready for Service Worker Web Push · Install as a PWA on iOS/Android'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {notifPermission !== 'granted' || !pushStatus?.subscribedOnDevice ? (
              <button
                type="button"
                disabled={pushBusy}
                onClick={handleEnablePhoneAlerts}
                className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{pushBusy ? 'Enabling...' : 'Enable Push Notifications'}</span>
              </button>
            ) : null}
            {notifPermission === 'granted' && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={handleSendTestAlert}
                className="btn-secondary px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>Send Push Test</span>
              </button>
            )}
            {pushStatus?.subscribedOnDevice && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={handleUnsubscribePush}
                className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 text-[var(--text-secondary)]"
              >
                <BellOff className="w-3.5 h-3.5" />
                <span>Pause Device</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)] text-xs sm:text-sm">
          <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <span>
              <strong className="block">Friday 8:00 PM Rent & Receipt Reminders</strong>
              <span className="text-xs text-[var(--text-muted)]">
                Alerts for open rent invoices and Finance reconciliation confirmations.
              </span>
            </span>
            <input
              type="checkbox"
              checked={notifPrefs.rentReminders}
              onChange={(e) => updateNotifPref('rentReminders', e.target.checked)}
              className="w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <span>
              <strong className="block">Sunday Live In-House Meeting Alerts</strong>
              <span className="text-xs text-[var(--text-muted)]">
                Weekly reminder before Sunday 6:00 PM live house meeting & private reflection.
              </span>
            </span>
            <input
              type="checkbox"
              checked={notifPrefs.sundayMeetingReminders}
              onChange={(e) => updateNotifPref('sundayMeetingReminders', e.target.checked)}
              className="w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <span>
              <strong className="block">Peer Ride Share & House Bulletin Alerts</strong>
              <span className="text-xs text-[var(--text-muted)]">
                Immediate notice when someone posts a ride request, claims a seat, or posts a house bulletin.
              </span>
            </span>
            <input
              type="checkbox"
              checked={notifPrefs.rideAlerts}
              onChange={(e) => updateNotifPref('rideAlerts', e.target.checked)}
              className="w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <span>
              <strong className="block">Meeting & Request Verification Updates</strong>
              <span className="text-xs text-[var(--text-muted)]">
                Alerts when a House Manager verifies your meeting sheet, pass, or maintenance request.
              </span>
            </span>
            <input
              type="checkbox"
              checked={notifPrefs.staffVerificationAlerts}
              onChange={(e) => updateNotifPref('staffVerificationAlerts', e.target.checked)}
              className="w-4 h-4"
            />
          </label>
        </div>
      </section>

      {/* Theme Family Picker */}
      <section className="surface-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif-display text-xl font-semibold flex items-center gap-2">
            <Palette className="w-5 h-5 text-[var(--accent-primary)]" />
            <span>Color Theme</span>
          </h2>
          <div className="flex gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setColorMode('light')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                colorMode === 'light'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => setColorMode('dark')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                colorMode === 'dark'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {THEMES.map((t) => {
            const active = themeFamily === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setThemeFamily(t.id);
                  if (t.suggestedView) setHomeViewStyle(t.suggestedView);
                  if (t.suggestedDark !== undefined) {
                    setColorMode(t.suggestedDark ? 'dark' : 'light');
                  }
                  showToast(`Applied ${t.name} design system.`, 'info');
                }}
                className={`text-left rounded-2xl border p-4 transition ${
                  active
                    ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/25 bg-[var(--accent-soft)]/40'
                    : 'border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {t.swatches.map((hex) => (
                      <span
                        key={hex}
                        className="w-5 h-5 rounded-full border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  {active && <Check className="w-4 h-4 text-[var(--accent-primary)]" />}
                </div>
                <div className="font-semibold text-sm mt-3">{t.name}</div>
                <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">{t.tagline}</p>
              </button>
            );
          })}
        </div>

        {/* Resident Home View Style Selector */}
        <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
          <div className="text-sm font-semibold flex items-center gap-2">
            <LayoutGrid className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>Resident Home View Style</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {VIEW_STYLES.map((vs) => {
              const active = homeViewStyle === vs.id;
              return (
                <button
                  key={vs.id}
                  type="button"
                  onClick={() => {
                    setHomeViewStyle(vs.id);
                    showToast(`Switched Home view to ${vs.name}.`, 'info');
                  }}
                  className={`text-left rounded-xl border p-3.5 transition ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/35'
                      : 'border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {vs.name}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">
                    {vs.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Font Scale Accessibility */}
        <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
          <div className="text-sm font-semibold flex items-center gap-2">
            <Type className="w-4 h-4 text-[var(--accent-primary)]" />
            <span>Text Size Accessibility ({fontScale}%)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {FONT_SCALES.map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => setFontScale(scale)}
                className={`px-3.5 py-2 rounded-xl border font-mono-num text-xs font-semibold transition ${
                  fontScale === scale
                    ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {scale}%
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Profile, Sponsor & Privacy Controls */}
      <form onSubmit={handleSaveProfile} className="surface-card p-6 space-y-5">
        <h2 className="font-serif-display text-xl font-semibold flex items-center gap-2">
          <Shield className="w-5 h-5 text-[var(--accent-primary)]" />
          <span>Profile, Sponsor & Privacy</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1 min-w-0">
            <label className="text-xs font-semibold">Display Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="input-field"
            />
          </div>
          <div className="space-y-1 min-w-0">
            <label className="text-xs font-semibold">Phone Number (10-digit US)</label>
            <input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(formatUsPhone(e.target.value))}
              placeholder="(615) 555-0199"
              className="input-field font-mono-num"
            />
            {phone && !isValidUsPhone(phone) && (
              <span className="text-[11px] text-amber-700 dark:text-amber-400">
                Enter all 10 digits: (615) 555-0199
              </span>
            )}
          </div>
          <div className="space-y-1 min-w-0">
            <label className="text-xs font-semibold">12-Step Sponsor Name</label>
            <input
              type="text"
              value={sponsorName}
              onChange={(e) => setSponsorName(e.target.value)}
              placeholder="e.g., Marcus T."
              className="input-field"
            />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold">Sponsor Phone (10-digit US)</label>
              {isValidUsPhone(sponsorPhone) && (
                <a
                  href={toTelHref(sponsorPhone)}
                  className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                >
                  <Phone className="w-3 h-3" />
                  <span>Call Sponsor</span>
                </a>
              )}
            </div>
            <input
              type="tel"
              inputMode="tel"
              value={sponsorPhone}
              onChange={(e) => setSponsorPhone(formatUsPhone(e.target.value))}
              placeholder="(615) 555-0144"
              className="input-field font-mono-num"
            />
            {sponsorPhone && !isValidUsPhone(sponsorPhone) && (
              <span className="text-[11px] text-amber-700 dark:text-amber-400">
                Enter all 10 digits: (615) 555-0144
              </span>
            )}
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold">Home Group</label>
          <input
            type="text"
            value={homeGroup}
            onChange={(e) => setHomeGroup(e.target.value)}
            placeholder="e.g., Last Stop Club — Unity Group"
            className="input-field"
          />
        </div>

        <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)] text-xs sm:text-sm">
          <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <span>
              <strong className="block">Show Private Recovery Counter on Home</strong>
              <span className="text-xs text-[var(--text-muted)]">
                Visible only to you—never shared with housemates.
              </span>
            </span>
            <input
              type="checkbox"
              checked={showCounter}
              onChange={(e) => setShowCounter(e.target.checked)}
              className="w-4 h-4"
            />
          </label>

          <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <span>
              <strong className="block">Appear in Opt-In Member Directory</strong>
              <span className="text-xs text-[var(--text-muted)]">
                Allows housemates to start a 1:1 DM (display name & house only).
              </span>
            </span>
            <input
              type="checkbox"
              checked={directoryOptIn}
              onChange={(e) => setDirectoryOptIn(e.target.checked)}
              className="w-4 h-4"
            />
          </label>

          <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <span>
              <strong className="block">Enable Private AI Recovery Companion</strong>
              <span className="text-xs text-[var(--text-muted)]">
                Opt-in Gemini chat & voice coaching, strictly separate from staff records.
              </span>
            </span>
            <input
              type="checkbox"
              checked={aiOptIn}
              onChange={(e) => setAiOptIn(e.target.checked)}
              className="w-4 h-4"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
        </button>
      </form>

      {/* Installable PWA Section */}
      <PWAInstallButton variant="full" />
    </div>
  );
};
