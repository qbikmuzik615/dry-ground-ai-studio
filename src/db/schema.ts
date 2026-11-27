import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const houses = pgTable('houses', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  address: text('address').notNull(),
  cityStateZip: text('city_state_zip').notNull(),
  lat: text('lat').notNull(),
  lng: text('lng').notNull(),
  weeklyRentCents: integer('weekly_rent_cents').notNull().default(21500),
  managerName: text('manager_name').notNull(),
  managerPhone: text('manager_phone').notNull(),
  wifiSsid: text('wifi_ssid').notNull(),
  wifiPassword: text('wifi_password').notNull(),
  quietHoursSummary: text('quiet_hours_summary').notNull(),
  houseMeetingSchedule: text('house_meeting_schedule').notNull(),
  bedCapacity: integer('bed_capacity').notNull().default(8),
  venmoHandle: text('venmo_handle').notNull().default('@DryGroundRecovery'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  photoUrl: text('photo_url'),
  role: text('role').notNull().default('resident'), // resident | manager | admin | finance
  houseId: integer('house_id').references(() => houses.id),
  phone: text('phone').default(''),
  emergencyContactName: text('emergency_contact_name').default(''),
  emergencyContactPhone: text('emergency_contact_phone').default(''),
  moveInDate: text('move_in_date'), // YYYY-MM-DD
  cleanDate: text('clean_date'), // YYYY-MM-DD (private, optional)
  showRecoveryCounter: boolean('show_recovery_counter').notNull().default(true),
  directoryOptIn: boolean('directory_opt_in').notNull().default(true),
  aiCompanionOptIn: boolean('ai_companion_opt_in').notNull().default(false),
  sponsorName: text('sponsor_name').default(''),
  sponsorPhone: text('sponsor_phone').default(''),
  homeGroup: text('home_group').default(''),
  employmentStatus: text('employment_status').default('seeking'),
  bedLabel: text('bed_label').default(''),
  status: text('status').notNull().default('active'), // active | intake_pending | alumni | discharged
  themeFamily: text('theme_family').notNull().default('haven'), // haven | waypoint | solace
  colorMode: text('color_mode').notNull().default('light'), // light | dark
  fontScale: integer('font_scale').notNull().default(100), // 100 | 110 | 125 | 140 | 150
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const channels = pgTable('channels', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  kind: text('kind').notNull(), // global | house | dm
  houseId: integer('house_id').references(() => houses.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const channelMembers = pgTable('channel_members', {
  id: serial('id').primaryKey(),
  channelId: integer('channel_id')
    .references(() => channels.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  channelId: integer('channel_id')
    .references(() => channels.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notices = pgTable('notices', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  scope: text('scope').notNull().default('global'), // global | house
  houseId: integer('house_id').references(() => houses.id),
  category: text('category').notNull().default('announcement'), // announcement | meeting | operations | urgent
  pinned: boolean('pinned').notNull().default(false),
  authorId: integer('author_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rides = pgTable('rides', {
  id: serial('id').primaryKey(),
  driverId: integer('driver_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  houseId: integer('house_id').references(() => houses.id),
  visibility: text('visibility').notNull().default('all_houses'), // house_only | all_houses
  rideKind: text('ride_kind').notNull().default('offer'), // offer | request
  originArea: text('origin_area').notNull(),
  destination: text('destination').notNull(),
  departAt: text('depart_at').notNull(),
  seatsTotal: integer('seats_total').notNull().default(3),
  notes: text('notes').default(''),
  status: text('status').notNull().default('open'), // open | full | completed | cancelled
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rideMembers = pgTable('ride_members', {
  id: serial('id').primaryKey(),
  rideId: integer('ride_id')
    .references(() => rides.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

export const documents = pgTable('documents', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  version: text('version').notNull(),
  category: text('category').notNull().default('handbook'), // handbook | rules | agreement | policy
  summary: text('summary').notNull(),
  contentMarkdown: text('content_markdown').notNull(),
  status: text('status').notNull().default('draft'), // draft | published | superseded
  requiresSignature: boolean('requires_signature').notNull().default(true),
  publishedById: integer('published_by_id').references(() => users.id),
  publishedAt: timestamp('published_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const acknowledgements = pgTable('acknowledgements', {
  id: serial('id').primaryKey(),
  documentId: integer('document_id')
    .references(() => documents.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  typedName: text('typed_name').notNull(),
  signatureDataUrl: text('signature_data_url').notNull(),
  consentChecked: boolean('consent_checked').notNull().default(true),
  includeIdInPacket: boolean('include_id_in_packet').notNull().default(false),
  sha256Hash: text('sha256_hash').notNull(),
  signedAt: timestamp('signed_at').defaultNow().notNull(),
});

export const privateUploads = pgTable('private_uploads', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  kind: text('kind').notNull(), // photo_id | attendance_sheet | other
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  sha256Hash: text('sha256_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const intakeApplications = pgTable('intake_applications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  preferredHouseId: integer('preferred_house_id').references(() => houses.id),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  emergencyContactName: text('emergency_contact_name').notNull(),
  emergencyContactPhone: text('emergency_contact_phone').notNull(),
  employmentStatus: text('employment_status').notNull(),
  hasValidPhotoId: boolean('has_valid_photo_id').notNull().default(false),
  idUploadId: integer('id_upload_id').references(() => privateUploads.id),
  drugScreenVerified: boolean('drug_screen_verified').notNull().default(false),
  rulesSigned: boolean('rules_signed').notNull().default(false),
  status: text('status').notNull().default('submitted'), // submitted | under_review | approved | needs_followup
  reviewerId: integer('reviewer_id').references(() => users.id),
  reviewNotes: text('review_notes').default(''),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const attendance = pgTable('attendance', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  houseId: integer('house_id').references(() => houses.id),
  fellowship: text('fellowship').notNull(), // AA | NA | CA | Other
  meetingName: text('meeting_name').notNull(),
  location: text('location').notNull(),
  meetingDate: text('meeting_date').notNull(), // YYYY-MM-DD
  meetingTime: text('meeting_time').notNull(),
  topicOrSpeaker: text('topic_or_speaker').default(''),
  chairName: text('chair_name').default(''),
  proofUploadId: integer('proof_upload_id').references(() => privateUploads.id),
  status: text('status').notNull().default('pending'), // pending | verified | needs_review
  verifiedById: integer('verified_by_id').references(() => users.id),
  verifiedAt: timestamp('verified_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chores = pgTable('chores', {
  id: serial('id').primaryKey(),
  houseId: integer('house_id')
    .references(() => houses.id, { onDelete: 'cascade' })
    .notNull(),
  assigneeId: integer('assignee_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  area: text('area').notNull(),
  dueDate: text('due_date').notNull(), // YYYY-MM-DD
  status: text('status').notNull().default('open'), // open | completed | reassigned
  completedAt: timestamp('completed_at'),
  assignedById: integer('assigned_by_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const checkins = pgTable('checkins', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  weekOf: text('week_of').notNull(), // YYYY-MM-DD
  moodScore: integer('mood_score').notNull().default(4), // 1..5
  answersJson: jsonb('answers_json').$type<Record<string, string>>().notNull(),
  privateSummaryNote: text('private_summary_note').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const requests = pgTable('requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  houseId: integer('house_id').references(() => houses.id),
  kind: text('kind').notNull(), // maintenance | overnight_pass | support | feedback | grievance
  confidential: boolean('confidential').notNull().default(false),
  subject: text('subject').notNull(),
  details: text('details').notNull(),
  metadataJson: jsonb('metadata_json').$type<Record<string, string>>(),
  status: text('status').notNull().default('open'), // open | in_review | approved | resolved | declined
  staffResponse: text('staff_response').default(''),
  handledById: integer('handled_by_id').references(() => users.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const invoices = pgTable('invoices', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  houseId: integer('house_id').references(() => houses.id),
  label: text('label').notNull(),
  amountCents: integer('amount_cents').notNull(),
  dueDate: text('due_date').notNull(), // YYYY-MM-DD (Friday 8 PM)
  status: text('status').notNull().default('open'), // open | reported | reconciled | overdue
  reportedMethod: text('reported_method').default(''),
  reportedReference: text('reported_reference').default(''),
  reportedAt: timestamp('reported_at'),
  reconciledById: integer('reconciled_by_id').references(() => users.id),
  reconciledAt: timestamp('reconciled_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  category: text('category').notNull().default('general'),
  read: boolean('read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const housesRelations = relations(houses, ({ many }) => ({
  users: many(users),
  chores: many(chores),
  notices: many(notices),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  house: one(houses, {
    fields: [users.houseId],
    references: [houses.id],
  }),
  attendance: many(attendance),
  chores: many(chores),
  checkins: many(checkins),
  invoices: many(invoices),
  requests: many(requests),
}));
