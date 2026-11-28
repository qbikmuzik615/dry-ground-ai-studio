export const DRY_GROUND_CONTACT = {
  organizationName: 'Dry Ground Recovery Housing LLC',
  phoneDisplay: '(615) 707-3969',
  phoneHref: 'tel:+16157073969',
  email: 'info@drygroundrecovery.com',
  emailHref: 'mailto:info@drygroundrecovery.com',
  websiteUrl: 'https://www.drygroundrecovery.com/',
  facebookUrl: 'https://www.facebook.com/search/top/?q=Dry%20Ground%20Recovery%20Nashville',
  motto:
    "By God's grace and through the healing power of recovery, we have risen above the flood of addiction and now stand firmly on Dry Ground.",
  crisisPhoneHref: 'tel:988',
  emergencyHref: 'tel:911',
  wegoLinkVoucherUrl: 'https://t.uber.com/WeGoLink',
  wegoLinkInfoUrl: 'https://www.wegotransit.com/ride/transit-services/wego-link/',
  wegoMobilityPhoneHref: 'tel:+16158443399',
};

export interface NearestWeGoStop {
  houseSlug: string;
  stopName: string;
  routeLabel: string;
  address: string;
  lat: number;
  lng: number;
  walkMinutes: number;
  wegoLinkZone: string;
}

export const NEAREST_WEGO_STOPS: Record<string, NearestWeGoStop> = {
  creekside: {
    houseSlug: 'creekside',
    stopName: 'Nolensville Pike & Wallace Rd (WeGo Stop #1042)',
    routeLabel: 'WeGo Route 52 — Nolensville Pike',
    address: 'Nolensville Pike & Wallace Rd, Nashville, TN 37211',
    lat: 36.0792,
    lng: -86.7266,
    walkMinutes: 14,
    wegoLinkZone: 'South Nashville / Route 52 WeGo Link Zone',
  },
  whitaker: {
    houseSlug: 'whitaker',
    stopName: 'Nolensville Pike & Edmondson Pike / Old Hickory (WeGo Stop #1068)',
    routeLabel: 'WeGo Route 52 — Nolensville Pike',
    address: 'Nolensville Pike & Tusculum Rd, Nashville, TN 37211',
    lat: 36.0652,
    lng: -86.7192,
    walkMinutes: 12,
    wegoLinkZone: 'South Nashville / Route 52 WeGo Link Zone',
  },
  benzing: {
    houseSlug: 'benzing',
    stopName: 'Murfreesboro Pike & Bell Rd (WeGo Stop #1215)',
    routeLabel: 'WeGo Route 55 — Murfreesboro Pike',
    address: 'Murfreesboro Pike & Bell Rd, Antioch, TN 37013',
    lat: 36.0595,
    lng: -86.6524,
    walkMinutes: 11,
    wegoLinkZone: 'Antioch / Route 55 WeGo Link Zone',
  },
};

export function getNearestWeGoStopForHouse(slug?: string | null): NearestWeGoStop {
  const key = (slug || 'creekside').toLowerCase();
  return NEAREST_WEGO_STOPS[key] || NEAREST_WEGO_STOPS.creekside;
}

/**
 * Formats any digit string into standard US format: (615) 707-3969
 */
export function formatUsPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^1(?=\d{10})/, '').slice(0, 10);
  if (digits.length === 0) return '';
  if (digits.length <= 3) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/**
 * Validates that a string contains a complete 10-digit US telephone number.
 */
export function isValidUsPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '').replace(/^1(?=\d{10})/, '');
  return digits.length === 10;
}

/**
 * Builds a clickable tel: href from any phone string.
 */
export function toTelHref(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return 'tel:+16157073969';
  return digits.length === 10 ? `tel:+1${digits}` : `tel:+${digits}`;
}

/**
 * Sanitizes and formats a dollar input string to clean decimal digits (e.g. "215.00").
 */
export function sanitizeCurrencyInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) return parts[0].slice(0, 5);
  return `${parts[0].slice(0, 5)}.${parts[1].slice(0, 2)}`;
}

/**
 * Parses a dollar string into integer cents, returning null if invalid or out of range.
 */
export function parseDollarsToCents(raw: string): number | null {
  const normalized = raw.replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const val = Number(normalized);
  if (!Number.isFinite(val) || val <= 0 || val > 5000) return null;
  return Math.round(val * 100);
}

/**
 * Ensures Venmo handles start with @ and only use valid handle characters.
 */
export function formatVenmoHandle(raw: string): string {
  const trimmed = raw.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9_-]/g, '');
  return trimmed ? `@${trimmed}` : '';
}

/**
 * Validates resident section initials (2 to 4 uppercase letters).
 */
export function formatInitials(raw: string): string {
  return raw.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 4);
}

export function isValidInitials(raw: string): boolean {
  return /^[A-Z]{2,4}$/.test(raw.trim().toUpperCase());
}

/**
 * Calculates great-circle distance in miles between two WGS84 coordinates.
 */
export function haversineDistanceMiles(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 3958.7613; // Earth radius in miles
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function formatDistanceLabel(miles: number): string {
  if (miles < 0.15) {
    const feet = Math.round(miles * 5280);
    return `${feet} ft`;
  }
  return `${miles.toFixed(1)} mi`;
}

/**
 * Builds an official Google Maps universal directions link (works on web, iOS, and Android).
 */
export function buildGoogleMapsDirectionsUrl(
  destination: string,
  origin?: string | null,
  travelMode: 'driving' | 'transit' | 'walking' = 'driving'
): string {
  const params = new URLSearchParams({
    api: '1',
    destination,
    travelmode: travelMode,
  });
  if (origin && origin.trim()) {
    params.set('origin', origin.trim());
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Builds an Apple Maps universal directions link (opens Apple Maps natively on iOS/macOS, web fallback elsewhere).
 */
export function buildAppleMapsDirectionsUrl(
  destination: string,
  origin?: string | null,
  dirflg: 'd' | 'r' | 'w' = 'd'
): string {
  const params = new URLSearchParams({
    daddr: destination,
    dirflg,
  });
  if (origin && origin.trim()) {
    params.set('saddr', origin.trim());
  }
  return `https://maps.apple.com/?${params.toString()}`;
}

/**
 * Builds a pre-filled Uber ride deep link from the resident's Dry Ground house to the nearest WeGo bus stop.
 */
export function buildUberToBusStopUrl(params: {
  pickupLat: number;
  pickupLng: number;
  pickupName: string;
  pickupAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  dropoffName: string;
  dropoffAddress: string;
}): string {
  const qs = new URLSearchParams({
    action: 'setPickup',
    'pickup[latitude]': String(params.pickupLat),
    'pickup[longitude]': String(params.pickupLng),
    'pickup[nickname]': params.pickupName,
    'pickup[formatted_address]': params.pickupAddress,
    'dropoff[latitude]': String(params.dropoffLat),
    'dropoff[longitude]': String(params.dropoffLng),
    'dropoff[nickname]': params.dropoffName,
    'dropoff[formatted_address]': params.dropoffAddress,
  });
  return `https://m.uber.com/ul/?${qs.toString()}`;
}

/**
 * Builds a Facebook share dialog URL encouraging residents/alumni to share Dry Ground Recovery milestones.
 */
export function buildFacebookShareUrl(quoteText: string): string {
  const qs = new URLSearchParams({
    u: DRY_GROUND_CONTACT.websiteUrl,
    quote: quoteText,
  });
  return `https://www.facebook.com/sharer/sharer.php?${qs.toString()}`;
}

export interface DailyDevotional {
  title: string;
  verseOrPrinciple: string;
  reference: string;
  reflection: string;
  actionPrompt: string;
}

export const DAILY_DEVOTIONALS: DailyDevotional[] = [
  {
    title: 'Standing on Firm Ground',
    verseOrPrinciple:
      'He lifted me out of the slimy pit, out of the mud and mire; he set my feet on a rock and gave me a firm place to stand.',
    reference: 'Psalm 40:2 · Dry Ground Foundation',
    reflection:
      'You do not have to solve the whole year today. By God’s grace and through daily action—making your bed, calling your sponsor, and showing up at a meeting—your feet stay planted on dry ground.',
    actionPrompt: 'Send one encouraging text to a brother in your house or home group before noon.',
  },
  {
    title: 'Progress, Not Perfection',
    verseOrPrinciple:
      'One day at a time, honesty and willingness open doors that willpower alone could never budge.',
    reference: '12-Step Recovery Principle',
    reflection:
      'Yesterday is already in the ledger and tomorrow is not here yet. Focus on the next right thing in front of you right now: clean work, clear truth, and a grateful heart.',
    actionPrompt: 'Write down 3 concrete things you are grateful for today before your evening meeting.',
  },
  {
    title: 'From Survival to Service',
    verseOrPrinciple:
      'Carry each other’s burdens, and in this way you will fulfill the law of love and brotherhood.',
    reference: 'Galatians 6:2 · Fellowship',
    reflection:
      'Addiction isolates; recovery reconnects. Whenever stress feels loud, look for one quiet way to help a housemate, welcome a newcomer, or straighten a shared space without being asked.',
    actionPrompt: 'Offer a ride, share a meal, or listen to someone new at tonight’s meeting.',
  },
  {
    title: 'Strength in Structure',
    verseOrPrinciple:
      'Discipline is not punishment—it is the fence that protects the new life you are building.',
    reference: 'Dry Ground Living Standard',
    reflection:
      'Curfews, chores, meeting sheets, and Sunday house check-ins are training wheels for freedom. Every small promise you keep to yourself rebuilds self-respect.',
    actionPrompt: 'Knock out your daily area tidy-up and assigned chore early so your evening is clear.',
  },
  {
    title: 'New Mercies Every Morning',
    verseOrPrinciple:
      'Because of the Lord’s great love we are not consumed, for his compassions never fail. They are new every morning.',
    reference: 'Lamentations 3:22–23',
    reflection:
      'No matter how heavy last week felt, today is a clean page. Breathe, pray or pause in quiet stillness for two minutes, and walk into the day knowing you are not walking alone.',
    actionPrompt: 'Call your sponsor before making any tough decision today—not after.',
  },
  {
    title: 'Keep Your Side of the Street Clean',
    verseOrPrinciple:
      'Grant me the serenity to accept the things I cannot change, courage to change the things I can, and wisdom to know the difference.',
    reference: 'The Serenity Prayer',
    reflection:
      'Peace returns the moment you stop managing everyone else’s inventory and focus 100% on your own attitude, honesty, and effort.',
    actionPrompt: 'Pause for 10 seconds before reacting if frustration shows up at work or at the house.',
  },
  {
    title: 'Steady Steps Build a New Future',
    verseOrPrinciple:
      'Let us not become weary in doing good, for at the proper time we will reap a harvest if we do not give up.',
    reference: 'Galatians 6:9',
    reflection:
      'Every verified meeting, every on-time Friday rent payment, and every sober morning is a brick laid in a foundation no storm can wash away.',
    actionPrompt: 'Review your next recovery milestone chip and celebrate how far you have already come.',
  },
];

export function getTodaysDevotional(now: Date = new Date()): DailyDevotional {
  const startOfYear = Date.UTC(now.getUTCFullYear(), 0, 1);
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dayOfYear = Math.floor((todayUtc - startOfYear) / 86_400_000);
  return DAILY_DEVOTIONALS[Math.abs(dayOfYear) % DAILY_DEVOTIONALS.length];
}
