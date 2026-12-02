import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Heart,
  Lock,
  Phone,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeStepProgress, TWELVE_STEPS } from '../utils/companionOpsHelpers';
import { toTelHref } from '../utils/validation';

interface MoralInventoryEntry {
  id: string;
  resentment: string;
  cause: string;
  affects: string[];
  myPart: string;
  createdAt: string;
}

const AFFECTS_OPTIONS = [
  'Self-Esteem',
  'Security',
  'Ambitions',
  'Personal Relations',
  'Pride',
  'Pocketbook',
];

export const StepJourneyPanel: React.FC = () => {
  const { user, showToast } = useApp();
  const storagePrefix = `dryground_private_steps_v1_${user?.id ?? 'guest'}`;

  const [completedSteps, setCompletedSteps] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem(`${storagePrefix}_completed`);
      return raw ? JSON.parse(raw) : [1, 2, 3];
    } catch {
      return [1, 2, 3];
    }
  });

  const [showLaterSteps, setShowLaterSteps] = useState(false);
  const [inventoryModalOpen, setInventoryModalOpen] = useState(false);

  const [entries, setEntries] = useState<MoralInventoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem(`${storagePrefix}_step4`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [resentment, setResentment] = useState('');
  const [cause, setCause] = useState('');
  const [affects, setAffects] = useState<string[]>(['Security']);
  const [myPart, setMyPart] = useState('');

  // Evening 10th-Step Inventory & 3-Point Gratitude Anchor
  const todayKey = new Date().toISOString().slice(0, 10);
  const [tenthStepDone, setTenthStepDone] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`${storagePrefix}_tenth_${todayKey}`) === '1';
    } catch {
      return false;
    }
  });

  const [gratitudeList, setGratitudeList] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`${storagePrefix}_gratitude_${todayKey}`);
      return raw
        ? JSON.parse(raw)
        : ['Waking up clear-headed today', 'Safe roof and brotherhood at Dry Ground'];
    } catch {
      return ['Waking up clear-headed today', 'Safe roof and brotherhood at Dry Ground'];
    }
  });
  const [newGratitude, setNewGratitude] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(`${storagePrefix}_completed`, JSON.stringify(completedSteps));
    } catch {
      // ignore storage errors
    }
  }, [completedSteps, storagePrefix]);

  useEffect(() => {
    try {
      localStorage.setItem(`${storagePrefix}_step4`, JSON.stringify(entries));
    } catch {
      // ignore storage errors
    }
  }, [entries, storagePrefix]);

  useEffect(() => {
    try {
      localStorage.setItem(`${storagePrefix}_gratitude_${todayKey}`, JSON.stringify(gratitudeList));
    } catch {
      // ignore storage errors
    }
  }, [gratitudeList, storagePrefix, todayKey]);

  const progress = useMemo(() => computeStepProgress(completedSteps), [completedSteps]);

  const toggleStep = (stepNumber: number) => {
    setCompletedSteps((prev) =>
      prev.includes(stepNumber) ? prev.filter((s) => s !== stepNumber) : [...prev, stepNumber]
    );
  };

  const toggleAffect = (label: string) => {
    setAffects((prev) =>
      prev.includes(label) ? prev.filter((a) => a !== label) : [...prev, label]
    );
  };

  const handleSaveStep4Entry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resentment.trim() || !cause.trim()) {
      showToast('Enter who or what the resentment is about and the cause.', 'error');
      return;
    }
    const next: MoralInventoryEntry = {
      id: `${Date.now()}`,
      resentment: resentment.trim(),
      cause: cause.trim(),
      affects: affects.length > 0 ? affects : ['Security'],
      myPart: myPart.trim(),
      createdAt: new Date().toISOString(),
    };
    setEntries((prev) => [next, ...prev]);
    setResentment('');
    setCause('');
    setMyPart('');
    setAffects(['Security']);
    setInventoryModalOpen(false);
    showToast('Step 4 Moral Inventory entry saved privately on your device.', 'success');
  };

  const handleAddGratitude = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newGratitude.trim();
    if (!clean) return;
    if (gratitudeList.length >= 5) {
      showToast('Keep today’s anchor focused on 3 to 5 concrete points.', 'info');
      return;
    }
    setGratitudeList((prev) => [...prev, clean]);
    setNewGratitude('');
  };

  const toggleTenthStep = () => {
    const next = !tenthStepDone;
    setTenthStepDone(next);
    try {
      localStorage.setItem(`${storagePrefix}_tenth_${todayKey}`, next ? '1' : '0');
    } catch {
      // ignore
    }
    if (next) {
      showToast('Evening 10th-Step Inventory marked complete for today.', 'success');
    }
  };

  const visibleSteps = showLaterSteps ? TWELVE_STEPS : TWELVE_STEPS.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Top Row: Active Step Spotlight + Sponsor & Daily Grounding */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 surface-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="eyebrow-label">Private 12-Step Workbook</div>
              <h2 className="font-serif-display text-2xl font-semibold mt-1">
                Step {progress.activeStep.step}: {progress.activeStep.title}
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Spiritual Principle: <strong className="text-[var(--text-primary)]">{progress.activeStep.principle}</strong>
              </p>
            </div>
            <div className="text-right font-mono-num shrink-0">
              <div className="text-2xl font-bold text-[var(--accent-primary)]">{progress.percent}%</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {progress.completedCount} of 12 complete
              </div>
            </div>
          </div>

          <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>

          <blockquote className="rounded-xl bg-[var(--tint-sage)]/55 border border-[var(--border-subtle)] p-4 text-sm text-[var(--text-primary)] leading-relaxed italic">
            “{progress.activeStep.prompt}”
          </blockquote>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setInventoryModalOpen(true)}
              className="btn-primary px-4 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4" />
              <span>Open Step 4 Moral Inventory ({entries.length})</span>
            </button>
            <button
              type="button"
              onClick={() => toggleStep(progress.activeStep.step)}
              className="btn-secondary px-4 py-2.5 text-xs sm:text-sm inline-flex items-center gap-1.5"
            >
              <Check className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Mark Step {progress.activeStep.step} Complete</span>
            </button>
          </div>

          <div className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs text-[var(--text-secondary)] flex items-start gap-2">
            <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
            <span>
              Your step work, Step 4 inventory columns, and daily gratitude notes stay stored strictly
              on your device and are never shared with Dry Ground staff.
            </span>
          </div>
        </section>

        {/* Right Column: Sponsor Card + Daily Grounding Tools */}
        <section className="lg:col-span-5 space-y-4">
          {/* Sponsor Connection Card */}
          <div className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="eyebrow-label">Sponsor Connection</div>
              {user?.homeGroup && (
                <span className="text-[11px] text-[var(--text-muted)] truncate max-w-[160px]">
                  {user.homeGroup}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-sm text-[var(--text-primary)] truncate">
                  {user?.sponsorName || 'Add Sponsor in Display & Privacy'}
                </div>
                <div className="text-xs text-[var(--text-muted)] font-mono-num mt-0.5">
                  {user?.sponsorPhone || 'No phone saved yet'}
                </div>
              </div>
              {user?.sponsorPhone ? (
                <a
                  href={toTelHref(user.sponsorPhone)}
                  className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 shrink-0"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call Sponsor</span>
                </a>
              ) : (
                <span className="text-xs text-[var(--text-muted)] shrink-0">Optional</span>
              )}
            </div>
          </div>

          {/* Daily Grounding: 10th-Step + 3-Point Gratitude Anchor */}
          <div className="surface-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[var(--accent-warm)] shrink-0" />
                  <span>Evening 10th-Step Inventory</span>
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Was I resentful, selfish, dishonest, or afraid today?
                </p>
              </div>
              <button
                type="button"
                onClick={toggleTenthStep}
                className={`px-3 py-2 rounded-xl text-xs font-semibold shrink-0 transition ${
                  tenthStepDone
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'btn-secondary'
                }`}
              >
                {tenthStepDone ? 'Done Today ✓' : 'Check Off'}
              </button>
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Heart className="w-3.5 h-3.5 text-[var(--accent-warm)]" />
                  <span>3-Point Gratitude Anchor</span>
                </span>
                <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                  {gratitudeList.length}/3+ today
                </span>
              </div>
              <div className="space-y-1.5">
                {gratitudeList.map((item, idx) => (
                  <div
                    key={`${item}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs"
                  >
                    <span className="text-[var(--text-primary)]">{item}</span>
                    <button
                      type="button"
                      onClick={() => setGratitudeList((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove gratitude point"
                      className="text-[var(--text-muted)] hover:text-red-600 p-0.5 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddGratitude} className="flex gap-2">
                <input
                  type="text"
                  value={newGratitude}
                  onChange={(e) => setNewGratitude(e.target.value)}
                  placeholder="Add one concrete thing you’re grateful for..."
                  className="input-field !py-2 !text-xs flex-1"
                />
                <button
                  type="submit"
                  className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>

      {/* 12-Step Progression Timeline */}
      <section className="surface-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif-display text-xl font-semibold">12-Step Progression Timeline</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Tap any step to mark your personal work complete or revisit it with your sponsor.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowLaterSteps((v) => !v)}
            className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            {showLaterSteps ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show Steps 1–6</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Expand Steps 7–12</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleSteps.map((s) => {
            const isDone = completedSteps.includes(s.step);
            const isCurrent = progress.activeStep.step === s.step && !isDone;
            return (
              <button
                key={s.step}
                type="button"
                onClick={() => toggleStep(s.step)}
                className={`text-left rounded-xl border p-4 transition flex items-start gap-3 ${
                  isDone
                    ? 'bg-[var(--tint-sage)]/55 border-[var(--accent-primary)]/40'
                    : isCurrent
                    ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]/20'
                    : 'bg-[var(--bg-canvas)]/60 border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]/70'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-full font-mono-num text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                    isDone
                      ? 'bg-[var(--accent-primary)] text-white'
                      : isCurrent
                      ? 'bg-[var(--accent-warm)] text-white'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5" /> : s.step}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      Step {s.step} · {s.title}
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--accent-warm)] mt-0.5">
                    {s.principle}
                    {isCurrent ? ' · Active Focus' : isDone ? ' · Completed' : ''}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2 leading-relaxed">
                    {s.prompt}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Saved Private Step 4 Entries Preview */}
      {entries.length > 0 && (
        <section className="surface-card p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif-display text-lg font-semibold">
              Your Private Step 4 Inventory Columns ({entries.length})
            </h3>
            <button
              type="button"
              onClick={() => setInventoryModalOpen(true)}
              className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Row</span>
            </button>
          </div>
          <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl overflow-hidden">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="p-4 bg-[var(--bg-surface)] flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="font-semibold text-sm text-[var(--text-primary)]">
                    {entry.resentment}
                  </div>
                  <div className="text-[var(--text-secondary)]">
                    <strong>Cause:</strong> {entry.cause}
                  </div>
                  <div className="text-[var(--text-muted)]">
                    <strong>Affects my:</strong> {entry.affects.join(', ')}
                  </div>
                  {entry.myPart && (
                    <div className="text-[var(--accent-primary)]">
                      <strong>My part:</strong> {entry.myPart}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setEntries((prev) => prev.filter((item) => item.id !== entry.id))}
                  aria-label="Delete Step 4 row"
                  className="text-[var(--text-muted)] hover:text-red-600 p-1.5 self-start shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Step 4 Moral Inventory Modal */}
      {inventoryModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="step4-modal-title"
        >
          <form
            onSubmit={handleSaveStep4Entry}
            className="surface-card w-full max-w-xl p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="eyebrow-label">Private Local Vault · Step 4</div>
                <h3 id="step4-modal-title" className="font-serif-display text-2xl font-semibold mt-0.5">
                  Moral Inventory Worksheet
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInventoryModalOpen(false)}
                aria-label="Close modal"
                className="p-2 rounded-lg hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="s4-resentment" className="block text-xs font-semibold">
                Column 1 · I’m resentful at (person, institution, or principle)
              </label>
              <input
                id="s4-resentment"
                type="text"
                required
                value={resentment}
                onChange={(e) => setResentment(e.target.value)}
                placeholder="e.g., Former employer, family member, myself..."
                className="input-field"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="s4-cause" className="block text-xs font-semibold">
                Column 2 · The cause (what happened)
              </label>
              <textarea
                id="s4-cause"
                rows={2}
                required
                value={cause}
                onChange={(e) => setCause(e.target.value)}
                placeholder="Keep it factual and honest in 1–2 sentences..."
                className="input-field resize-y"
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold">Column 3 · Affects my:</div>
              <div className="flex flex-wrap gap-2">
                {AFFECTS_OPTIONS.map((opt) => {
                  const active = affects.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleAffect(opt)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                        active
                          ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="s4-part" className="block text-xs font-semibold">
                Column 4 · Where was I selfish, dishonest, or afraid? (Optional)
              </label>
              <textarea
                id="s4-part"
                rows={2}
                value={myPart}
                onChange={(e) => setMyPart(e.target.value)}
                placeholder="Your side of the street to review with your sponsor in Step 5..."
                className="input-field resize-y"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setInventoryModalOpen(false)}
                className="btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Save Privately</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
