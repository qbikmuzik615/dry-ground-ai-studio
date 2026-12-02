import React, { useEffect, useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  Crosshair,
  Loader2,
  Lock,
  Sparkles,
  Users,
} from 'lucide-react';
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
  const { user, house, showToast } = useApp();
  const [history, setHistory] = useState<CheckinRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [sundayCheckingIn, setSundayCheckingIn] = useState(false);
  const [sundayCheckedIn, setSundayCheckedIn] = useState(false);
  const [moodScore, setMoodScore] = useState<number>(4);
  const [haltState, setHaltState] = useState<'Grounded' | 'Steady' | 'Restless' | 'Heavy'>('Grounded');
  const [sleepHours, setSleepHours] = useState<number>(7.0);
  const [selectedTriggers, setSelectedTriggers] = useState<string[]>(['None / Feeling Strong']);
  const [gratitudeAnchor, setGratitudeAnchor] = useState('');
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

  const toggleTriggerChip = (label: string) => {
    setSelectedTriggers((prev) => {
      if (label === 'None / Feeling Strong') return ['None / Feeling Strong'];
      const cleaned = prev.filter((item) => item !== 'None / Feeling Strong');
      if (cleaned.includes(label)) {
        const next = cleaned.filter((item) => item !== label);
        return next.length ? next : ['None / Feeling Strong'];
      }
      return [...cleaned, label];
    });
  };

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

  const handleSundayLiveCheckIn = async () => {
    setSundayCheckingIn(true);
    let gpsLat: number | null = null;
    let gpsLng: number | null = null;

    if (navigator.geolocation) {
      await new Promise<void>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            gpsLat = Number(pos.coords.latitude.toFixed(6));
            gpsLng = Number(pos.coords.longitude.toFixed(6));
            resolve();
          },
          () => resolve(),
          { timeout: 5000 }
        );
      });
    }

    try {
      await apiFetch('/api/attendance', {
        method: 'POST',
        body: JSON.stringify({
          fellowship: 'Other',
          meetingName: `Live Sunday In-House Meeting — ${house?.name || 'Dry Ground'}`,
          location: house ? `${house.address}, ${house.cityStateZip}` : 'Dry Ground Residence',
          meetingDate: new Date().toISOString().slice(0, 10),
          meetingTime: house?.houseMeetingSchedule || 'Sunday Evening',
          topicOrSpeaker: 'Mandatory Weekly In-House Accountability & Fellowship',
          chairName: house?.managerName || 'House Manager',
          gpsLat,
          gpsLng,
          isSundayHouseMeeting: true,
        }),
      });
      setSundayCheckedIn(true);
      showToast('Live Sunday In-House Meeting check-in logged with House Manager.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Unable to log Sunday meeting check-in.', 'error');
    } finally {
      setSundayCheckingIn(false);
    }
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
          answers: {
            ...answers,
            halt_state: haltState,
            sleep_hours: `${sleepHours.toFixed(1)} hrs/night`,
            triggers: selectedTriggers.join(', '),
            gratitude_anchor: gratitudeAnchor.trim(),
          },
          privateSummaryNote: privateNote,
        }),
      });
      showToast('Weekly Accountability Check-In saved privately.', 'success');
      setPrivateNote('');
      setGratitudeAnchor('');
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
          <div className="eyebrow-label">Live Sunday In-House Meeting + Private Reflection</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            Weekly Check-In.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
            Every Sunday evening our homes gather live in person for house fellowship and
            accountability. Check in for tonight’s live meeting and complete your private
            16-question reflection right here in the app.
          </p>
        </div>
        <div className="surface-card px-4 py-3 flex items-center gap-2.5 text-xs shrink-0">
          <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <div>
            <div className="font-semibold text-[var(--text-primary)]">Private Reflection Vault</div>
            <div className="text-[var(--text-muted)]">
              {submittedThisWeek ? 'Submitted for this week' : `Week of ${currentWeek}`}
            </div>
          </div>
        </div>
      </div>

      {/* Live Sunday In-House Meeting Card */}
      <section className="surface-card p-5 sm:p-6 bg-gradient-to-br from-[var(--bg-surface)] to-[var(--tint-sage)]/55 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-primary)]">
              <Users className="w-4 h-4" />
              <span>Live Sunday In-House Meeting</span>
            </div>
            <h2 className="font-serif-display text-xl sm:text-2xl font-semibold">
              {house ? `${house.name} · ${house.houseMeetingSchedule}` : 'Weekly House Meeting · Sundays'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed">
              Attendance is mandatory for all residents. Bring your signed weekly meeting sheet,
              review next week’s chore rotation with {house?.managerName || 'your House Manager'},
              and use your 16-question reflection below to prepare what you want to share.
            </p>
          </div>
          <button
            type="button"
            disabled={sundayCheckingIn || sundayCheckedIn}
            onClick={handleSundayLiveCheckIn}
            className="btn-primary px-4 py-3 text-xs sm:text-sm inline-flex items-center justify-center gap-2 shrink-0"
          >
            {sundayCheckingIn ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : sundayCheckedIn ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Crosshair className="w-4 h-4" />
            )}
            <span>
              {sundayCheckedIn
                ? 'Checked In for Sunday Meeting'
                : 'Check In to Live Sunday Meeting'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-xl bg-[var(--bg-surface)]/90 border border-[var(--border-subtle)] p-3">
            <div className="font-semibold text-[var(--text-primary)]">1. Meeting Sheet Review</div>
            <div className="text-[var(--text-muted)] mt-0.5">
              Turn in signed sheets & verify GPS hashes with House Manager
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface)]/90 border border-[var(--border-subtle)] p-3">
            <div className="font-semibold text-[var(--text-primary)]">2. House Care & Chores</div>
            <div className="text-[var(--text-muted)] mt-0.5">
              Review kitchen, bathroom, and yard rotation for the week ahead
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface)]/90 border border-[var(--border-subtle)] p-3">
            <div className="font-semibold text-[var(--text-primary)]">3. Brotherhood Check-In</div>
            <div className="text-[var(--text-muted)] mt-0.5">
              Share wins, stressors, sponsor progress, and goals for next week
            </div>
          </div>
        </div>
      </section>

      <form onSubmit={handleSubmit} className="surface-card p-5 sm:p-6 space-y-6">
        {/* Mood Selector */}
        <div className="space-y-2 pb-4 border-b border-[var(--border-subtle)]">
          <label className="text-sm font-semibold block">How steady are you feeling this week?</label>
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((score) => (
              <button
                key={score}
                type="button"
                onClick={() => setMoodScore(score)}
                className={`py-2.5 px-1.5 sm:px-2 rounded-xl border text-center transition min-w-0 ${
                  moodScore === score
                    ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <div className="font-mono-num text-sm font-bold">{score}</div>
                <div className="text-[10px] sm:text-[11px] truncate">{MOOD_LABELS[score]}</div>
              </button>
            ))}
          </div>
        </div>

        {/* HALT & Well-Being Reflection Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pb-5 border-b border-[var(--border-subtle)]">
          <div className="space-y-2.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
              Mental & Spiritual State (HALT Pulse)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['Grounded', 'Steady', 'Restless', 'Heavy'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setHaltState(st)}
                  className={`py-2 px-2.5 rounded-xl border text-xs font-semibold transition ${
                    haltState === st
                      ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="pt-2 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="sleep-hours-slider" className="font-semibold text-[var(--text-primary)]">
                  Average Sleep Quality
                </label>
                <span className="font-mono-num font-bold text-[var(--accent-primary)]">
                  {sleepHours.toFixed(1)} hrs / night
                </span>
              </div>
              <input
                id="sleep-hours-slider"
                type="range"
                min={4}
                max={10}
                step={0.5}
                value={sleepHours}
                onChange={(e) => setSleepHours(Number(e.target.value))}
                className="w-full accent-[var(--accent-primary)] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono-num text-[var(--text-muted)]">
                <span>4 hrs</span>
                <span>7 hrs</span>
                <span>10 hrs</span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
              Trigger Awareness This Week
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Work Fatigue',
                'Old Neighborhood Contact',
                'Family Tension',
                'Financial Stress',
                'None / Feeling Strong',
              ].map((chip) => {
                const active = selectedTriggers.includes(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => toggleTriggerChip(chip)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                      active
                        ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>

            <div className="pt-1 space-y-1">
              <label htmlFor="checkin-gratitude-anchor" className="text-xs font-semibold block">
                Weekly Gratitude Anchor
              </label>
              <input
                id="checkin-gratitude-anchor"
                type="text"
                value={gratitudeAnchor}
                onChange={(e) => setGratitudeAnchor(e.target.value)}
                placeholder="One win or moment of gratitude from this week..."
                className="input-field !py-2 !text-xs"
              />
            </div>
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
                <div className="flex flex-wrap gap-2">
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
            Saved strictly to your private account record. Staff only see submission status.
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
            <span>Save Private 16-Question Check-In</span>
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
                  {(item.answersJson?.halt_state ||
                    item.answersJson?.sleep_hours ||
                    item.answersJson?.triggers ||
                    item.answersJson?.gratitude_anchor) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl bg-[var(--tint-sage)]/55 p-3">
                      {item.answersJson?.halt_state && (
                        <div>
                          <span className="text-[var(--text-muted)]">HALT Pulse: </span>
                          <strong>{item.answersJson.halt_state}</strong>
                        </div>
                      )}
                      {item.answersJson?.sleep_hours && (
                        <div>
                          <span className="text-[var(--text-muted)]">Avg Sleep: </span>
                          <strong className="font-mono-num">{item.answersJson.sleep_hours}</strong>
                        </div>
                      )}
                      {item.answersJson?.triggers && (
                        <div className="sm:col-span-2">
                          <span className="text-[var(--text-muted)]">Triggers: </span>
                          <strong>{item.answersJson.triggers}</strong>
                        </div>
                      )}
                      {item.answersJson?.gratitude_anchor && (
                        <div className="sm:col-span-2">
                          <span className="text-[var(--text-muted)]">Gratitude: </span>
                          <strong>{item.answersJson.gratitude_anchor}</strong>
                        </div>
                      )}
                    </div>
                  )}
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
