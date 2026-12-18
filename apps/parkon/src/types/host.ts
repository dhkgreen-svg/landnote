export type HostPlanTier = 'FREE' | 'EVENT_PASS' | 'HOST_PRO';

export type HostThemeColor = 'emerald' | 'navy' | 'amber' | 'rose';

export interface HostSponsorBanner {
  id: string;
  name: string;
  badgeText?: string;
  linkUrl?: string;
}

export type HostTournamentSourceType = 'EXCEL' | 'PHOTO_OCR' | 'SCOREBOARD' | 'MANUAL';

export interface HostTournamentEntry {
  id: string;
  rank: number;
  playerName: string;
  division?: string;
  gender?: 'M' | 'F';
  clubOrRegion?: string;
  groupNumber?: string;
  courseScores?: Record<string, number>;
  totalScore: number;
  holeInOneCount?: number;
  staffName?: string;
}

export interface HostTournamentSummary {
  id: string;
  editionLabel: string;
  title: string;
  heldAt: string;
  courseName: string;
  totalParticipants: number;
  winnerName: string;
  winnerScore: number;
  sourceType: HostTournamentSourceType;
  youtubeUrl?: string;
  notes?: string;
  hasDetailedEntries: boolean;
}

export interface HostTournamentRecord extends HostTournamentSummary {
  hostSlug: string;
  entries: HostTournamentEntry[];
  photoUrls?: string[];
  updatedAt: string;
  createdAt: string;
}

export interface TournamentHostBrand {
  slug: string;
  brandName: string;
  subtitle?: string;
  logoText?: string;
  logoUrl?: string;
  youtubeUrl?: string;
  websiteUrl?: string;
  themeColor: HostThemeColor;
  planTier: HostPlanTier;
  sponsors: HostSponsorBanner[];
  tournamentSummaries: HostTournamentSummary[];
  ownerPin?: string;
  staffPin?: string;
  hasOwnerPin?: boolean;
  hasStaffPin?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HostHallOfFameSummary {
  totalEditions: number;
  cumulativeParticipants: number;
  defendingChampions: Array<{
    editionLabel: string;
    title: string;
    heldAt: string;
    courseName: string;
    winnerName: string;
    winnerScore: number;
    totalParticipants: number;
  }>;
  courseRecords: Array<{
    playerName: string;
    score: number;
    editionLabel: string;
    courseName: string;
    heldAt: string;
  }>;
  frequentPlayers: Array<{
    playerName: string;
    appearances: number;
    bestScore: number;
    avgScore: number;
  }>;
  holeInOneHonors: Array<{
    playerName: string;
    editionLabel: string;
    count: number;
  }>;
}
