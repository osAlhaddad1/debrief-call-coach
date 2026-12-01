export type Speaker = 'you' | 'them' | '?';

export interface Segment {
  start: number;
  end: number;
  text: string;
  speaker: Speaker;
  /** Voice number from speaker recognition (same number = same person), when available. */
  voice?: number;
}

export interface CallContext {
  role?: string; // your role in the call, e.g. "Account executive"
  product?: string; // what you sell
  otherParty?: string; // who you were talking to
  callType?: string; // cold call, discovery, demo, negotiation, closing, follow-up, other
  goal?: string; // what you wanted out of the call
  notes?: string; // anything else
}

export interface RecordingMeta {
  id: string;
  title: string;
  createdAt: number;
  callDate?: string;
  duration: number;
  audioUrl: string | null;
  source: 'audio' | 'text';
  language?: string;
  context: CallContext;
  speakersLabeled?: boolean;
  analysisCount?: number;
  lastScore?: number | null;
}

export interface Recording extends RecordingMeta {
  segments: Segment[];
}

export interface BookRef {
  id: string;
  title: string;
  author: string;
  custom?: boolean;
}

export interface Evidence {
  quote?: string;
  time?: string;
  verified?: boolean;
  /** Who said the quoted line, when it could be matched to the transcript. */
  speaker?: 'you' | 'them';
  /** The AI's quote was longer than allowed and was shortened. */
  trimmed?: boolean;
}

export interface Priority {
  title: string;
  why: string;
  howToFix: string;
  trySaying?: string;
  evidence?: Evidence;
}

export interface Strength {
  title: string;
  detail: string;
  principle?: string;
  evidence?: Evidence;
}

export interface Mistake {
  title: string;
  severity: 'critical' | 'important' | 'minor';
  detail: string;
  betterAlternative?: string;
  principle?: string;
  evidence?: Evidence;
}

export interface SkillScore {
  skill: string;
  score: number | null;
  comment: string;
}

export interface TechniqueCheck {
  name: string;
  verdict: 'applied' | 'partly' | 'missed' | 'n/a';
  comment: string;
  evidence?: Evidence;
  /** What the book would have you say instead (in the call's language). */
  tryInstead?: string;
}

export interface BookLens {
  bookId: string;
  title: string;
  alignmentScore: number | null;
  /** The book's central idea applied to this specific call. */
  verdict?: string;
  /** Technique-by-technique assessment (newer analyses). */
  techniques?: TechniqueCheck[];
  appliedWell: string[];
  missed: string[];
  keyLesson: string;
}

export interface Moment {
  time: string;
  label: string;
  type: 'positive' | 'negative' | 'turning';
}

export interface AnalysisResult {
  summary: string;
  callType?: string;
  outcome?: string;
  overallScore: number | null;
  scoreRationale?: string;
  confidence?: 'high' | 'medium' | 'low';
  confidenceNote?: string;
  topPriorities: Priority[];
  strengths: Strength[];
  mistakes: Mistake[];
  salesSkills: SkillScore[];
  communicationSkills: SkillScore[];
  books: BookLens[];
  moments: Moment[];
  letGo: string[];
  notAssessable: string[];
  deepAnalysis?: string;
}

export interface Analysis {
  id: string;
  recordingId: string;
  createdAt: number;
  model: string;
  /** What the analysis cost on OpenRouter, in USD (older reports: 0 = a free model was used). */
  cost?: number;
  books: BookRef[];
  focus?: string;
  reportLanguage?: string;
  result: AnalysisResult;
  notes?: string;
}

export interface Settings {
  model: string; // 'auto' or an OpenRouter model id
  reportLanguage: string;
  transcriptionLanguage: string; // 'auto' or ISO code
  profile: CallContext;
}

export const DEFAULT_SETTINGS: Settings = {
  model: 'auto',
  reportLanguage: 'English',
  transcriptionLanguage: 'auto',
  profile: {},
};
