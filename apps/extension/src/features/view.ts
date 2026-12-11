import type {
  AnalyzeResponse,
  BuildingCandidate,
  CostEstimate,
  ExtractedListing,
  Fact,
  MatchResult,
  NormalizedAddress,
  Preferences,
  ProviderNote,
  PublicRecord,
  RedFlag,
  RequirementResult,
  ResearchLink,
  Settings,
  ThemeFinding,
  TourQuestion,
} from "@leaselens/core";
import type { ResearchApi } from "../lib/api";
import type { Async, ResearchState } from "../lib/useResearch";

/** Everything a tab needs to render, derived once in App. */
export interface ResearchView {
  listing: ExtractedListing;
  address: NormalizedAddress;
  state: ResearchState;
  match: MatchResult | null;
  matchNotes: ProviderNote[];
  offline: boolean;
  selected: BuildingCandidate | null;
  userConfirmed: boolean;
  records: PublicRecord[];
  facts: Fact[];
  flags: RedFlag[];
  themes: ThemeFinding[];
  aiThemes: Async<AnalyzeResponse>;
  requirements: RequirementResult[];
  questions: TourQuestion[];
  costs: CostEstimate | null;
  links: ResearchLink[];
  prefs: Preferences;
  settings: Settings;
  notes: string;
  demo: boolean;
  api: ResearchApi | null;
  isSaved: boolean;
  commuteMinutes: number | null;
  actions: {
    confirm: (candidateId: string) => void;
    unconfirm: () => void;
    save: () => void;
    retry: () => void;
    setNotes: (text: string) => void;
    runAiAnalysis: () => void;
    setCommuteMinutes: (m: number | null) => void;
    goTo: (tab: TabId) => void;
  };
}

export type TabId = "overview" | "reviews" | "building" | "area" | "saved";
