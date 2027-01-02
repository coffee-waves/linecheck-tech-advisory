export type ThemeMode = 'light' | 'dark';

export type AppRole = 'system_admin' | 'user_admin' | 'normal_user' | 'guest';

export interface AdminAccountRecord {
  uid: string;
  email: string;
  role: 'founder' | 'admin';
  createdAtLabel: string;
}

export type ActiveView =
  | 'overview'
  | 'checklists'
  | 'portfolio'
  | 'workspace'
  | 'operations'
  | 'release';

export type ChecklistCategory =
  | 'Sunday Readiness'
  | 'Security & Governance'
  | 'Client Onboarding'
  | 'Capital / UAT'
  | 'Custom';

export interface ChecklistItem {
  id: string;
  label: string;
  completed: boolean;
  owner?: string;
}

export interface SavedChecklist {
  id: string;
  title: string;
  category: ChecklistCategory;
  cadence: string;
  campusTag: string;
  notes: string;
  updatedAt: string;
  items: ChecklistItem[];
}

export type EngagementStatus =
  | 'Onboarding'
  | 'Active Soundcheck'
  | 'Active Retainer'
  | 'Active TPM Project'
  | 'Completed';

export type ServiceTier =
  | '14-Day Tech Soundcheck'
  | 'Advisory & Governance Retainer'
  | 'Capital & Migration TPM';

export interface ClientEngagement {
  id: string;
  clientId: string;
  churchName: string;
  cityState: string;
  weeklyAttendance: string;
  status: EngagementStatus;
  serviceTier: ServiceTier;
  sowId: string;
  monthlyMrr: number;
  signedSowValue: number;
  totalCollected: number;
  unpaidAr: number;
  openFollowUps: number;
  health: 'Green' | 'Yellow' | 'Red';
  primarySponsor: string;
  termSummary: string;
  nextAction: string;
}

export interface ContactPerson {
  id: string;
  role: string;
  name: string;
  email: string;
  phone: string;
  authority: string;
}

export interface VlanSegment {
  vlanId: string;
  purpose: string;
  subnet: string;
  ssid: string;
  policyNotes: string;
}

export interface GovernanceDecision {
  id: string;
  date: string;
  decision: string;
  approvedBy: string;
  budgetImpact: string;
}

export interface ChurchProfile {
  clientId: string;
  churchName: string;
  legalEntityName: string;
  einLastFour: string;
  campusAddress: string;
  weeklyAttendance: string;
  serviceTimes: string;
  highAttendanceDates: string;
  primaryDomain: string;
  emailPlatform: string;
  dnsProvider: string;
  primaryIsp: string;
  secondaryFailover: string;
  failoverLastTested: string;
  coreFirewall: string;
  closetLocation: string;
  upsBackup: string;
  chmsApp: string;
  checkinStations: string;
  spareKitLocation: string;
  productionRig: string;
  mfaEnforced: 'Yes' | 'In Progress' | 'No';
  spfStatus: string;
  dkimStatus: string;
  dmarcPolicy: string;
  backupTarget: string;
  lastRestoreTest: string;
  lastUpdated: string;
  contacts: ContactPerson[];
  vlans: VlanSegment[];
  decisions: GovernanceDecision[];
}

export interface SaasEntry {
  id: string;
  clientId: string;
  platform: string;
  category: string;
  legalOwner: string;
  adminCustodians: string;
  mfaEnforced: 'Yes' | 'No' | 'N/A';
  nonprofitGrant: string;
  seatsPlan: string;
  monthlyCost: number;
  renewalCycle: string;
  integrations: string;
  vaultRef: string;
}

export interface ProjectMilestone {
  id: string;
  clientId: string;
  phase: string;
  deliverable: string;
  owner: string;
  targetDate: string;
  status: 'Done' | 'Open' | 'Planned';
  signOffDate: string;
}

export interface MonthlySyncNote {
  id: string;
  clientId: string;
  date: string;
  attendees: string;
  sundayHealthRecap: string;
  roadmapUpdates: string[];
  upcomingLookahead: string;
  actionItems: string[];
}

export interface FridayException {
  id: string;
  clientId: string;
  date: string;
  systemChannel: string;
  issueObserved: string;
  resolution: string;
  status: 'Resolved' | 'Monitoring' | 'Open';
}

export type DisplayPermission =
  | 'Anonymized Only'
  | 'Named + City'
  | 'Named + Logo + Quote'
  | 'Private Reference Calls Only';

export interface OutcomeMetric {
  value: string;
  label: string;
  source: string;
}

export interface PortfolioCaseStudy {
  id: string;
  portfolioId: string;
  actualChurchName: string;
  anonymizedLabel: string;
  countyCityState: string;
  attendanceCampuses: string;
  serviceTier: ServiceTier;
  engagementStatus: 'Committed' | 'Onboarding' | 'Active Retainer' | 'Completed';
  timeframe: string;
  referralSource: string;
  releaseSigned: boolean;
  displayPermission: DisplayPermission;
  publishedOnWeb: boolean;
  isSample: boolean;
  headline: string;
  beforeSundayRisk: string;
  beforeStewardshipRisk: string;
  beforeGovernanceRisk: string;
  deliverables: string[];
  metrics: [OutcomeMetric, OutcomeMetric, OutcomeMetric];
  platformsCovered: string[];
  approvedQuote: string;
  approvedAttribution: string;
}

export interface ReferralRecord {
  id: string;
  dateLogged: string;
  referringPastor: string;
  referringChurch: string;
  referredChurch: string;
  referredLeader: string;
  stage: 'Warm Intro' | '60-Min Triage Scheduled' | 'Proposal Sent' | 'Won' | 'Not Now';
  wonRevenue: number;
  creditEligible: boolean;
  creditPaid: boolean;
  isSample: boolean;
  notes: string;
}

export interface ReleaseAuthorization {
  id: string;
  submittedAt: string;
  churchName: string;
  cityCountyState: string;
  leaderNameTitle: string;
  engagementType: ServiceTier;
  optionAAnonymized: boolean;
  optionBNamedCity: boolean;
  optionCLogoDisplay: boolean;
  optionDApprovedQuote: boolean;
  optionEPrivateRefCalls: boolean;
  approvedQuoteText: string;
  approvedAttribution: string;
  signatureName: string;
  authorizationDate: string;
}

export interface TriageInquiry {
  id: string;
  submittedAt: string;
  churchName: string;
  leaderName: string;
  role: string;
  email: string;
  weeklyAttendance: string;
  interest: ServiceTier;
  referredBy: string;
  primaryPainPoint: string;
}
