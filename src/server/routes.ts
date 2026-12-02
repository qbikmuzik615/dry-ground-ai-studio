import { Router } from 'express';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  acknowledgements,
  attendance,
  auditLogs,
  channelMembers,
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
  privateUploads,
  requests,
  rideMembers,
  rides,
  users,
} from '../db/schema.ts';
import { computeSha256, recordAuditLog } from '../db/seed.ts';
import { AuthRequest, requireAuth, requireRoles } from '../middleware/auth.ts';
import {
  canAccessHouseScope,
  canPublishDocument,
  canReconcileInvoice,
  canViewConfidentialGrievance,
  getStartOfCurrentWeekIso,
  UserRole,
} from '../utils/recoveryLogic.ts';
import { generateSignedPacketPdf } from './pdfPacket.ts';
import {
  AttendanceRecordExportRow,
  buildAttendanceRecordsCsv,
  buildCombinedStaffReportCsv,
  buildResidentActivityCsv,
  isSafePushEndpointUrl,
  ResidentActivityExportRow,
} from '../utils/csvExport.ts';
import {
  evaluateUa12Panel,
  UA_12_PANEL_SUBSTANCES,
  type UaStripResult,
  type UaSubstance,
} from '../utils/companionOpsHelpers.ts';
import {
  countUserPushSubscriptions,
  getPublicVapidInfo,
  removePushSubscription,
  savePushSubscription,
  sendPushToUser,
} from './push.ts';

function sanitizeUser(u: typeof users.$inferSelect) {
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoUrl: u.photoUrl,
    role: u.role as UserRole,
    houseId: u.houseId,
    phone: u.phone,
    emergencyContactName: u.emergencyContactName,
    emergencyContactPhone: u.emergencyContactPhone,
    moveInDate: u.moveInDate,
    cleanDate: u.cleanDate,
    showRecoveryCounter: u.showRecoveryCounter,
    directoryOptIn: u.directoryOptIn,
    aiCompanionOptIn: u.aiCompanionOptIn,
    sponsorName: u.sponsorName,
    sponsorPhone: u.sponsorPhone,
    homeGroup: u.homeGroup,
    employmentStatus: u.employmentStatus,
    bedLabel: u.bedLabel,
    status: u.status,
    themeFamily: u.themeFamily,
    colorMode: u.colorMode,
    fontScale: u.fontScale,
  };
}

const PROOF_DELIMITER = '\n__DGR_PROOF__:';
const RECEIPT_DELIMITER = ' ||PROOF_ID:';

interface AttendanceProofMeta {
  verificationHash: string;
  gpsLat: number | null;
  gpsLng: number | null;
  distanceMiles: number | null;
  hasChairSignature: boolean;
  isSundayHouseMeeting: boolean;
  capturedAt: string;
}

function encodeAttendanceTopic(topic: string, meta: AttendanceProofMeta): string {
  return `${topic.trim()}${PROOF_DELIMITER}${JSON.stringify(meta)}`;
}

function parseAttendanceTopic(raw: string | null): { topic: string; proof: AttendanceProofMeta | null } {
  if (!raw) return { topic: '', proof: null };
  const idx = raw.indexOf(PROOF_DELIMITER);
  if (idx === -1) return { topic: raw, proof: null };
  const topic = raw.slice(0, idx).trim();
  try {
    const parsed = JSON.parse(raw.slice(idx + PROOF_DELIMITER.length)) as AttendanceProofMeta;
    return { topic, proof: parsed };
  } catch {
    return { topic, proof: null };
  }
}

function encodeInvoiceReference(reference: string, uploadId?: number | null): string {
  const clean = reference.trim();
  return uploadId ? `${clean}${RECEIPT_DELIMITER}${uploadId}` : clean;
}

function parseInvoiceReference(raw: string | null): { reference: string | null; receiptUploadId: number | null } {
  if (!raw) return { reference: null, receiptUploadId: null };
  const idx = raw.indexOf(RECEIPT_DELIMITER);
  if (idx === -1) return { reference: raw, receiptUploadId: null };
  const ref = raw.slice(0, idx).trim();
  const idNum = Number(raw.slice(idx + RECEIPT_DELIMITER.length).trim());
  return {
    reference: ref || null,
    receiptUploadId: Number.isFinite(idNum) && idNum > 0 ? idNum : null,
  };
}

function validateUploadMagicBytes(mimeType: string, buf: Buffer): boolean {
  if (buf.length < 4 || buf.length > 8 * 1024 * 1024) return false;
  if (mimeType === 'application/pdf') {
    return buf.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export function createApiRouter(broadcastMessage: (payload: Record<string, unknown>) => void): Router {
  const router = Router();

  async function createUserNotification(params: {
    userId: number;
    title: string;
    body: string;
    category?: string;
    linkView?: string;
  }) {
    try {
      const inserted = await db
        .insert(notifications)
        .values({
          userId: params.userId,
          title: params.title.slice(0, 140),
          body: params.body.slice(0, 400),
          category: params.category || params.linkView || 'general',
          read: false,
        })
        .returning();
      broadcastMessage({
        type: 'notification',
        userId: params.userId,
        notification: inserted[0],
      });
      // Also dispatch real Web Push to any subscribed PWA devices for this user
      void sendPushToUser(params.userId, {
        title: params.title,
        body: params.body,
        category: params.category || params.linkView || 'general',
        tag: `dryground-${params.category || 'alert'}`,
        url: '/',
      });
    } catch (err) {
      console.error('Notification write error:', err);
    }
  }

  async function notifyUsersByRole(params: {
    roles: UserRole[];
    houseId?: number | null;
    excludeUserId?: number;
    title: string;
    body: string;
    category?: string;
    linkView?: string;
  }) {
    try {
      const candidates = await db.select().from(users);
      const targets = candidates.filter((u) => {
        if (!params.roles.includes(u.role as UserRole)) return false;
        if (params.excludeUserId && u.id === params.excludeUserId) return false;
        if (params.houseId && u.role !== 'admin' && u.role !== 'finance' && u.houseId !== params.houseId) {
          return false;
        }
        return true;
      });
      await Promise.all(
        targets.map((t) =>
          createUserNotification({
            userId: t.id,
            title: params.title,
            body: params.body,
            category: params.category,
            linkView: params.linkView,
          })
        )
      );
    } catch (err) {
      console.error('Bulk notification error:', err);
    }
  }

  // Current user + house profile
  router.get('/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const allHouses = await db.select().from(houses).orderBy(houses.id);
      const myHouse = allHouses.find((h) => h.id === me.houseId) ?? allHouses[0] ?? null;
      return res.json({
        user: sanitizeUser(me),
        authMode: req.authMode,
        house: myHouse
          ? {
              id: myHouse.id,
              slug: myHouse.slug,
              name: myHouse.name,
              address: myHouse.address,
              cityStateZip: myHouse.cityStateZip,
              lat: Number(myHouse.lat),
              lng: Number(myHouse.lng),
              weeklyRentCents: myHouse.weeklyRentCents,
              managerName: myHouse.managerName,
              managerPhone: myHouse.managerPhone,
              quietHoursSummary: myHouse.quietHoursSummary,
              houseMeetingSchedule: myHouse.houseMeetingSchedule,
              bedCapacity: myHouse.bedCapacity,
              venmoHandle: myHouse.venmoHandle,
            }
          : null,
        houses: allHouses.map((h) => ({
          id: h.id,
          slug: h.slug,
          name: h.name,
          address: h.address,
          cityStateZip: h.cityStateZip,
          lat: Number(h.lat),
          lng: Number(h.lng),
          weeklyRentCents: h.weeklyRentCents,
          managerName: h.managerName,
          managerPhone: h.managerPhone,
          quietHoursSummary: h.quietHoursSummary,
          houseMeetingSchedule: h.houseMeetingSchedule,
          bedCapacity: h.bedCapacity,
          venmoHandle: h.venmoHandle,
        })),
      });
    } catch (err) {
      console.error('GET /api/me failed:', err);
      return res.status(500).json({ error: 'Unable to load profile.' });
    }
  });

  // Update own profile, recovery preferences, theme & accessibility
  router.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      displayName: z.string().min(2).max(80).optional(),
      phone: z.string().max(40).optional(),
      emergencyContactName: z.string().max(80).optional(),
      emergencyContactPhone: z.string().max(40).optional(),
      cleanDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      showRecoveryCounter: z.boolean().optional(),
      directoryOptIn: z.boolean().optional(),
      aiCompanionOptIn: z.boolean().optional(),
      sponsorName: z.string().max(80).optional(),
      sponsorPhone: z.string().max(40).optional(),
      homeGroup: z.string().max(120).optional(),
      employmentStatus: z.string().max(120).optional(),
      themeFamily: z.enum(['haven', 'clearview', 'wellness', 'aurora', 'waypoint', 'solace']).optional(),
      colorMode: z.enum(['light', 'dark']).optional(),
      fontScale: z.number().int().min(100).max(150).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile update fields.' });
    }
    try {
      const updated = await db
        .update(users)
        .set(parsed.data)
        .where(eq(users.id, req.dbUser!.id))
        .returning();
      return res.json({ user: sanitizeUser(updated[0]) });
    } catch (err) {
      console.error('PATCH /api/profile failed:', err);
      return res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  // Protected resident-only Wi-Fi access for user's own house (or any house for admin)
  router.get('/wifi', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const targetHouseId = req.query.houseId ? Number(req.query.houseId) : me.houseId;
      if (!targetHouseId) {
        return res.status(404).json({ error: 'No house assigned.' });
      }
      if (!canAccessHouseScope(me.role as UserRole, me.houseId, targetHouseId)) {
        return res.status(403).json({ error: 'Wi-Fi credentials are restricted to your assigned residence.' });
      }
      const rows = await db.select().from(houses).where(eq(houses.id, targetHouseId)).limit(1);
      if (!rows.length) return res.status(404).json({ error: 'House not found.' });
      return res.json({
        houseName: rows[0].name,
        wifiSsid: rows[0].wifiSsid,
        wifiPassword: rows[0].wifiPassword,
      });
    } catch (err) {
      console.error('GET /api/wifi failed:', err);
      return res.status(500).json({ error: 'Unable to retrieve Wi-Fi credentials.' });
    }
  });

  // Update house config (Admin or assigned House Manager)
  router.patch('/houses/:id', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    const houseId = Number(req.params.id);
    if (!canAccessHouseScope(req.dbUser!.role as UserRole, req.dbUser!.houseId, houseId)) {
      return res.status(403).json({ error: 'House managers can only edit their assigned house.' });
    }
    const schema = z.object({
      managerName: z.string().min(2).max(80).optional(),
      managerPhone: z.string().min(4).max(40).optional(),
      wifiSsid: z.string().min(2).max(64).optional(),
      wifiPassword: z.string().min(4).max(64).optional(),
      quietHoursSummary: z.string().min(4).max(160).optional(),
      houseMeetingSchedule: z.string().min(4).max(160).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid house configuration.' });

    try {
      const updated = await db
        .update(houses)
        .set(parsed.data)
        .where(eq(houses.id, houseId))
        .returning();
      if (!updated.length) return res.status(404).json({ error: 'House not found.' });
      await recordAuditLog({
        actorId: req.dbUser!.id,
        actorName: req.dbUser!.displayName,
        actorRole: req.dbUser!.role,
        action: 'HOUSE_UPDATED',
        targetType: 'house',
        targetId: houseId,
        summary: `Updated settings for ${updated[0].name}`,
      });
      return res.json({ house: updated[0] });
    } catch (err) {
      console.error('PATCH /api/houses/:id failed:', err);
      return res.status(500).json({ error: 'Unable to update house configuration.' });
    }
  });

  // Aggregated dashboard KPIs for Resident or Staff
  router.get('/dashboard', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const role = me.role as UserRole;
      const weekStart = getStartOfCurrentWeekIso();

      if (role === 'resident') {
        const [myAttendance, myChores, myInvoices, myNotifs, myCheckins, myAcks, pubDocs] =
          await Promise.all([
            db.select().from(attendance).where(eq(attendance.userId, me.id)).orderBy(desc(attendance.createdAt)),
            db.select().from(chores).where(eq(chores.assigneeId, me.id)).orderBy(chores.dueDate),
            db.select().from(invoices).where(eq(invoices.userId, me.id)).orderBy(desc(invoices.dueDate)),
            db.select().from(notifications).where(eq(notifications.userId, me.id)).orderBy(desc(notifications.createdAt)),
            db.select().from(checkins).where(eq(checkins.userId, me.id)).orderBy(desc(checkins.createdAt)).limit(3),
            db.select().from(acknowledgements).where(eq(acknowledgements.userId, me.id)),
            db.select().from(documents).where(eq(documents.status, 'published')),
          ]);

        const pendingMeetings = myAttendance.filter((a) => a.status === 'pending').length;
        const verifiedMeetings = myAttendance.filter((a) => a.status === 'verified').length;
        const openChores = myChores.filter((c) => c.status !== 'completed').length;
        const balanceCents = myInvoices
          .filter((i) => i.status === 'open' || i.status === 'overdue')
          .reduce((acc, i) => acc + i.amountCents, 0);
        const unreadNotifications = myNotifs.filter((n) => !n.read).length;
        const checkedInThisWeek = myCheckins.some((c) => c.weekOf >= weekStart);
        const signedDocIds = new Set(myAcks.map((a) => a.documentId));
        const unsignedRequiredDocs = pubDocs.filter((d) => d.requiresSignature && !signedDocIds.has(d.id)).length;

        return res.json({
          role,
          kpis: {
            verifiedMeetings,
            pendingMeetings,
            openChores,
            balanceCents,
            unreadNotifications,
            checkedInThisWeek,
            unsignedRequiredDocs,
          },
        });
      }

      // Staff / Admin / Finance summary
      const [allUsers, allAttendance, allRequests, allInvoices, allIntakes, allCheckins] =
        await Promise.all([
          db.select().from(users),
          db.select().from(attendance),
          db.select().from(requests),
          db.select().from(invoices),
          db.select().from(intakeApplications),
          db.select({ id: checkins.id, userId: checkins.userId, weekOf: checkins.weekOf }).from(checkins),
        ]);

      const scopedResidents = allUsers.filter(
        (u) => u.role === 'resident' && (role !== 'manager' || u.houseId === me.houseId)
      );
      const scopedIds = new Set(scopedResidents.map((r) => r.id));

      const pendingMeetings = allAttendance.filter(
        (a) => a.status === 'pending' && (role !== 'manager' || a.houseId === me.houseId)
      ).length;
      const openRequests = allRequests.filter((r) => {
        if (r.status === 'resolved' || r.status === 'approved' || r.status === 'declined') return false;
        if (r.confidential && role !== 'admin') return false;
        if (role === 'manager' && r.houseId !== me.houseId) return false;
        return true;
      }).length;
      const openGrievances =
        role === 'admin'
          ? allRequests.filter((r) => r.confidential && r.status !== 'resolved').length
          : 0;
      const unreconciledInvoices = allInvoices.filter(
        (i) => i.status !== 'reconciled' && (role !== 'manager' || i.houseId === me.houseId)
      ).length;
      const pendingIntakes = allIntakes.filter(
        (i) => i.status !== 'approved' && (role !== 'manager' || i.preferredHouseId === me.houseId)
      ).length;
      const weeklyCheckinsCount = new Set(
        allCheckins.filter((c) => c.weekOf >= weekStart && scopedIds.has(c.userId)).map((c) => c.userId)
      ).size;

      return res.json({
        role,
        kpis: {
          residentCount: scopedResidents.length,
          pendingMeetings,
          openRequests,
          openGrievances,
          unreconciledInvoices,
          pendingIntakes,
          weeklyCheckinsCount,
        },
      });
    } catch (err) {
      console.error('GET /api/dashboard failed:', err);
      return res.status(500).json({ error: 'Unable to load dashboard.' });
    }
  });

  // Opt-in Member Directory (strictly displayName + houseName only — no email/cleanDate/rent)
  router.get('/directory', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const [allUsers, allHouses] = await Promise.all([
        db.select().from(users).where(eq(users.directoryOptIn, true)),
        db.select().from(houses),
      ]);
      const houseMap = new Map(allHouses.map((h) => [h.id, h.name]));
      return res.json({
        members: allUsers.map((u) => ({
          id: u.id,
          displayName: u.displayName,
          role: u.role,
          houseId: u.houseId,
          houseName: u.houseId ? houseMap.get(u.houseId) ?? 'Dry Ground' : 'Central Office',
        })),
      });
    } catch (err) {
      console.error('GET /api/directory failed:', err);
      return res.status(500).json({ error: 'Unable to load member directory.' });
    }
  });

  // Channels & Messages (Global, House-isolated, Private 1:1 DMs strictly participant-only)
  router.get('/channels', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const allChannels = await db.select().from(channels).orderBy(channels.id);
      const myDmLinks = await db
        .select()
        .from(channelMembers)
        .where(eq(channelMembers.userId, me.id));
      const myDmChannelIds = new Set(myDmLinks.map((m) => m.channelId));

      const visible = allChannels.filter((c) => {
        if (c.kind === 'global') return true;
        if (c.kind === 'house') {
          return me.role === 'admin' || c.houseId === me.houseId;
        }
        if (c.kind === 'dm') {
          return myDmChannelIds.has(c.id);
        }
        return false;
      });

      return res.json({ channels: visible });
    } catch (err) {
      console.error('GET /api/channels failed:', err);
      return res.status(500).json({ error: 'Unable to load channels.' });
    }
  });

  router.post('/channels/dm', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({ recipientId: z.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Recipient required.' });

    const me = req.dbUser!;
    const targetId = parsed.data.recipientId;
    if (targetId === me.id) return res.status(400).json({ error: 'Cannot DM yourself.' });

    try {
      const targetRows = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
      if (!targetRows.length) return res.status(404).json({ error: 'Member not found.' });
      const target = targetRows[0];

      const pair = [me.id, target.id].sort((a, b) => a - b);
      const slug = `dm-${pair[0]}-${pair[1]}`;
      const existing = await db.select().from(channels).where(eq(channels.slug, slug)).limit(1);
      if (existing.length) {
        return res.json({ channel: existing[0] });
      }

      const created = await db
        .insert(channels)
        .values({
          slug,
          name: `${me.displayName} & ${target.displayName}`,
          kind: 'dm',
          houseId: null,
        })
        .returning();

      await db.insert(channelMembers).values([
        { channelId: created[0].id, userId: me.id },
        { channelId: created[0].id, userId: target.id },
      ]);

      return res.status(201).json({ channel: created[0] });
    } catch (err) {
      console.error('POST /api/channels/dm failed:', err);
      return res.status(500).json({ error: 'Unable to start direct message.' });
    }
  });

  router.get('/channels/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    const channelId = Number(req.params.id);
    const me = req.dbUser!;
    try {
      const chanRows = await db.select().from(channels).where(eq(channels.id, channelId)).limit(1);
      if (!chanRows.length) return res.status(404).json({ error: 'Channel not found.' });
      const chan = chanRows[0];

      if (chan.kind === 'house' && me.role !== 'admin' && chan.houseId !== me.houseId) {
        return res.status(403).json({ error: 'House channel access is restricted to house residents.' });
      }
      if (chan.kind === 'dm') {
        const mem = await db
          .select()
          .from(channelMembers)
          .where(and(eq(channelMembers.channelId, channelId), eq(channelMembers.userId, me.id)))
          .limit(1);
        if (!mem.length) {
          return res.status(403).json({ error: 'Private messages are strictly visible only to participants.' });
        }
      }

      const msgs = await db
        .select({
          id: messages.id,
          channelId: messages.channelId,
          senderId: messages.senderId,
          body: messages.body,
          createdAt: messages.createdAt,
          senderName: users.displayName,
          senderRole: users.role,
        })
        .from(messages)
        .innerJoin(users, eq(messages.senderId, users.id))
        .where(eq(messages.channelId, channelId))
        .orderBy(messages.createdAt);

      return res.json({ messages: msgs });
    } catch (err) {
      console.error('GET messages failed:', err);
      return res.status(500).json({ error: 'Unable to load messages.' });
    }
  });

  router.post('/channels/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    const channelId = Number(req.params.id);
    const schema = z.object({ body: z.string().trim().min(1).max(2000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Message cannot be empty.' });

    const me = req.dbUser!;
    try {
      const chanRows = await db.select().from(channels).where(eq(channels.id, channelId)).limit(1);
      if (!chanRows.length) return res.status(404).json({ error: 'Channel not found.' });
      const chan = chanRows[0];

      if (chan.kind === 'house' && me.role !== 'admin' && chan.houseId !== me.houseId) {
        return res.status(403).json({ error: 'Forbidden for this house channel.' });
      }
      if (chan.kind === 'dm') {
        const mem = await db
          .select()
          .from(channelMembers)
          .where(and(eq(channelMembers.channelId, channelId), eq(channelMembers.userId, me.id)))
          .limit(1);
        if (!mem.length) return res.status(403).json({ error: 'Private DM access denied.' });
      }

      const inserted = await db
        .insert(messages)
        .values({ channelId, senderId: me.id, body: parsed.data.body })
        .returning();

      const payload = {
        ...inserted[0],
        senderName: me.displayName,
        senderRole: me.role,
      };
      broadcastMessage({ type: 'chat_message', channelId, message: payload });
      return res.status(201).json({ message: payload });
    } catch (err) {
      console.error('POST message failed:', err);
      return res.status(500).json({ error: 'Unable to send message.' });
    }
  });

  // Bulletin Board Notices
  router.get('/notices', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const rows = await db
        .select({
          id: notices.id,
          title: notices.title,
          body: notices.body,
          scope: notices.scope,
          houseId: notices.houseId,
          category: notices.category,
          pinned: notices.pinned,
          createdAt: notices.createdAt,
          authorName: users.displayName,
        })
        .from(notices)
        .innerJoin(users, eq(notices.authorId, users.id))
        .orderBy(desc(notices.pinned), desc(notices.createdAt));

      const filtered = rows.filter(
        (n) => n.scope === 'global' || me.role === 'admin' || n.houseId === me.houseId
      );
      return res.json({ notices: filtered });
    } catch (err) {
      console.error('GET /api/notices failed:', err);
      return res.status(500).json({ error: 'Unable to load notices.' });
    }
  });

  router.post('/notices', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    const schema = z.object({
      title: z.string().trim().min(3).max(160),
      body: z.string().trim().min(5).max(2000),
      scope: z.enum(['global', 'house']).default('house'),
      houseId: z.number().int().nullable().optional(),
      category: z.enum(['announcement', 'meeting', 'operations', 'urgent']).default('announcement'),
      pinned: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please complete title and details.' });

    const me = req.dbUser!;
    const effectiveScope = me.role === 'manager' ? 'house' : parsed.data.scope;
    const effectiveHouseId =
      effectiveScope === 'global' ? null : me.role === 'manager' ? me.houseId : parsed.data.houseId ?? me.houseId;

    try {
      const inserted = await db
        .insert(notices)
        .values({
          title: parsed.data.title,
          body: parsed.data.body,
          scope: effectiveScope,
          houseId: effectiveHouseId,
          category: parsed.data.category,
          pinned: parsed.data.pinned,
          authorId: me.id,
        })
        .returning();

      void notifyUsersByRole({
        roles: ['resident', 'manager'],
        houseId: effectiveScope === 'house' ? effectiveHouseId : null,
        excludeUserId: me.id,
        title: `House Notice: ${parsed.data.title}`,
        body: parsed.data.body.slice(0, 180),
        category: parsed.data.category === 'urgent' ? 'urgent' : 'notice',
        linkView: 'community',
      });

      return res.status(201).json({ notice: inserted[0] });
    } catch (err) {
      console.error('POST /api/notices failed:', err);
      return res.status(500).json({ error: 'Unable to publish notice.' });
    }
  });

  // Peer Rides & Carpools
  router.get('/rides', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const [allRides, allMembers, allUsers] = await Promise.all([
        db.select().from(rides).orderBy(desc(rides.createdAt)),
        db.select().from(rideMembers),
        db.select({ id: users.id, displayName: users.displayName }).from(users),
      ]);
      const userMap = new Map(allUsers.map((u) => [u.id, u.displayName]));

      const visible = allRides
        .filter((r) => r.visibility === 'all_houses' || me.role === 'admin' || r.houseId === me.houseId)
        .map((r) => {
          const riders = allMembers
            .filter((m) => m.rideId === r.id)
            .map((m) => ({ userId: m.userId, displayName: userMap.get(m.userId) ?? 'Resident' }));
          return {
            ...r,
            driverName: userMap.get(r.driverId) ?? 'Resident',
            riders,
            seatsRemaining: Math.max(0, r.seatsTotal - riders.length),
            joinedByMe: riders.some((x) => x.userId === me.id),
          };
        });

      return res.json({ rides: visible });
    } catch (err) {
      console.error('GET /api/rides failed:', err);
      return res.status(500).json({ error: 'Unable to load rides.' });
    }
  });

  router.post('/rides', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      rideKind: z.enum(['offer', 'request']).default('offer'),
      visibility: z.enum(['house_only', 'all_houses']).default('all_houses'),
      originArea: z.string().trim().min(2).max(160),
      destination: z.string().trim().min(2).max(180),
      departAt: z.string().trim().min(2).max(100),
      seatsTotal: z.number().int().min(1).max(7).default(3),
      notes: z.string().max(400).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please complete ride details.' });

    try {
      const me = req.dbUser!;
      const created = await db
        .insert(rides)
        .values({
          driverId: me.id,
          houseId: me.houseId,
          ...parsed.data,
        })
        .returning();

      void notifyUsersByRole({
        roles: ['resident', 'manager'],
        houseId: parsed.data.visibility === 'house_only' ? me.houseId : null,
        excludeUserId: me.id,
        title: parsed.data.rideKind === 'request' ? `Ride Requested by ${me.displayName}` : `Carpool Offer: ${parsed.data.destination}`,
        body: `${parsed.data.originArea} → ${parsed.data.destination} (${parsed.data.departAt})`,
        category: 'ride',
        linkView: 'community',
      });

      return res.status(201).json({ ride: created[0] });
    } catch (err) {
      console.error('POST /api/rides failed:', err);
      return res.status(500).json({ error: 'Unable to post ride.' });
    }
  });

  router.post('/rides/:id/join', requireAuth, async (req: AuthRequest, res) => {
    const rideId = Number(req.params.id);
    const me = req.dbUser!;
    try {
      const existingRide = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
      if (!existingRide.length) return res.status(404).json({ error: 'Ride not found.' });
      const currentMembers = await db.select().from(rideMembers).where(eq(rideMembers.rideId, rideId));
      const already = currentMembers.find((m) => m.userId === me.id);
      if (already) {
        await db.delete(rideMembers).where(eq(rideMembers.id, already.id));
        if (existingRide[0].driverId !== me.id) {
          void createUserNotification({
            userId: existingRide[0].driverId,
            title: 'Ride Seat Updated',
            body: `${me.displayName} released their seat for ${existingRide[0].destination}.`,
            category: 'ride',
            linkView: 'community',
          });
        }
        return res.json({ joined: false });
      }
      if (currentMembers.length >= existingRide[0].seatsTotal) {
        return res.status(400).json({ error: 'All seats are already taken.' });
      }
      await db.insert(rideMembers).values({ rideId, userId: me.id });
      if (existingRide[0].driverId !== me.id) {
        void createUserNotification({
          userId: existingRide[0].driverId,
          title: 'Ride Seat Claimed',
          body: `${me.displayName} joined your ride to ${existingRide[0].destination} (${existingRide[0].departAt}).`,
          category: 'ride',
          linkView: 'community',
        });
      }
      return res.json({ joined: true });
    } catch (err) {
      console.error('POST /api/rides/:id/join failed:', err);
      return res.status(500).json({ error: 'Unable to update ride seat.' });
    }
  });

  // Documents, E-Signatures, Admin Publish, and Signed PDF Packet Download
  router.get('/documents', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const [allDocs, allAcks, allUsers] = await Promise.all([
        db.select().from(documents).orderBy(desc(documents.createdAt)),
        db.select().from(acknowledgements),
        db.select({ id: users.id, displayName: users.displayName }).from(users),
      ]);
      const userMap = new Map(allUsers.map((u) => [u.id, u.displayName]));

      const visible = allDocs
        .filter((d) => d.status === 'published' || me.role === 'admin' || me.role === 'manager')
        .map((d) => {
          const myAck = allAcks.find((a) => a.documentId === d.id && a.userId === me.id) ?? null;
          const docSigners =
            me.role === 'admin' || me.role === 'manager'
              ? allAcks
                  .filter((a) => a.documentId === d.id)
                  .map((a) => ({
                    id: a.id,
                    userId: a.userId,
                    signerName: a.typedName || userMap.get(a.userId) || 'Resident',
                    signedAt: a.signedAt,
                    sha256Hash: a.sha256Hash,
                  }))
              : [];
          return {
            ...d,
            myAcknowledgement: myAck
              ? {
                  id: myAck.id,
                  typedName: myAck.typedName,
                  signedAt: myAck.signedAt,
                  sha256Hash: myAck.sha256Hash,
                  includeIdInPacket: myAck.includeIdInPacket,
                }
              : null,
            signerCount: allAcks.filter((a) => a.documentId === d.id).length,
            signers: docSigners,
          };
        });

      return res.json({ documents: visible });
    } catch (err) {
      console.error('GET /api/documents failed:', err);
      return res.status(500).json({ error: 'Unable to load documents.' });
    }
  });

  router.post('/documents', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    const schema = z.object({
      title: z.string().trim().min(3).max(160),
      version: z.string().trim().min(1).max(40),
      category: z.enum(['handbook', 'rules', 'agreement', 'policy']).default('policy'),
      summary: z.string().trim().min(4).max(400),
      contentMarkdown: z.string().trim().min(10).max(20000),
      requiresSignature: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please complete all document fields.' });

    try {
      const slug = parsed.data.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 50);
      const created = await db
        .insert(documents)
        .values({
          slug,
          ...parsed.data,
          status: 'draft',
        })
        .returning();
      return res.status(201).json({ document: created[0] });
    } catch (err) {
      console.error('POST /api/documents failed:', err);
      return res.status(500).json({ error: 'Unable to create document draft.' });
    }
  });

  router.post('/documents/:id/publish', requireAuth, async (req: AuthRequest, res) => {
    const me = req.dbUser!;
    if (!canPublishDocument(me.role as UserRole)) {
      return res.status(403).json({ error: 'Only Administrators can publish official documents.' });
    }
    const docId = Number(req.params.id);
    try {
      const target = await db.select().from(documents).where(eq(documents.id, docId)).limit(1);
      if (!target.length) return res.status(404).json({ error: 'Document not found.' });

      await db
        .update(documents)
        .set({ status: 'superseded' })
        .where(and(eq(documents.slug, target[0].slug), eq(documents.status, 'published')));

      const updated = await db
        .update(documents)
        .set({ status: 'published', publishedById: me.id, publishedAt: new Date() })
        .where(eq(documents.id, docId))
        .returning();

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'DOCUMENT_PUBLISHED',
        targetType: 'document',
        targetId: docId,
        summary: `Published ${updated[0].title} (${updated[0].version})`,
      });
      return res.json({ document: updated[0] });
    } catch (err) {
      console.error('POST /api/documents/:id/publish failed:', err);
      return res.status(500).json({ error: 'Unable to publish document.' });
    }
  });

  router.post('/documents/:id/ack', requireAuth, async (req: AuthRequest, res) => {
    const docId = Number(req.params.id);
    const schema = z.object({
      typedName: z.string().trim().min(2).max(120),
      signatureDataUrl: z.string().min(20).max(500000),
      consentChecked: z.literal(true),
      includeIdInPacket: z.boolean().optional().default(false),
      sectionInitials: z.record(z.string(), z.string().max(6)).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please type your full name, draw your signature, and check consent.' });
    }
    try {
      const me = req.dbUser!;
      const docRows = await db.select().from(documents).where(eq(documents.id, docId)).limit(1);
      if (!docRows.length || docRows[0].status !== 'published') {
        return res.status(404).json({ error: 'Published document not found.' });
      }
      const signedAt = new Date();
      const initialsDigest = parsed.data.sectionInitials
        ? JSON.stringify(parsed.data.sectionInitials)
        : '';
      const sha256Hash = computeSha256(
        `${docId}|${me.id}|${parsed.data.typedName}|${signedAt.toISOString()}|${initialsDigest}|${parsed.data.signatureDataUrl.slice(0, 200)}`
      );

      const existing = await db
        .select()
        .from(acknowledgements)
        .where(and(eq(acknowledgements.documentId, docId), eq(acknowledgements.userId, me.id)))
        .limit(1);

      let ack;
      if (existing.length) {
        const upd = await db
          .update(acknowledgements)
          .set({
            typedName: parsed.data.typedName,
            signatureDataUrl: parsed.data.signatureDataUrl,
            consentChecked: true,
            includeIdInPacket: parsed.data.includeIdInPacket,
            sha256Hash,
            signedAt,
          })
          .where(eq(acknowledgements.id, existing[0].id))
          .returning();
        ack = upd[0];
      } else {
        const ins = await db
          .insert(acknowledgements)
          .values({
            documentId: docId,
            userId: me.id,
            typedName: parsed.data.typedName,
            signatureDataUrl: parsed.data.signatureDataUrl,
            consentChecked: true,
            includeIdInPacket: parsed.data.includeIdInPacket,
            sha256Hash,
            signedAt,
          })
          .returning();
        ack = ins[0];
      }

      // Persist per-section initials JSON securely for signed PDF packet generation
      if (parsed.data.sectionInitials && Object.keys(parsed.data.sectionInitials).length > 0) {
        const initialsJson = JSON.stringify(parsed.data.sectionInitials);
        const initialsB64 = Buffer.from(initialsJson, 'utf8').toString('base64');
        await db.insert(privateUploads).values({
          userId: me.id,
          kind: 'doc_initials',
          fileName: `ack-initials-${ack.id}.json`,
          mimeType: 'application/json',
          sizeBytes: Buffer.byteLength(initialsJson, 'utf8'),
          dataBase64: initialsB64,
          sha256Hash: computeSha256(initialsJson),
        });
      }

      // Mark any pending intake rulesSigned = true
      await db
        .update(intakeApplications)
        .set({ rulesSigned: true })
        .where(eq(intakeApplications.userId, me.id));

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'DOCUMENT_SIGNED',
        targetType: 'document',
        targetId: docId,
        summary: `${parsed.data.typedName} e-signed ${docRows[0].title} (${docRows[0].version})`,
      });

      void notifyUsersByRole({
        roles: ['admin', 'manager'],
        houseId: me.houseId,
        excludeUserId: me.id,
        title: 'Handbook E-Signed',
        body: `${parsed.data.typedName} completed & e-signed ${docRows[0].title}.`,
        category: 'intake',
        linkView: 'intake',
      });

      return res.status(201).json({ acknowledgement: ack });
    } catch (err) {
      console.error('POST /api/documents/:id/ack failed:', err);
      return res.status(500).json({ error: 'Unable to save e-signature.' });
    }
  });

  router.get('/documents/:id/signed-packet', requireAuth, async (req: AuthRequest, res) => {
    const docId = Number(req.params.id);
    const me = req.dbUser!;
    const targetUserId =
      req.query.userId && (me.role === 'admin' || me.role === 'manager')
        ? Number(req.query.userId)
        : me.id;

    try {
      const [docRows, ackRows, userRows] = await Promise.all([
        db.select().from(documents).where(eq(documents.id, docId)).limit(1),
        db
          .select()
          .from(acknowledgements)
          .where(and(eq(acknowledgements.documentId, docId), eq(acknowledgements.userId, targetUserId)))
          .limit(1),
        db.select().from(users).where(eq(users.id, targetUserId)).limit(1),
      ]);

      if (!docRows.length || !ackRows.length || !userRows.length) {
        return res.status(404).json({ error: 'Signed packet not found.' });
      }
      const signer = userRows[0];
      if (me.role === 'manager' && !canAccessHouseScope('manager', me.houseId, signer.houseId)) {
        return res.status(403).json({ error: 'House managers may only download packets for their assigned house.' });
      }

      let houseName = 'Greater Nashville Residence';
      if (signer.houseId) {
        const h = await db.select().from(houses).where(eq(houses.id, signer.houseId)).limit(1);
        if (h.length) houseName = `${h[0].name} (${h[0].address})`;
      }

      let idUpload = null;
      if (ackRows[0].includeIdInPacket) {
        const up = await db
          .select()
          .from(privateUploads)
          .where(and(eq(privateUploads.userId, targetUserId), eq(privateUploads.kind, 'photo_id')))
          .orderBy(desc(privateUploads.createdAt))
          .limit(1);
        if (up.length) idUpload = up[0];
      }

      let sectionInitials: Record<string, string> | null = null;
      const initUpload = await db
        .select()
        .from(privateUploads)
        .where(
          and(
            eq(privateUploads.userId, targetUserId),
            eq(privateUploads.kind, 'doc_initials'),
            eq(privateUploads.fileName, `ack-initials-${ackRows[0].id}.json`)
          )
        )
        .orderBy(desc(privateUploads.createdAt))
        .limit(1);
      if (initUpload.length) {
        try {
          sectionInitials = JSON.parse(Buffer.from(initUpload[0].dataBase64, 'base64').toString('utf8'));
        } catch {
          sectionInitials = null;
        }
      }

      const pdfBytes = await generateSignedPacketPdf({
        documentTitle: docRows[0].title,
        documentVersion: docRows[0].version,
        documentSummary: docRows[0].summary,
        contentMarkdown: docRows[0].contentMarkdown,
        signerName: ackRows[0].typedName,
        signerEmail: signer.email,
        houseName,
        signedAtIso: ackRows[0].signedAt.toISOString(),
        signatureDataUrl: ackRows[0].signatureDataUrl,
        sha256Hash: ackRows[0].sha256Hash,
        sectionInitials,
        includeId: ackRows[0].includeIdInPacket,
        idUpload,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="DryGround-Signed-${docRows[0].slug}-v${docRows[0].version.replace(/[^a-z0-9.-]/gi, '')}.pdf"`
      );
      return res.send(Buffer.from(pdfBytes));
    } catch (err) {
      console.error('GET signed packet failed:', err);
      return res.status(500).json({ error: 'Unable to generate signed PDF packet.' });
    }
  });

  // Private Uploads (Photo ID / Attendance Proof / Rent Receipt) with magic-byte validation
  router.get('/uploads', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const rows = await db
        .select({
          id: privateUploads.id,
          userId: privateUploads.userId,
          kind: privateUploads.kind,
          fileName: privateUploads.fileName,
          mimeType: privateUploads.mimeType,
          sizeBytes: privateUploads.sizeBytes,
          sha256Hash: privateUploads.sha256Hash,
          createdAt: privateUploads.createdAt,
        })
        .from(privateUploads)
        .where(eq(privateUploads.userId, me.id))
        .orderBy(desc(privateUploads.createdAt));
      return res.json({
        uploads: rows.filter((u) => u.kind !== 'doc_initials' && u.kind !== 'push_subscription'),
      });
    } catch (err) {
      console.error('GET /api/uploads failed:', err);
      return res.status(500).json({ error: 'Unable to load private files.' });
    }
  });

  // Protected preview endpoint for owners and authorized staff/finance
  router.get('/uploads/:id/preview', requireAuth, async (req: AuthRequest, res) => {
    const uploadId = Number(req.params.id);
    if (!Number.isFinite(uploadId) || uploadId <= 0) {
      return res.status(400).json({ error: 'Invalid upload ID.' });
    }
    try {
      const me = req.dbUser!;
      const rows = await db.select().from(privateUploads).where(eq(privateUploads.id, uploadId)).limit(1);
      if (!rows.length || rows[0].kind === 'push_subscription') {
        return res.status(404).json({ error: 'File not found.' });
      }
      const file = rows[0];

      const isOwner = file.userId === me.id;
      let allowed = isOwner || me.role === 'admin';
      if (!allowed && me.role === 'finance' && file.kind === 'rent_receipt') {
        allowed = true;
      }
      if (!allowed && me.role === 'manager' && (file.kind === 'attendance_sheet' || file.kind === 'photo_id')) {
        const ownerRows = await db.select().from(users).where(eq(users.id, file.userId)).limit(1);
        if (ownerRows.length && ownerRows[0].houseId === me.houseId) {
          allowed = true;
        }
      }

      if (!allowed) {
        return res.status(403).json({ error: 'You do not have permission to view this private file.' });
      }

      return res.json({
        upload: {
          id: file.id,
          kind: file.kind,
          fileName: file.fileName,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          sha256Hash: file.sha256Hash,
          dataUrl: `data:${file.mimeType};base64,${file.dataBase64}`,
          createdAt: file.createdAt,
        },
      });
    } catch (err) {
      console.error('GET /api/uploads/:id/preview failed:', err);
      return res.status(500).json({ error: 'Unable to preview private file.' });
    }
  });

  router.post('/uploads', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      kind: z.enum(['photo_id', 'attendance_sheet', 'rent_receipt', 'other']),
      fileName: z.string().trim().min(1).max(160),
      mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'image/webp']),
      dataBase64: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Only PDF, PNG, JPG, or WEBP files up to 8 MB are allowed.' });
    }

    const cleanB64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');
    if (!validateUploadMagicBytes(parsed.data.mimeType, buf)) {
      return res.status(400).json({ error: 'File signature failed validation. Upload a valid PDF, PNG, JPG, or WEBP under 8 MB.' });
    }

    try {
      const me = req.dbUser!;
      const safeName = parsed.data.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const created = await db
        .insert(privateUploads)
        .values({
          userId: me.id,
          kind: parsed.data.kind,
          fileName: safeName,
          mimeType: parsed.data.mimeType,
          sizeBytes: buf.length,
          dataBase64: cleanB64,
          sha256Hash: computeSha256(buf),
        })
        .returning({
          id: privateUploads.id,
          kind: privateUploads.kind,
          fileName: privateUploads.fileName,
          mimeType: privateUploads.mimeType,
          sizeBytes: privateUploads.sizeBytes,
          sha256Hash: privateUploads.sha256Hash,
          createdAt: privateUploads.createdAt,
        });

      return res.status(201).json({ upload: created[0] });
    } catch (err) {
      console.error('POST /api/uploads failed:', err);
      return res.status(500).json({ error: 'Unable to store private file.' });
    }
  });

  // Intake Applications
  router.get('/intake', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const all = await db.select().from(intakeApplications).orderBy(desc(intakeApplications.createdAt));
      const allHouses = await db.select().from(houses);
      const houseMap = new Map(allHouses.map((h) => [h.id, h.name]));

      const visible = all
        .filter((item) => {
          if (me.role === 'admin') return true;
          if (me.role === 'manager') return item.preferredHouseId === me.houseId;
          return item.userId === me.id;
        })
        .map((item) => ({
          ...item,
          preferredHouseName: item.preferredHouseId ? houseMap.get(item.preferredHouseId) ?? 'Any House' : 'Any House',
        }));

      return res.json({ intakes: visible });
    } catch (err) {
      console.error('GET /api/intake failed:', err);
      return res.status(500).json({ error: 'Unable to load intake applications.' });
    }
  });

  router.post('/intake', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      preferredHouseId: z.number().int().positive().nullable().optional(),
      fullName: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(7).max(40),
      emergencyContactName: z.string().trim().min(2).max(120),
      emergencyContactPhone: z.string().trim().min(7).max(40),
      employmentStatus: z.string().trim().min(2).max(160),
      hasValidPhotoId: z.boolean(),
      idUploadId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please complete all required intake fields.' });
    }

    try {
      const me = req.dbUser!;
      const created = await db
        .insert(intakeApplications)
        .values({
          userId: me.id,
          preferredHouseId: parsed.data.preferredHouseId ?? me.houseId,
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          emergencyContactName: parsed.data.emergencyContactName,
          emergencyContactPhone: parsed.data.emergencyContactPhone,
          employmentStatus: parsed.data.employmentStatus,
          hasValidPhotoId: parsed.data.hasValidPhotoId,
          idUploadId: parsed.data.idUploadId ?? null,
          status: 'submitted',
        })
        .returning();

      await db
        .update(users)
        .set({
          phone: parsed.data.phone,
          emergencyContactName: parsed.data.emergencyContactName,
          emergencyContactPhone: parsed.data.emergencyContactPhone,
          employmentStatus: parsed.data.employmentStatus,
        })
        .where(eq(users.id, me.id));

      return res.status(201).json({ intake: created[0] });
    } catch (err) {
      console.error('POST /api/intake failed:', err);
      return res.status(500).json({ error: 'Unable to submit intake application.' });
    }
  });

  router.patch('/intake/:id/review', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    const intakeId = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['under_review', 'approved', 'needs_followup']),
      drugScreenVerified: z.boolean().optional(),
      reviewNotes: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid intake review status.' });

    try {
      const me = req.dbUser!;
      const rows = await db.select().from(intakeApplications).where(eq(intakeApplications.id, intakeId)).limit(1);
      if (!rows.length) return res.status(404).json({ error: 'Intake record not found.' });
      if (me.role === 'manager' && rows[0].preferredHouseId !== me.houseId) {
        return res.status(403).json({ error: 'Managers may only review intakes for their house.' });
      }

      const updated = await db
        .update(intakeApplications)
        .set({
          status: parsed.data.status,
          drugScreenVerified: parsed.data.drugScreenVerified ?? rows[0].drugScreenVerified,
          reviewNotes: parsed.data.reviewNotes ?? rows[0].reviewNotes,
          reviewerId: me.id,
          reviewedAt: new Date(),
        })
        .where(eq(intakeApplications.id, intakeId))
        .returning();

      if (parsed.data.status === 'approved') {
        await db.update(users).set({ status: 'active' }).where(eq(users.id, rows[0].userId));
      }

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'INTAKE_REVIEWED',
        targetType: 'intake',
        targetId: intakeId,
        summary: `Marked intake for ${rows[0].fullName} as ${parsed.data.status}`,
      });

      return res.json({ intake: updated[0] });
    } catch (err) {
      console.error('PATCH /api/intake/:id/review failed:', err);
      return res.status(500).json({ error: 'Unable to update intake review.' });
    }
  });

  // Meetings Attendance Logging & Staff Verification (GPS Geocoded + Chairperson Signature + SHA-256 Proof)
  router.get('/attendance', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const rows = await db
        .select({
          id: attendance.id,
          userId: attendance.userId,
          houseId: attendance.houseId,
          fellowship: attendance.fellowship,
          meetingName: attendance.meetingName,
          location: attendance.location,
          meetingDate: attendance.meetingDate,
          meetingTime: attendance.meetingTime,
          topicOrSpeaker: attendance.topicOrSpeaker,
          chairName: attendance.chairName,
          proofUploadId: attendance.proofUploadId,
          status: attendance.status,
          verifiedAt: attendance.verifiedAt,
          createdAt: attendance.createdAt,
          residentName: users.displayName,
        })
        .from(attendance)
        .innerJoin(users, eq(attendance.userId, users.id))
        .orderBy(desc(attendance.meetingDate), desc(attendance.createdAt));

      const filtered = rows
        .filter((a) => {
          if (me.role === 'admin') return true;
          if (me.role === 'manager') return a.houseId === me.houseId;
          return a.userId === me.id;
        })
        .map((a) => {
          const { topic, proof } = parseAttendanceTopic(a.topicOrSpeaker);
          return {
            ...a,
            topicOrSpeaker: topic,
            verificationHash: proof?.verificationHash ?? null,
            gpsLat: proof?.gpsLat ?? null,
            gpsLng: proof?.gpsLng ?? null,
            distanceMiles: proof?.distanceMiles ?? null,
            hasChairSignature: proof?.hasChairSignature ?? Boolean(a.proofUploadId),
            isSundayHouseMeeting: proof?.isSundayHouseMeeting ?? false,
          };
        });
      return res.json({ attendance: filtered });
    } catch (err) {
      console.error('GET /api/attendance failed:', err);
      return res.status(500).json({ error: 'Unable to load meeting logs.' });
    }
  });

  router.post('/attendance', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      fellowship: z.enum(['AA', 'NA', 'CA', 'Other']),
      meetingName: z.string().trim().min(2).max(160),
      location: z.string().trim().min(2).max(200),
      meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      meetingTime: z.string().trim().min(2).max(40),
      topicOrSpeaker: z.string().max(160).optional().default(''),
      chairName: z.string().max(100).optional().default(''),
      proofUploadId: z.number().int().positive().nullable().optional(),
      gpsLat: z.number().min(-90).max(90).nullable().optional(),
      gpsLng: z.number().min(-180).max(180).nullable().optional(),
      distanceMiles: z.number().min(0).max(500).nullable().optional(),
      chairSignatureDataUrl: z.string().max(500000).nullable().optional(),
      isSundayHouseMeeting: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please complete meeting name, location, date, and time.' });

    try {
      const me = req.dbUser!;
      let resolvedProofUploadId = parsed.data.proofUploadId ?? null;
      let sigDigestSource = '';

      if (parsed.data.chairSignatureDataUrl && parsed.data.chairSignatureDataUrl.startsWith('data:image/png;base64,')) {
        const cleanB64 = parsed.data.chairSignatureDataUrl.replace(/^data:image\/png;base64,/, '');
        const buf = Buffer.from(cleanB64, 'base64');
        if (validateUploadMagicBytes('image/png', buf)) {
          const uploadedSig = await db
            .insert(privateUploads)
            .values({
              userId: me.id,
              kind: 'attendance_sheet',
              fileName: `chair-sig-${parsed.data.meetingDate}-${Date.now()}.png`,
              mimeType: 'image/png',
              sizeBytes: buf.length,
              dataBase64: cleanB64,
              sha256Hash: computeSha256(buf),
            })
            .returning({ id: privateUploads.id, sha256Hash: privateUploads.sha256Hash });
          resolvedProofUploadId = uploadedSig[0].id;
          sigDigestSource = uploadedSig[0].sha256Hash;
        }
      }

      const capturedAt = new Date().toISOString();
      const gpsLat = typeof parsed.data.gpsLat === 'number' ? Number(parsed.data.gpsLat.toFixed(6)) : null;
      const gpsLng = typeof parsed.data.gpsLng === 'number' ? Number(parsed.data.gpsLng.toFixed(6)) : null;
      const distanceMiles =
        typeof parsed.data.distanceMiles === 'number' ? Number(parsed.data.distanceMiles.toFixed(2)) : null;

      const verificationHash = computeSha256(
        [
          me.id,
          parsed.data.fellowship,
          parsed.data.meetingName,
          parsed.data.location,
          parsed.data.meetingDate,
          parsed.data.meetingTime,
          parsed.data.chairName || 'none',
          gpsLat ?? 'no-gps',
          gpsLng ?? 'no-gps',
          sigDigestSource || 'no-sig',
          capturedAt,
        ].join('|')
      );

      const proofMeta: AttendanceProofMeta = {
        verificationHash,
        gpsLat,
        gpsLng,
        distanceMiles,
        hasChairSignature: Boolean(sigDigestSource),
        isSundayHouseMeeting: parsed.data.isSundayHouseMeeting,
        capturedAt,
      };

      // Always starts as 'pending' — staff reviews GPS + signature hash before approving
      const created = await db
        .insert(attendance)
        .values({
          userId: me.id,
          houseId: me.houseId,
          fellowship: parsed.data.fellowship,
          meetingName: parsed.data.meetingName,
          location: parsed.data.location,
          meetingDate: parsed.data.meetingDate,
          meetingTime: parsed.data.meetingTime,
          topicOrSpeaker: encodeAttendanceTopic(parsed.data.topicOrSpeaker || '', proofMeta),
          chairName: parsed.data.chairName || '',
          proofUploadId: resolvedProofUploadId,
          status: 'pending',
        })
        .returning();

      void notifyUsersByRole({
        roles: ['manager', 'admin'],
        houseId: me.houseId,
        excludeUserId: me.id,
        title: parsed.data.isSundayHouseMeeting ? 'Sunday House Meeting Check-In' : 'Meeting Check-In Awaiting Verification',
        body: `${me.displayName} checked in to ${parsed.data.meetingName}${gpsLat !== null ? ' (GPS + Hash)' : ''}.`,
        category: 'attendance',
        linkView: 'meetings',
      });

      return res.status(201).json({
        entry: {
          ...created[0],
          topicOrSpeaker: parsed.data.topicOrSpeaker || '',
          ...proofMeta,
        },
      });
    } catch (err) {
      console.error('POST /api/attendance failed:', err);
      return res.status(500).json({ error: 'Unable to log meeting attendance.' });
    }
  });

  router.patch('/attendance/:id/verify', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    const entryId = Number(req.params.id);
    const schema = z.object({ status: z.enum(['verified', 'needs_review']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid verification status.' });

    try {
      const me = req.dbUser!;
      const rows = await db.select().from(attendance).where(eq(attendance.id, entryId)).limit(1);
      if (!rows.length) return res.status(404).json({ error: 'Attendance record not found.' });
      if (me.role === 'manager' && rows[0].houseId !== me.houseId) {
        return res.status(403).json({ error: 'House managers may only verify meetings in their assigned house.' });
      }

      const updated = await db
        .update(attendance)
        .set({
          status: parsed.data.status,
          verifiedById: me.id,
          verifiedAt: new Date(),
        })
        .where(eq(attendance.id, entryId))
        .returning();

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'ATTENDANCE_VERIFIED',
        targetType: 'attendance',
        targetId: entryId,
        summary: `Marked meeting "${rows[0].meetingName}" as ${parsed.data.status}`,
      });

      void createUserNotification({
        userId: rows[0].userId,
        title: parsed.data.status === 'verified' ? 'Meeting Verified' : 'Meeting Needs Follow-Up',
        body: `${me.displayName} marked "${rows[0].meetingName}" as ${parsed.data.status === 'verified' ? 'Verified' : 'Needs Review'}.`,
        category: 'attendance',
        linkView: 'meetings',
      });

      return res.json({ entry: updated[0] });
    } catch (err) {
      console.error('PATCH /api/attendance/:id/verify failed:', err);
      return res.status(500).json({ error: 'Unable to update attendance verification.' });
    }
  });

  // Chores / Household Responsibilities
  router.get('/chores', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const rows = await db
        .select({
          id: chores.id,
          houseId: chores.houseId,
          assigneeId: chores.assigneeId,
          title: chores.title,
          area: chores.area,
          dueDate: chores.dueDate,
          status: chores.status,
          completedAt: chores.completedAt,
          assigneeName: users.displayName,
        })
        .from(chores)
        .innerJoin(users, eq(chores.assigneeId, users.id))
        .orderBy(chores.dueDate);

      const filtered = rows.filter((c) => {
        if (me.role === 'admin') return true;
        if (me.role === 'manager') return c.houseId === me.houseId;
        return c.assigneeId === me.id;
      });
      return res.json({ chores: filtered });
    } catch (err) {
      console.error('GET /api/chores failed:', err);
      return res.status(500).json({ error: 'Unable to load chores.' });
    }
  });

  router.post('/chores', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    const schema = z.object({
      assigneeId: z.number().int().positive(),
      title: z.string().trim().min(2).max(160),
      area: z.string().trim().min(2).max(80),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please complete chore fields.' });

    try {
      const me = req.dbUser!;
      const target = await db.select().from(users).where(eq(users.id, parsed.data.assigneeId)).limit(1);
      if (!target.length || !target[0].houseId) return res.status(404).json({ error: 'Resident not found.' });
      if (me.role === 'manager' && target[0].houseId !== me.houseId) {
        return res.status(403).json({ error: 'Cannot assign chores outside your house.' });
      }
      const created = await db
        .insert(chores)
        .values({
          houseId: target[0].houseId,
          assigneeId: target[0].id,
          title: parsed.data.title,
          area: parsed.data.area,
          dueDate: parsed.data.dueDate,
          assignedById: me.id,
        })
        .returning();
      return res.status(201).json({ chore: created[0] });
    } catch (err) {
      console.error('POST /api/chores failed:', err);
      return res.status(500).json({ error: 'Unable to assign chore.' });
    }
  });

  router.patch('/chores/:id/complete', requireAuth, async (req: AuthRequest, res) => {
    const choreId = Number(req.params.id);
    const me = req.dbUser!;
    try {
      const rows = await db.select().from(chores).where(eq(chores.id, choreId)).limit(1);
      if (!rows.length) return res.status(404).json({ error: 'Chore not found.' });
      const chore = rows[0];
      if (
        me.role === 'resident' &&
        chore.assigneeId !== me.id
      ) {
        return res.status(403).json({ error: 'You can only update your own assigned chores.' });
      }
      if (me.role === 'manager' && chore.houseId !== me.houseId) {
        return res.status(403).json({ error: 'Forbidden outside your assigned house.' });
      }
      const nextStatus = chore.status === 'completed' ? 'open' : 'completed';
      const updated = await db
        .update(chores)
        .set({ status: nextStatus, completedAt: nextStatus === 'completed' ? new Date() : null })
        .where(eq(chores.id, choreId))
        .returning();
      return res.json({ chore: updated[0] });
    } catch (err) {
      console.error('PATCH /api/chores/:id/complete failed:', err);
      return res.status(500).json({ error: 'Unable to update chore.' });
    }
  });

  // Weekly 16-Question Private Check-Ins (strictly private to author!)
  router.get('/checkins', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const rows = await db
        .select()
        .from(checkins)
        .where(eq(checkins.userId, me.id))
        .orderBy(desc(checkins.createdAt));
      return res.json({ checkins: rows });
    } catch (err) {
      console.error('GET /api/checkins failed:', err);
      return res.status(500).json({ error: 'Unable to load private check-ins.' });
    }
  });

  router.post('/checkins', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      weekOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      moodScore: z.number().int().min(1).max(5).default(4),
      answers: z.record(z.string(), z.string()),
      privateSummaryNote: z.string().max(1000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please answer your weekly check-in prompts.' });

    try {
      const me = req.dbUser!;
      const created = await db
        .insert(checkins)
        .values({
          userId: me.id,
          weekOf: parsed.data.weekOf || getStartOfCurrentWeekIso(),
          moodScore: parsed.data.moodScore,
          answersJson: parsed.data.answers,
          privateSummaryNote: parsed.data.privateSummaryNote,
        })
        .returning();
      return res.status(201).json({ checkin: created[0] });
    } catch (err) {
      console.error('POST /api/checkins failed:', err);
      return res.status(500).json({ error: 'Unable to save weekly check-in.' });
    }
  });

  // Requests & Confidential Grievances (Confidential Grievances strictly hidden from House Managers!)
  router.get('/requests', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const rows = await db
        .select({
          id: requests.id,
          userId: requests.userId,
          houseId: requests.houseId,
          kind: requests.kind,
          confidential: requests.confidential,
          subject: requests.subject,
          details: requests.details,
          metadataJson: requests.metadataJson,
          status: requests.status,
          staffResponse: requests.staffResponse,
          createdAt: requests.createdAt,
          updatedAt: requests.updatedAt,
          residentName: users.displayName,
        })
        .from(requests)
        .innerJoin(users, eq(requests.userId, users.id))
        .orderBy(desc(requests.createdAt));

      const visible = rows.filter((r) => {
        if (r.confidential) {
          return canViewConfidentialGrievance(me.role as UserRole, r.userId === me.id);
        }
        if (me.role === 'admin') return true;
        if (me.role === 'manager') return r.houseId === me.houseId;
        return r.userId === me.id;
      });

      return res.json({ requests: visible });
    } catch (err) {
      console.error('GET /api/requests failed:', err);
      return res.status(500).json({ error: 'Unable to load requests.' });
    }
  });

  router.post('/requests', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      kind: z.enum(['maintenance', 'overnight_pass', 'support', 'feedback', 'grievance']),
      subject: z.string().trim().min(3).max(160),
      details: z.string().trim().min(5).max(3000),
      metadata: z.record(z.string(), z.string()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please enter a subject and details.' });

    try {
      const me = req.dbUser!;
      const isConfidential = parsed.data.kind === 'grievance';
      const created = await db
        .insert(requests)
        .values({
          userId: me.id,
          houseId: me.houseId,
          kind: parsed.data.kind,
          confidential: isConfidential,
          subject: parsed.data.subject,
          details: parsed.data.details,
          metadataJson: parsed.data.metadata ?? null,
          status: 'open',
        })
        .returning();

      if (isConfidential) {
        await recordAuditLog({
          actorId: me.id,
          actorName: me.displayName,
          actorRole: me.role,
          action: 'CONFIDENTIAL_GRIEVANCE_FILED',
          targetType: 'request',
          targetId: created[0].id,
          summary: 'Confidential grievance routed directly to Central Administration',
        });
      }

      return res.status(201).json({ request: created[0] });
    } catch (err) {
      console.error('POST /api/requests failed:', err);
      return res.status(500).json({ error: 'Unable to submit request.' });
    }
  });

  router.patch('/requests/:id', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    const requestId = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['open', 'in_review', 'approved', 'resolved', 'declined']),
      staffResponse: z.string().max(2000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status update.' });

    try {
      const me = req.dbUser!;
      const rows = await db.select().from(requests).where(eq(requests.id, requestId)).limit(1);
      if (!rows.length) return res.status(404).json({ error: 'Request not found.' });
      const target = rows[0];

      if (target.confidential && me.role !== 'admin') {
        return res.status(403).json({ error: 'Confidential grievances are restricted to Central Administrators.' });
      }
      if (me.role === 'manager' && target.houseId !== me.houseId) {
        return res.status(403).json({ error: 'Forbidden outside your assigned house.' });
      }

      const updated = await db
        .update(requests)
        .set({
          status: parsed.data.status,
          staffResponse: parsed.data.staffResponse ?? target.staffResponse,
          handledById: me.id,
          updatedAt: new Date(),
        })
        .where(eq(requests.id, requestId))
        .returning();

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'REQUEST_UPDATED',
        targetType: 'request',
        targetId: requestId,
        summary: `Updated ${target.kind} #${requestId} to ${parsed.data.status}`,
      });

      return res.json({ request: updated[0] });
    } catch (err) {
      console.error('PATCH /api/requests/:id failed:', err);
      return res.status(500).json({ error: 'Unable to update request.' });
    }
  });

  // Rent Invoices & Venmo Screenshot / External Reconciliation Ledger
  router.get('/invoices', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const rows = await db
        .select({
          id: invoices.id,
          userId: invoices.userId,
          houseId: invoices.houseId,
          label: invoices.label,
          amountCents: invoices.amountCents,
          dueDate: invoices.dueDate,
          status: invoices.status,
          reportedMethod: invoices.reportedMethod,
          reportedReference: invoices.reportedReference,
          reportedAt: invoices.reportedAt,
          reconciledAt: invoices.reconciledAt,
          residentName: users.displayName,
        })
        .from(invoices)
        .innerJoin(users, eq(invoices.userId, users.id))
        .orderBy(desc(invoices.dueDate), desc(invoices.createdAt));

      const filtered = rows
        .filter((inv) => {
          if (me.role === 'admin' || me.role === 'finance') return true;
          if (me.role === 'manager') return inv.houseId === me.houseId;
          return inv.userId === me.id;
        })
        .map((inv) => {
          const parsedRef = parseInvoiceReference(inv.reportedReference);
          return {
            ...inv,
            reportedReference: parsedRef.reference,
            receiptUploadId: parsedRef.receiptUploadId,
          };
        });
      return res.json({ invoices: filtered });
    } catch (err) {
      console.error('GET /api/invoices failed:', err);
      return res.status(500).json({ error: 'Unable to load rent ledger.' });
    }
  });

  router.post('/invoices', requireAuth, async (req: AuthRequest, res) => {
    const me = req.dbUser!;
    if (!canReconcileInvoice(me.role as UserRole)) {
      return res.status(403).json({ error: 'Only Administrators or Finance staff can create invoices.' });
    }
    const schema = z.object({
      userId: z.number().int().positive(),
      label: z.string().trim().min(3).max(160),
      amountCents: z.number().int().min(100).max(500000),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid invoice details.' });

    try {
      const residentRows = await db.select().from(users).where(eq(users.id, parsed.data.userId)).limit(1);
      if (!residentRows.length) return res.status(404).json({ error: 'Resident not found.' });
      const created = await db
        .insert(invoices)
        .values({
          userId: residentRows[0].id,
          houseId: residentRows[0].houseId,
          label: parsed.data.label,
          amountCents: parsed.data.amountCents,
          dueDate: parsed.data.dueDate,
          status: 'open',
        })
        .returning();

      void createUserNotification({
        userId: residentRows[0].id,
        title: 'New Rent Invoice Posted',
        body: `${parsed.data.label} ($${(parsed.data.amountCents / 100).toFixed(2)}) due ${parsed.data.dueDate} by 8:00 PM.`,
        category: 'rent',
        linkView: 'rent',
      });

      return res.status(201).json({ invoice: created[0] });
    } catch (err) {
      console.error('POST /api/invoices failed:', err);
      return res.status(500).json({ error: 'Unable to create invoice.' });
    }
  });

  // Upload Venmo / Payment Screenshot (scraped & attached to resident's ledger + Admin/Finance queue)
  router.post('/invoices/submit-receipt', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      invoiceId: z.number().int().positive().nullable().optional(),
      amountCents: z.number().int().min(100).max(500000),
      method: z.enum(['Venmo', 'Zelle', 'Cash App', 'Money Order', 'Other']).default('Venmo'),
      reference: z.string().trim().min(2).max(160),
      paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      memo: z.string().max(180).optional().default(''),
      fileName: z.string().trim().min(1).max(160),
      mimeType: z.enum(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf']),
      dataBase64: z.string().min(16),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please confirm payment amount, method, reference, and receipt screenshot.' });
    }

    const cleanB64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');
    if (!validateUploadMagicBytes(parsed.data.mimeType, buf)) {
      return res.status(400).json({ error: 'Receipt image failed security validation. Upload a PNG, JPG, WEBP, or PDF under 8 MB.' });
    }

    try {
      const me = req.dbUser!;
      const safeName = parsed.data.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const uploaded = await db
        .insert(privateUploads)
        .values({
          userId: me.id,
          kind: 'rent_receipt',
          fileName: safeName,
          mimeType: parsed.data.mimeType,
          sizeBytes: buf.length,
          dataBase64: cleanB64,
          sha256Hash: computeSha256(buf),
        })
        .returning({ id: privateUploads.id, sha256Hash: privateUploads.sha256Hash });

      const receiptUploadId = uploaded[0].id;
      const encodedRef = encodeInvoiceReference(
        `${parsed.data.reference}${parsed.data.memo ? ` — ${parsed.data.memo}` : ''}`,
        receiptUploadId
      );

      let targetInvoice = null;
      if (parsed.data.invoiceId) {
        const match = await db
          .select()
          .from(invoices)
          .where(and(eq(invoices.id, parsed.data.invoiceId), eq(invoices.userId, me.id)))
          .limit(1);
        if (match.length) targetInvoice = match[0];
      }

      let savedInvoice;
      if (targetInvoice && (targetInvoice.status === 'open' || targetInvoice.status === 'overdue')) {
        const updated = await db
          .update(invoices)
          .set({
            status: 'reported',
            reportedMethod: parsed.data.method,
            reportedReference: encodedRef,
            reportedAt: new Date(),
          })
          .where(eq(invoices.id, targetInvoice.id))
          .returning();
        savedInvoice = updated[0];
      } else {
        const dateStr = parsed.data.paymentDate || new Date().toISOString().slice(0, 10);
        const created = await db
          .insert(invoices)
          .values({
            userId: me.id,
            houseId: me.houseId,
            label: parsed.data.memo
              ? `Rent Receipt (${parsed.data.method}) — ${parsed.data.memo}`
              : `Rent Receipt (${parsed.data.method}) — ${dateStr}`,
            amountCents: parsed.data.amountCents,
            dueDate: dateStr,
            status: 'reported',
            reportedMethod: parsed.data.method,
            reportedReference: encodedRef,
            reportedAt: new Date(),
          })
          .returning();
        savedInvoice = created[0];
      }

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'RENT_RECEIPT_SUBMITTED',
        targetType: 'invoice',
        targetId: savedInvoice.id,
        summary: `${me.displayName} uploaded ${parsed.data.method} receipt ($${(parsed.data.amountCents / 100).toFixed(2)}) for reconciliation`,
      });

      void notifyUsersByRole({
        roles: ['admin', 'finance'],
        excludeUserId: me.id,
        title: `Rent Receipt Uploaded: ${me.displayName}`,
        body: `${parsed.data.method} payment of $${(parsed.data.amountCents / 100).toFixed(2)} (${parsed.data.reference}) is ready for reconciliation.`,
        category: 'rent',
        linkView: 'rent',
      });

      return res.status(201).json({
        invoice: {
          ...savedInvoice,
          reportedReference: parseInvoiceReference(savedInvoice.reportedReference).reference,
          receiptUploadId,
        },
        receiptUploadId,
      });
    } catch (err) {
      console.error('POST /api/invoices/submit-receipt failed:', err);
      return res.status(500).json({ error: 'Unable to record payment screenshot.' });
    }
  });

  router.post('/invoices/:id/report', requireAuth, async (req: AuthRequest, res) => {
    const invoiceId = Number(req.params.id);
    const schema = z.object({
      method: z.enum(['Venmo', 'Zelle', 'Cash App', 'Money Order', 'Other']).default('Venmo'),
      reference: z.string().trim().min(2).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please include your external payment reference.' });

    try {
      const me = req.dbUser!;
      const rows = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
      if (!rows.length) return res.status(404).json({ error: 'Invoice not found.' });
      if (rows[0].userId !== me.id && me.role !== 'admin') {
        return res.status(403).json({ error: 'You may only report payments on your own invoices.' });
      }
      const updated = await db
        .update(invoices)
        .set({
          status: 'reported',
          reportedMethod: parsed.data.method,
          reportedReference: parsed.data.reference,
          reportedAt: new Date(),
        })
        .where(eq(invoices.id, invoiceId))
        .returning();

      void notifyUsersByRole({
        roles: ['admin', 'finance'],
        excludeUserId: me.id,
        title: `Payment Reported: ${me.displayName}`,
        body: `${parsed.data.method} reference "${parsed.data.reference}" submitted for ${rows[0].label}.`,
        category: 'rent',
        linkView: 'rent',
      });

      return res.json({ invoice: updated[0] });
    } catch (err) {
      console.error('POST /api/invoices/:id/report failed:', err);
      return res.status(500).json({ error: 'Unable to record payment report.' });
    }
  });

  router.post('/invoices/:id/confirm', requireAuth, async (req: AuthRequest, res) => {
    const me = req.dbUser!;
    if (!canReconcileInvoice(me.role as UserRole)) {
      return res.status(403).json({ error: 'Only Finance or Admin staff may reconcile payments.' });
    }
    const invoiceId = Number(req.params.id);
    try {
      const updated = await db
        .update(invoices)
        .set({
          status: 'reconciled',
          reconciledById: me.id,
          reconciledAt: new Date(),
        })
        .where(eq(invoices.id, invoiceId))
        .returning();
      if (!updated.length) return res.status(404).json({ error: 'Invoice not found.' });

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'INVOICE_RECONCILED',
        targetType: 'invoice',
        targetId: invoiceId,
        summary: `Reconciled invoice "${updated[0].label}" ($${(updated[0].amountCents / 100).toFixed(2)})`,
      });

      void createUserNotification({
        userId: updated[0].userId,
        title: 'Rent Payment Reconciled',
        body: `${updated[0].label} ($${(updated[0].amountCents / 100).toFixed(2)}) has been verified on your ledger.`,
        category: 'rent',
        linkView: 'rent',
      });

      return res.json({ invoice: updated[0] });
    } catch (err) {
      console.error('POST /api/invoices/:id/confirm failed:', err);
      return res.status(500).json({ error: 'Unable to reconcile invoice.' });
    }
  });

  // Resident Roster (Staff / Admin / Finance)
  router.get('/residents', requireAuth, requireRoles('admin', 'manager', 'finance'), async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const [allUsers, allHouses, allCheckins] = await Promise.all([
        db.select().from(users).where(eq(users.role, 'resident')).orderBy(users.displayName),
        db.select().from(houses),
        // Notice: ONLY return weekOf submission status — NEVER expose private journal text!
        db.select({ userId: checkins.userId, weekOf: checkins.weekOf }).from(checkins),
      ]);
      const houseMap = new Map(allHouses.map((h) => [h.id, h.name]));
      const weekStart = getStartOfCurrentWeekIso();
      const submittedThisWeek = new Set(
        allCheckins.filter((c) => c.weekOf >= weekStart).map((c) => c.userId)
      );

      const scoped = allUsers
        .filter((u) => me.role !== 'manager' || u.houseId === me.houseId)
        .map((u) => ({
          id: u.id,
          displayName: u.displayName,
          email: u.email,
          phone: u.phone,
          houseId: u.houseId,
          houseName: u.houseId ? houseMap.get(u.houseId) ?? 'Unassigned' : 'Unassigned',
          bedLabel: u.bedLabel,
          moveInDate: u.moveInDate,
          employmentStatus: u.employmentStatus,
          sponsorName: u.sponsorName,
          status: u.status,
          weeklyCheckinSubmitted: submittedThisWeek.has(u.id),
        }));

      return res.json({ residents: scoped });
    } catch (err) {
      console.error('GET /api/residents failed:', err);
      return res.status(500).json({ error: 'Unable to load resident roster.' });
    }
  });

  router.post('/residents', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
    const schema = z.object({
      displayName: z.string().trim().min(2).max(100),
      email: z.string().email(),
      houseId: z.number().int().positive(),
      bedLabel: z.string().max(60).optional().default(''),
      phone: z.string().max(40).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please enter valid resident details.' });

    try {
      const me = req.dbUser!;
      const created = await db
        .insert(users)
        .values({
          uid: `invited-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          email: parsed.data.email.toLowerCase(),
          displayName: parsed.data.displayName,
          role: 'resident',
          houseId: parsed.data.houseId,
          bedLabel: parsed.data.bedLabel,
          phone: parsed.data.phone,
          moveInDate: new Date().toISOString().slice(0, 10),
          status: 'intake_pending',
        })
        .returning();

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'RESIDENT_ADDED',
        targetType: 'user',
        targetId: created[0].id,
        summary: `Added resident ${parsed.data.displayName}`,
      });
      return res.status(201).json({ resident: sanitizeUser(created[0]) });
    } catch (err) {
      console.error('POST /api/residents failed:', err);
      return res.status(500).json({ error: 'Unable to add resident (email may already exist).' });
    }
  });

  // Notifications
  router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, req.dbUser!.id))
        .orderBy(desc(notifications.createdAt))
        .limit(25);
      return res.json({ notifications: rows });
    } catch (err) {
      console.error('GET /api/notifications failed:', err);
      return res.status(500).json({ error: 'Unable to load notifications.' });
    }
  });

  router.post('/notifications/mark-read', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ read: true })
        .where(eq(notifications.userId, req.dbUser!.id));
      return res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/notifications/mark-read failed:', err);
      return res.status(500).json({ error: 'Unable to mark notifications read.' });
    }
  });

  // Web Push Notifications: VAPID public key, subscription management, test push, and staff broadcast
  router.get('/push/vapid-public-key', requireAuth, async (req: AuthRequest, res) => {
    try {
      const info = getPublicVapidInfo();
      const subscriptionCount = await countUserPushSubscriptions(req.dbUser!.id);
      return res.json({
        publicKey: info.publicKey,
        source: info.source,
        subscriptionCount,
      });
    } catch (err) {
      console.error('GET /api/push/vapid-public-key failed:', err);
      return res.status(500).json({ error: 'Unable to initialize Web Push configuration.' });
    }
  });

  router.post('/push/subscribe', requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      endpoint: z.string().url().max(2000),
      keys: z.object({
        p256dh: z.string().min(10).max(512),
        auth: z.string().min(6).max(256),
      }),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !isSafePushEndpointUrl(parsed.data.endpoint)) {
      return res.status(400).json({ error: 'Invalid or unsupported push subscription endpoint.' });
    }
    try {
      await savePushSubscription(
        req.dbUser!.id,
        parsed.data,
        String(req.headers['user-agent'] || '')
      );
      const subscriptionCount = await countUserPushSubscriptions(req.dbUser!.id);
      return res.status(201).json({ ok: true, subscriptionCount });
    } catch (err) {
      console.error('POST /api/push/subscribe failed:', err);
      return res.status(500).json({ error: 'Unable to register push subscription.' });
    }
  });

  router.delete('/push/subscribe', requireAuth, async (req: AuthRequest, res) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : undefined;
    try {
      const removed = await removePushSubscription(req.dbUser!.id, endpoint);
      const subscriptionCount = await countUserPushSubscriptions(req.dbUser!.id);
      return res.json({ ok: true, removed, subscriptionCount });
    } catch (err) {
      console.error('DELETE /api/push/subscribe failed:', err);
      return res.status(500).json({ error: 'Unable to remove push subscription.' });
    }
  });

  router.post('/push/test', requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await sendPushToUser(req.dbUser!.id, {
        title: 'Dry Ground Push Notification Active',
        body: 'Background push alerts are connected for rent due dates, Sunday house meetings, peer rides, and staff updates.',
        category: 'general',
        tag: 'dryground-test',
        url: '/',
      });
      return res.json({ ok: true, delivery: result });
    } catch (err) {
      console.error('POST /api/push/test failed:', err);
      return res.status(500).json({ error: 'Unable to send test push notification.' });
    }
  });

  router.post(
    '/push/broadcast',
    requireAuth,
    requireRoles('admin', 'manager'),
    async (req: AuthRequest, res) => {
      const schema = z.object({
        title: z.string().min(3).max(120),
        body: z.string().min(5).max(400),
        houseId: z.number().int().positive().nullable().optional(),
        category: z.enum(['announcement', 'meeting', 'operations', 'urgent']).default('announcement'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter a title and message for the push announcement.' });
      }
      try {
        const me = req.dbUser!;
        // House Managers are strictly scoped to their assigned residence
        const targetHouseId = me.role === 'manager' ? me.houseId : parsed.data.houseId ?? null;
        const scope = targetHouseId ? 'house' : 'global';

        const [createdNotice] = await db
          .insert(notices)
          .values({
            title: parsed.data.title.trim(),
            body: parsed.data.body.trim(),
            scope,
            houseId: targetHouseId,
            category: parsed.data.category,
            pinned: parsed.data.category === 'urgent',
            authorId: me.id,
          })
          .returning();

        await notifyUsersByRole({
          roles: ['resident', 'manager'],
          houseId: targetHouseId,
          excludeUserId: me.id,
          title: parsed.data.title.trim(),
          body: parsed.data.body.trim(),
          category: 'notice',
          linkView: 'community',
        });

        await recordAuditLog({
          actorId: me.id,
          actorName: me.displayName,
          actorRole: me.role,
          action: 'PUSH_ANNOUNCEMENT_SENT',
          targetType: 'notice',
          targetId: createdNotice.id,
          summary: `Sent push announcement "${parsed.data.title.trim()}" (${scope})`,
        });

        return res.status(201).json({ ok: true, notice: createdNotice });
      } catch (err) {
        console.error('POST /api/push/broadcast failed:', err);
        return res.status(500).json({ error: 'Unable to send push announcement.' });
      }
    }
  );

  // Shared helper for operational reports & CSV exports (strictly excludes private check-in journals & sobriety counters)
  async function buildOperationalReportData(me: typeof users.$inferSelect, requestedHouseId?: number | null) {
    const weekStart = getStartOfCurrentWeekIso();
    const [allHouses, allUsers, allAttendance, allInvoices, allRequests, allChores, allCheckins] =
      await Promise.all([
        db.select().from(houses).orderBy(houses.id),
        db.select().from(users),
        db.select().from(attendance).orderBy(desc(attendance.meetingDate), desc(attendance.id)),
        db.select().from(invoices),
        db.select().from(requests),
        db.select().from(chores),
        db.select().from(checkins),
      ]);

    const houseById = new Map(allHouses.map((h) => [h.id, h]));
    const userById = new Map(allUsers.map((u) => [u.id, u]));

    // Managers are strictly locked to their own house; Admin/Finance may filter by optional houseId
    const enforcedHouseId =
      me.role === 'manager'
        ? me.houseId
        : requestedHouseId && allHouses.some((h) => h.id === requestedHouseId)
        ? requestedHouseId
        : null;

    const scopedHouses = allHouses.filter((h) =>
      enforcedHouseId ? h.id === enforcedHouseId : me.role !== 'manager' || h.id === me.houseId
    );
    const scopedHouseIds = new Set(scopedHouses.map((h) => h.id));

    const residents = allUsers
      .filter((u) => u.role === 'resident' && (!enforcedHouseId || u.houseId === enforcedHouseId))
      .filter((u) => (me.role === 'manager' ? u.houseId === me.houseId : true))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));

    const scopedAttendance = allAttendance.filter((a) =>
      a.houseId ? scopedHouseIds.has(a.houseId) : !enforcedHouseId
    );

    const byHouse = scopedHouses.map((h) => {
      const resCount = residents.filter((u) => u.houseId === h.id).length;
      const houseAtt = scopedAttendance.filter((a) => a.houseId === h.id);
      const verifiedAtt = houseAtt.filter((a) => a.status === 'verified').length;
      const houseInv = allInvoices.filter((i) => i.houseId === h.id);
      const collectedCents = houseInv
        .filter((i) => i.status === 'reconciled')
        .reduce((acc, i) => acc + i.amountCents, 0);
      const outstandingCents = houseInv
        .filter((i) => i.status !== 'reconciled')
        .reduce((acc, i) => acc + i.amountCents, 0);
      return {
        houseId: h.id,
        houseName: h.name,
        address: h.address,
        residentCount: resCount,
        bedCapacity: h.bedCapacity,
        meetingsLogged: houseAtt.length,
        meetingsVerified: verifiedAtt,
        verificationRate: houseAtt.length ? Math.round((verifiedAtt / houseAtt.length) * 100) : 100,
        collectedCents,
        outstandingCents,
      };
    });

    const activityRows: ResidentActivityExportRow[] = residents.map((r) => {
      const resAtt = scopedAttendance.filter((a) => a.userId === r.id);
      const resVerified = resAtt.filter((a) => a.status === 'verified').length;
      const resChores = allChores.filter((c) => c.assigneeId === r.id);
      const resChoresDone = resChores.filter((c) => c.status === 'completed').length;
      const resInv = allInvoices.filter((i) => i.userId === r.id);
      const reconciledCents = resInv
        .filter((i) => i.status === 'reconciled')
        .reduce((acc, i) => acc + i.amountCents, 0);
      const outstandingCents = resInv
        .filter((i) => i.status !== 'reconciled')
        .reduce((acc, i) => acc + i.amountCents, 0);
      const submittedThisWeek = allCheckins.some(
        (c) => c.userId === r.id && c.weekOf >= weekStart
      );
      return {
        residentId: r.id,
        residentName: r.displayName,
        houseName: (r.houseId && houseById.get(r.houseId)?.name) || 'Unassigned',
        bedLabel: r.bedLabel || '',
        moveInDate: r.moveInDate || '',
        status: r.status,
        employmentStatus: r.employmentStatus || '',
        sponsorName: r.sponsorName || '',
        weeklyCheckinSubmitted: submittedThisWeek,
        meetingsLogged: resAtt.length,
        meetingsVerified: resVerified,
        verificationRatePct: resAtt.length ? Math.round((resVerified / resAtt.length) * 100) : 100,
        choresAssigned: resChores.length,
        choresCompleted: resChoresDone,
        rentReconciledCents: reconciledCents,
        rentOutstandingCents: outstandingCents,
      };
    });

    const attendanceRows: AttendanceRecordExportRow[] = scopedAttendance.map((a) => {
      const resident = userById.get(a.userId);
      const verifier = a.verifiedById ? userById.get(a.verifiedById) : undefined;
      const parsed = parseAttendanceTopic(a.topicOrSpeaker);
      return {
        recordId: a.id,
        meetingDate: a.meetingDate,
        meetingTime: a.meetingTime,
        residentName: resident?.displayName || `Resident #${a.userId}`,
        houseName: (a.houseId && houseById.get(a.houseId)?.name) || 'Unassigned',
        fellowship: a.fellowship,
        meetingName: a.meetingName,
        location: a.location,
        status: a.status,
        chairName: a.chairName || '',
        gpsCheckedIn: Boolean(parsed.proof?.gpsLat !== null && parsed.proof?.gpsLat !== undefined),
        chairSigned: Boolean(parsed.proof?.hasChairSignature || a.proofUploadId),
        verificationHash: parsed.proof?.verificationHash || '',
        verifiedByName: verifier?.displayName || '',
        verifiedAt: a.verifiedAt ? new Date(a.verifiedAt).toISOString() : '',
      };
    });

    const scopeLabel = enforcedHouseId
      ? houseById.get(enforcedHouseId)?.name || `House #${enforcedHouseId}`
      : 'All Nashville Homes';

    return {
      byHouse,
      activityRows,
      attendanceRows,
      scopeLabel,
      openConfidentialGrievances:
        me.role === 'admin'
          ? allRequests.filter((r) => r.confidential && r.status !== 'resolved').length
          : null,
    };
  }

  // Operational Reports (Staff/Admin/Finance — never includes private reflections!)
  router.get('/reports', requireAuth, requireRoles('admin', 'manager', 'finance'), async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const requestedHouseId = req.query.houseId ? Number(req.query.houseId) : null;
      const data = await buildOperationalReportData(
        me,
        Number.isFinite(requestedHouseId) ? requestedHouseId : null
      );
      return res.json(data);
    } catch (err) {
      console.error('GET /api/reports failed:', err);
      return res.status(500).json({ error: 'Unable to generate operational report.' });
    }
  });

  // Operational Reports CSV Export (Staff/Admin/Finance — RBAC & House-Scoped, CSV Injection Protected)
  router.get(
    '/reports/export.csv',
    requireAuth,
    requireRoles('admin', 'manager', 'finance'),
    async (req: AuthRequest, res) => {
      try {
        const me = req.dbUser!;
        const typeParam = String(req.query.type || 'combined').toLowerCase();
        const exportType =
          typeParam === 'activity' || typeParam === 'attendance' ? typeParam : 'combined';
        const requestedHouseId = req.query.houseId ? Number(req.query.houseId) : null;

        const data = await buildOperationalReportData(
          me,
          Number.isFinite(requestedHouseId) ? requestedHouseId : null
        );
        const nowIso = new Date().toISOString();
        const dateSlug = nowIso.slice(0, 10);
        const scopeSlug = data.scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');

        let csvContent = '';
        let fileName = `dry-ground-${exportType}-${scopeSlug}-${dateSlug}.csv`;

        if (exportType === 'activity') {
          csvContent = buildResidentActivityCsv(data.activityRows);
        } else if (exportType === 'attendance') {
          csvContent = buildAttendanceRecordsCsv(data.attendanceRows);
        } else {
          csvContent = buildCombinedStaffReportCsv({
            exportedAtIso: nowIso,
            scopeLabel: data.scopeLabel,
            activityRows: data.activityRows,
            attendanceRows: data.attendanceRows,
          });
        }

        await recordAuditLog({
          actorId: me.id,
          actorName: me.displayName,
          actorRole: me.role,
          action: 'REPORT_CSV_EXPORTED',
          targetType: 'report',
          targetId: 0,
          summary: `Exported ${exportType} CSV report for ${data.scopeLabel} (${data.activityRows.length} residents, ${data.attendanceRows.length} attendance rows)`,
        });

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(`\uFEFF${csvContent}`);
      } catch (err) {
        console.error('GET /api/reports/export.csv failed:', err);
        return res.status(500).json({ error: 'Unable to export CSV report.' });
      }
    }
  );

  // Staff Nightly Curfew Muster, Rapid 12-Panel UA Screening & Shift Handover (Strictly Walled Off from Residents)
  router.get('/staff/curfew-ua', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    try {
      const me = req.dbUser!;
      const [allHouses, allUsers, opsLogs] = await Promise.all([
        db.select().from(houses),
        db.select().from(users),
        db
          .select()
          .from(auditLogs)
          .where(inArray(auditLogs.targetType, ['curfew_muster', 'ua_screen', 'shift_handover']))
          .orderBy(desc(auditLogs.createdAt))
          .limit(200),
      ]);

      const houseMap = new Map(allHouses.map((h) => [h.id, h.name]));
      const visibleResidents = allUsers
        .filter((u) => u.role === 'resident')
        .filter((u) => (me.role === 'admin' ? true : u.houseId === me.houseId))
        .map((u) => ({
          id: u.id,
          displayName: u.displayName,
          houseId: u.houseId,
          houseName: u.houseId ? houseMap.get(u.houseId) || 'Nashville House' : 'Unassigned',
          bedLabel: u.bedLabel || 'Assigned Bed',
          phone: u.phone || '',
          status: u.status,
        }));

      const visibleResidentIds = new Set(visibleResidents.map((r) => r.id));

      const curfewLogs: Array<Record<string, unknown>> = [];
      const uaScreens: Array<Record<string, unknown>> = [];
      const shiftHandovers: Array<Record<string, unknown>> = [];

      for (const row of opsLogs) {
        let parsedPayload: Record<string, unknown> | null = null;
        try {
          parsedPayload = JSON.parse(row.summary);
        } catch {
          parsedPayload = null;
        }
        if (!parsedPayload) continue;

        const recordHouseId = typeof parsedPayload.houseId === 'number' ? parsedPayload.houseId : null;
        if (me.role === 'manager' && recordHouseId && recordHouseId !== me.houseId) {
          continue;
        }

        if (row.targetType === 'curfew_muster') {
          const resId = Number(parsedPayload.residentId);
          if (me.role === 'manager' && Number.isFinite(resId) && !visibleResidentIds.has(resId)) continue;
          curfewLogs.push({
            id: row.id,
            ...parsedPayload,
            loggedBy: row.actorName,
            createdAt: row.createdAt,
          });
        } else if (row.targetType === 'ua_screen') {
          const resId = Number(parsedPayload.residentId);
          if (me.role === 'manager' && Number.isFinite(resId) && !visibleResidentIds.has(resId)) continue;
          uaScreens.push({
            id: row.id,
            ...parsedPayload,
            loggedBy: row.actorName,
            createdAt: row.createdAt,
          });
        } else if (row.targetType === 'shift_handover') {
          shiftHandovers.push({
            id: row.id,
            ...parsedPayload,
            loggedBy: row.actorName,
            createdAt: row.createdAt,
          });
        }
      }

      return res.json({
        residents: visibleResidents,
        curfewLogs,
        uaScreens,
        shiftHandovers,
      });
    } catch (err) {
      console.error('GET /api/staff/curfew-ua failed:', err);
      return res.status(500).json({ error: 'Unable to load curfew muster and UA ledger.' });
    }
  });

  router.post('/staff/curfew', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    const schema = z.object({
      residentId: z.number().int().positive(),
      status: z.enum(['checked_in', 'pending', 'excused', 'late']),
      method: z.enum(['Visual In-Person', 'Geo-Fence GPS', 'Keycard QR', 'Approved Pass']),
      etaNote: z.string().trim().max(120).optional().default(''),
      notes: z.string().trim().max(400).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid curfew check-in payload.' });
    }

    try {
      const me = req.dbUser!;
      const targetRows = await db.select().from(users).where(eq(users.id, parsed.data.residentId)).limit(1);
      if (!targetRows.length || targetRows[0].role !== 'resident') {
        return res.status(404).json({ error: 'Resident not found.' });
      }
      const resident = targetRows[0];
      if (me.role === 'manager' && resident.houseId !== me.houseId) {
        return res.status(403).json({ error: 'Managers may only log curfew for their assigned house.' });
      }

      const houseRows = resident.houseId
        ? await db.select().from(houses).where(eq(houses.id, resident.houseId)).limit(1)
        : [];
      const houseName = houseRows[0]?.name || 'Dry Ground Home';
      const verifiedAt = new Date().toISOString();
      const sealHash = computeSha256(
        `curfew|${resident.id}|${parsed.data.status}|${parsed.data.method}|${me.id}|${verifiedAt}`
      );

      const payload = {
        residentId: resident.id,
        residentName: resident.displayName,
        bedLabel: resident.bedLabel || 'Assigned Bed',
        houseId: resident.houseId,
        houseName,
        status: parsed.data.status,
        method: parsed.data.method,
        etaNote: parsed.data.etaNote,
        notes: parsed.data.notes,
        verifiedAt,
        sealHash,
      };

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'CURFEW_MUSTER_LOGGED',
        targetType: 'curfew_muster',
        targetId: resident.id,
        summary: JSON.stringify(payload),
      });

      return res.status(201).json({ record: { ...payload, loggedBy: me.displayName } });
    } catch (err) {
      console.error('POST /api/staff/curfew failed:', err);
      return res.status(500).json({ error: 'Unable to log curfew check-in.' });
    }
  });

  router.post('/staff/ua-screen', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    const panelShape: Record<string, z.ZodTypeAny> = {};
    for (const code of UA_12_PANEL_SUBSTANCES) {
      panelShape[code] = z.enum(['neg', 'pos']);
    }
    const schema = z.object({
      residentId: z.number().int().positive(),
      tempF: z.number().min(70).max(115),
      panels: z.object(panelShape),
      refusedOrDilute: z.boolean().optional().default(false),
      witnessName: z.string().trim().min(2).max(120),
      lotNumber: z.string().trim().max(60).optional().default('CLIA-12P-2026B'),
      notes: z.string().trim().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please complete all 12-panel UA fields, temperature, and witness name.' });
    }

    try {
      const me = req.dbUser!;
      const targetRows = await db.select().from(users).where(eq(users.id, parsed.data.residentId)).limit(1);
      if (!targetRows.length || targetRows[0].role !== 'resident') {
        return res.status(404).json({ error: 'Resident not found.' });
      }
      const resident = targetRows[0];
      if (me.role === 'manager' && resident.houseId !== me.houseId) {
        return res.status(403).json({ error: 'Managers may only record UA screens for their assigned house.' });
      }

      const houseRows = resident.houseId
        ? await db.select().from(houses).where(eq(houses.id, resident.houseId)).limit(1)
        : [];
      const houseName = houseRows[0]?.name || 'Dry Ground Home';

      const typedPanels = parsed.data.panels as Record<UaSubstance, UaStripResult>;
      const evalResult = evaluateUa12Panel(typedPanels, parsed.data.tempF, parsed.data.refusedOrDilute);
      const screenedAt = new Date().toISOString();
      const custodyHash = computeSha256(
        JSON.stringify({
          residentId: resident.id,
          tempF: parsed.data.tempF,
          panels: typedPanels,
          determination: evalResult.determination,
          collector: me.displayName,
          witness: parsed.data.witnessName,
          screenedAt,
        })
      );

      const payload = {
        residentId: resident.id,
        residentName: resident.displayName,
        houseId: resident.houseId,
        houseName,
        tempF: Number(parsed.data.tempF.toFixed(1)),
        tempValid: evalResult.tempValid,
        panels: typedPanels,
        determination: evalResult.determination,
        positiveAnalytes: evalResult.positiveAnalytes,
        requiresGcmsSafeHarbor: evalResult.requiresGcmsSafeHarbor,
        collectorName: me.displayName,
        witnessName: parsed.data.witnessName,
        lotNumber: parsed.data.lotNumber,
        notes: parsed.data.notes,
        screenedAt,
        custodyHash,
      };

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'UA_12_PANEL_RECORDED',
        targetType: 'ua_screen',
        targetId: resident.id,
        summary: JSON.stringify(payload),
      });

      return res.status(201).json({ record: { ...payload, loggedBy: me.displayName } });
    } catch (err) {
      console.error('POST /api/staff/ua-screen failed:', err);
      return res.status(500).json({ error: 'Unable to record UA screening.' });
    }
  });

  router.post('/staff/shift-handover', requireAuth, requireRoles('admin', 'manager'), async (req: AuthRequest, res) => {
    const schema = z.object({
      houseId: z.number().int().positive().nullable().optional(),
      shiftLabel: z.string().trim().min(2).max(80),
      note: z.string().trim().min(3).max(800),
      priority: z.enum(['normal', 'attention']).optional().default('normal'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a shift handover note.' });
    }

    try {
      const me = req.dbUser!;
      const resolvedHouseId = me.role === 'manager' ? me.houseId : parsed.data.houseId ?? me.houseId ?? null;
      const houseRows = resolvedHouseId
        ? await db.select().from(houses).where(eq(houses.id, resolvedHouseId)).limit(1)
        : [];
      const houseName = houseRows[0]?.name || 'All Nashville Homes';
      const loggedAt = new Date().toISOString();

      const payload = {
        houseId: resolvedHouseId,
        houseName,
        shiftLabel: parsed.data.shiftLabel,
        note: parsed.data.note,
        priority: parsed.data.priority,
        loggedAt,
      };

      await recordAuditLog({
        actorId: me.id,
        actorName: me.displayName,
        actorRole: me.role,
        action: 'SHIFT_HANDOVER_LOGGED',
        targetType: 'shift_handover',
        targetId: resolvedHouseId ?? 0,
        summary: JSON.stringify(payload),
      });

      return res.status(201).json({ record: { ...payload, loggedBy: me.displayName } });
    } catch (err) {
      console.error('POST /api/staff/shift-handover failed:', err);
      return res.status(500).json({ error: 'Unable to log shift handover.' });
    }
  });

  // Audit Log (Admin only)
  router.get('/audit', requireAuth, requireRoles('admin'), async (_req: AuthRequest, res) => {
    try {
      const logs = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(60);
      return res.json({ logs });
    } catch (err) {
      console.error('GET /api/audit failed:', err);
      return res.status(500).json({ error: 'Unable to load audit log.' });
    }
  });

  return router;
}
