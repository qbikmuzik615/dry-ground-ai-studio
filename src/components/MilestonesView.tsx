import React, { useState } from 'react';
import { Award, Download, Eye, EyeOff, Lock, Save } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import {
  computeMilestoneProgress,
  MilestoneChip,
  RECOVERY_MILESTONES,
} from '../utils/recoveryLogic';

const FINISH_STYLES: Record<
  MilestoneChip['finish'],
  { bg: string; ring: string; text: string; accent: string }
> = {
  copper: {
    bg: 'linear-gradient(145deg, #c68452 0%, #8f4f28 100%)',
    ring: '#e6b289',
    text: '#fff8f2',
    accent: '#f5d2b3',
  },
  silver: {
    bg: 'linear-gradient(145deg, #b8c2c7 0%, #6f7c82 100%)',
    ring: '#dfe6ea',
    text: '#ffffff',
    accent: '#eef3f5',
  },
  sage: {
    bg: 'linear-gradient(145deg, #4b7d6c 0%, #1d4337 100%)',
    ring: '#9ec4b5',
    text: '#f5faf7',
    accent: '#cbe3d9',
  },
  gold: {
    bg: 'linear-gradient(145deg, #d7b15b 0%, #997224 100%)',
    ring: '#f3d997',
    text: '#fffcf2',
    accent: '#fae9be',
  },
  obsidian: {
    bg: 'linear-gradient(145deg, #323c42 0%, #11171a 100%)',
    ring: '#93a6b0',
    text: '#f5f8fa',
    accent: '#c4d2d9',
  },
};

export const MilestonesView: React.FC = () => {
  const { user, refreshProfile, showToast } = useApp();
  const [cleanDate, setCleanDate] = useState(user?.cleanDate || '');
  const [showCounter, setShowCounter] = useState(user?.showRecoveryCounter ?? true);
  const [saving, setSaving] = useState(false);

  const progress = computeMilestoneProgress(cleanDate || null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          cleanDate: cleanDate.trim() ? cleanDate.trim() : null,
          showRecoveryCounter: showCounter,
        }),
      });
      await refreshProfile();
      showToast('Private recovery date and display settings updated.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Unable to update clean date.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const downloadShareCard = (chip: MilestoneChip) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Warm Haven forest card background
    const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, '#16362e');
    grad.addColorStop(1, '#0e241f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1080);

    // Subtle concentric circles
    ctx.strokeStyle = 'rgba(238, 243, 234, 0.08)';
    ctx.lineWidth = 2;
    for (const r of [240, 340, 440]) {
      ctx.beginPath();
      ctx.arc(540, 470, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Coin emblem
    ctx.fillStyle = '#c68452';
    if (chip.finish === 'silver') ctx.fillStyle = '#9aa8b0';
    if (chip.finish === 'sage') ctx.fillStyle = '#3f7664';
    if (chip.finish === 'gold') ctx.fillStyle = '#c89e42';
    if (chip.finish === 'obsidian') ctx.fillStyle = '#242e33';

    ctx.beginPath();
    ctx.arc(540, 470, 185, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#f3e5c7';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(540, 470, 165, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 88px Georgia, serif';
    ctx.fillText(chip.shortLabel, 540, 495);

    ctx.font = '600 26px sans-serif';
    ctx.fillStyle = '#dce8e1';
    ctx.fillText('DRY GROUND RECOVERY · KEEPSAKE', 540, 140);

    ctx.font = 'bold 58px Georgia, serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(chip.label, 540, 745);

    ctx.font = 'italic 32px Georgia, serif';
    ctx.fillStyle = '#c5dbd0';
    ctx.fillText(`"${chip.inscription}"`, 540, 810);

    ctx.font = '500 22px sans-serif';
    ctx.fillStyle = '#92b0a4';
    ctx.fillText(
      `One day at a time · ${progress.daysSober} days · drygroundrecovery.com`,
      540,
      960
    );

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `DryGround-Milestone-${chip.id}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Downloaded ${chip.label} keepsake card.`, 'success');
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="eyebrow-label">Private Personal Keepsakes</div>
        <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
          Recovery Chips & Milestones.
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
          Your sober date and milestone tokens are completely private—never displayed on house
          leaderboards or shared with other residents.
        </p>
      </div>

      {/* Private Progress & Clean Date Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 surface-card p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Self-Declared Recovery Time
              </div>
              <div className="font-mono-num text-5xl font-bold text-[var(--accent-primary)] mt-2">
                {cleanDate ? progress.daysSober : '—'}
              </div>
              <div className="text-sm text-[var(--text-secondary)] mt-1">
                {cleanDate
                  ? `days one day at a time · Since ${cleanDate}`
                  : 'Add your clean date anytime — completely optional'}
              </div>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Award className="w-6 h-6" />
            </div>
          </div>

          {cleanDate && progress.nextChip && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  Next keepsake: {progress.nextChip.label}
                </span>
                <span className="font-mono-num text-[var(--text-muted)]">
                  {progress.daysUntilNext} days to go ({progress.progressPercent}%)
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-500"
                  style={{ width: `${progress.progressPercent}%` }}
                />
              </div>
            </div>
          )}

          <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5 text-xs text-[var(--text-secondary)] flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <span>
              Dry Ground digital chips are original personal keepsakes and are not official AA, NA,
              or CA medallions. Recovery is personal, not a competition.
            </span>
          </div>
        </div>

        <form onSubmit={handleSave} className="lg:col-span-5 surface-card p-6 space-y-4">
          <h2 className="font-serif-display text-lg font-semibold">Clean Date & Privacy</h2>
          <div className="space-y-1.5">
            <label htmlFor="clean-date-input" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Self-declared clean / sober date
            </label>
            <input
              id="clean-date-input"
              type="date"
              value={cleanDate}
              onChange={(e) => setCleanDate(e.target.value)}
              className="input-field"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowCounter((v) => !v)}
            className="w-full flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3.5 py-3 text-left hover:bg-[var(--bg-subtle)] transition"
          >
            <div className="flex items-center gap-2.5">
              {showCounter ? (
                <Eye className="w-4 h-4 text-[var(--accent-primary)]" />
              ) : (
                <EyeOff className="w-4 h-4 text-[var(--text-muted)]" />
              )}
              <div>
                <div className="text-xs font-semibold">Show counter on Home screen</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {showCounter ? 'Visible only to you on Today view' : 'Hidden from Home screen'}
                </div>
              </div>
            </div>
            <span className="text-xs font-semibold text-[var(--accent-primary)]">
              {showCounter ? 'On' : 'Off'}
            </span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </form>
      </div>

      {/* Metallic Keepsake Chip Gallery */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-serif-display text-xl font-semibold">Your Keepsake Collection</h2>
          <span className="text-xs text-[var(--text-muted)] font-mono-num">
            {progress.unlocked.length} of {RECOVERY_MILESTONES.length} unlocked
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {RECOVERY_MILESTONES.map((chip) => {
            const isUnlocked = !!cleanDate && progress.daysSober >= chip.daysRequired;
            const style = FINISH_STYLES[chip.finish];
            return (
              <div
                key={chip.id}
                className={`surface-card p-4 flex flex-col items-center text-center transition ${
                  isUnlocked ? '' : 'opacity-60'
                }`}
              >
                <div
                  className="w-24 h-24 rounded-full flex flex-col items-center justify-center shadow-md relative"
                  style={{
                    background: isUnlocked ? style.bg : 'var(--bg-subtle)',
                    border: `3px solid ${isUnlocked ? style.ring : 'var(--border-subtle)'}`,
                    color: isUnlocked ? style.text : 'var(--text-muted)',
                  }}
                >
                  <span className="font-serif-display text-2xl font-bold tracking-tight">
                    {chip.shortLabel}
                  </span>
                  <span className="text-[9px] uppercase tracking-[0.14em] opacity-85 mt-0.5">
                    Dry Ground
                  </span>
                </div>

                <div className="mt-3 font-semibold text-sm">{chip.label}</div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                  {chip.inscription}
                </p>

                {isUnlocked ? (
                  <button
                    type="button"
                    onClick={() => downloadShareCard(chip)}
                    className="mt-3 w-full btn-secondary py-1.5 px-2.5 text-[11px] flex items-center justify-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save Card</span>
                  </button>
                ) : (
                  <div className="mt-3 text-[11px] font-mono-num text-[var(--text-muted)]">
                    {chip.daysRequired} days
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
