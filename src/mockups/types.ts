import type { HourlyPoint } from '../types.js';

export type MockupCategory = 'print' | 'daily' | 'visual';
export type MockupMode = 'web' | 'email';

export interface TownEventItem {
  id: string;
  date: string;
  dateLabel: string;
  dayShort: string;
  time: string;
  title: string;
  location: string;
  summary: string;
  category: string;
  url?: string;
  isMajor?: boolean;
}

export interface TownBriefItem {
  topic: string;
  headline: string;
  body: string;
}

export interface TownPublicationData {
  generatedAt: string;
  issueDate: string;
  weekRange: string;
  volumeLabel: string;
  townLine: string;
  alertBanner: string | null;
  weather: {
    currentTempF: number;
    highF: number;
    lowF: number;
    conditions: string;
    wind: string;
    summaryLine: string;
    lookaheadLine: string;
    hourly: HourlyPoint[];
  };
  river: {
    siteName: string;
    siteCode: string;
    dischargeCfs: number | null;
    gageHeightFt: number | null;
    readingLabel: string;
    statusLabel: string;
    anglerNote: string;
  };
  schools: {
    statusLabel: string;
    detail: string;
  };
  almanac: {
    sunrise: string;
    sunset: string;
    dayLengthLabel: string;
    daylightDeltaLabel: string;
    moonPhaseName: string;
    moonIlluminationPct: number;
    moonPhaseFraction: number;
    phenologyNote: string;
  };
  seasonalSpotlight: {
    label: string;
    headline: string;
    metric: string;
    body: string;
  };
  leadStory: {
    headline: string;
    deck: string;
    byline: string;
    paragraphs: string[];
    pullQuote: string;
  };
  briefs: TownBriefItem[];
  natureColumn: {
    title: string;
    byline: string;
    summary: string;
    paragraphs: string[];
  };
  events: TownEventItem[];
}

export interface MockupWebRender {
  title: string;
  fontsHref: string;
  styles: string;
  bodyHtml: string;
}

export interface MockupEmailRender {
  subject: string;
  preheader: string;
  html: string;
}

export interface MockupDefinition {
  slug: string;
  name: string;
  formatLabel: string;
  category: MockupCategory;
  audienceNote: string;
  palette: {
    bg: string;
    surface: string;
    ink: string;
    accent: string;
  };
  fontPairing: string;
  previewImage?: string;
  renderWeb: (data: TownPublicationData) => MockupWebRender;
  renderEmail: (data: TownPublicationData) => MockupEmailRender;
}
