import { z } from 'zod';

/** Limits are enforced by schema and explained in the UI. */
export const LIMITS = {
  title: 120,
  notes: 2000,
  activitiesPerPlan: 100,
  resourcesPerPlan: 30,
  dependenciesPerActivity: 20,
  alternativesPerActivity: 5,
  allowedWindowsPerActivity: 10,
  revisionsRetained: 50,
  backupBytes: 5 * 1024 * 1024,
  importDays: 90,
  icsBytes: 1024 * 1024,
  aiText: 1500,
  transportDurationMin: 7 * 24 * 60,
} as const;

const EpochMsSchema = z.number().int().finite().min(0).max(8.64e15);
const IdSchema = z.string().min(1).max(64);
const LocalDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const HHmmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');

export const IntervalSchema = z
  .object({
    start: EpochMsSchema,
    end: EpochMsSchema,
  })
  .refine((i) => i.end > i.start, { message: 'End must be after start', path: ['end'] });

export const PrioritySchema = z.enum(['essential', 'important', 'optional']);
export const StatusSchema = z.enum(['planned', 'in-progress', 'completed', 'skipped', 'cancelled', 'deferred']);
export const FlexibilitySchema = z.enum(['fixed', 'flexible', 'anytime']);
export const CategorySchema = z.enum(['personal', 'study', 'work', 'travel', 'health', 'social', 'rest', 'other']);
export const ActivitySourceSchema = z.enum(['manual', 'routine', 'calendar', 'approved-alternative']);
export const EvidenceSourceSchema = z.enum(['user', 'verified-provider', 'unverified-suggestion']);

/** 2.1 additions. Every field below is optional on Activity so 2.0 backups stay readable. */
export const TransportModeSchema = z.enum(['train', 'metro', 'bus', 'water-metro', 'walk', 'road', 'multimodal']);
export const TransportStatusSchema = z.enum([
  'scheduled',
  'on-time',
  'delayed',
  'cancelled',
  'diverted',
  'rescheduled',
  'departed',
  'arrived',
  'skipped-station',
  'unknown',
]);
export const TransportProvenanceSchema = z.enum(['manual', 'live-provider', 'cached-provider', 'official-static', 'synthetic']);
export const TransportScheduleQualitySchema = z.enum(['official-exact', 'official-frequency-derived', 'dated-provider', 'manual']);
export const MultimodalFeasibilitySchema = z.enum(['feasible', 'infeasible', 'unknown']);
export const ReservationStatusSchema = z.enum(['confirmed', 'waitlisted', 'rac', 'unreserved', 'unknown', 'not-required']);

export const TransportStationSchema = z.strictObject({
  code: z.string().min(1).max(12).optional(),
  name: z.string().min(1).max(120),
});

export const TransportLegSchema = z
  .strictObject({
    id: IdSchema,
    mode: TransportModeSchema,
    from: TransportStationSchema,
    to: TransportStationSchema,
    serviceNumber: z.string().min(1).max(20).optional(),
    scheduledDeparture: EpochMsSchema.nullable(),
    scheduledArrival: EpochMsSchema.nullable(),
    expectedDeparture: EpochMsSchema.nullable().optional(),
    expectedArrival: EpochMsSchema.nullable().optional(),
    actualDeparture: EpochMsSchema.nullable().optional(),
    actualArrival: EpochMsSchema.nullable().optional(),
    platform: z.string().max(20).optional(),
  })
  .superRefine((leg, ctx) => {
    if (leg.scheduledDeparture !== null && leg.scheduledArrival !== null && leg.scheduledArrival <= leg.scheduledDeparture) {
      ctx.addIssue({ code: 'custom', message: 'Arrival must be after departure', path: ['scheduledArrival'] });
    }
  });

export const TransportReservationSchema = z.strictObject({
  status: ReservationStatusSchema,
  pnr: z.string().max(20).optional(),
  travelClass: z.string().max(20).optional(),
  coach: z.string().max(10).optional(),
  seat: z.string().max(12).optional(),
});

export const TransportDetailsSchema = z.strictObject({
  mode: TransportModeSchema,
  from: TransportStationSchema,
  to: TransportStationSchema,
  serviceNumber: z.string().min(1).max(20).optional(),
  serviceName: z.string().max(120).optional(),
  /** Explains when a recorded name was superseded by the exact-number catalog identity. */
  serviceIdentityNote: z.string().max(240).optional(),
  operator: z.string().max(80).optional(),
  /** Local date on which the service started, not necessarily the boarding date. */
  serviceStartDate: LocalDateSchema.optional(),
  scheduledDeparture: EpochMsSchema.nullable(),
  scheduledArrival: EpochMsSchema.nullable(),
  expectedDeparture: EpochMsSchema.nullable().optional(),
  expectedArrival: EpochMsSchema.nullable().optional(),
  expectedDepartureEarliest: EpochMsSchema.nullable().optional(),
  expectedDepartureLatest: EpochMsSchema.nullable().optional(),
  expectedArrivalEarliest: EpochMsSchema.nullable().optional(),
  expectedArrivalLatest: EpochMsSchema.nullable().optional(),
  actualDeparture: EpochMsSchema.nullable().optional(),
  actualArrival: EpochMsSchema.nullable().optional(),
  status: TransportStatusSchema,
  delayMin: z.number().int().min(-720).max(1440).optional(),
  platform: z.string().max(20).optional(),
  reservation: TransportReservationSchema.optional(),
  legs: z.array(TransportLegSchema).max(12).optional(),
  provenance: TransportProvenanceSchema,
  provider: z.string().max(60).optional(),
  providerServiceId: z.string().max(80).optional(),
  fetchedAt: EpochMsSchema.optional(),
  validUntil: EpochMsSchema.optional(),
  sourceUrl: z.string().url().max(500).optional(),
  scheduleQuality: TransportScheduleQualitySchema.optional(),
  scheduleVersion: z.string().max(120).optional(),
  dataRetrievedAt: EpochMsSchema.optional(),
  serviceReference: z.string().max(200).optional(),
  attribution: z.string().max(300).optional(),
  stale: z.boolean().optional(),
  uncertaintyNote: z.string().max(500).optional(),
  userModified: z.boolean().optional(),
  multimodalFeasibility: MultimodalFeasibilitySchema.optional(),
  multimodalUnknownFields: z.array(z.string().max(100)).max(20).optional(),
  multimodalReasons: z.array(z.string().max(300)).max(10).optional(),
  boardingBufferMin: z.number().int().nonnegative().max(180).optional(),
  transferBufferMin: z.number().int().nonnegative().max(180).optional(),
  stationExitMin: z.number().int().nonnegative().max(240).optional(),
  walkToDestinationMin: z.number().int().nonnegative().max(240).optional(),
  roadTransferMin: z.number().int().nonnegative().max(240).optional(),
  accessibilityBufferMin: z.number().int().nonnegative().max(240).optional(),
  providerTimestamp: EpochMsSchema.nullable().optional(),
  cacheAgeMs: z.number().int().nonnegative().max(7 * 24 * 60 * 60 * 1000).optional(),
  cacheExpiresAt: EpochMsSchema.optional(),
  dataQuality: z.enum(['dated-timetable', 'live-status', 'schedule']).optional(),
  serviceOriginDateConfirmed: z.boolean().optional(),
  candidateFeasibility: z.enum(['appears-feasible', 'conditionally-feasible', 'uncertain', 'infeasible']).optional(),
  boardingStatus: z.enum(['departed', 'at-station', 'unknown']).optional(),
  lastReportedStation: z.string().max(120).optional(),
  nextReportedStation: z.string().max(120).optional(),
  liveStatusCheckedAt: EpochMsSchema.optional(),
  liveStatusSource: z.string().max(80).optional(),
  liveStatusIsLive: z.boolean().optional(),
  statusSourceTimestamp: EpochMsSchema.nullable().optional(),
  statusRetrievedAt: EpochMsSchema.optional(),
  statusFreshnessMs: z.number().int().nonnegative().max(7 * 24 * 60 * 60 * 1000).optional(),
  statusUncertainty: z.string().max(500).optional(),
  /** IDs of activities that depend on this arrival. dependencyIds also remains authoritative. */
  downstreamActivityIds: z.array(IdSchema).max(20).optional(),
});

export const CheckinResponseSchema = z.enum([
  'on-my-way',
  'waiting',
  'boarded',
  'arrived',
  'missed',
  'delayed',
  'still-working',
  'completed',
  'starting',
  'skipped',
]);

export const CheckinSchema = z.strictObject({
  response: CheckinResponseSchema,
  at: EpochMsSchema,
  snoozedUntil: EpochMsSchema.optional(),
  dismissedAt: EpochMsSchema.optional(),
  note: z.string().max(300).optional(),
});

export const ResourceSchema = z.strictObject({
  id: IdSchema,
  name: z.string().min(1).max(60),
  available: z.boolean(),
  alternatives: z.array(z.string().min(1).max(60)).max(5),
  /** If the resource is unavailable only until this instant (optional). */
  unavailableUntil: EpochMsSchema.nullable().optional(),
});

export const AlternativeTemplateSchema = z.strictObject({
  id: IdSchema,
  title: z.string().min(1).max(LIMITS.title),
  durationMin: z.number().int().positive().max(24 * 60),
  minDurationMin: z.number().int().positive().max(24 * 60),
  resourceIds: z.array(IdSchema).max(10),
  locationId: IdSchema.nullable().optional(),
  notes: z.string().max(LIMITS.notes).optional(),
  source: EvidenceSourceSchema,
  evidenceIds: z.array(IdSchema).max(10),
});

export const ActivitySchema = z
  .strictObject({
    id: IdSchema,
    planId: IdSchema,
    title: z.string().min(1, 'Title is required').max(LIMITS.title),
    notes: z.string().max(LIMITS.notes),
    category: CategorySchema,
    status: StatusSchema,
    priority: PrioritySchema,
    flexibility: FlexibilitySchema,
    locked: z.boolean(),
    preferredStart: EpochMsSchema.nullable(),
    scheduled: IntervalSchema.nullable(),
    durationMin: z.number().int().positive().max(7 * 24 * 60),
    minDurationMin: z.number().int().nonnegative().max(24 * 60),
    remainingMin: z.number().int().nonnegative().max(7 * 24 * 60),
    earliestStart: EpochMsSchema.nullable(),
    deadline: EpochMsSchema.nullable(),
    allowedWindows: z.array(IntervalSchema).max(LIMITS.allowedWindowsPerActivity),
    canShorten: z.boolean(),
    canSplit: z.boolean(),
    minChunkMin: z.number().int().positive().max(24 * 60),
    dependencyIds: z.array(IdSchema).max(LIMITS.dependenciesPerActivity),
    resourceIds: z.array(IdSchema).max(10),
    alternatives: z.array(AlternativeTemplateSchema).max(LIMITS.alternativesPerActivity),
    locationId: IdSchema.nullable().optional(),
    bufferBeforeMin: z.number().int().nonnegative().max(240),
    bufferAfterMin: z.number().int().nonnegative().max(240),
    actualStart: EpochMsSchema.nullable(),
    actualEnd: EpochMsSchema.nullable(),
    blocks: z.array(IntervalSchema).max(3),
    source: ActivitySourceSchema,
    externalUid: z.string().max(200).optional(),
    recurrenceId: z.string().max(200).optional(),
    templateId: IdSchema.optional(),
    transport: TransportDetailsSchema.optional(),
    checkin: CheckinSchema.optional(),
    transportDownstreamIds: z.array(IdSchema).max(20).optional(),
    createdAt: EpochMsSchema,
    updatedAt: EpochMsSchema,
  })
  .superRefine((a, ctx) => {
    if (a.minDurationMin > a.durationMin) {
      ctx.addIssue({ code: 'custom', message: 'Minimum duration cannot exceed duration', path: ['minDurationMin'] });
    }
    if (!a.transport && a.durationMin > 24 * 60) {
      ctx.addIssue({ code: 'custom', message: 'Ordinary activities can last at most 24 hours', path: ['durationMin'] });
    }
    if (a.remainingMin > a.durationMin) {
      ctx.addIssue({ code: 'custom', message: 'Remaining time cannot exceed duration', path: ['remainingMin'] });
    }
    if (a.dependencyIds.includes(a.id)) {
      ctx.addIssue({ code: 'custom', message: 'An activity cannot depend on itself', path: ['dependencyIds'] });
    }
    if (a.canSplit && !a.canShorten) {
      // splitting implies chunking; allow but chunks must respect min duration
    }
    if ((a.status === 'completed' || a.status === 'in-progress') && a.actualStart === null && a.scheduled === null) {
      ctx.addIssue({ code: 'custom', message: 'Started work needs an actual or scheduled start', path: ['actualStart'] });
    }
    if (a.status === 'completed' && a.remainingMin !== 0) {
      ctx.addIssue({ code: 'custom', message: 'Completed work should have no remaining time', path: ['remainingMin'] });
    }
  });

export const PreferencesSchema = z.strictObject({
  preserveOrder: z.boolean(),
  preserveFamiliar: z.boolean(),
  maxChoices: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  preferFewerChanges: z.boolean(),
  preferRest: z.boolean(),
  defaultBufferMin: z.number().int().min(0).max(120),
  dayStartLocal: HHmmSchema,
  dayEndLocal: HHmmSchema,
  allowOptionalDeferral: z.boolean(),
  reduceMotion: z.boolean(),
  textScale: z.enum(['normal', 'large', 'extra-large']),
  calmMode: z.boolean(),
  theme: z.enum(['system', 'light', 'dark']),
  aiEnabled: z.boolean(),
  aiShareConsentVersion: z.string().max(40).nullable(),
  /** Information density. Calm is a separate switch and can combine with either. */
  experience: z.enum(['standard', 'advanced']).default('standard'),
  /** Progress counters are optional and hidden in Calm Mode. */
  progressVisible: z.boolean().default(true),
  /** "soft" tones down saturated fills without reducing text contrast. */
  colorIntensity: z.enum(['full', 'soft']).default('full'),
  /** Proactive, contextual check-ins. Time alone never changes status. */
  proactiveCheckins: z.boolean().default(true),
  transportStatusRefresh: z.boolean().default(true),
  connectionWarnings: z.boolean().default(true),
  reducedCheckins: z.boolean().default(false),
});

export const PlanSchema = z
  .strictObject({
    id: IdSchema,
    localDate: LocalDateSchema,
    timeZone: z.string().min(1).max(60),
    horizon: IntervalSchema,
    revision: z.number().int().nonnegative(),
    activities: z.array(ActivitySchema).max(LIMITS.activitiesPerPlan),
    resources: z.array(ResourceSchema).max(LIMITS.resourcesPerPlan),
    preferences: PreferencesSchema,
    createdAt: EpochMsSchema,
    updatedAt: EpochMsSchema,
    synthetic: z.boolean().optional(),
    syntheticLabel: z.string().max(120).optional(),
    /** Example days run on a fixed, labelled clock so demonstrations stay consistent. */
    demoNow: EpochMsSchema.optional(),
    demoScenario: z.string().max(80).optional(),
  })
  .superRefine((plan, ctx) => {
    const ids = new Set<string>();
    for (const a of plan.activities) {
      if (ids.has(a.id)) {
        ctx.addIssue({ code: 'custom', message: `Duplicate activity ID ${a.id}`, path: ['activities'] });
      }
      ids.add(a.id);
      if (a.planId !== plan.id) {
        ctx.addIssue({ code: 'custom', message: `Activity ${a.id} belongs to another plan`, path: ['activities'] });
      }
    }
    const resourceIds = new Set<string>();
    for (const r of plan.resources) {
      if (resourceIds.has(r.id)) {
        ctx.addIssue({ code: 'custom', message: `Duplicate resource ID ${r.id}`, path: ['resources'] });
      }
      resourceIds.add(r.id);
    }
    for (const a of plan.activities) {
      for (const dep of a.dependencyIds) {
        if (!ids.has(dep)) {
          ctx.addIssue({ code: 'custom', message: `Activity ${a.title} depends on a missing activity`, path: ['activities'] });
        }
      }
      for (const rid of a.resourceIds) {
        if (!resourceIds.has(rid)) {
          ctx.addIssue({ code: 'custom', message: `Activity ${a.title} needs a missing resource`, path: ['activities'] });
        }
      }
    }
    if (plan.horizon.end <= plan.horizon.start) {
      ctx.addIssue({ code: 'custom', message: 'Day horizon is empty', path: ['horizon'] });
    }
  });

export const DisruptionKindSchema = z.enum([
  'missed',
  'delay',
  'cancelled',
  'rescheduled',
  'overrun',
  'resource-unavailable',
  'new-commitment',
  'reduced-capacity',
  'location-change',
  'interrupted',
  'other',
]);

export const DisruptionSchema = z.strictObject({
  id: IdSchema,
  planId: IdSchema,
  baseRevision: z.number().int().nonnegative(),
  kind: DisruptionKindSchema,
  affectedIds: z.array(IdSchema).max(20),
  occurredAt: EpochMsSchema,
  userText: z.string().max(LIMITS.aiText).optional(),
  delayMin: z.number().int().min(-1440).max(1440).optional(),
  newInterval: IntervalSchema.optional(),
  resourceId: IdSchema.optional(),
  newActivity: ActivitySchema.optional(),
  unavailableUntil: EpochMsSchema.optional(),
  capacityEnd: EpochMsSchema.optional(),
  replacementDurationMin: z.number().int().positive().max(1440).optional(),
  newLocationId: IdSchema.optional(),
  source: z.enum(['manual', 'ai-confirmed', 'user-confirmed-observation']),
  note: z.string().max(500).optional(),
  /** The user does not know how long the change lasts. Never converted to a made-up duration. */
  durationUnknown: z.boolean().optional(),
  /** The user does not know when a resource returns. */
  availabilityUnknown: z.boolean().optional(),
});

export const EvidenceSchema = z.strictObject({
  id: IdSchema,
  provider: z.string().min(1).max(80),
  sourceUrl: z.string().url().max(500).optional(),
  retrievedAt: EpochMsSchema,
  validUntil: EpochMsSchema.optional(),
  eventTime: EpochMsSchema.optional(),
  kind: z.enum(['live', 'schedule', 'cached', 'user-provided', 'synthetic', 'unverified']),
  summary: z.string().min(1).max(500),
  availability: z.enum(['confirmed', 'unknown', 'unavailable']),
});

export const ChangeKindSchema = z.enum([
  'move',
  'extend',
  'shorten',
  'split',
  'defer',
  'cancel',
  'add',
  'replace',
  'unchanged',
  'conflict',
]);

export const ChangeSchema = z.strictObject({
  activityId: IdSchema,
  kind: ChangeKindSchema,
  before: ActivitySchema.nullable(),
  after: ActivitySchema.nullable(),
  reasonCode: z.string().min(1).max(60),
  evidenceIds: z.array(IdSchema).max(10),
});

export const UnresolvedSchema = z.strictObject({
  activityId: IdSchema,
  reason: z.enum([
    'fixed_conflict',
    'deadline_impossible',
    'resource_unavailable',
    'resource_unknown',
    'dependency_blocked',
    'capacity_exceeded',
    'travel_time_unknown',
    'no_valid_window',
    'duration_too_long',
    'user_deferred',
    'activity_missing',
  ]),
  options: z.array(z.string().max(200)).max(6),
});

export const StrategyIdSchema = z.enum(['familiar', 'protect', 'lighter']);

export const ProposalSchema = z.strictObject({
  id: IdSchema,
  planId: IdSchema,
  baseRevision: z.number().int().nonnegative(),
  disruptionId: IdSchema,
  generatedAt: EpochMsSchema,
  validUntil: EpochMsSchema.optional(),
  strategy: StrategyIdSchema,
  strategyLabel: z.string().max(60),
  candidate: PlanSchema,
  changes: z.array(ChangeSchema).max(200),
  hardViolations: z.array(z.string().max(300)).max(50),
  unresolved: z.array(UnresolvedSchema).max(200),
  scoreBreakdown: z.record(z.string(), z.number()),
  evidence: z.array(EvidenceSchema).max(20),
  nextActionId: IdSchema.nullable(),
  status: z.enum(['valid', 'partial', 'infeasible']),
  signature: z.string().max(400),
  truncated: z.boolean().optional(),
});

export const RevisionKindSchema = z.enum(['create', 'edit', 'recovery', 'undo', 'restore']);

export const RevisionSchema = z.strictObject({
  id: IdSchema,
  planId: IdSchema,
  revision: z.number().int().nonnegative(),
  // -1 marks the first version of a plan (no predecessor).
  previousRevision: z.number().int().min(-1),
  committedAt: EpochMsSchema,
  kind: RevisionKindSchema,
  before: PlanSchema.nullable(),
  after: PlanSchema,
  disruptionId: IdSchema.optional(),
  proposalId: IdSchema.optional(),
  summary: z.string().max(500).optional(),
});

/** Routine activities carry template-local IDs that are remapped on apply. */
export const RoutineActivitySchema = z.strictObject({
  id: IdSchema,
  title: z.string().min(1).max(LIMITS.title),
  notes: z.string().max(LIMITS.notes),
  category: CategorySchema,
  priority: PrioritySchema,
  flexibility: FlexibilitySchema,
  locked: z.boolean(),
  durationMin: z.number().int().positive().max(24 * 60),
  minDurationMin: z.number().int().nonnegative().max(24 * 60),
  canShorten: z.boolean(),
  dependencyIds: z.array(IdSchema).max(LIMITS.dependenciesPerActivity),
  resourceNames: z.array(z.string().min(1).max(60)).max(10),
  bufferBeforeMin: z.number().int().nonnegative().max(240),
  bufferAfterMin: z.number().int().nonnegative().max(240),
  /** Minutes from the day start, or null when unscheduled. */
  startOffsetMin: z.number().int().nonnegative().max(24 * 60).nullable(),
});

export const RoutineSchema = z.strictObject({
  id: IdSchema,
  name: z.string().min(1).max(80),
  description: z.string().max(500),
  activities: z.array(RoutineActivitySchema).max(50),
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
});

export const SettingsSchema = z.strictObject({
  id: z.literal('app'),
  timeZone: z.string().min(1).max(60),
  hour12: z.boolean(),
  onboarded: z.boolean(),
  aiEnabled: z.boolean(),
  aiShareConsentVersion: z.string().max(40).nullable(),
  defaultPreferences: PreferencesSchema,
  samplePlanIds: z.array(IdSchema).max(20),
  installPromptDismissedAt: EpochMsSchema.nullable(),
  notificationsAsked: z.boolean(),
  updatedAt: EpochMsSchema,
});

export const DraftSchema = z.strictObject({
  id: z.string().min(1).max(120),
  planId: IdSchema.nullable(),
  kind: z.string().max(40),
  data: z.unknown(),
  updatedAt: EpochMsSchema,
});

export const BackupSchema = z.strictObject({
  app: z.literal('planshift'),
  version: z.literal(1),
  exportedAt: EpochMsSchema,
  plans: z.array(PlanSchema).max(400),
  routines: z.array(RoutineSchema).max(100),
  settings: SettingsSchema.optional(),
  includeHistory: z.boolean(),
  revisions: z.array(RevisionSchema).max(4000).optional(),
  evidence: z.array(EvidenceSchema).max(500).optional(),
  disruptions: z.array(DisruptionSchema).max(1000).optional(),
});

export type ID = string;
export type EpochMs = number;
export type Interval = z.infer<typeof IntervalSchema>;
export type Priority = z.infer<typeof PrioritySchema>;
export type Status = z.infer<typeof StatusSchema>;
export type Flexibility = z.infer<typeof FlexibilitySchema>;
export type Category = z.infer<typeof CategorySchema>;
export type ActivitySource = z.infer<typeof ActivitySourceSchema>;
export type TransportMode = z.infer<typeof TransportModeSchema>;
export type TransportStatus = z.infer<typeof TransportStatusSchema>;
export type TransportProvenance = z.infer<typeof TransportProvenanceSchema>;
export type ReservationStatus = z.infer<typeof ReservationStatusSchema>;
export type TransportStation = z.infer<typeof TransportStationSchema>;
export type TransportLeg = z.infer<typeof TransportLegSchema>;
export type TransportReservation = z.infer<typeof TransportReservationSchema>;
export type TransportDetails = z.infer<typeof TransportDetailsSchema>;
export type CheckinResponse = z.infer<typeof CheckinResponseSchema>;
export type Checkin = z.infer<typeof CheckinSchema>;
export type Resource = z.infer<typeof ResourceSchema>;
export type AlternativeTemplate = z.infer<typeof AlternativeTemplateSchema>;
export type Activity = z.infer<typeof ActivitySchema>;
export type Preferences = z.infer<typeof PreferencesSchema>;
export type Plan = z.infer<typeof PlanSchema>;
export type DisruptionKind = z.infer<typeof DisruptionKindSchema>;
export type Disruption = z.infer<typeof DisruptionSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type ChangeKind = z.infer<typeof ChangeKindSchema>;
export type Change = z.infer<typeof ChangeSchema>;
export type Unresolved = z.infer<typeof UnresolvedSchema>;
export type UnresolvedReason = Unresolved['reason'];
export type StrategyId = z.infer<typeof StrategyIdSchema>;
export type Proposal = z.infer<typeof ProposalSchema>;
export type RevisionKind = z.infer<typeof RevisionKindSchema>;
export type Revision = z.infer<typeof RevisionSchema>;
export type RoutineActivity = z.infer<typeof RoutineActivitySchema>;
export type Routine = z.infer<typeof RoutineSchema>;
export type Settings = z.infer<typeof SettingsSchema>;
export type Draft = z.infer<typeof DraftSchema>;
export type Backup = z.infer<typeof BackupSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
  preserveOrder: true,
  preserveFamiliar: true,
  maxChoices: 2,
  preferFewerChanges: true,
  preferRest: true,
  defaultBufferMin: 0,
  dayStartLocal: '08:00',
  dayEndLocal: '20:00',
  allowOptionalDeferral: true,
  reduceMotion: false,
  textScale: 'normal',
  calmMode: false,
  theme: 'system',
  aiEnabled: false,
  aiShareConsentVersion: null,
  experience: 'standard',
  progressVisible: true,
  colorIntensity: 'full',
  proactiveCheckins: true,
  transportStatusRefresh: true,
  connectionWarnings: true,
  reducedCheckins: false,
};

export const AI_CONSENT_VERSION = '2026-12-12.1';

export const STRATEGY_LABELS: Record<StrategyId, string> = {
  familiar: 'Keep things familiar',
  protect: 'Protect important commitments',
  lighter: 'Make today lighter',
};
