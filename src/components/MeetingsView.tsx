import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Eye,
  Footprints,
  Hash,
  MapPin,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Train,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { NASHVILLE_MEETINGS_DIRECTORY, NashvilleMeetingSeed } from '../data/handbookContent';
import { getWeeklyMeetingTarget } from '../utils/recoveryLogic';
import {
  buildAppleMapsDirectionsUrl,
  buildGoogleMapsDirectionsUrl,
  formatDistanceLabel,
  haversineDistanceMiles,
  toTelHref,
} from '../utils/validation';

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
  proofUploadId: number | null;
  verificationHash: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  distanceMiles: number | null;
  hasChairSignature: boolean;
  isSundayHouseMeeting: boolean;
  status: string;
  residentName: string;
}

interface MapsGroundingPlace {
  title: string;
  uri: string;
  reviewSnippets?: string[];
}

interface RouteTarget {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
}

interface RouteSummary {
  distanceText: string;
  durationText: string;
  travelMode: 'DRIVING' | 'TRANSIT' | 'WALKING';
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
const NASHVILLE_CENTER = { lat: 36.086, lng: -86.725 };

/**
 * Computes and renders a live route polyline on the Google Map using the modern
 * Routes library (Route.computeRoutes + primaryRoute.createPolylines).
 */
interface MapPolylineLike {
  setOptions: (opts: Record<string, unknown>) => void;
  setMap: (map: unknown) => void;
}

const InAppRouteRenderer: React.FC<{
  origin: { lat: number; lng: number } | null;
  destination: RouteTarget | null;
  travelMode: 'DRIVING' | 'TRANSIT' | 'WALKING';
  onSummary: (summary: RouteSummary | null) => void;
}> = ({ origin, destination, travelMode, onSummary }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<MapPolylineLike[]>([]);

  useEffect(() => {
    const clearPolylines = () => {
      for (const pl of polylinesRef.current) {
        pl.setMap(null);
      }
      polylinesRef.current = [];
    };

    if (!map || !routesLib || !origin || !destination) {
      clearPolylines();
      onSummary(null);
      return;
    }

    let cancelled = false;
    const compute = async () => {
      try {
        const RouteClass = (routesLib as unknown as { Route?: { computeRoutes: (req: Record<string, unknown>) => Promise<{ routes?: Array<Record<string, unknown>> }> } }).Route;
        if (!RouteClass?.computeRoutes) return;

        const { routes } = await RouteClass.computeRoutes({
          origin: { lat: origin.lat, lng: origin.lng },
          destination: { lat: destination.lat, lng: destination.lng },
          travelMode,
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
        });

        if (cancelled) return;
        clearPolylines();

        if (!routes || routes.length === 0) {
          onSummary(null);
          return;
        }

        const primaryRoute = routes[0] as {
          createPolylines?: () => MapPolylineLike[];
          distanceMeters?: number;
          durationMillis?: number;
          viewport?: unknown;
        };

        if (typeof primaryRoute.createPolylines === 'function') {
          const newPolylines = primaryRoute.createPolylines();
          newPolylines.forEach((pl) => {
            pl.setOptions({
              strokeColor: travelMode === 'WALKING' ? '#b06a2e' : '#183e35',
              strokeOpacity: 0.92,
              strokeWeight: 5,
            });
            pl.setMap(map);
          });
          polylinesRef.current = newPolylines;
        }

        if (primaryRoute.viewport && typeof (map as unknown as { fitBounds?: (b: unknown, p?: number) => void }).fitBounds === 'function') {
          (map as unknown as { fitBounds: (b: unknown, p?: number) => void }).fitBounds(primaryRoute.viewport, 48);
        }

        const meters = Number(primaryRoute.distanceMeters || 0);
        const miles = meters > 0 ? meters / 1609.344 : haversineDistanceMiles(origin.lat, origin.lng, destination.lat, destination.lng);
        const mins = Math.max(1, Math.round(Number(primaryRoute.durationMillis || 0) / 60000));

        onSummary({
          distanceText: formatDistanceLabel(miles),
          durationText: `${mins} min`,
          travelMode,
        });
      } catch (err) {
        console.warn('Routes API computeRoutes fallback:', err);
        if (!cancelled) {
          const miles = haversineDistanceMiles(origin.lat, origin.lng, destination.lat, destination.lng);
          onSummary({
            distanceText: `${formatDistanceLabel(miles)} (straight-line)`,
            durationText: travelMode === 'WALKING' ? `~${Math.max(4, Math.round(miles * 20))} min` : `~${Math.max(3, Math.round(miles * 3.5))} min`,
            travelMode,
          });
        }
      }
    };

    void compute();
    return () => {
      cancelled = true;
      clearPolylines();
    };
  }, [map, routesLib, origin, destination, travelMode, onSummary]);

  return null;
};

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
  originAddress?: string;
  selected: boolean;
  onSelect: () => void;
  onClose: () => void;
  onRoute: () => void;
}> = ({ item, originAddress, selected, onSelect, onClose, onRoute }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const colors =
    item.kind === 'house'
      ? { bg: '#183e35', border: '#0f2822', glyph: '#f6f4ee' }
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
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={275}>
          <div className="p-1 text-slate-900 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
              {item.kind === 'house' ? 'Dry Ground Residence' : `${item.kind} Fellowship`}
            </div>
            <div className="font-semibold text-sm leading-snug">{item.title}</div>
            <div className="text-xs text-slate-600">{item.subtitle}</div>
            <div className="text-xs text-slate-700">{item.address}</div>
            <div className="pt-1.5 flex flex-wrap gap-2">
              {item.kind !== 'house' && (
                <button
                  type="button"
                  onClick={onRoute}
                  className="rounded-md bg-emerald-900 text-white px-2.5 py-1 text-[11px] font-semibold"
                >
                  Show Route Here
                </button>
              )}
              <a
                href={buildGoogleMapsDirectionsUrl(item.address, originAddress)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline py-1"
              >
                <span>Google Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={buildAppleMapsDirectionsUrl(item.address, originAddress)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:underline py-1"
              >
                <span>Apple Maps</span>
              </a>
            </div>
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

  // Live routing state
  const [routeTarget, setRouteTarget] = useState<RouteTarget | null>(null);
  const [travelMode, setTravelMode] = useState<'DRIVING' | 'TRANSIT' | 'WALKING'>('DRIVING');
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [userGps, setUserGps] = useState<{ lat: number; lng: number; accuracyMeters: number } | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);

  const [attendanceList, setAttendanceList] = useState<AttendanceRow[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  // Resident geocoded check-in & chairperson signature pad state
  const [fellowship, setFellowship] = useState<'AA' | 'NA' | 'CA' | 'Other'>('AA');
  const [meetingName, setMeetingName] = useState('');
  const [location, setLocation] = useState('');
  const [selectedMeetingCoords, setSelectedMeetingCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [meetingDate, setMeetingDate] = useState(new Date().toISOString().slice(0, 10));
  const [meetingTime, setMeetingTime] = useState('7:00 PM');
  const [topicOrSpeaker, setTopicOrSpeaker] = useState('');
  const [chairName, setChairName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastHashReceipt, setLastHashReceipt] = useState<string | null>(null);

  // Chairperson signature canvas
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasSignatureStroke, setHasSignatureStroke] = useState(false);

  // Staff proof preview modal
  const [previewProof, setPreviewProof] = useState<{
    entry: AttendanceRow;
    dataUrl: string | null;
    loading: boolean;
  } | null>(null);

  // Google Maps Grounding live search
  const [mapsQuery, setMapsQuery] = useState('AA and NA recovery meetings open tonight near Nashville 37211');
  const [mapsLoading, setMapsLoading] = useState(false);
  const [mapsResult, setMapsResult] = useState<{
    text: string;
    places: MapsGroundingPlace[];
  } | null>(null);

  const isStaff = user?.role === 'admin' || user?.role === 'manager';
  const houseOriginAddress = house ? `${house.address}, ${house.cityStateZip}` : undefined;
  const routeOrigin = userGps
    ? { lat: userGps.lat, lng: userGps.lng }
    : house
    ? { lat: house.lat, lng: house.lng }
    : NASHVILLE_CENTER;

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

  // Signature pad pointer handlers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleSigDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = '#183e35';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setIsDrawing(true);
    setHasSignatureStroke(true);
  };

  const handleSigMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !sigCanvasRef.current) return;
    const ctx = sigCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleSigUp = () => setIsDrawing(false);

  const clearChairSignature = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignatureStroke(false);
  };

  const captureGpsLocation = () => {
    if (!navigator.geolocation) {
      showToast('GPS location is not supported on this device browser.', 'error');
      return;
    }
    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserGps({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(pos.coords.accuracy),
        });
        setCapturingGps(false);
        showToast('GPS coordinates captured for meeting verification.', 'success');
      },
      (err) => {
        setCapturingGps(false);
        showToast(err.message || 'Location permission denied. You can still log manually.', 'info');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const filteredMeetings = useMemo(() => {
    return NASHVILLE_MEETINGS_DIRECTORY.filter((m) => {
      if (fellowshipFilter !== 'ALL' && m.fellowship !== fellowshipFilter) return false;
      if (dayFilter !== 'ALL' && !m.days.includes(dayFilter)) return false;
      return true;
    }).map((m) => ({
      ...m,
      distanceFromHouse: house
        ? haversineDistanceMiles(house.lat, house.lng, m.lat, m.lng)
        : null,
    }));
  }, [fellowshipFilter, dayFilter, house]);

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

  const selectMeetingForCheckIn = (m: NashvilleMeetingSeed) => {
    setFellowship(m.fellowship);
    setMeetingName(m.name);
    setLocation(m.address);
    setMeetingTime(m.time);
    setSelectedMeetingCoords({ lat: m.lat, lng: m.lng });
    setRouteTarget({ id: m.id, name: m.name, address: m.address, lat: m.lat, lng: m.lng });
    setSelectedPinId(m.id);
    showToast(`Selected ${m.name} — route loaded & check-in prefilled.`, 'info');
  };

  const computedCheckInDistance = useMemo(() => {
    if (!userGps || !selectedMeetingCoords) return null;
    return haversineDistanceMiles(
      userGps.lat,
      userGps.lng,
      selectedMeetingCoords.lat,
      selectedMeetingCoords.lng
    );
  }, [userGps, selectedMeetingCoords]);

  const handleLogAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingName.trim() || !location.trim()) {
      showToast('Please enter the meeting name and address.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const sigDataUrl =
        hasSignatureStroke && sigCanvasRef.current
          ? sigCanvasRef.current.toDataURL('image/png')
          : null;

      const res = await apiFetch<{ entry: { verificationHash?: string } }>('/api/attendance', {
        method: 'POST',
        body: JSON.stringify({
          fellowship,
          meetingName: meetingName.trim(),
          location: location.trim(),
          meetingDate,
          meetingTime: meetingTime.trim(),
          topicOrSpeaker: topicOrSpeaker.trim(),
          chairName: chairName.trim(),
          gpsLat: userGps?.lat ?? null,
          gpsLng: userGps?.lng ?? null,
          distanceMiles: computedCheckInDistance,
          chairSignatureDataUrl: sigDataUrl,
        }),
      });
      setLastHashReceipt(res.entry?.verificationHash || null);
      setMeetingName('');
      setLocation('');
      setTopicOrSpeaker('');
      setChairName('');
      setSelectedMeetingCoords(null);
      clearChairSignature();
      showToast('Geocoded meeting check-in & cryptographic hash submitted for review.', 'success');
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
        status === 'verified' ? 'Meeting verified and resident notified.' : 'Flagged for follow-up review.',
        'success'
      );
      await loadAttendance();
    } catch (err: any) {
      showToast(err?.message || 'Unable to verify entry.', 'error');
    }
  };

  const inspectChairProof = async (entry: AttendanceRow) => {
    setPreviewProof({ entry, dataUrl: null, loading: Boolean(entry.proofUploadId) });
    if (!entry.proofUploadId) return;
    try {
      const res = await apiFetch<{ upload: { dataUrl: string } }>(
        `/api/uploads/${entry.proofUploadId}/preview`
      );
      setPreviewProof({ entry, dataUrl: res.upload.dataUrl, loading: false });
    } catch (err: any) {
      showToast(err?.message || 'Unable to load chairperson signature.', 'error');
      setPreviewProof({ entry, dataUrl: null, loading: false });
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
          <p className="eyebrow-label">Nashville AA · NA · CA · Live Routing & GPS Proof</p>
          <h1 className="mt-1 font-serif-display text-3xl font-semibold">
            {isStaff ? 'Meeting Verification Queue & Map' : 'Meetings Map & GPS Check-In'}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {isStaff
              ? 'Inspect resident GPS coordinates, SHA-256 verification hashes, and chairperson signatures before approving attendance.'
              : `Weekly requirement: ${target} verified meetings. Preview live routes from ${house?.name || 'your house'}, capture GPS + chairperson signature, or open Google/Apple Maps.`}
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm font-mono-num shrink-0">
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

      {/* Interactive Google Maps Platform View + Live In-App Routing */}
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
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={captureGpsLocation}
              disabled={capturingGps}
              className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <Crosshair className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>{capturingGps ? 'Locating…' : userGps ? 'GPS Active' : 'Use My GPS'}</span>
            </button>
            <select
              id="meeting-day-filter"
              aria-label="Filter meetings by day"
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

        {/* Active In-App Route Banner */}
        {routeTarget && (
          <div className="rounded-xl bg-[var(--tint-sage)] border border-[var(--border-subtle)] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                Live In-App Route · From {userGps ? 'Your Current GPS' : house?.name || 'Nashville'}
              </div>
              <div className="font-semibold text-sm text-[var(--text-primary)] truncate">
                {routeTarget.name}
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                {routeSummary
                  ? `${routeSummary.distanceText} · Est. ${routeSummary.durationText} (${routeSummary.travelMode.toLowerCase()})`
                  : routeTarget.address}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-0.5">
                {[
                  { id: 'DRIVING' as const, label: 'Drive', icon: <Car className="w-3.5 h-3.5" /> },
                  { id: 'TRANSIT' as const, label: 'Bus', icon: <Train className="w-3.5 h-3.5" /> },
                  { id: 'WALKING' as const, label: 'Walk', icon: <Footprints className="w-3.5 h-3.5" /> },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setTravelMode(m.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                      travelMode === m.id
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {m.icon}
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>
              <a
                href={buildGoogleMapsDirectionsUrl(routeTarget.address, houseOriginAddress)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Google Maps</span>
              </a>
              <a
                href={buildAppleMapsDirectionsUrl(routeTarget.address, houseOriginAddress)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
              >
                <span>Apple Maps</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setRouteTarget(null);
                  setRouteSummary(null);
                }}
                aria-label="Clear route"
                className="p-1.5 rounded-lg hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Google Maps Platform Map Container */}
        <div className="w-full h-[360px] sm:h-[420px] rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-subtle)] relative">
          {MAPS_API_KEY ? (
            <APIProvider apiKey={MAPS_API_KEY} libraries={['marker', 'routes']} language="en" region="US">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={house ? { lat: house.lat, lng: house.lng } : NASHVILLE_CENTER}
                defaultZoom={12}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                {mapMarkers.map((m) => (
                  <MeetingMarker
                    key={m.id}
                    item={m}
                    originAddress={houseOriginAddress}
                    selected={selectedPinId === m.id}
                    onSelect={() => setSelectedPinId(m.id)}
                    onClose={() => setSelectedPinId(null)}
                    onRoute={() =>
                      setRouteTarget({
                        id: m.id,
                        name: m.title,
                        address: m.address,
                        lat: m.lat,
                        lng: m.lng,
                      })
                    }
                  />
                ))}
                {userGps && (
                  <AdvancedMarker position={{ lat: userGps.lat, lng: userGps.lng }} title="Your GPS Location">
                    <Pin background="#2563eb" borderColor="#1d4ed8" glyphColor="#ffffff" scale={0.95} />
                  </AdvancedMarker>
                )}
                <InAppRouteRenderer
                  origin={routeOrigin}
                  destination={routeTarget}
                  travelMode={travelMode}
                  onSummary={setRouteSummary}
                />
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
                search to open turn-by-turn directions from your residence.
              </p>
            </div>
          )}
        </div>

        {/* Map Legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#183e35]" /> Dry Ground Residences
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
              <span>{mapsLoading ? 'Searching…' : 'Search Live Maps'}</span>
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

      {/* Directory List + Resident Geocoded Check-In Form (Hidden from Staff) */}
      <div className={`grid gap-6 ${isStaff ? 'grid-cols-1' : 'lg:grid-cols-12'}`}>
        <section className={`${isStaff ? '' : 'lg:col-span-7'} surface-card p-5 sm:p-6 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif-display text-xl font-semibold">
                Nashville Recovery Directory
              </h2>
              {house && (
                <p className="text-xs text-[var(--text-muted)]">
                  Distances shown from your residence ({house.name})
                </p>
              )}
            </div>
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
              <div
                key={m.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--accent-warm)]">
                    <span>
                      {m.fellowship} · {m.days.join(', ')} · {m.time}
                    </span>
                    {m.distanceFromHouse !== null && (
                      <span className="font-mono-num text-[11px] px-2 py-0.5 rounded-md bg-[var(--tint-sage)] text-[var(--accent-primary)]">
                        {formatDistanceLabel(m.distanceFromHouse)} away
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">{m.name}</div>
                  <div className="text-xs text-[var(--text-secondary)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{m.address}</span>
                    {m.phone && (
                      <a
                        href={toTelHref(m.phone)}
                        className="inline-flex items-center gap-1 text-[var(--accent-primary)] font-medium hover:underline"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{m.phone}</span>
                      </a>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{m.notes}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setRouteTarget({
                        id: m.id,
                        name: m.name,
                        address: m.address,
                        lat: m.lat,
                        lng: m.lng,
                      })
                    }
                    className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Route</span>
                  </button>
                  <a
                    href={buildGoogleMapsDirectionsUrl(m.address, houseOriginAddress)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Google</span>
                  </a>
                  <a
                    href={buildAppleMapsDirectionsUrl(m.address, houseOriginAddress)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    Apple
                  </a>
                  {!isStaff && (
                    <button
                      type="button"
                      onClick={() => selectMeetingForCheckIn(m)}
                      className="btn-primary px-3 py-1.5 text-xs"
                    >
                      Check In
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Resident-only GPS Geocoded Check-In & Chairperson Signature Pad */}
        {!isStaff && (
          <section className="lg:col-span-5 surface-card p-5 sm:p-6 space-y-4 min-w-0">
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-[var(--accent-primary)]" />
              <h2 className="font-serif-display text-xl font-semibold">
                Geocoded Meeting Check-In
              </h2>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Capture your GPS location at the meeting and have the Chairperson sign below. The
              server generates a tamper-evident <strong>SHA-256 verification hash</strong> for your
              House Manager to review.
            </p>

            {/* GPS Capture Pill */}
            <div className="rounded-xl bg-[var(--bg-subtle)]/80 border border-[var(--border-subtle)] p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs min-w-0">
                <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Crosshair className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>{userGps ? 'GPS Stamp Locked' : 'Optional GPS Location Stamp'}</span>
                </div>
                {userGps ? (
                  <div className="font-mono-num text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {userGps.lat.toFixed(4)}, {userGps.lng.toFixed(4)} (±{userGps.accuracyMeters}m)
                    {computedCheckInDistance !== null && (
                      <span className="ml-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                        · {formatDistanceLabel(computedCheckInDistance)} from venue
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Tap to geocode your check-in at the meeting
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={captureGpsLocation}
                disabled={capturingGps}
                className="btn-secondary px-3 py-1.5 text-xs shrink-0"
              >
                {capturingGps ? 'Locating…' : userGps ? 'Refresh GPS' : 'Capture GPS'}
              </button>
            </div>

            <form onSubmit={handleLogAttendance} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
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
                <div className="min-w-0">
                  <label htmlFor="att-date" className="block text-xs font-semibold mb-1">
                    Meeting Date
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
                  Meeting Name *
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
                  Location / Address *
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="att-time" className="block text-xs font-semibold mb-1">
                    Time *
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
                <div className="min-w-0">
                  <label htmlFor="att-chair" className="block text-xs font-semibold mb-1">
                    Chairperson Name
                  </label>
                  <input
                    id="att-chair"
                    type="text"
                    value={chairName}
                    onChange={(e) => setChairName(e.target.value)}
                    placeholder="First name + initial"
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

              {/* Chairperson Signature Canvas */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Chairperson Signature (Hashed with GPS & Time)
                  </span>
                  <button
                    type="button"
                    onClick={clearChairSignature}
                    className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Clear
                  </button>
                </div>
                <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-white overflow-hidden">
                  <canvas
                    ref={sigCanvasRef}
                    width={460}
                    height={120}
                    onPointerDown={handleSigDown}
                    onPointerMove={handleSigMove}
                    onPointerUp={handleSigUp}
                    onPointerLeave={handleSigUp}
                    className="w-full h-28 touch-none cursor-crosshair block"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{submitting ? 'Generating Proof Hash…' : 'Submit Verified Check-In'}</span>
              </button>

              {lastHashReceipt && (
                <div className="rounded-xl bg-[var(--tint-sage)] border border-[var(--border-subtle)] p-3 text-xs space-y-1">
                  <div className="font-semibold text-[var(--accent-primary)] flex items-center gap-1.5">
                    <Hash className="w-3.5 h-3.5" />
                    <span>SHA-256 Check-In Proof Recorded</span>
                  </div>
                  <div className="font-mono-num text-[11px] break-all text-[var(--text-secondary)]">
                    {lastHashReceipt}
                  </div>
                </div>
              )}
            </form>
          </section>
        )}
      </div>

      {/* Attendance History & Staff Cryptographic Verification Queue */}
      <section className="surface-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif-display text-xl font-semibold">
              {isStaff ? 'Staff Attendance Verification Queue' : 'My Meeting Attendance Record'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Every check-in carries a server-generated SHA-256 hash over time, location, GPS, and
              chairperson signature.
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
                  <th className="py-2.5 pr-3 font-semibold">Proof & Hash</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  {isStaff && <th className="py-2.5 font-semibold text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {attendanceList.map((row) => (
                  <tr key={row.id} className="align-top">
                    {isStaff && (
                      <td className="py-3 pr-3 font-medium text-[var(--text-primary)] whitespace-nowrap">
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
                      <div className="text-xs text-[var(--text-muted)]">
                        {row.location}
                        {row.chairName ? ` · Chair: ${row.chairName}` : ''}
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-xs space-y-1">
                      {row.gpsLat !== null && row.gpsLng !== null ? (
                        <div className="font-mono-num text-[11px] text-emerald-700 dark:text-emerald-400">
                          GPS {row.gpsLat.toFixed(3)}, {row.gpsLng.toFixed(3)}
                          {row.distanceMiles !== null
                            ? ` (${formatDistanceLabel(row.distanceMiles)})`
                            : ''}
                        </div>
                      ) : (
                        <div className="text-[11px] text-[var(--text-muted)]">No GPS stamp</div>
                      )}
                      {row.verificationHash && (
                        <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                          SHA-256: {row.verificationHash.slice(0, 14)}…
                        </div>
                      )}
                      {row.proofUploadId && (
                        <button
                          type="button"
                          onClick={() => inspectChairProof(row)}
                          className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Inspect Signature</span>
                        </button>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-xs font-semibold whitespace-nowrap">
                      {row.status === 'verified' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                        </span>
                      ) : row.status === 'needs_review' ? (
                        <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                          <AlertTriangle className="w-3.5 h-3.5" /> Needs Review
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                          <Clock className="w-3.5 h-3.5" /> Pending
                        </span>
                      )}
                    </td>
                    {isStaff && (
                      <td className="py-3 text-right whitespace-nowrap">
                        {row.status !== 'verified' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleVerify(row.id, 'verified')}
                              className="btn-primary px-2.5 py-1.5 text-xs"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVerify(row.id, 'needs_review')}
                              className="btn-secondary px-2.5 py-1.5 text-xs"
                            >
                              Flag
                            </button>
                          </div>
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

      {/* Chairperson Signature & Cryptographic Proof Modal */}
      {previewProof && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="surface-card w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="eyebrow-label">Cryptographic Attendance Proof</div>
                <h3 className="font-serif-display text-xl font-semibold mt-0.5">
                  {previewProof.entry.meetingName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewProof(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
                aria-label="Close proof preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs space-y-1 text-[var(--text-secondary)]">
              <div>
                <strong>Resident:</strong> {previewProof.entry.residentName}
              </div>
              <div>
                <strong>Chairperson:</strong> {previewProof.entry.chairName || 'Not entered'}
              </div>
              {previewProof.entry.gpsLat !== null && previewProof.entry.gpsLng !== null && (
                <div className="font-mono-num">
                  <strong>GPS:</strong> {previewProof.entry.gpsLat}, {previewProof.entry.gpsLng}
                  {previewProof.entry.distanceMiles !== null
                    ? ` (${formatDistanceLabel(previewProof.entry.distanceMiles)} from venue)`
                    : ''}
                </div>
              )}
              {previewProof.entry.verificationHash && (
                <div className="font-mono-num break-all bg-[var(--bg-subtle)] p-2 rounded-lg text-[11px] mt-2">
                  SHA-256: {previewProof.entry.verificationHash}
                </div>
              )}
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-white p-3 min-h-[120px] flex items-center justify-center">
              {previewProof.loading ? (
                <span className="text-xs text-slate-500">Loading signature…</span>
              ) : previewProof.dataUrl ? (
                <img
                  src={previewProof.dataUrl}
                  alt="Chairperson signature"
                  className="max-h-36 object-contain"
                />
              ) : (
                <span className="text-xs text-slate-500">No drawn signature image attached.</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPreviewProof(null)}
              className="btn-primary w-full py-2 text-sm"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
