export type CalendarEventStatus = 'pending' | 'approved' | 'hidden';

export type CalendarEventCategory =
  | 'community'
  | 'library'
  | 'town'
  | 'school'
  | 'outdoors'
  | 'arts'
  | 'business';

export type CalendarEventSource =
  | 'chronicle'
  | 'cornwallct'
  | 'parallel-extract'
  | 'parallel-search'
  | 'instagram'
  | 'facebook'
  | 'manual';

export type FollowedFeedType = 'website' | 'instagram' | 'facebook' | 'chronicle';
export type FeedPolicy = 'local' | 'regional' | 'monitor';

export interface FollowedFeedRecord {
  id: string;
  name: string;
  type: FollowedFeedType;
  handleOrUrl: string;
  url: string;
  town: string;
  category: CalendarEventCategory;
  enabled: boolean;
  policy?: FeedPolicy;
  autoApprove: boolean;
  notes?: string;
  lastCheckedAt?: string | null;
  lastFoundCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateFollowedFeedInput {
  id?: string;
  name: string;
  type: FollowedFeedType;
  handleOrUrl: string;
  url?: string;
  town?: string;
  category?: CalendarEventCategory;
  enabled?: boolean;
  policy?: FeedPolicy;
  autoApprove?: boolean;
  notes?: string;
}

export interface UpdateFollowedFeedInput {
  name?: string;
  type?: FollowedFeedType;
  handleOrUrl?: string;
  url?: string;
  town?: string;
  category?: CalendarEventCategory;
  enabled?: boolean;
  policy?: FeedPolicy;
  autoApprove?: boolean;
  notes?: string | null;
}

export interface CalendarEventRecord {
  id: string;
  date: string;
  endDate?: string;
  time: string;
  title: string;
  location: string;
  summary: string;
  url?: string;
  category: CalendarEventCategory;
  source: CalendarEventSource;
  sourceLabel: string;
  status: CalendarEventStatus;
  pinToTrmnl: boolean;
  excludeFromTrmnl: boolean;
  trmnlTitleOverride?: string;
  trmnlWhereTimeOverride?: string;
  isMajor: boolean;
  editedByHuman: boolean;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string;
}

export interface CalendarIngestMeta {
  lastIngestedAt: string | null;
  lastTownSyncAt?: string;
  lastTrigger: 'manual' | 'cron' | 'auto' | null;
  chronicleIssue: string | null;
  totalEvents: number;
  addedCount: number;
  updatedCount: number;
  preservedHumanEdits: number;
  sourcesUsed: string[];
  errors: string[];
}

export interface WeeklyNewsletterDraft {
  weekId: string;
  weekStartIso: string;
  weekEndIso: string;
  status: 'draft' | 'published';
  subject: string;
  introNote: string;
  includedEventIds: string[];
  includedStoryIds: string[];
  includedPhotoIds: string[];
  html: string;
  markdown: string;
  plainText: string;
  generatedAt: string;
  updatedAt: string;
}

export interface CreateCalendarEventInput {
  id?: string;
  date: string;
  endDate?: string;
  time?: string;
  title: string;
  location?: string;
  summary?: string;
  url?: string;
  category?: CalendarEventCategory;
  source?: CalendarEventSource;
  sourceLabel?: string;
  status?: CalendarEventStatus;
  pinToTrmnl?: boolean;
  excludeFromTrmnl?: boolean;
  trmnlTitleOverride?: string;
  trmnlWhereTimeOverride?: string;
  isMajor?: boolean;
  editedByHuman?: boolean;
}

export interface UpdateCalendarEventInput {
  date?: string;
  endDate?: string | null;
  time?: string;
  title?: string;
  location?: string;
  summary?: string;
  url?: string | null;
  category?: CalendarEventCategory;
  status?: CalendarEventStatus;
  pinToTrmnl?: boolean;
  excludeFromTrmnl?: boolean;
  trmnlTitleOverride?: string | null;
  trmnlWhereTimeOverride?: string | null;
  isMajor?: boolean;
  editedByHuman?: boolean;
}

export interface CalendarIngestResult {
  meta: CalendarIngestMeta;
  events: CalendarEventRecord[];
}
