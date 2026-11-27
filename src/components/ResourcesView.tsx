import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Phone,
  Search,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { REENTRY_GUIDE_CHAPTERS } from '../data/handbookContent';
import { apiFetch } from '../lib/api';

interface SearchGroundingResult {
  text: string;
  sources: Array<{ title: string; uri: string }>;
}

interface MapsGroundingResult {
  text: string;
  places: Array<{ title: string; uri: string; reviewSnippets: string[] }>;
}

const STORAGE_KEY = 'dryground_reentry_checklist_v1';

export const ResourcesView: React.FC = () => {
  const { house, showToast } = useApp();
  const [selectedStep, setSelectedStep] = useState<number>(1);
  const [customQuery, setCustomQuery] = useState('');
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResult, setSearchResult] = useState<SearchGroundingResult | null>(null);
  const [mapsLoading, setMapsLoading] = useState(false);
  const [mapsResult, setMapsResult] = useState<MapsGroundingResult | null>(null);

  const chapter = useMemo(
    () => REENTRY_GUIDE_CHAPTERS.find((c) => c.stepNumber === selectedStep) || REENTRY_GUIDE_CHAPTERS[0],
    [selectedStep]
  );

  const toggleItem = (key: string) => {
    setCheckedMap((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const totalChecklistCount = REENTRY_GUIDE_CHAPTERS.reduce((acc, c) => acc + c.checklist.length, 0);
  const completedCount = Object.values(checkedMap).filter(Boolean).length;

  const runLiveSearch = async (queryText?: string) => {
    const q = (queryText ?? customQuery.trim()) || chapter.searchQueryHint;
    setSearchLoading(true);
    setSearchResult(null);
    try {
      const res = await apiFetch<SearchGroundingResult>('/api/ai/search', {
        method: 'POST',
        body: JSON.stringify({ query: q }),
      });
      setSearchResult(res);
    } catch (err: any) {
      showToast(err?.message || 'Unable to verify live resource hours right now.', 'error');
    } finally {
      setSearchLoading(false);
    }
  };

  const runLiveMapsSearch = async (queryText?: string) => {
    const q = (queryText ?? customQuery.trim()) || chapter.mapsQueryHint;
    setMapsLoading(true);
    setMapsResult(null);
    try {
      const res = await apiFetch<MapsGroundingResult>('/api/ai/maps-search', {
        method: 'POST',
        body: JSON.stringify({
          query: q,
          latitude: house?.lat ?? 36.084,
          longitude: house?.lng ?? -86.725,
        }),
      });
      setMapsResult(res);
    } catch (err: any) {
      showToast(err?.message || 'Unable to look up nearby locations right now.', 'error');
    } finally {
      setMapsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">Nashville Reentry Roadmap</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            10-Step How-To Guide.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
            Step-by-step handbook roadmap for IDs, SNAP, free WeGo 3-year transit, food pantries,
            same-day staffing agencies, meetings, and sponsorship in Greater Nashville.
          </p>
        </div>
        <div className="surface-card px-4 py-3 flex items-center gap-3 shrink-0">
          <div className="font-mono-num text-xl font-semibold text-[var(--accent-primary)]">
            {completedCount}/{totalChecklistCount}
          </div>
          <div className="text-xs text-[var(--text-secondary)] leading-snug">
            <div className="font-semibold text-[var(--text-primary)]">Steps checked off</div>
            <div>Saved on your device</div>
          </div>
        </div>
      </div>

      {/* Custom Live Verification Bar */}
      <div className="surface-card p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={customQuery}
            onChange={(e) => setCustomQuery(e.target.value)}
            placeholder="Ask for live Nashville hours, phone numbers, or nearest offices (e.g., Lentz Vital Records, WeGo Link)..."
            className="input-field !pl-10"
          />
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            disabled={searchLoading}
            onClick={() => runLiveSearch(customQuery.trim() || chapter.searchQueryHint)}
            className="btn-primary px-4 py-2.5 text-xs sm:text-sm flex items-center justify-center gap-2"
          >
            {searchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
            <span>Verify Live Info</span>
          </button>
          <button
            type="button"
            disabled={mapsLoading}
            onClick={() => runLiveMapsSearch(customQuery.trim() || chapter.mapsQueryHint)}
            className="btn-secondary px-4 py-2.5 text-xs sm:text-sm flex items-center justify-center gap-2"
          >
            {mapsLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
            <span>Find Nearest</span>
          </button>
        </div>
      </div>

      {/* Live Grounded Results */}
      {(searchResult || mapsResult) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {searchResult && (
            <div className="surface-card p-5 space-y-3 border-l-4 border-l-[var(--accent-primary)]">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)] flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" />
                  Live Web Verification
                </div>
                <button
                  type="button"
                  onClick={() => setSearchResult(null)}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Dismiss
                </button>
              </div>
              <div className="text-sm text-[var(--text-primary)] whitespace-pre-line leading-relaxed">
                {searchResult.text}
              </div>
              {searchResult.sources.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Sources
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {searchResult.sources.map((src, i) => (
                      <a
                        key={i}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                      >
                        <span className="truncate max-w-[240px]">{src.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {mapsResult && (
            <div className="surface-card p-5 space-y-3 border-l-4 border-l-[var(--accent-warm)]">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-warm)] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  Nearest to {house?.name || 'Nashville Residence'}
                </div>
                <button
                  type="button"
                  onClick={() => setMapsResult(null)}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Dismiss
                </button>
              </div>
              <div className="text-sm text-[var(--text-primary)] whitespace-pre-line leading-relaxed">
                {mapsResult.text}
              </div>
              {mapsResult.places.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Google Maps Locations
                  </div>
                  <div className="space-y-1.5">
                    {mapsResult.places.map((p, idx) => (
                      <a
                        key={idx}
                        href={p.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-lg px-3 py-2 bg-[var(--bg-subtle)] hover:opacity-90 transition"
                      >
                        <div className="text-xs font-semibold text-[var(--accent-primary)] flex items-center justify-between gap-2">
                          <span>{p.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </div>
                        {p.reviewSnippets[0] && (
                          <p className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                            {p.reviewSnippets[0]}
                          </p>
                        )}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Split Layout: Step Rail + Active Chapter */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 surface-card p-3 space-y-1">
          {REENTRY_GUIDE_CHAPTERS.map((item) => {
            const active = item.stepNumber === chapter.stepNumber;
            const stepDoneCount = item.checklist.filter(
              (_, i) => checkedMap[`${item.slug}-${i}`]
            ).length;
            return (
              <button
                key={item.slug}
                type="button"
                onClick={() => {
                  setSelectedStep(item.stepNumber);
                  setSearchResult(null);
                  setMapsResult(null);
                }}
                className={`w-full text-left px-3.5 py-3 rounded-xl transition flex items-start gap-3 ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                <span
                  className={`font-mono-num text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                    active
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {item.stepNumber}
                </span>
                <div className="min-w-0 flex-1">
                  <div className={`text-sm leading-snug ${active ? 'font-semibold' : 'font-medium'}`}>
                    {item.title}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5 font-mono-num">
                    {stepDoneCount}/{item.checklist.length} done
                  </div>
                </div>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-8 space-y-5">
          <div className="surface-card p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <div className="eyebrow-label">Step {chapter.stepNumber} of 10</div>
                <h2 className="font-serif-display text-2xl font-semibold mt-1">{chapter.title}</h2>
                <p className="text-sm text-[var(--text-secondary)] mt-1">{chapter.subtitle}</p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  disabled={searchLoading}
                  onClick={() => runLiveSearch(chapter.searchQueryHint)}
                  className="btn-secondary px-3 py-2 text-xs flex items-center gap-1.5"
                >
                  {searchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                  <span>Verify live hours</span>
                </button>
                <button
                  type="button"
                  disabled={mapsLoading}
                  onClick={() => runLiveMapsSearch(chapter.mapsQueryHint)}
                  className="btn-secondary px-3 py-2 text-xs flex items-center gap-1.5"
                >
                  {mapsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
                  <span>Nearest to my house</span>
                </button>
              </div>
            </div>

            <p className="text-sm text-[var(--text-secondary)] leading-relaxed bg-[var(--bg-subtle)] rounded-xl p-4">
              {chapter.summary}
            </p>

            {/* Interactive Checklist */}
            <div>
              <h3 className="text-sm font-semibold mb-3">Action Checklist</h3>
              <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl overflow-hidden">
                {chapter.checklist.map((line, idx) => {
                  const key = `${chapter.slug}-${idx}`;
                  const done = !!checkedMap[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleItem(key)}
                      className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-[var(--bg-subtle)]/70 transition bg-[var(--bg-surface)]"
                    >
                      {done ? (
                        <CheckCircle2 className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-5 h-5 text-[var(--text-muted)] shrink-0 mt-0.5" />
                      )}
                      <span
                        className={`text-sm leading-relaxed ${
                          done ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {line}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Verified Handbook Directory Resources */}
            <div>
              <h3 className="text-sm font-semibold mb-3">Local Nashville Contacts & Locations</h3>
              <div className="space-y-3">
                {chapter.resources.map((res, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[var(--border-subtle)] p-4 bg-[var(--bg-canvas)]/50 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="font-semibold text-sm text-[var(--text-primary)]">{res.name}</div>
                      {res.url && (
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                        >
                          <span>Official site</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] flex flex-wrap gap-x-4 gap-y-1">
                      {res.address && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                          {res.address}
                        </span>
                      )}
                      {res.phone && (
                        <a
                          href={`tel:${res.phone.replace(/[^\d+]/g, '')}`}
                          className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          {res.phone}
                        </a>
                      )}
                      {res.hours && <span>Hours: {res.hours}</span>}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">{res.notes}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
