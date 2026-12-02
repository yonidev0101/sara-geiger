import type { Kind } from './divisions';

export type UnitStatus = 'free' | 'taken' | 'read';
export type DedicationKind = 'ilui' | 'refua' | 'hatzlacha';

export const DEDICATION_LABELS: Record<DedicationKind, string> = {
  ilui: 'לעילוי נשמת',
  refua: 'לרפואת',
  hatzlacha: 'להצלחת',
};

export interface PublicUnit {
  id: number;
  idx: number;
  label: string;
  sublabel: string | null;
  detail: string;
  group: string;
  ref: string;
  status: UnitStatus;
  takerName: string | null;
  mine: boolean;
  /** Which copy of the book this unit belongs to, when a campaign divides several books (1-based). */
  copy: number;
  /** Number of chapters (or chapter parts) in this unit. */
  parts: number;
  /** Indexes of the parts the taker has marked as read. */
  progress: number[];
}

export interface PublicCampaign {
  slug: string;
  title: string;
  kind: Kind;
  kindLabel: string;
  openerName: string | null;
  deadline: string | null;
  round: number;
  completedRounds: number;
  status: 'active' | 'closed';
  isPublic: boolean;
  autoRenew: boolean;
  releaseDays: number | null;
  /** How many complete books of Tehillim this campaign divides. */
  copies: number;
  /** The campaign's own dedication, shown up front instead of the default one. */
  dedication: { kind: DedicationKind; name: string } | null;
  /** A few lines from the opener, shown at the top of the campaign. */
  description: string | null;
}

export interface Counts {
  free: number;
  taken: number;
  read: number;
  total: number;
}

export interface ActivityItem {
  kind: 'take' | 'read' | 'complete';
  name: string | null;
  count: number;
  at: string;
}

export interface CampaignState {
  campaign: PublicCampaign;
  units: PublicUnit[];
  dedications: { kind: DedicationKind; name: string }[];
  counts: Counts;
  activity: ActivityItem[];
  participants: number;
}

export interface AdminUnit extends PublicUnit {
  takenAt: string | null;
  readAt: string | null;
}

export interface AdminState extends CampaignState {
  units: AdminUnit[];
  adminDedications: { id: number; kind: DedicationKind; name: string; hidden: boolean }[];
  split119: boolean;
  /** The division can change only while nothing is taken. */
  canChangeKind: boolean;
  /** The last book can be removed only while nothing in it is taken. */
  lastCopyFree: boolean;
  deleted: { at: string; by: 'opener' | 'owner' } | null;
  /** True when the site owner is looking, from the console. */
  owner: boolean;
}

export interface CampaignSummary {
  slug: string;
  title: string;
  copies: number;
  dedication: { kind: DedicationKind; name: string } | null;
  kindLabel: string;
  openerName: string | null;
  round: number;
  deadline: string | null;
  participants: number;
  counts: Counts;
}

export interface MyUnit {
  id: number;
  label: string;
  sublabel: string | null;
  detail: string;
  ref: string;
  parts: number;
  progress: number[];
  group: string;
  copy: number;
  campaignKind: Kind;
  status: 'taken' | 'read';
  campaignSlug: string;
  campaignTitle: string;
  campaignActive: boolean;
}

export interface ReaderUnit {
  dedication: { kind: DedicationKind; name: string } | null;
  id: number;
  label: string;
  detail: string;
  ref: string;
  parts: number;
  status: UnitStatus;
  mine: boolean;
  campaignSlug: string;
  campaignTitle: string;
  campaignActive: boolean;
}
