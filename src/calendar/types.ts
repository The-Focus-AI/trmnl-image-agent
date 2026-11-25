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
  | 'parallel-extract'
  | 'parallel-search'
  | 'manual';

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
