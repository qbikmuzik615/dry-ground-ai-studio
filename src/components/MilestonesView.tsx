import React, { useState } from 'react';
import { Download, Eye, EyeOff, Lock, Save, Share2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import {
  computeMilestoneProgress,
  MilestoneChip,
  RECOVERY_MILESTONES,
} from '../utils/recoveryLogic';
import { buildFacebookShareUrl, DRY_GROUND_CONTACT } from '../utils/validation';
import { RecoveryChipBadge } from './RecoveryChipBadge';
import { StepJourneyPanel } from './StepJourneyPanel';

export const MilestonesView: React.FC = () => {
  const { user, refreshProfile, showToast } = useApp();
  const [viewTab, setViewTab] = useState<'chips' | 'steps'>('steps');
  const [cleanDate, setCleanDate] = useState(user?.cleanDate || '');
  const [showCounter, setShowCounter] = useState(user?.showRecoveryCounter ?? true);
  const [saving, setSaving] = useState(false);

  const progress = computeMilestoneProgress(cleanDate || null);
  const heroChip = progress.latestChip || RECOVERY_MILESTONES[0];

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

    // Haven forest backdrop
    const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, '#16362e');
    grad.addColorStop(1, '#0e241f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1080);

    // Subtle concentric rings
    ctx.strokeStyle = 'rgba(217, 232, 203, 0.1)';
    ctx.lineWidth = 2;
    for (const r of [255, 355, 455]) {
      ctx.beginPath();
      ctx.arc(540, 465, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Outer metallic/enamel stage rim
    ctx.fillStyle = chip.outerRingHex;
    ctx.beginPath();
    ctx.arc(540, 465, 212, 0, Math.PI * 2);
    ctx.fill();

    // Stage gradient face
    const faceGrad = ctx.createLinearGradient(340, 265, 740, 665);
    faceGrad.addColorStop(0, chip.faceTopHex);
    faceGrad.addColorStop(1, chip.faceBottomHex);
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.arc(540, 465, 196, 0, Math.PI * 2);
    ctx.fill();

    // Inner medallion circle
    ctx.strokeStyle = chip.triangleHex;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(540, 465, 168, 0, Math.PI * 2);
    ctx.stroke();

    // AA/NA-inspired equilateral triangle geometry inside the circle
    ctx.strokeStyle = chip.triangleHex;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(540, 304);
    ctx.lineTo(680, 548);
    ctx.lineTo(400, 548);
    ctx.closePath();
    ctx.stroke();

    // Dry Ground sprout mark at apex
    ctx.save();
    ctx.translate(500, 336);
    ctx.scale(0.42, 0.42);
    ctx.strokeStyle = chip.triangleHex;
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(95, 128);
    ctx.bezierCurveTo(66, 113, 58, 86, 66, 57);
    ctx.bezierCurveTo(92, 61, 107, 79, 101, 109);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(97, 126);
    ctx.bezierCurveTo(132, 106, 141, 81, 131, 49);
    ctx.bezierCurveTo(102, 59, 89, 80, 97, 106);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(96, 146);
    ctx.lineTo(96, 99);
    ctx.stroke();
    ctx.restore();

    // Stage duration text inside triangle
    ctx.fillStyle = chip.textHex;
    ctx.textAlign = 'center';
    ctx.font = 'bold 82px Georgia, serif';
    ctx.fillText(chip.shortLabel, 540, 502);

    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = chip.triangleHex;
    ctx.fillText('DRY GROUND · ONE DAY AT A TIME', 540, 588);

    // Header & footer inscriptions
    ctx.font = '700 24px sans-serif';
    ctx.fillStyle = '#d9e8cb';
    ctx.fillText('DRY GROUND RECOVERY · DIGITAL KEEPSAKE', 540, 126);

    ctx.font = 'bold 56px Georgia, serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${chip.label} · ${chip.stageColorName}`, 540, 758);

    ctx.font = 'italic 30px Georgia, serif';
    ctx.fillStyle = '#c5dbd0';
    ctx.fillText(`"${chip.inscription}"`, 540, 822);

    ctx.font = '500 22px sans-serif';
    ctx.fillStyle = '#92b0a4';
    ctx.fillText(
      `Standing firmly on Dry Ground · ${progress.daysSober} days · drygroundrecovery.com`,
      540,
      965
    );

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `DryGround-Chip-${chip.id}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Saved ${chip.label} (${chip.stageColorName}) chip card.`, 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">Private Personal Recovery Vault</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            12-Step Journey & Recovery Chips.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
            Work your 12 steps, private Step 4 inventory, daily gratitude anchor, and stage-colored
            digital keepsake chips. Always private unless you choose to share.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setViewTab('steps')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                viewTab === 'steps'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              12-Step Journey
            </button>
            <button
              type="button"
              onClick={() => setViewTab('chips')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                viewTab === 'chips'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Recovery Chips
            </button>
          </div>
          <a
            href={DRY_GROUND_CONTACT.facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>Facebook</span>
          </a>
        </div>
      </div>

      {viewTab === 'steps' ? (
        <StepJourneyPanel />
      ) : (
        <>
      {/* Private Progress & Clean Date Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 surface-card p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Self-Declared Recovery Time
              </div>
              <div className="font-mono-num text-5xl font-bold text-[var(--accent-primary)] mt-1.5">
                {cleanDate ? progress.daysSober : '—'}
              </div>
              <div className="text-sm text-[var(--text-secondary)] mt-1">
                {cleanDate
                  ? `days standing on Dry Ground · Since ${cleanDate}`
                  : 'Add your clean date anytime — completely optional'}
              </div>
              {cleanDate && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => downloadShareCard(heroChip)}
                    className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Chip Card</span>
                  </button>
                  <a
                    href={buildFacebookShareUrl(
                      `Celebrating ${progress.daysSober} days in recovery (${heroChip.label} · ${heroChip.stageColorName} chip) with Dry Ground Recovery! One day at a time.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share Milestone on Facebook</span>
                  </a>
                </div>
              )}
            </div>
            <div className="flex flex-col items-center shrink-0">
              <RecoveryChipBadge chip={heroChip} unlocked={Boolean(cleanDate && progress.latestChip)} size={124} />
              <span className="mt-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                {heroChip.stageColorName}
              </span>
            </div>
          </div>

          {cleanDate && progress.nextChip && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  Next stage chip: {progress.nextChip.label} ({progress.nextChip.stageColorName})
                </span>
                <span className="font-mono-num text-[var(--text-muted)] shrink-0">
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
              Dry Ground digital chips are original personal keepsakes inspired by fellowship
              medallion traditions and are not official AA, NA, or CA tokens. Recovery is personal,
              never a house leaderboard.
            </span>
          </div>
        </div>

        <form onSubmit={handleSave} className="lg:col-span-5 surface-card p-5 sm:p-6 space-y-4 min-w-0">
          <h2 className="font-serif-display text-lg font-semibold">Clean Date & Privacy</h2>
          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="clean-date-input"
              className="block text-xs font-semibold text-[var(--text-secondary)]"
            >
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
            className="w-full flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] px-3.5 py-3 text-left hover:bg-[var(--bg-subtle)] transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {showCounter ? (
                <Eye className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              ) : (
                <EyeOff className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold">Show chip on Home screen</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {showCounter ? 'Visible only to you on Today view' : 'Hidden from Home screen'}
                </div>
              </div>
            </div>
            <span className="text-xs font-semibold text-[var(--accent-primary)] shrink-0">
              {showCounter ? 'On' : 'Off'}
            </span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Clean Date Settings'}</span>
          </button>
        </form>
      </div>

      {/* Stage-Colored Medallion Gallery */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-serif-display text-xl font-semibold">
            Stage-Colored Keepsake Collection
          </h2>
          <span className="text-xs text-[var(--text-muted)] font-mono-num">
            {progress.unlocked.length} of {RECOVERY_MILESTONES.length} unlocked
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {RECOVERY_MILESTONES.map((chip) => {
            const isUnlocked = !!cleanDate && progress.daysSober >= chip.daysRequired;
            return (
              <div
                key={chip.id}
                className={`surface-card p-4 flex flex-col items-center text-center transition ${
                  isUnlocked ? '' : 'opacity-65'
                }`}
              >
                <RecoveryChipBadge chip={chip} unlocked={isUnlocked} size={102} />

                <div className="mt-3 font-semibold text-sm">{chip.label}</div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-warm)] mt-0.5">
                  {chip.stageColorName}
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                  {chip.inscription}
                </p>

                {isUnlocked ? (
                  <div className="mt-3 w-full grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => downloadShareCard(chip)}
                      className="btn-secondary py-1.5 px-2 text-[11px] flex items-center justify-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>Save</span>
                    </button>
                    <a
                      href={buildFacebookShareUrl(
                        `Celebrating my ${chip.label} (${chip.stageColorName}) recovery milestone with Dry Ground Recovery!`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary py-1.5 px-2 text-[11px] flex items-center justify-center gap-1"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>Post</span>
                    </a>
                  </div>
                ) : (
                  <div className="mt-3 text-[11px] font-mono-num text-[var(--text-muted)]">
                    Unlocks at {chip.daysRequired}d
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
        </>
      )}
    </div>
  );
};
