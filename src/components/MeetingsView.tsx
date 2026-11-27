import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { NASHVILLE_MEETINGS_DIRECTORY, NashvilleMeetingSeed } from '../data/handbookContent';
import { getWeeklyMeetingTarget } from '../utils/recoveryLogic';

interface AttendanceRow {
  id: number;
  userId: number;
  fellowship: string;
  meetingName: string;
  location: string;
  meetingDate: string;
  meetingTime: string;
  topicOrSpeaker: string;
  chairName: string;
  status: string;
  residentName: string;
}

interface MapsGroundingPlace {
  title: string;
  uri: string;
  reviewSnippets?: string[];
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
const NASHVILLE_CENTER = { lat: 36.086, lng: -86.725 };

const MeetingMarker: React.FC<{
  item: {
    id: string;
    title: string;
    subtitle: string;
    address: string;
    lat: number;
    lng: number;
    kind: 'house' | 'AA' | 'NA' | 'CA';
  };
  selected: boolean;
  onSelect: () => void;
  onClose: () => void;
}> = ({ item, selected, onSelect, onClose }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const colors =
    item.kind === 'house'
      ? { bg: '#193d35', border: '#0f2822', glyph: '#f6f4ee' }
      : item.kind === 'AA'
      ? { bg: '#2c6e58', border: '#193d35', glyph: '#ffffff' }
      : item.kind === 'NA'
      ? { bg: '#ad733c', border: '#7b4f26', glyph: '#ffffff' }
      : { bg: '#52407b', border: '#352754', glyph: '#ffffff' };

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: item.lat, lng: item.lng }}
        onClick={onSelect}
        title={item.title}
      >
        <Pin
          background={colors.bg}
          borderColor={colors.border}
          glyphColor={colors.glyph}
          scale={selected ? 1.25 : 1.0}
        />
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={260}>
          <div className="p-1 text-slate-900 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
              {item.kind === 'house' ? 'Dry Ground Residence' : `${item.kind} Fellowship`}
            </div>
            <div className="font-semibold text-sm leading-snug">{item.title}</div>
            <div className="text-xs text-slate-600">{item.subtitle}</div>
            <div className="text-xs text-slate-700">{item.address}</div>
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                item.address
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline pt-1"
            >
              <span>Directions in Google Maps</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const MeetingsView: React.FC = () => {
  const { user, house, houses, showToast } = useApp();
  const [fellowshipFilter, setFellowshipFilter] = useState<'ALL' | 'AA' | 'NA' | 'CA'>('ALL');
  const [dayFilter, setDayFilter] = useState<string>('ALL');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  const [attendanceList, setAttendanceList] = useState<AttendanceRow[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  // Attendance log form
  const [fellowship, setFellowship] = useState<'AA' | 'NA' | 'CA' | 'Other'>('AA');
  const [meetingName, setMeetingName] = useState('');
  const [location, setLocation] = useState('');
  const [meetingDate, setMeetingDate] = useState(new Date().toISOString().slice(0, 10));
  const [meetingTime, setMeetingTime] = useState('7:00 PM');
  const [topicOrSpeaker, setTopicOrSpeaker] = useState('');
  const [chairName, setChairName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Google Maps Grounding live search
  const [mapsQuery, setMapsQuery] = useState('AA and NA recovery meetings open tonight near Nashville 37211');
  const [mapsLoading, setMapsLoading] = useState(false);
  const [mapsResult, setMapsResult] = useState<{
    text: string;
    places: MapsGroundingPlace[];
  } | null>(null);

  const isStaff = user?.role === 'admin' || user?.role === 'manager';

  const loadAttendance = useCallback(async () => {
    try {
      const data = await apiFetch<{ attendance: AttendanceRow[] }>('/api/attendance');
      setAttendanceList(data.attendance || []);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load meeting logs.', 'error');
    } finally {
      setLoadingList(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const filteredMeetings = useMemo(() => {
    return NASHVILLE_MEETINGS_DIRECTORY.filter((m) => {
      if (fellowshipFilter !== 'ALL' && m.fellowship !== fellowshipFilter) return false;
      if (dayFilter !== 'ALL' && !m.days.includes(dayFilter)) return false;
      return true;
    });
  }, [fellowshipFilter, dayFilter]);

  const mapMarkers = useMemo(() => {
    const houseMarkers = houses.map((h) => ({
      id: `house-${h.id}`,
      title: h.name,
      subtitle: h.houseMeetingSchedule,
      address: `${h.address}, ${h.cityStateZip}`,
      lat: h.lat,
      lng: h.lng,
      kind: 'house' as const,
    }));
    const meetingMarkers = filteredMeetings.map((m) => ({
      id: m.id,
      title: m.name,
      subtitle: `${m.days.join(', ')} · ${m.time}`,
      address: m.address,
      lat: m.lat,
      lng: m.lng,
      kind: m.fellowship,
    }));
    return [...houseMarkers, ...meetingMarkers];
  }, [houses, filteredMeetings]);

  const prefillFromMeeting = (m: NashvilleMeetingSeed) => {
    setFellowship(m.fellowship);
    setMeetingName(m.name);
    setLocation(m.address);
    setMeetingTime(m.time);
    showToast(`Filled form with ${m.name}`, 'info');
  };

  const handleLogAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingName.trim() || !location.trim()) {
      showToast('Please enter the meeting name and address.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/attendance', {
        method: 'POST',
        body: JSON.stringify({
          fellowship,
          meetingName: meetingName.trim(),
          location: location.trim(),
          meetingDate,
          meetingTime: meetingTime.trim(),
          topicOrSpeaker: topicOrSpeaker.trim(),
          chairName: chairName.trim(),
        }),
      });
      setMeetingName('');
      setLocation('');
      setTopicOrSpeaker('');
      setChairName('');
      showToast('Meeting logged — pending House Manager verification.', 'success');
      await loadAttendance();
    } catch (err: any) {
      showToast(err?.message || 'Unable to log meeting.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (id: number, status: 'verified' | 'needs_review') => {
    try {
      await apiFetch(`/api/attendance/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(
        status === 'verified' ? 'Meeting verified.' : 'Flagged for follow-up review.',
        'success'
      );
      await loadAttendance();
    } catch (err: any) {
      showToast(err?.message || 'Unable to verify entry.', 'error');
    }
  };

  const handleMapsGroundingSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mapsQuery.trim()) return;
    setMapsLoading(true);
    try {
      const lat = house?.lat ?? NASHVILLE_CENTER.lat;
      const lng = house?.lng ?? NASHVILLE_CENTER.lng;
      const res = await apiFetch<{ text: string; places: MapsGroundingPlace[] }>(
        '/api/ai/maps-search',
        {
          method: 'POST',
          body: JSON.stringify({ query: mapsQuery.trim(), latitude: lat, longitude: lng }),
        }
      );
      setMapsResult(res);
    } catch (err: any) {
      showToast(err?.message || 'Google Maps Grounding search failed.', 'error');
    } finally {
      setMapsLoading(false);
    }
  };

  const verifiedCount = attendanceList.filter((a) => a.status === 'verified').length;
  const pendingCount = attendanceList.filter((a) => a.status === 'pending').length;
  const target = getWeeklyMeetingTarget(user?.cleanDate);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="eyebrow-label">Nashville AA · NA · CA Recovery Meetings</p>
          <h1 className="mt-1 font-serif-display text-3xl font-semibold">
            {isStaff ? 'Meetings Map & Verification Queue' : 'Find & Log Recovery Meetings'}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {isStaff
              ? 'Review resident-logged meetings against physical chairperson-signed sheets.'
              : `Weekly requirement: ${target} verified meetings. Signed chairperson sheets are required — self-logged entries stay pending until reviewed.`}
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm font-mono-num">
          <div>
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              {verifiedCount}
            </span>{' '}
            <span className="text-xs text-[var(--text-muted)]">verified</span>
          </div>
          <span className="text-[var(--border-subtle)]">·</span>
          <div>
            <span className="font-semibold text-amber-700 dark:text-amber-400">
              {pendingCount}
            </span>{' '}
            <span className="text-xs text-[var(--text-muted)]">pending</span>
          </div>
        </div>
      </div>

      {/* Interactive Google Maps Platform View + Directory */}
      <section className="surface-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'AA', 'NA', 'CA'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFellowshipFilter(f)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  fellowshipFilter === f
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {f === 'ALL' ? 'All Fellowships' : f}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="meeting-day-filter" className="text-xs text-[var(--text-muted)]">
              Day:
            </label>
            <select
              id="meeting-day-filter"
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Any Day</option>
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Google Maps Platform Map Container with explicit CSS height (CF2) and DEMO_MAP_ID (CF9) */}
        <div className="w-full h-[360px] sm:h-[400px] rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-subtle)] relative">
          {MAPS_API_KEY ? (
            <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']} language="en" region="US">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={
                  house ? { lat: house.lat, lng: house.lng } : NASHVILLE_CENTER
                }
                defaultZoom={12}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                {mapMarkers.map((m) => (
                  <MeetingMarker
                    key={m.id}
                    item={m}
                    selected={selectedPinId === m.id}
                    onSelect={() => setSelectedPinId(m.id)}
                    onClose={() => setSelectedPinId(null)}
                  />
                ))}
              </GoogleMap>
            </APIProvider>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
              <MapPin className="w-8 h-8 text-[var(--accent-primary)]" />
              <div className="font-semibold text-sm">
                Greater Nashville Recovery Locator (37211 · Antioch 37013)
              </div>
              <p className="text-xs text-[var(--text-muted)] max-w-md">
                Use the verified handbook meeting directory below or live Google Maps Grounding
                search to get turn-by-turn directions from your residence.
              </p>
            </div>
          )}
        </div>

        {/* Map Legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#193d35]" /> Dry Ground Residences
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2c6e58]" /> AA Meetings
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ad733c]" /> NA Meetings
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#52407b]" /> CA Meetings
          </span>
        </div>

        {/* Live Google Maps Grounding Search */}
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
            <Sparkles className="w-4 h-4 text-[var(--accent-warm)]" />
            <span>Ask Gemini + Google Maps for Live Nearby Meetings & Places</span>
          </div>
          <form onSubmit={handleMapsGroundingSearch} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={mapsQuery}
              onChange={(e) => setMapsQuery(e.target.value)}
              placeholder="e.g., Open AA meetings near 3913 Creekside Dr Nashville..."
              className="input-field flex-1"
              aria-label="Search nearby meetings with Google Maps grounding"
            />
            <button
              type="submit"
              disabled={mapsLoading}
              className="btn-primary px-4 py-2.5 text-sm inline-flex items-center justify-center gap-2 shrink-0"
            >
              <Search className="w-4 h-4" />
              <span>{mapsLoading ? 'Searching…' : 'Search Maps'}</span>
            </button>
          </form>

          {mapsResult && (
            <div className="rounded-xl bg-[var(--bg-subtle)]/70 border border-[var(--border-subtle)] p-4 space-y-3">
              <div className="text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                {mapsResult.text}
              </div>
              {mapsResult.places.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Verified Google Maps Places
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {mapsResult.places.map((p, idx) => (
                      <a
                        key={`${p.uri}-${idx}`}
                        href={p.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] transition flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {p.title}
                          </div>
                          {p.reviewSnippets && p.reviewSnippets[0] && (
                            <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 mt-0.5">
                              “{p.reviewSnippets[0]}”
                            </p>
                          )}
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Directory List + Attendance Log Form / Verification Queue */}
      <div className="grid lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 surface-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif-display text-xl font-semibold">
              Handbook Featured Nashville Directory
            </h2>
            <a
              href="https://aanashville.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
            >
              <span>aanashville.org</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {filteredMeetings.map((m) => (
              <div key={m.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[var(--accent-warm)]">
                    {m.fellowship} · {m.days.join(', ')} · {m.time}
                  </div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">{m.name}</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {m.address} {m.phone ? `· ${m.phone}` : ''}
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{m.notes}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                      m.address
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Directions</span>
                  </a>
                  {!isStaff && (
                    <button
                      type="button"
                      onClick={() => prefillFromMeeting(m)}
                      className="btn-primary px-3 py-1.5 text-xs"
                    >
                      Log This
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right Column: Resident Log Form OR Staff Verification Info */}
        <section className="lg:col-span-5 surface-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-[var(--accent-primary)]" />
            <h2 className="font-serif-display text-xl font-semibold">Log Meeting Attendance</h2>
          </div>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Record each AA/NA/CA meeting you attend. Bring your chairperson-signed sheet to your
            weekly house meeting so your House Manager can verify your entry.
          </p>

          <form onSubmit={handleLogAttendance} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="att-fellowship" className="block text-xs font-semibold mb-1">
                  Fellowship
                </label>
                <select
                  id="att-fellowship"
                  value={fellowship}
                  onChange={(e) => setFellowship(e.target.value as 'AA' | 'NA' | 'CA' | 'Other')}
                  className="input-field"
                >
                  <option value="AA">AA</option>
                  <option value="NA">NA</option>
                  <option value="CA">CA</option>
                  <option value="Other">Other Approved</option>
                </select>
              </div>
              <div>
                <label htmlFor="att-date" className="block text-xs font-semibold mb-1">
                  Date
                </label>
                <input
                  id="att-date"
                  type="date"
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  required
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label htmlFor="att-name" className="block text-xs font-semibold mb-1">
                Meeting Name
              </label>
              <input
                id="att-name"
                type="text"
                value={meetingName}
                onChange={(e) => setMeetingName(e.target.value)}
                placeholder="e.g., Mid-Day Group — Last Stop Club"
                required
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="att-location" className="block text-xs font-semibold mb-1">
                Location / Address
              </label>
              <input
                id="att-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="2122 Utopia Ave, Nashville, TN 37211"
                required
                className="input-field"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="att-time" className="block text-xs font-semibold mb-1">
                  Time
                </label>
                <input
                  id="att-time"
                  type="text"
                  value={meetingTime}
                  onChange={(e) => setMeetingTime(e.target.value)}
                  placeholder="7:00 PM"
                  required
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="att-chair" className="block text-xs font-semibold mb-1">
                  Chairperson Name
                </label>
                <input
                  id="att-chair"
                  type="text"
                  value={chairName}
                  onChange={(e) => setChairName(e.target.value)}
                  placeholder="Chair who signed sheet"
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label htmlFor="att-topic" className="block text-xs font-semibold mb-1">
                Topic or Speaker (optional)
              </label>
              <input
                id="att-topic"
                type="text"
                value={topicOrSpeaker}
                onChange={(e) => setTopicOrSpeaker(e.target.value)}
                placeholder="e.g., Step 3 / Gratitude"
                className="input-field"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-2.5 text-sm"
            >
              {submitting ? 'Saving entry…' : 'Submit Pending Attendance'}
            </button>
          </form>
        </section>
      </div>

      {/* Attendance History & Staff Verification Queue */}
      <section className="surface-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif-display text-xl font-semibold">
              {isStaff ? 'Attendance Verification Queue' : 'My Meeting Attendance Record'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Separate pending self-entries from verified attendance records.
            </p>
          </div>
        </div>

        {loadingList ? (
          <p className="text-sm text-[var(--text-muted)] py-4">Loading meeting records…</p>
        ) : attendanceList.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)] py-4">No meetings logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                  {isStaff && <th className="py-2.5 pr-3 font-semibold">Resident</th>}
                  <th className="py-2.5 pr-3 font-semibold">Date & Time</th>
                  <th className="py-2.5 pr-3 font-semibold">Meeting</th>
                  <th className="py-2.5 pr-3 font-semibold">Chair</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  {isStaff && <th className="py-2.5 font-semibold text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {attendanceList.map((row) => (
                  <tr key={row.id} className="align-middle">
                    {isStaff && (
                      <td className="py-3 pr-3 font-medium text-[var(--text-primary)]">
                        {row.residentName}
                      </td>
                    )}
                    <td className="py-3 pr-3 font-mono-num text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      {row.meetingDate} · {row.meetingTime}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-[var(--text-primary)]">
                        {row.fellowship} · {row.meetingName}
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">{row.location}</div>
                    </td>
                    <td className="py-3 pr-3 text-xs text-[var(--text-secondary)]">
                      {row.chairName || '—'}
                    </td>
                    <td className="py-3 pr-3 text-xs font-semibold whitespace-nowrap">
                      {row.status === 'verified' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                          <Clock className="w-3.5 h-3.5" /> Pending review
                        </span>
                      )}
                    </td>
                    {isStaff && (
                      <td className="py-3 text-right whitespace-nowrap">
                        {row.status !== 'verified' ? (
                          <button
                            type="button"
                            onClick={() => handleVerify(row.id, 'verified')}
                            className="btn-primary px-3 py-1.5 text-xs"
                          >
                            Verify Sheet
                          </button>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">Approved</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
