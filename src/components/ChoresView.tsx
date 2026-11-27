import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';

interface ChoreItem {
  id: number;
  title: string;
  area: string;
  dueDate: string;
  status: string;
  completedAt: string | null;
  assigneeName: string;
}

export const ChoresView: React.FC = () => {
  const { showToast } = useApp();
  const [chores, setChores] = useState<ChoreItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadChores = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ chores: ChoreItem[] }>('/api/chores');
      setChores(res.chores || []);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load chores.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadChores();
  }, []);

  const toggleChore = async (id: number) => {
    try {
      const res = await apiFetch<{ chore: ChoreItem }>(`/api/chores/${id}/complete`, {
        method: 'PATCH',
      });
      setChores((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, status: res.chore.status, completedAt: res.chore.completedAt } : c
        )
      );
      showToast(
        res.chore.status === 'completed' ? 'Chore marked complete.' : 'Chore reopened.',
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Unable to update chore.', 'error');
    }
  };

  const openCount = chores.filter((c) => c.status !== 'completed').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">Daily Living & Stewardship</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            House Responsibilities.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
            Make your bed and tidy your personal area before leaving each morning, wash dishes
            immediately after use, and complete your assigned weekly chores on time.
          </p>
        </div>
        <div className="surface-card px-4 py-3 text-xs shrink-0">
          <span className="font-mono-num text-lg font-semibold text-[var(--accent-primary)] mr-2">
            {openCount}
          </span>
          <span className="text-[var(--text-secondary)]">open responsibilities</span>
        </div>
      </div>

      {loading ? (
        <div className="surface-card p-6 text-sm text-[var(--text-muted)]">Loading chores...</div>
      ) : chores.length === 0 ? (
        <div className="surface-card p-8 text-center space-y-2">
          <Sparkles className="w-6 h-6 text-[var(--accent-primary)] mx-auto" />
          <div className="font-semibold text-sm">All responsibilities caught up</div>
          <p className="text-xs text-[var(--text-muted)]">
            Your House Manager will post your next weekly rotation here.
          </p>
        </div>
      ) : (
        <div className="surface-card divide-y divide-[var(--border-subtle)] overflow-hidden">
          {chores.map((c) => {
            const done = c.status === 'completed';
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleChore(c.id)}
                className="w-full text-left px-5 py-4 flex items-center justify-between gap-4 hover:bg-[var(--bg-subtle)]/60 transition"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {done ? (
                    <CheckCircle2 className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-[var(--text-muted)] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-semibold ${
                        done ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {c.title}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      {c.area} · Due {c.dueDate}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-semibold text-[var(--accent-primary)] shrink-0">
                  {done ? 'Completed' : 'Mark done'}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
