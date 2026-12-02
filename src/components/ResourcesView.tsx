import React, { useMemo, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  QrCode,
  Search,
  Wifi,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { REENTRY_GUIDE_CHAPTERS } from '../data/handbookContent';
import { apiFetch } from '../lib/api';
import {
  buildAppleMapsDirectionsUrl,
  buildGoogleMapsDirectionsUrl,
  buildUberToBusStopUrl,
  formatDistanceLabel,
  getNearestWeGoStopForHouse,
  haversineDistanceMiles,
  toTelHref,
} from '../utils/validation';

interface SearchGroundingResult {
  text: string;
  sources: Array<{ title: string; uri: string }>;
}

interface MapsGroundingResult {
  text: string;
  places: Array<{ title: string; uri: string; reviewSnippets: string[] }>;
}

const STORAGE_KEY = 'dryground_reentry_checklist_v1';

interface QuickNashvilleService {
  id: string;
  name: string;
  category: 'Transit & Uber' | 'Food & SNAP' | 'Medical & Dental' | 'Legal & Job Aid';
  address: string;
  phone: string;
  hours: string;
  highlight: string;
}

const QUICK_NASHVILLE_SERVICES: QuickNashvilleService[] = [
  {
    id: 'wego-central',
    name: 'WeGo Public Transit · Central Station',
    category: 'Transit & Uber',
    address: '400 Dr. Martin L. King Jr. Blvd, Nashville, TN 37219',
    phone: '(615) 862-5950',
    hours: 'Mon–Fri 6:30 AM – 6:30 PM',
    highlight: '3-Year Free QuickTicket Bus Pass enrollment & WeGo Link voucher desk.',
  },
  {
    id: 'second-harvest',
    name: 'Nashville Community Food Pantry (The Store / Second Harvest)',
    category: 'Food & SNAP',
    address: '2009 12th Ave S, Nashville, TN 37204',
    phone: '(615) 460-8331',
    hours: 'Tue–Sat 9:00 AM – 3:00 PM',
    highlight: 'Free weekly grocery shopping for Davidson County residents in transition.',
  },
  {
    id: 'centerstone',
    name: 'Centerstone Recovery & Outpatient Clinic',
    category: 'Medical & Dental',
    address: '1921 Ransom Pl, Nashville, TN 37217',
    phone: '(877) 467-3123',
    hours: 'Mon–Fri 8:00 AM – 5:00 PM',
    highlight: 'Sliding-scale counseling, primary care referrals, and TennCare navigation.',
  },
  {
    id: 'goodwill-career',
    name: 'Goodwill Career Solutions — South Nashville',
    category: 'Legal & Job Aid',
    address: '937 Herman St, Nashville, TN 37208',
    phone: '(615) 742-4151',
    hours: 'Mon–Fri 8:30 AM – 4:30 PM',
    highlight: 'Fair-chance employers, resume help, work boots/clothing vouchers, and job fairs.',
  },
  {
    id: 'legal-aid',
    name: 'Legal Aid Society of Middle Tennessee',
    category: 'Legal & Job Aid',
    address: '1321 Murfreesboro Pike, Suite 400, Nashville, TN 37217',
    phone: '(615) 244-6610',
    hours: 'Mon–Fri 8:30 AM – 4:30 PM',
    highlight: 'Driver license reinstatement guidance, expungement clinics, and SNAP appeals.',
  },
];

export const ResourcesView: React.FC = () => {
  const { user, house, showToast } = useApp();
  const [selectedStep, setSelectedStep] = useState<number>(1);
  const [customQuery, setCustomQuery] = useState('');
  const [serviceCategory, setServiceCategory] = useState<
    'All' | 'Transit & Uber' | 'Food & SNAP' | 'Medical & Dental' | 'Legal & Job Aid'
  >('All');
  const [qrPassOpen, setQrPassOpen] = useState(false);
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [wifiCreds, setWifiCreds] = useState<{ wifiSsid: string; wifiPassword: string } | null>(null);
  const [loadingWifi, setLoadingWifi] = useState(false);

  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResult, setSearchResult] = useState<SearchGroundingResult | null>(null);
  const [mapsLoading, setMapsLoading] = useState(false);
  const [mapsResult, setMapsResult] = useState<MapsGroundingResult | null>(null);

  const filteredQuickServices = useMemo(() => {
    const q = customQuery.trim().toLowerCase();
    return QUICK_NASHVILLE_SERVICES.filter((svc) => {
      if (serviceCategory !== 'All' && svc.category !== serviceCategory) return false;
      if (q) {
        return (
          svc.name.toLowerCase().includes(q) ||
          svc.highlight.toLowerCase().includes(q) ||
          svc.address.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [serviceCategory, customQuery]);

  const residentPassId = `WGO-DGR-${String(user?.id ?? 104).padStart(4, '0')}`;

  const chapter = useMemo(
    () =>
      REENTRY_GUIDE_CHAPTERS.find((c) => c.stepNumber === selectedStep) ||
      REENTRY_GUIDE_CHAPTERS[0],
    [selectedStep]
  );

  const nearestStop = getNearestWeGoStopForHouse(house?.slug);
  const houseOriginAddress = house ? `${house.address}, ${house.cityStateZip}` : undefined;
  const distanceToBusStop = house
    ? formatDistanceLabel(haversineDistanceMiles(house.lat, house.lng, nearestStop.lat, nearestStop.lng))
    : null;

  const uberRideUrl = buildUberToBusStopUrl({
    pickupLat: house?.lat ?? 36.0772,
    pickupLng: house?.lng ?? -86.7279,
    pickupName: house?.name || 'Dry Ground Residence',
    pickupAddress: houseOriginAddress || '3913 Creekside Dr, Nashville, TN 37211',
    dropoffLat: nearestStop.lat,
    dropoffLng: nearestStop.lng,
    dropoffName: nearestStop.stopName,
    dropoffAddress: nearestStop.address,
  });

  const revealHouseWifi = async () => {
    setLoadingWifi(true);
    try {
      const data = await apiFetch<{ wifiSsid: string; wifiPassword: string }>('/api/wifi');
      setWifiCreds(data);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load house Wi-Fi credentials.', 'error');
    } finally {
      setLoadingWifi(false);
    }
  };

  const copyValue = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      showToast(`${label} copied to clipboard.`, 'success');
    } catch {
      showToast(`${label}: ${val}`, 'info');
    }
  };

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
            Step-by-step handbook roadmap for IDs, SNAP, Free Uber-to-Bus-Stop via House Wi-Fi,
            free WeGo 3-year transit, food pantries, same-day staffing agencies, and sponsorship.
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

      {/* House Wi-Fi + Free Uber-to-Bus-Stop WeGo Link Card */}
      <section className="surface-card p-5 sm:p-6 bg-gradient-to-br from-[var(--bg-surface)] to-[var(--tint-sky)]/55 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent-primary)]">
              <Car className="w-4 h-4" />
              <span>House Wi-Fi + Free Uber-to-Bus-Stop (WeGo Link)</span>
            </div>
            <h2 className="font-serif-display text-xl sm:text-2xl font-semibold">
              Pre-Filled Uber Ride from {house?.name || 'Your House'} to {nearestStop.stopName}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-2xl">
              Connect to your house Wi-Fi first if you don’t have mobile data, activate the WeGo
              Link voucher, then launch Uber with your pickup ({house?.address || 'Dry Ground House'})
              and drop-off ({nearestStop.routeLabel}
              {distanceToBusStop ? ` · ${distanceToBusStop} away` : ''}) already filled in.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setQrPassOpen(true)}
              className="btn-secondary px-4 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2"
            >
              <QrCode className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Digital Transit Pass</span>
            </button>
            <a
              href={uberRideUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary px-4 py-2.5 text-xs sm:text-sm inline-flex items-center gap-2"
            >
              <Car className="w-4 h-4" />
              <span>Launch Pre-Filled Uber</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="https://t.uber.com/WeGoLink"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary px-4 py-2.5 text-xs sm:text-sm inline-flex items-center gap-1.5"
            >
              <span>WeGo Link Voucher</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {/* Tied-in House Wi-Fi Credentials */}
          <div className="rounded-xl bg-[var(--bg-surface)]/95 border border-[var(--border-subtle)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Wifi className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>Step 1 · Connect to {house?.name || 'House'} Wi-Fi</span>
              </span>
              {!wifiCreds && (
                <button
                  type="button"
                  onClick={revealHouseWifi}
                  disabled={loadingWifi}
                  className="btn-secondary px-2.5 py-1 text-[11px]"
                >
                  {loadingWifi ? 'Loading…' : 'Reveal Wi-Fi'}
                </button>
              )}
            </div>
            {wifiCreds ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => copyValue(wifiCreds.wifiSsid, 'Wi-Fi Network')}
                  className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-left flex items-center justify-between gap-2 hover:opacity-90"
                >
                  <span className="truncate font-mono-num font-semibold">{wifiCreds.wifiSsid}</span>
                  <Copy className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => copyValue(wifiCreds.wifiPassword, 'Wi-Fi Password')}
                  className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-left flex items-center justify-between gap-2 hover:opacity-90"
                >
                  <span className="truncate font-mono-num font-semibold">{wifiCreds.wifiPassword}</span>
                  <Copy className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                </button>
              </div>
            ) : (
              <p className="text-[var(--text-muted)]">
                Tap “Reveal Wi-Fi” to copy your house network & password so Uber loads without a
                data plan.
              </p>
            )}
          </div>

          {/* Nearest Bus Stop & Mobility Solutions Phone */}
          <div className="rounded-xl bg-[var(--bg-surface)]/95 border border-[var(--border-subtle)] p-3.5 space-y-2">
            <div className="font-semibold text-[var(--text-primary)]">
              Step 2 · Nearest Stop: {nearestStop.stopName}
            </div>
            <div className="text-[var(--text-secondary)]">
              {nearestStop.address} · <strong>{nearestStop.routeLabel}</strong>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <a
                href={buildGoogleMapsDirectionsUrl(nearestStop.address, houseOriginAddress)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
              >
                <Navigation className="w-3 h-3" />
                <span>Google Maps</span>
              </a>
              <a
                href={buildAppleMapsDirectionsUrl(nearestStop.address, houseOriginAddress)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary px-2.5 py-1 text-[11px]"
              >
                Apple Maps
              </a>
              <a
                href="tel:+16158625950"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline ml-auto"
              >
                <Phone className="w-3 h-3" />
                <span>WeGo Support (615) 862-5950</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Curated Nashville Support Services Directory with Category Filters */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="eyebrow-label">Verified Davidson County Directory</div>
            <h2 className="font-serif-display text-xl font-semibold mt-0.5">
              Essential Nashville Services
            </h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              ['All', 'Transit & Uber', 'Food & SNAP', 'Medical & Dental', 'Legal & Job Aid'] as const
            ).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setServiceCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  serviceCategory === cat
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredQuickServices.map((svc) => (
            <div
              key={svc.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-warm)]">
                  {svc.category}
                </div>
                <div className="font-semibold text-sm text-[var(--text-primary)]">{svc.name}</div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {svc.highlight}
                </p>
                <div className="text-[11px] text-[var(--text-muted)] space-y-0.5 pt-1">
                  <div>{svc.address}</div>
                  <div>{svc.hours}</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <a
                  href={toTelHref(svc.phone)}
                  className="btn-primary px-3 py-1.5 text-[11px] inline-flex items-center gap-1"
                >
                  <Phone className="w-3 h-3" />
                  <span>{svc.phone}</span>
                </a>
                <a
                  href={buildGoogleMapsDirectionsUrl(svc.address, houseOriginAddress)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary px-2.5 py-1.5 text-[11px] inline-flex items-center gap-1"
                >
                  <Navigation className="w-3 h-3" />
                  <span>Directions</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Custom Live Verification Bar */}
      <div className="surface-card p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={customQuery}
            onChange={(e) => setCustomQuery(e.target.value)}
            placeholder="Ask for live Nashville hours, phone numbers, or nearest offices (e.g., Lentz Vital Records)..."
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
            <div className="surface-card p-5 space-y-3 bg-[var(--tint-sage)]/45">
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
            <div className="surface-card p-5 space-y-3 bg-[var(--tint-amber)]/45">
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
                        className="block rounded-lg px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] transition"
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

        <section className="lg:col-span-8 space-y-5 min-w-0">
          <div className="surface-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="min-w-0">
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

            {/* Verified Handbook Directory Resources with Working Call, Site, Google & Apple Maps */}
            <div>
              <h3 className="text-sm font-semibold mb-3">
                Local Nashville Contacts & Directions from {house?.name || 'Your Home'}
              </h3>
              <div className="space-y-3">
                {chapter.resources.map((res, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[var(--border-subtle)] p-4 bg-[var(--bg-canvas)]/50 space-y-2"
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
                          <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                          {res.address}
                        </span>
                      )}
                      {res.phone && (
                        <a
                          href={toTelHref(res.phone)}
                          className="inline-flex items-center gap-1 text-[var(--accent-primary)] font-medium hover:underline"
                        >
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          {res.phone}
                        </a>
                      )}
                      {res.hours && <span>Hours: {res.hours}</span>}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">{res.notes}</p>
                    {res.address && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <a
                          href={buildGoogleMapsDirectionsUrl(res.address, houseOriginAddress)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Navigation className="w-3 h-3" />
                          <span>Google Maps from Home</span>
                        </a>
                        <a
                          href={buildAppleMapsDirectionsUrl(res.address, houseOriginAddress)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary px-2.5 py-1 text-[11px] font-semibold"
                        >
                          Apple Maps
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Digital WeGo Transit & Uber Mobility QR Pass Modal */}
      {qrPassOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wego-qr-modal-title"
        >
          <div className="surface-card w-full max-w-md overflow-hidden shadow-2xl">
            <div className="bg-[var(--bg-sidebar)] text-white p-5 flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--text-sidebar-muted)]">
                  Davidson County Mobility Pass
                </div>
                <h3 id="wego-qr-modal-title" className="font-serif-display text-xl font-semibold mt-0.5">
                  WeGo Transit & Uber Link
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQrPassOpen(false)}
                aria-label="Close transit pass"
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-center">
              <div className="mx-auto w-44 h-44 rounded-2xl bg-white p-3.5 border border-[var(--border-subtle)] flex items-center justify-center shadow-inner">
                {/* Crisp deterministic inline SVG QR visual */}
                <svg viewBox="0 0 120 120" className="w-full h-full" aria-label="Digital Transit Pass QR">
                  <rect width="120" height="120" fill="#ffffff" />
                  {/* Finder squares */}
                  <rect x="8" y="8" width="28" height="28" fill="none" stroke="#16362e" strokeWidth="6" />
                  <rect x="16" y="16" width="12" height="12" fill="#16362e" />
                  <rect x="84" y="8" width="28" height="28" fill="none" stroke="#16362e" strokeWidth="6" />
                  <rect x="92" y="16" width="12" height="12" fill="#16362e" />
                  <rect x="8" y="84" width="28" height="28" fill="none" stroke="#16362e" strokeWidth="6" />
                  <rect x="16" y="92" width="12" height="12" fill="#16362e" />
                  {/* Data modules */}
                  <rect x="46" y="12" width="8" height="8" fill="#16362e" />
                  <rect x="62" y="12" width="12" height="8" fill="#16362e" />
                  <rect x="46" y="28" width="16" height="8" fill="#16362e" />
                  <rect x="12" y="48" width="14" height="8" fill="#16362e" />
                  <rect x="34" y="48" width="12" height="12" fill="#16362e" />
                  <rect x="54" y="46" width="14" height="14" fill="#ad733c" />
                  <rect x="76" y="48" width="12" height="8" fill="#16362e" />
                  <rect x="96" y="48" width="14" height="12" fill="#16362e" />
                  <rect x="12" y="66" width="8" height="8" fill="#16362e" />
                  <rect x="28" y="66" width="18" height="8" fill="#16362e" />
                  <rect x="54" y="68" width="12" height="14" fill="#16362e" />
                  <rect x="74" y="66" width="16" height="8" fill="#16362e" />
                  <rect x="98" y="68" width="10" height="14" fill="#16362e" />
                  <rect x="46" y="88" width="10" height="10" fill="#16362e" />
                  <rect x="64" y="88" width="16" height="8" fill="#16362e" />
                  <rect x="88" y="88" width="20" height="10" fill="#16362e" />
                  <rect x="46" y="104" width="22" height="8" fill="#16362e" />
                  <rect x="76" y="104" width="12" height="8" fill="#16362e" />
                  <rect x="96" y="104" width="14" height="8" fill="#16362e" />
                </svg>
              </div>

              <div className="space-y-1">
                <div className="font-semibold text-base text-[var(--text-primary)]">
                  {user?.displayName || 'Dry Ground Resident'}
                </div>
                <div className="font-mono-num text-xs text-[var(--accent-primary)] font-bold">
                  PASS ID: {residentPassId}
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  {house?.name || 'Dry Ground Residence'} · Nearest Stop: {nearestStop.stopName} (
                  {nearestStop.routeLabel})
                </div>
              </div>

              <div className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs text-[var(--text-secondary)] text-left space-y-1">
                <div className="font-semibold text-[var(--text-primary)]">
                  How to ride free from {house?.name || 'your house'}:
                </div>
                <div>1. Connect to house Wi-Fi, then tap “Launch Pre-Filled Uber” for WeGo Link.</div>
                <div>2. Present your physical QuickTicket card + ID at Central Station enrollment.</div>
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href={uberRideUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary flex-1 py-2.5 text-xs inline-flex items-center justify-center gap-1.5"
                >
                  <Car className="w-4 h-4" />
                  <span>Open Uber to Stop</span>
                </a>
                <button
                  type="button"
                  onClick={() => copyValue(residentPassId, 'Transit Pass ID')}
                  className="btn-secondary px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy ID</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
