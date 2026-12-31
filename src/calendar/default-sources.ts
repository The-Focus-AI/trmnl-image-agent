import type { FeedPolicy, FollowedFeedRecord } from './types.js';
import directory from './social-directory.json' with { type: 'json' };

interface SeedFeedSpec {
  id: string;
  name: string;
  type: FollowedFeedRecord['type'];
  handleOrUrl: string;
  url: string;
  town: string;
  category: FollowedFeedRecord['category'];
  enabled: boolean;
  policy?: FeedPolicy;
  autoApprove: boolean;
  notes: string;
}

// Only explicitly categorized accounts in the directory are scheduled by default.
const directorySeeds = directory.flatMap(
  ({ instagram, instagramCategory, instagramPolicy, manual, name, town, notes }): SeedFeedSpec[] => {
    if (!instagram || !instagramCategory || manual) return [];
    return [{
      id: 'feed-ig-' + instagram.replace(/[._]/g, ''),
      name,
      type: 'instagram',
      handleOrUrl: '@' + instagram,
      url: `https://www.instagram.com/${instagram}/`,
      town,
      category: instagramCategory as SeedFeedSpec['category'],
      policy: instagramPolicy === 'regional' ? 'regional' : 'local',
      enabled: true,
      autoApprove: false,
      notes,
    }];
  },
);

// Keep the original 21-profile onboarding batch independent of regional feeds.
export const CORNWALL_INSTAGRAM = directorySeeds.filter(f => f.policy === 'local');
export const REGIONAL_INSTAGRAM = directorySeeds.filter(f => f.policy === 'regional');

export function instagramHandle(value?: string): string | undefined {
  const profile = value?.trim().toLowerCase();
  if (!profile) return;
  const url = URL.parse(profile);
  if (!url) return /^@?([a-z0-9._]{1,30})$/.exec(profile)?.[1];
  if (/^(?:www\.)?instagram\.com$/.test(url.hostname)) {
    return /^\/([a-z0-9._]{1,30})\/?$/.exec(url.pathname)?.[1];
  }
}

export function isFeedPolicy(value: unknown): value is FeedPolicy {
  return value === 'local' || value === 'regional' || value === 'monitor';
}

export function feedPolicy(feed: { policy?: FeedPolicy; url?: string; handleOrUrl?: string }): FeedPolicy {
  if (isFeedPolicy(feed.policy)) return feed.policy;
  const handle = instagramHandle(feed.url) ?? instagramHandle(feed.handleOrUrl);
  return handle && REGIONAL_INSTAGRAM.some(f => instagramHandle(f.url) === handle) ? 'regional' : 'local';
}

export const CHRONICLE_WEB_URL = 'https://cornwallchronicle.org/feed/';

export function isChronicleWebFeed(feed?: { type: string; url: string }): boolean {
  return feed?.type === 'website' && (feed.url === CHRONICLE_WEB_URL || feed.url === CHRONICLE_WEB_URL.slice(0, -1));
}

const DEFAULT_FEED_SPECS: SeedFeedSpec[] = [
  // Chronicle (1)
  {
    id: 'feed-chronicle-main',
    name: 'Cornwall Chronicle',
    type: 'chronicle',
    handleOrUrl: 'https://cornwallchronicle.org/',
    url: 'https://cornwallchronicle.org/',
    town: 'Cornwall',
    category: 'community',
    enabled: true,
    autoApprove: true,
    notes: 'Monthly PDF issue & insert calendar digest',
  },

  // News articles have their own hourly import, separate from the monthly calendar.
  {
    id: 'feed-web-chronicle-exclusives',
    name: 'Cornwall Chronicle Web Exclusives',
    type: 'website',
    handleOrUrl: CHRONICLE_WEB_URL,
    url: CHRONICLE_WEB_URL,
    town: 'Cornwall',
    category: 'community',
    enabled: true,
    policy: 'local',
    autoApprove: false,
    notes: 'Hourly news from the Chronicle’s Web Exclusives. The monthly PDF supplies calendar listings.',
  },

  // Community websites
  {
    id: 'feed-web-cornwall-gov',
    name: 'Town of Cornwall',
    type: 'website',
    handleOrUrl: 'https://www.cornwallct.gov/',
    url: 'https://www.cornwallct.gov/',
    town: 'Cornwall',
    category: 'town',
    enabled: true,
    autoApprove: true,
    notes: 'Official municipal portal, public meetings & notices',
  },
  {
    id: 'feed-web-cornwallct-org',
    name: 'Cornwall CT Portal',
    type: 'website',
    handleOrUrl: 'https://cornwallct.org/',
    url: 'https://cornwallct.org/',
    town: 'Cornwall',
    category: 'town',
    enabled: true,
    autoApprove: true,
    notes: 'Town calendar, committees & community bulletins',
  },
  {
    id: 'feed-web-cornwall-library',
    name: 'Cornwall Library Events',
    type: 'website',
    handleOrUrl: 'https://cornwalllibrary.org/events/',
    url: 'https://cornwalllibrary.org/events/',
    town: 'Cornwall',
    category: 'library',
    enabled: true,
    autoApprove: true,
    notes: 'Author talks, exhibitions, film nights & family programs',
  },
  {
    id: 'feed-web-cct',
    name: 'Cornwall Conservation Trust',
    type: 'website',
    handleOrUrl: 'https://cornwallconservationtrust.org/',
    url: 'https://cornwallconservationtrust.org/',
    town: 'Cornwall',
    category: 'outdoors',
    enabled: true,
    autoApprove: true,
    notes: 'Guided hikes, trail workdays & preserve notices',
  },
  {
    id: 'feed-web-chs',
    name: 'Cornwall Historical Society',
    type: 'website',
    handleOrUrl: 'https://cornwallhistoricalsociety.org/',
    url: 'https://cornwallhistoricalsociety.org/',
    town: 'Cornwall',
    category: 'community',
    enabled: true,
    autoApprove: true,
    notes: 'Exhibits, lectures & 7 Pine St archive events',
  },
  {
    id: 'feed-web-cvfd',
    name: 'Cornwall Volunteer Fire Dept',
    type: 'website',
    handleOrUrl: 'https://www.cornwallfire.org/',
    url: 'https://www.cornwallfire.org/',
    town: 'Cornwall',
    category: 'town',
    enabled: true,
    autoApprove: true,
    notes: 'Firehouse suppers, fundraisers & safety advisories',
  },
  {
    id: 'feed-web-region1',
    name: 'Region 1 Schools',
    type: 'website',
    handleOrUrl: 'https://region1schools.org/',
    url: 'https://region1schools.org/',
    town: 'Falls Village / Region 1',
    category: 'school',
    enabled: true,
    autoApprove: true,
    notes: 'HVRHS & Cornwall Consolidated School calendar & alerts',
  },
  {
    id: 'feed-web-hughes',
    name: 'Hughes Memorial Union',
    type: 'website',
    handleOrUrl: 'https://hughesmemorialunion.com/',
    url: 'https://hughesmemorialunion.com/',
    town: 'West Cornwall',
    category: 'community',
    enabled: true,
    autoApprove: false,
    notes: 'Village hall gatherings & community space listings',
  },
  {
    id: 'feed-web-explore-cornwall',
    name: 'Explore Cornwall CT',
    type: 'website',
    handleOrUrl: 'https://explorecornwallct.com/',
    url: 'https://explorecornwallct.com/',
    town: 'Cornwall',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Local merchant, farm & visitor calendar directory',
  },
  {
    id: 'feed-web-mohawk',
    name: 'Mohawk Mountain',
    type: 'website',
    handleOrUrl: 'https://www.mohawkmtn.com/snow-report/',
    url: 'https://www.mohawkmtn.com/snow-report/',
    town: 'Cornwall',
    category: 'outdoors',
    enabled: true,
    autoApprove: false,
    notes: 'Snowmaking, lift openings & mountain events',
  },
  {
    id: 'feed-web-cornwall-market',
    name: 'Cornwall Market',
    type: 'website',
    handleOrUrl: 'https://cornwallmarket.com/',
    url: 'https://cornwallmarket.com/',
    town: 'Cornwall Bridge',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Cafe specials, pop-ups & Cornwall Music Bowl concerts',
  },
  {
    id: 'feed-web-pink-house',
    name: 'The Pink House',
    type: 'website',
    handleOrUrl: 'https://thepinkhousect.com/',
    url: 'https://thepinkhousect.com/',
    town: 'West Cornwall',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Seasonal brunch, dinners & village supper nights',
  },
  {
    id: 'feed-web-wish-house',
    name: 'The Wish House & Souterrain Gallery',
    type: 'website',
    handleOrUrl: 'https://wishhouse.com/',
    url: 'https://wishhouse.com/',
    town: 'West Cornwall',
    category: 'arts',
    enabled: true,
    autoApprove: false,
    notes: 'Gallery openings, artist talks & lawn markets',
  },
  {
    id: 'feed-web-sharon-playhouse',
    name: 'Sharon Playhouse',
    type: 'website',
    handleOrUrl: 'https://www.sharonplayhouse.org/',
    url: 'https://www.sharonplayhouse.org/',
    town: 'Sharon',
    category: 'arts',
    enabled: true,
    autoApprove: false,
    notes: 'Regional theater performances & community nights',
  },
  {
    id: 'feed-web-music-mountain',
    name: 'Music Mountain',
    type: 'website',
    handleOrUrl: 'https://musicmountain.org/',
    url: 'https://musicmountain.org/',
    town: 'Falls Village',
    category: 'arts',
    enabled: true,
    autoApprove: false,
    notes: 'Chamber music concerts & weekend recitals',
  },

  // Instagram (13 original accounts and 21 local directory selections)
  {
    id: 'feed-ig-cornwallmarket',
    name: 'Cornwall Market',
    type: 'instagram',
    handleOrUrl: '@cornwallmarket',
    url: 'https://www.instagram.com/cornwallmarket/',
    town: 'Cornwall Bridge',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Daily pastries, pop-up markets & Music Bowl lineups',
  },
  {
    id: 'feed-ig-thepinkhousect',
    name: 'The Pink House',
    type: 'instagram',
    handleOrUrl: '@thepinkhousect',
    url: 'https://www.instagram.com/thepinkhousect/',
    town: 'West Cornwall',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Seasonal menus, coffee hours & dinner specials',
  },
  {
    id: 'feed-ig-thelocaltheunion',
    name: 'The Local',
    type: 'instagram',
    handleOrUrl: '@thelocaltheunion',
    url: 'https://www.instagram.com/thelocaltheunion/',
    town: 'West Cornwall',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Co-op storefront for Cornwall farmers & makers',
  },
  {
    id: 'feed-ig-calfandclover',
    name: 'Calf & Clover Creamery',
    type: 'instagram',
    handleOrUrl: '@calfandclover',
    url: 'https://www.instagram.com/calfandclover/',
    town: 'Cornwall',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Honor-system farm store dairy, meats & maple syrup',
  },
  {
    id: 'feed-ig-cornwallbridgepottery',
    name: 'Cornwall Bridge Pottery',
    type: 'instagram',
    handleOrUrl: '@cornwallbridgepottery',
    url: 'https://www.instagram.com/cornwallbridgepottery/',
    town: 'Cornwall Bridge',
    category: 'arts',
    enabled: true,
    autoApprove: false,
    notes: 'Wood-fired kiln openings & studio demos',
  },
  {
    id: 'feed-ig-mohawkmtn',
    name: 'Mohawk Mountain Ski Area',
    type: 'instagram',
    handleOrUrl: '@mohawkmtn',
    url: 'https://www.instagram.com/mohawkmtn/',
    town: 'Cornwall',
    category: 'outdoors',
    enabled: true,
    autoApprove: false,
    notes: 'Snowmaking updates, lift status & night skiing events',
  },
  {
    id: 'feed-ig-coveredbridgeebike',
    name: 'Covered Bridge Electric Bike',
    type: 'instagram',
    handleOrUrl: '@coveredbridgeebike',
    url: 'https://www.instagram.com/coveredbridgeebike/',
    town: 'West Cornwall',
    category: 'outdoors',
    enabled: true,
    autoApprove: false,
    notes: 'Housatonic trail rides, demos & weekend tours',
  },
  {
    id: 'feed-ig-thecornwallctlibrary',
    name: 'The Cornwall Library',
    type: 'instagram',
    handleOrUrl: '@thecornwallctlibrary',
    url: 'https://www.instagram.com/thecornwallctlibrary/',
    town: 'Cornwall',
    category: 'library',
    enabled: true,
    autoApprove: false,
    notes: 'Author talks, gallery exhibits & kids programs',
  },
  {
    id: 'feed-ig-orehill',
    name: 'Ore Hill & Swyft',
    type: 'instagram',
    handleOrUrl: '@ore.hill',
    url: 'https://www.instagram.com/ore.hill/',
    town: 'Kent',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Farm-to-table tasting dinners & tavern nights',
  },
  {
    id: 'feed-ig-houseofbooksct',
    name: 'House of Books',
    type: 'instagram',
    handleOrUrl: '@houseofbooksct',
    url: 'https://www.instagram.com/houseofbooksct/',
    town: 'Kent',
    category: 'arts',
    enabled: true,
    autoApprove: false,
    notes: 'Author readings & book signings',
  },
  {
    id: 'feed-ig-sharonplayhouse',
    name: 'Sharon Playhouse',
    type: 'instagram',
    handleOrUrl: '@sharonplayhouse',
    url: 'https://www.instagram.com/sharonplayhouse/',
    town: 'Sharon',
    category: 'arts',
    enabled: true,
    autoApprove: false,
    notes: 'Show dates, cabarets & holiday productions',
  },
  {
    id: 'feed-ig-thorncrestfarm',
    name: 'Thorncrest Farm',
    type: 'instagram',
    handleOrUrl: '@thorncrestfarm',
    url: 'https://www.instagram.com/thorncrestfarm/',
    town: 'Goshen',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Milk House Chocolates seasonal releases & farm hours',
  },
  {
    id: 'feed-ig-whitehartinn',
    name: 'The White Hart Inn',
    type: 'instagram',
    handleOrUrl: '@whitehart_inn',
    url: 'https://www.instagram.com/whitehart_inn/',
    town: 'Salisbury',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Taproom evenings, markets & speaker nights',
  },

  ...directorySeeds,

  // Facebook Pages (7)
  {
    id: 'feed-fb-cornwall-library',
    name: 'The Cornwall Library (Facebook)',
    type: 'facebook',
    handleOrUrl: 'https://www.facebook.com/TheCornwallLibrary/',
    url: 'https://www.facebook.com/TheCornwallLibrary/',
    town: 'Cornwall',
    category: 'library',
    enabled: true,
    autoApprove: false,
    notes: 'Library event reminders & last-minute weather updates',
  },
  {
    id: 'feed-fb-cct',
    name: 'Cornwall Conservation Trust (Facebook)',
    type: 'facebook',
    handleOrUrl: 'https://www.facebook.com/CornwallConservationTrust/',
    url: 'https://www.facebook.com/CornwallConservationTrust/',
    town: 'Cornwall',
    category: 'outdoors',
    enabled: true,
    autoApprove: false,
    notes: 'Hike meetups & trail alerts',
  },
  {
    id: 'feed-fb-chs',
    name: 'Cornwall Historical Society (Facebook)',
    type: 'facebook',
    handleOrUrl: 'https://www.facebook.com/CornwallHistoricalSociety/',
    url: 'https://www.facebook.com/CornwallHistoricalSociety/',
    town: 'Cornwall',
    category: 'community',
    enabled: true,
    autoApprove: false,
    notes: 'Historical talks & archive highlights',
  },
  {
    id: 'feed-fb-cvfd',
    name: 'Cornwall Volunteer Fire Dept (Facebook)',
    type: 'facebook',
    handleOrUrl: 'https://www.facebook.com/CornwallVolunteerFireDept/',
    url: 'https://www.facebook.com/CornwallVolunteerFireDept/',
    town: 'Cornwall',
    category: 'town',
    enabled: true,
    autoApprove: false,
    notes: 'Community suppers, road advisories & drills',
  },
  {
    id: 'feed-fb-paleys',
    name: "Paley's Farm Market (Facebook)",
    type: 'facebook',
    handleOrUrl: 'https://www.facebook.com/PaleysFarmMarket/',
    url: 'https://www.facebook.com/PaleysFarmMarket/',
    town: 'Sharon',
    category: 'business',
    enabled: true,
    autoApprove: false,
    notes: 'Seasonal produce, greenhouse openings & holiday hours',
  },
  {
    id: 'feed-fb-music-mountain',
    name: 'Music Mountain (Facebook)',
    type: 'facebook',
    handleOrUrl: 'https://www.facebook.com/MusicMountainCT/',
    url: 'https://www.facebook.com/MusicMountainCT/',
    town: 'Falls Village',
    category: 'arts',
    enabled: true,
    autoApprove: false,
    notes: 'Concert announcements & ticket updates',
  },
  {
    id: 'feed-fb-cornwall-community',
    name: 'Cornwall CT Community Notices',
    type: 'facebook',
    handleOrUrl: 'https://www.facebook.com/search/top?q=Cornwall%20CT',
    url: 'https://www.facebook.com/search/top?q=Cornwall%20CT',
    town: 'Cornwall',
    category: 'community',
    enabled: true,
    autoApprove: false,
    notes: 'Local tag & community event bulletin search',
  },
];

export function createDefaultFollowedFeeds(nowIso = new Date().toISOString()): FollowedFeedRecord[] {
  return DEFAULT_FEED_SPECS.map((spec) => ({
    ...spec,
    policy: feedPolicy(spec),
    lastCheckedAt: null,
    lastFoundCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}
