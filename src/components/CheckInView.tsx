import React, { useEffect, useState } from 'react';
import { CalendarCheck, CheckCircle2, Loader2, Lock, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WEEKLY_CHECKIN_QUESTIONS } from '../data/handbookContent';
import { apiFetch } from '../lib/api';
import { getStartOfCurrentWeekIso } from '../utils/recoveryLogic';

interface CheckinRecord {
  id: number;
  weekOf: string;
  moodScore: number;
  answersJson: Record<string, string>;
  privateSummaryNote: string;
  createdAt: string;
}

const MOOD_LABELS: Record<number, string> = {
  1: 'Struggling',
  2: 'Stretched',
  3: 'Steady',
  4: 'Grounded',
  5: 'Strong',
};

export const CheckInView: React.FC = () => {
  const { user, showToast } = useApp();
  const [history, setHistory] = useState<CheckinRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [moodScore, setMoodScore] = useState<number>(4);
  const [answers, setAnswers] = useState<Record<string, string>>({
    q1: 'Yes',
    q2: 'Yes',
    q3: 'Yes',
    q4: user?.sponsorName ? 'Yes' : '',
    q5: user?.sponsorName || '',
    q8: 'Yes',
    q9: 'Yes',
  });
  const [privateNote, setPrivateNote] = useState('');
  const [stressTip, setStressTip] = useState<string | null>(null);
  const [stressLoading, setStressLoading] = useState(false);

  const loadCheckins = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ checkins: CheckinRecord[] }>('/api/checkins');
      setHistory(data.checkins || []);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load weekly check-ins.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCheckins();
  }, []);

  const setAnswer = (id: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [id]: value }));
  };

  const handleSuggestStressAction = async () => {
    setStressLoading(true);
    setStressTip(null);
    try {
      const res = await apiFetch<{ text: string }>('/api/ai/quick', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'stress_action',
          context: answers.q13 || 'Balancing work, meetings, and house responsibilities this week.',
        }),
      });
      setStressTip(res.text);
    } catch (err: any) {
      showToast(err?.message || 'Unable to generate next step right now.', 'error');
    } finally {
      setStressLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/api/checkins', {
        method: 'POST',
        body: JSON.stringify({
          weekOf: getStartOfCurrentWeekIso(),
          moodScore,
          answers,
          privateSummaryNote: privateNote,
        }),
      });
      showToast('Weekly Accountability Check-In saved privately.', 'success');
      setPrivateNote('');
      await loadCheckins();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save weekly check-in.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const currentWeek = getStartOfCurrentWeekIso();
  const submittedThisWeek = history.some((h) => h.weekOf >= currentWeek);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">Weekly Accountability · Due Sunday</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            Weekly Check-In.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
            All 16 questions from the Dry Ground Resident Handbook. Your written reflections remain
            strictly private to you—staff only see whether a weekly check-in was submitted.
          </p>
        </div>
        <div className="surface-card px-4 py-3 flex items-center gap-2.5 text-xs">
          <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <div>
            <div className="font-semibold text-[var(--text-primary)]">Private Reflection Vault</div>
            <div className="text-[var(--text-muted)]">
              {submittedThisWeek ? 'Submitted for this week' : `Week of ${currentWeek}`}
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="surface-card p-6 space-y-6">
        {/* Mood Selector */}
        <div className="space-y-2 pb-4 border-b border-[var(--border-subtle)]">
          <label className="text-sm font-semibold block">How steady are you feeling this week?</label>
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((score) => (
              <button
                key={score}
                type="button"
                onClick={() => setMoodScore(score)}
                className={`py-2.5 px-2 rounded-xl border text-center transition ${
                  moodScore === score
                    ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <div className="font-mono-num text-sm font-bold">{score}</div>
                <div className="text-[11px] truncate">{MOOD_LABELS[score]}</div>
              </button>
            ))}
          </div>
        </div>

        {/* 16 Handbook Questions */}
        <div className="space-y-5">
          {WEEKLY_CHECKIN_QUESTIONS.map((q) => (
            <div key={q.id} className="space-y-2">
              <label htmlFor={`checkin-${q.id}`} className="block text-sm font-medium leading-snug">
                <span className="font-mono-num text-xs text-[var(--accent-warm)] font-bold mr-2">
                  {String(q.number).padStart(2, '0')}
                </span>
                {q.prompt}
              </label>

              {q.type === 'yesno' && (
                <div className="flex gap-2">
                  {['Yes', 'No', 'In Progress'].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setAnswer(q.id, opt)}
                      className={`px-4 py-2 rounded-xl border text-xs font-semibold transition ${
                        answers[q.id] === opt
                          ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}

              {q.type === 'text' && (
                <input
                  id={`checkin-${q.id}`}
                  type="text"
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder={q.placeholder}
                  className="input-field"
                />
              )}

              {q.type === 'textarea' && (
                <textarea
                  id={`checkin-${q.id}`}
                  rows={2}
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder={q.placeholder}
                  className="input-field resize-y"
                />
              )}

              {/* Optional fast AI next-step helper right below Question #13 */}
              {q.id === 'q13' && (
                <div className="pt-1 space-y-2">
                  <button
                    type="button"
                    disabled={stressLoading}
                    onClick={handleSuggestStressAction}
                    className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    {stressLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent-warm)]" />
                    )}
                    <span>Brainstorm a calm next step for #14</span>
                  </button>
                  {stressTip && (
                    <div className="rounded-xl bg-[var(--tint-sage)] border border-[var(--border-subtle)] p-3.5 text-xs text-[var(--text-primary)] whitespace-pre-line leading-relaxed">
                      {stressTip}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Optional private summary note */}
        <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
          <label htmlFor="checkin-note" className="block text-sm font-medium">
            Private takeaway for next week (optional)
          </label>
          <input
            id="checkin-note"
            type="text"
            value={privateNote}
            onChange={(e) => setPrivateNote(e.target.value)}
            placeholder="One intention you want to remember on Monday morning..."
            className="input-field"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div className="text-xs text-[var(--text-muted)]">
            Saved directly to your private account record.
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="btn-primary px-6 py-3 text-sm flex items-center justify-center gap-2"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CalendarCheck className="w-4 h-4" />
            )}
            <span>Save Weekly Check-In</span>
          </button>
        </div>
      </form>

      {/* Private History */}
      <section className="space-y-3">
        <h2 className="font-serif-display text-xl font-semibold">Your Private Check-In History</h2>
        {loading ? (
          <div className="surface-card p-6 text-sm text-[var(--text-muted)]">Loading history...</div>
        ) : history.length === 0 ? (
          <div className="surface-card p-6 text-sm text-[var(--text-muted)]">
            No weekly check-ins recorded yet. Complete the form above to start your private log.
          </div>
        ) : (
          <div className="space-y-3">
            {history.map((item) => (
              <details key={item.id} className="surface-card p-4 group">
                <summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span className="font-semibold text-sm">Week of {item.weekOf}</span>
                    <span className="text-xs text-[var(--text-muted)]">
                      · Mood {item.moodScore}/5 ({MOOD_LABELS[item.moodScore] || 'Steady'})
                    </span>
                  </div>
                  <span className="text-xs text-[var(--accent-primary)] font-medium">
                    View answers
                  </span>
                </summary>
                <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] space-y-2.5 text-xs">
                  {WEEKLY_CHECKIN_QUESTIONS.map((q) => {
                    const ans = item.answersJson?.[q.id];
                    if (!ans) return null;
                    return (
                      <div key={q.id}>
                        <div className="text-[var(--text-muted)]">
                          {q.number}. {q.prompt}
                        </div>
                        <div className="text-[var(--text-primary)] font-medium mt-0.5">{ans}</div>
                      </div>
                    );
                  })}
                  {item.privateSummaryNote && (
                    <div className="pt-2 border-t border-[var(--border-subtle)]">
                      <span className="text-[var(--text-muted)]">Takeaway: </span>
                      <span className="font-medium">{item.privateSummaryNote}</span>
                    </div>
                  )}
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
