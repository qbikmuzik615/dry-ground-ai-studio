import React, { useState } from 'react';
import { Check, Moon, Palette, Save, Shield, Sun, Type } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import type { ThemeFamily } from '../types/app';
import { PWAInstallButton } from './PWAControls';

const THEMES: Array<{
  id: ThemeFamily;
  name: string;
  tagline: string;
  swatches: [string, string, string];
}> = [
  {
    id: 'haven',
    name: 'Haven',
    tagline: 'Warm linen canvas, deep forest pine, calm botanical earth tones.',
    swatches: ['#f6f4ee', '#16362e', '#ad733c'],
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

const FONT_SCALES = [100, 110, 125, 140, 150];

export const SettingsView: React.FC = () => {
  const {
    user,
    themeFamily,
    colorMode,
    fontScale,
    setThemeFamily,
    setColorMode,
    setFontScale,
    refreshProfile,
    showToast,
  } = useApp();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [sponsorName, setSponsorName] = useState(user?.sponsorName || '');
  const [sponsorPhone, setSponsorPhone] = useState(user?.sponsorPhone || '');
  const [homeGroup, setHomeGroup] = useState(user?.homeGroup || '');
  const [showCounter, setShowCounter] = useState(user?.showRecoveryCounter ?? true);
  const [directoryOptIn, setDirectoryOptIn] = useState(user?.directoryOptIn ?? true);
  const [aiOptIn, setAiOptIn] = useState(user?.aiCompanionOptIn ?? false);
  const [saving, setSaving] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          phone: phone.trim(),
          sponsorName: sponsorName.trim(),
          sponsorPhone: sponsorPhone.trim(),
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
        <div className="eyebrow-label">Appearance, Accessibility & Privacy</div>
        <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
          Display & Account Settings.
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Choose your calm visual theme, light or dark mode, readable text scale up to 150%, and
          personal privacy controls.
        </p>
      </div>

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

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {THEMES.map((t) => {
            const active = themeFamily === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setThemeFamily(t.id)}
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
          <div className="space-y-1">
            <label className="text-xs font-semibold">Display Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="input-field"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold">Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="input-field"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold">12-Step Sponsor Name</label>
            <input
              type="text"
              value={sponsorName}
              onChange={(e) => setSponsorName(e.target.value)}
              placeholder="e.g., Marcus T."
              className="input-field"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold">Sponsor Phone</label>
            <input
              type="tel"
              value={sponsorPhone}
              onChange={(e) => setSponsorPhone(e.target.value)}
              placeholder="615-555-0144"
              className="input-field"
            />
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
