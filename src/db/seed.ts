import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  attendance,
  auditLogs,
  channels,
  checkins,
  chores,
  documents,
  houses,
  intakeApplications,
  invoices,
  messages,
  notices,
  notifications,
  requests,
  rides,
  users,
} from './schema.ts';
import { FULL_HANDBOOK_MARKDOWN } from '../data/handbookContent.ts';

let seedPromise: Promise<void> | null = null;

export const ADMIN_EMAIL = 'pj.ehsani@gmail.com';

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const existingHouses = await db.select().from(houses).limit(1);
  if (existingHouses.length > 0) return;

  const insertedHouses = await db
    .insert(houses)
    .values([
      {
        slug: 'creekside',
        name: 'Creekside House',
        address: '3913 Creekside Drive',
        cityStateZip: 'Nashville, TN 37211',
        lat: '36.0918',
        lng: '-86.7273',
        weeklyRentCents: 21500,
        managerName: 'Marcus Vance',
        managerPhone: '(615) 555-0142',
        wifiSsid: 'DryGround-Creekside',
        wifiPassword: 'Creekside-Sober2026',
        quietHoursSummary: 'Sun–Thu 9:00 PM · Fri–Sat 10:00 PM',
        houseMeetingSchedule: 'Sundays at 6:30 PM (Mandatory)',
        bedCapacity: 8,
        venmoHandle: '@DryGroundRecovery',
      },
      {
        slug: 'whitaker',
        name: 'Whitaker House',
        address: '5169 Whitaker Drive',
        cityStateZip: 'Nashville, TN 37211',
        lat: '36.0719',
        lng: '-86.7261',
        weeklyRentCents: 21000,
        managerName: 'Devon Brooks',
        managerPhone: '(615) 555-0188',
        wifiSsid: 'DryGround-Whitaker',
        wifiPassword: 'Whitaker-Sober2026',
        quietHoursSummary: 'Sun–Thu 9:00 PM · Fri–Sat 10:00 PM',
        houseMeetingSchedule: 'Sundays at 7:00 PM (Mandatory)',
        bedCapacity: 8,
        venmoHandle: '@DryGroundRecovery',
      },
      {
        slug: 'benzing',
        name: 'Benzing House',
        address: '83 Benzing Road',
        cityStateZip: 'Antioch, TN 37013',
        lat: '36.0489',
        lng: '-86.6716',
        weeklyRentCents: 20500,
        managerName: 'Caleb Thornton',
        managerPhone: '(615) 555-0194',
        wifiSsid: 'DryGround-Benzing',
        wifiPassword: 'Benzing-Sober2026',
        quietHoursSummary: 'Sun–Thu 9:00 PM · Fri–Sat 10:00 PM',
        houseMeetingSchedule: 'Mondays at 7:00 PM (Mandatory)',
        bedCapacity: 6,
        venmoHandle: '@DryGroundRecovery',
      },
    ])
    .returning();

  const [creekside, whitaker, benzing] = insertedHouses;

  const insertedUsers = await db
    .insert(users)
    .values([
      {
        uid: 'demo-admin',
        email: 'director@drygroundrecovery.org',
        displayName: 'Jon Boucher (Admin)',
        role: 'admin',
        houseId: creekside.id,
        phone: '(615) 555-0100',
        moveInDate: '2020-11-02',
        cleanDate: '2020-11-02',
        showRecoveryCounter: true,
        directoryOptIn: true,
        aiCompanionOptIn: true,
        employmentStatus: 'employed',
        status: 'active',
      },
      {
        uid: 'demo-manager',
        email: 'manager.creekside@drygroundrecovery.org',
        displayName: 'Marcus Vance',
        role: 'manager',
        houseId: creekside.id,
        phone: '(615) 555-0142',
        moveInDate: '2025-02-10',
        cleanDate: '2024-08-14',
        showRecoveryCounter: true,
        directoryOptIn: true,
        aiCompanionOptIn: true,
        employmentStatus: 'employed',
        bedLabel: 'Manager Suite',
        status: 'active',
      },
      {
        uid: 'demo-finance',
        email: 'finance@drygroundrecovery.org',
        displayName: 'Charley Moore (Finance)',
        role: 'finance',
        houseId: creekside.id,
        phone: '(615) 555-0115',
        moveInDate: '2023-05-01',
        cleanDate: null,
        showRecoveryCounter: false,
        directoryOptIn: false,
        aiCompanionOptIn: false,
        employmentStatus: 'employed',
        status: 'active',
      },
      {
        uid: 'demo-resident',
        email: 'jordan.hale@dryground.local',
        displayName: 'Jordan Hale',
        role: 'resident',
        houseId: creekside.id,
        phone: '(615) 555-0211',
        emergencyContactName: 'Sarah Hale (Sister)',
        emergencyContactPhone: '(615) 555-0299',
        moveInDate: '2026-10-12',
        cleanDate: '2026-10-08',
        showRecoveryCounter: true,
        directoryOptIn: true,
        aiCompanionOptIn: true,
        sponsorName: 'David R.',
        sponsorPhone: '(615) 555-0340',
        homeGroup: 'Last Stop Club — Mid-Day',
        employmentStatus: 'employed',
        bedLabel: 'Room 2 · Bed B',
        status: 'active',
      },
      {
        uid: 'demo-res-2',
        email: 'tyler.reed@dryground.local',
        displayName: 'Tyler Reed',
        role: 'resident',
        houseId: creekside.id,
        phone: '(615) 555-0218',
        moveInDate: '2026-07-20',
        cleanDate: '2026-07-04',
        showRecoveryCounter: true,
        directoryOptIn: true,
        employmentStatus: 'employed',
        bedLabel: 'Room 1 · Bed A',
        status: 'active',
      },
      {
        uid: 'demo-res-3',
        email: 'devon.grant@dryground.local',
        displayName: 'Devon Grant',
        role: 'resident',
        houseId: whitaker.id,
        phone: '(615) 555-0233',
        moveInDate: '2026-09-01',
        cleanDate: '2026-08-22',
        showRecoveryCounter: true,
        directoryOptIn: true,
        employmentStatus: 'employed',
        bedLabel: 'Room 3 · Bed A',
        status: 'active',
      },
      {
        uid: 'demo-res-4',
        email: 'miles.carter@dryground.local',
        displayName: 'Miles Carter',
        role: 'resident',
        houseId: benzing.id,
        phone: '(615) 555-0277',
        moveInDate: '2026-11-12',
        cleanDate: '2026-11-05',
        showRecoveryCounter: true,
        directoryOptIn: true,
        employmentStatus: 'seeking',
        bedLabel: 'Room 1 · Bed B',
        status: 'intake_pending',
      },
    ])
    .returning();

  const [adminUser, managerUser, , residentJordan, residentTyler, residentDevon, residentMiles] = insertedUsers;

  const insertedChannels = await db
    .insert(channels)
    .values([
      { slug: 'all-houses', name: 'All-House Fellowship', kind: 'global', houseId: null },
      { slug: 'creekside-house', name: 'Creekside House', kind: 'house', houseId: creekside.id },
      { slug: 'whitaker-house', name: 'Whitaker House', kind: 'house', houseId: whitaker.id },
      { slug: 'benzing-house', name: 'Benzing House', kind: 'house', houseId: benzing.id },
    ])
    .returning();

  const [globalChan, creeksideChan] = insertedChannels;

  await db.insert(messages).values([
    {
      channelId: globalChan.id,
      senderId: adminUser.id,
      body: 'Welcome everyone. Monthly deep cleaning schedules are posted for all three homes. Keep showing up for each other one day at a time.',
    },
    {
      channelId: globalChan.id,
      senderId: residentTyler.id,
      body: 'Heading to the 7:00 PM Unity Group at Last Stop Club tonight — posted 3 open seats in Rides if anyone needs a lift.',
    },
    {
      channelId: creeksideChan.id,
      senderId: managerUser.id,
      body: 'Reminder: Sunday house meeting is at 6:30 PM sharp. Please bring your signed chairperson meeting sheets.',
    },
    {
      channelId: creeksideChan.id,
      senderId: residentJordan.id,
      body: 'Got it, Marcus. Kitchen dishes and counters are all squared away for the evening.',
    },
  ]);

  await db.insert(notices).values([
    {
      title: 'Weekly House Meetings & Signed Sheets Reminder',
      body: 'Bring your physical chairperson-signed AA/NA/CA sheet to Sunday’s house meeting. You can also log attendance in the Meetings tab so your House Manager can verify it smoothly.',
      scope: 'global',
      houseId: null,
      category: 'meeting',
      pinned: true,
      authorId: adminUser.id,
    },
    {
      title: 'WeGo Journey Pass Outreach — Southeast Library',
      body: 'Bring your TN photo ID, proof of Davidson County residency, and One DHS SNAP letter to Southeast Library (5260 Hickory Hollow Pkwy) for a free 3-year WeGo bus pass.',
      scope: 'global',
      houseId: null,
      category: 'announcement',
      pinned: false,
      authorId: adminUser.id,
    },
    {
      title: 'Creekside Deep Clean — Saturday 10:00 AM',
      body: 'All Creekside residents: please complete assigned deep-cleaning tasks by Saturday noon before Marcus inspects common areas.',
      scope: 'house',
      houseId: creekside.id,
      category: 'operations',
      pinned: true,
      authorId: managerUser.id,
    },
  ]);

  await db.insert(rides).values([
    {
      driverId: residentTyler.id,
      houseId: creekside.id,
      visibility: 'all_houses',
      rideKind: 'offer',
      originArea: 'Creekside / Nolensville Pike',
      destination: 'Last Stop Club (2122 Utopia Ave) — 7:00 PM AA',
      departAt: 'Tonight · 6:35 PM',
      seatsTotal: 3,
      notes: 'Voluntary peer ride — happy to swing by Whitaker on the way.',
      status: 'open',
    },
    {
      driverId: residentDevon.id,
      houseId: whitaker.id,
      visibility: 'all_houses',
      rideKind: 'offer',
      originArea: 'Whitaker Drive (37211)',
      destination: 'Luxor Staffing & Harding Pl Job Drop-Ins',
      departAt: 'Tomorrow · 7:15 AM',
      seatsTotal: 2,
      notes: 'Heading out early for shift check-in.',
      status: 'open',
    },
  ]);

  await db.insert(documents).values([
    {
      slug: 'resident-handbook-agreement',
      title: 'Dry Ground Recovery Resident Handbook & Agreement',
      version: 'v1.1 (11.1.26)',
      category: 'handbook',
      summary:
        'Official program overview, complete abstinence, drug testing, 12-step requirements, curfew tiers, financial policy, and non-tenancy acknowledgment.',
      contentMarkdown: FULL_HANDBOOK_MARKDOWN,
      status: 'published',
      requiresSignature: true,
      publishedById: adminUser.id,
      publishedAt: new Date('2026-11-01T12:00:00Z'),
    },
    {
      slug: 'house-rules-curfew-notice',
      title: 'Posted House Rules & Quiet Hours Notice',
      version: 'v1.0',
      category: 'rules',
      summary:
        'Signed meeting sheets requirement, daily bed/area upkeep, 8 AM–5 PM job-search rule for unemployed residents, and quiet hours policy.',
      contentMarkdown:
        '# Posted House Rules & Quiet Hours\n\n- Signed meeting sheets are mandatory for every meeting to count.\n- Clean your area and make your bed before leaving each day.\n- Unemployed residents must be out of the house between 8:00 AM and 5:00 PM seeking work or attending recovery meetings.\n- Quiet hours begin at 9:00 PM Sun–Thu and 10:00 PM Fri–Sat.',
      status: 'published',
      requiresSignature: true,
      publishedById: adminUser.id,
      publishedAt: new Date('2026-11-01T12:00:00Z'),
    },
  ]);

  await db.insert(attendance).values([
    {
      userId: residentJordan.id,
      houseId: creekside.id,
      fellowship: 'AA',
      meetingName: 'Mid-Day Group — Last Stop Club',
      location: '2122 Utopia Ave, Nashville, TN 37211',
      meetingDate: '2026-11-22',
      meetingTime: '12:00 PM',
      topicOrSpeaker: 'Step 3 — Turning it over',
      chairName: 'Mike D.',
      status: 'verified',
      verifiedById: managerUser.id,
      verifiedAt: new Date('2026-11-22T20:00:00Z'),
    },
    {
      userId: residentJordan.id,
      houseId: creekside.id,
      fellowship: 'AA',
      meetingName: 'Unity Group — Last Stop Club',
      location: '2122 Utopia Ave, Nashville, TN 37211',
      meetingDate: '2026-11-23',
      meetingTime: '7:00 PM',
      topicOrSpeaker: 'Gratitude in early sobriety',
      chairName: 'Sam T.',
      status: 'verified',
      verifiedById: managerUser.id,
      verifiedAt: new Date('2026-11-23T22:00:00Z'),
    },
    {
      userId: residentJordan.id,
      houseId: creekside.id,
      fellowship: 'NA',
      meetingName: 'Recovery on Nolensville',
      location: '380 Thompson Ln Area, Nashville, TN 37211',
      meetingDate: '2026-11-24',
      meetingTime: '7:30 PM',
      topicOrSpeaker: 'Living Clean',
      chairName: 'Chris B.',
      status: 'pending',
    },
    {
      userId: residentTyler.id,
      houseId: creekside.id,
      fellowship: 'AA',
      meetingName: 'Woodbine Group — Last Stop Club',
      location: '2122 Utopia Ave, Nashville, TN 37211',
      meetingDate: '2026-11-23',
      meetingTime: '6:30 PM',
      topicOrSpeaker: 'Step 10 inventory',
      chairName: 'Ray K.',
      status: 'pending',
    },
  ]);

  await db.insert(chores).values([
    {
      houseId: creekside.id,
      assigneeId: residentJordan.id,
      title: 'Kitchen counters, sink & stove wipe-down',
      area: 'Kitchen',
      dueDate: '2026-11-25',
      status: 'open',
      assignedById: managerUser.id,
    },
    {
      houseId: creekside.id,
      assigneeId: residentJordan.id,
      title: 'Take trash & recycling bins to curb',
      area: 'Exterior / Curb',
      dueDate: '2026-11-26',
      status: 'open',
      assignedById: managerUser.id,
    },
    {
      houseId: creekside.id,
      assigneeId: residentTyler.id,
      title: 'Vacuum upstairs common room',
      area: 'Living Area',
      dueDate: '2026-11-25',
      status: 'completed',
      completedAt: new Date('2026-11-24T10:00:00Z'),
      assignedById: managerUser.id,
    },
  ]);

  await db.insert(invoices).values([
    {
      userId: residentJordan.id,
      houseId: creekside.id,
      label: 'Weekly Program Rent · Week of Nov 27',
      amountCents: 21500,
      dueDate: '2026-11-27',
      status: 'open',
    },
    {
      userId: residentJordan.id,
      houseId: creekside.id,
      label: 'Weekly Program Rent · Week of Nov 20',
      amountCents: 21500,
      dueDate: '2026-11-20',
      status: 'reconciled',
      reportedMethod: 'Venmo',
      reportedReference: 'VENMO-88412',
      reportedAt: new Date('2026-11-20T17:10:00Z'),
      reconciledById: adminUser.id,
      reconciledAt: new Date('2026-11-20T19:00:00Z'),
    },
    {
      userId: residentTyler.id,
      houseId: creekside.id,
      label: 'Weekly Program Rent · Week of Nov 27',
      amountCents: 21500,
      dueDate: '2026-11-27',
      status: 'reported',
      reportedMethod: 'Venmo',
      reportedReference: 'VENMO-91044',
      reportedAt: new Date('2026-11-24T08:30:00Z'),
    },
    {
      userId: residentDevon.id,
      houseId: whitaker.id,
      label: 'Weekly Program Rent · Week of Nov 27',
      amountCents: 21000,
      dueDate: '2026-11-27',
      status: 'open',
    },
  ]);

  await db.insert(requests).values([
    {
      userId: residentJordan.id,
      houseId: creekside.id,
      kind: 'maintenance',
      confidential: false,
      subject: 'Downstairs bathroom faucet slow drip',
      details: 'Cold water handle drips steadily even when tightened.',
      status: 'open',
    },
    {
      userId: residentDevon.id,
      houseId: whitaker.id,
      kind: 'grievance',
      confidential: true,
      subject: 'Confidential concern regarding chore rotation fairness',
      details: 'Requesting central admin review of weekend deep-cleaning assignments at Whitaker.',
      status: 'open',
    },
  ]);

  await db.insert(intakeApplications).values([
    {
      userId: residentMiles.id,
      preferredHouseId: benzing.id,
      fullName: 'Miles Carter',
      phone: '(615) 555-0277',
      emergencyContactName: 'Diane Carter (Mother)',
      emergencyContactPhone: '(615) 555-0270',
      employmentStatus: 'Applying at Luxor Staffing this week',
      hasValidPhotoId: true,
      drugScreenVerified: false,
      rulesSigned: false,
      status: 'submitted',
    },
  ]);

  await db.insert(checkins).values([
    {
      userId: residentJordan.id,
      weekOf: '2026-11-15',
      moodScore: 4,
      answersJson: {
        q1: 'Yes',
        q2: 'Yes',
        q3: 'Yes',
        q4: 'Yes',
        q5: 'David R.',
        q6: 'Wednesday after noon meeting',
        q7: 'Step 3',
        q8: 'Yes',
        q9: 'Yes',
        q11: 'Waking up with a clear head and paying my own way.',
        q12: 'Steady warehouse shifts and supportive guys at Creekside.',
      },
      privateSummaryNote: 'Solid week — keep calling David before stressful afternoons.',
    },
  ]);

  await db.insert(notifications).values([
    {
      userId: residentJordan.id,
      title: 'Friday 8:00 PM Rent Reminder',
      body: 'Weekly program rent ($215.00) for the week of Nov 27 is due Friday by 8:00 PM.',
      category: 'rent',
    },
    {
      userId: residentJordan.id,
      title: '2 Meetings Verified by House Manager',
      body: 'Marcus Vance verified your Mid-Day and Unity Group attendance entries.',
      category: 'meetings',
    },
  ]);

  await db.insert(auditLogs).values([
    {
      actorId: adminUser.id,
      actorName: adminUser.displayName,
      actorRole: 'admin',
      action: 'DOCUMENT_PUBLISHED',
      targetType: 'document',
      targetId: '1',
      summary: 'Published Resident Handbook & Agreement v1.1 (11.1.26)',
    },
  ]);
}

export async function getOrCreateUser(uid: string, email: string, displayName?: string, photoUrl?: string) {
  await ensureSeeded();
  const normalizedEmail = email.trim().toLowerCase();
  const isOwnerAdmin = normalizedEmail === ADMIN_EMAIL;
  const fallbackName = displayName?.trim() || normalizedEmail.split('@')[0] || 'Resident';

  const existingHouses = await db.select().from(houses).limit(1);
  const defaultHouseId = existingHouses[0]?.id ?? null;

  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (existing.length > 0) {
    const updated = await db
      .update(users)
      .set({
        email: normalizedEmail,
        photoUrl: photoUrl || existing[0].photoUrl,
        ...(isOwnerAdmin ? { role: 'admin' } : {}),
      })
      .where(eq(users.uid, uid))
      .returning();
    return updated[0];
  }

  const result = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      displayName: fallbackName,
      photoUrl: photoUrl ?? null,
      role: isOwnerAdmin ? 'admin' : 'resident',
      houseId: defaultHouseId,
      moveInDate: new Date().toISOString().slice(0, 10),
      cleanDate: new Date(Date.now() - 45 * 86_400_000).toISOString().slice(0, 10),
      showRecoveryCounter: true,
      directoryOptIn: true,
      aiCompanionOptIn: false,
      status: 'active',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
        photoUrl: photoUrl ?? null,
      },
    })
    .returning();

  return result[0];
}

export async function recordAuditLog(params: {
  actorId: number | null;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | number;
  summary: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: params.action,
      targetType: params.targetType,
      targetId: String(params.targetId),
      summary: params.summary,
    });
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}

export function computeSha256(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}
