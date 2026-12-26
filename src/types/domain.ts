export type JLPTLevel = "N5" | "N4" | "N3" | "N2" | "N1";
export type ThemeMode = "light" | "dark" | "system";
export type ExplanationLanguage = "en" | "ta";
export type ConversationMode = "learning" | "rapid";
export type CorrectionIntensity = "gentle" | "balanced" | "detailed";
export type VocabularyDifficulty = "adaptive" | "easier" | "challenging";
export type FamiliarityStatus =
  | "new"
  | "known"
  | "active"
  | "needs_revision"
  | "misunderstood";
export type KanjiFamiliarityStatus = "learning" | "known" | "needs_revision";
export type DetectedLanguage = "ja" | "en" | "ta" | "ja-en" | "ta-en" | "ja-ta" | "mixed";

export type InterviewType =
  | "general"
  | "hr"
  | "technical"
  | "self_introduction"
  | "project_explanation"
  | "behavioral"
  | "workplace_etiquette"
  | "advanced_n2_n1";

export interface FuriganaSegment {
  text: string;
  reading?: string;
  isKanji?: boolean;
  baseForm?: string;
  pos?: string;
}

export interface UserPreferences {
  theme: ThemeMode;
  explanationLanguage: ExplanationLanguage;
  autoDetectLanguage: boolean;
  furiganaEnabled: boolean;
  voiceOutputEnabled: boolean;
  speakingSpeed: number;
  voiceName: string;
  correctionIntensity: CorrectionIntensity;
  vocabularyDifficulty: VocabularyDifficulty;
  preferredTopics: string[];
  learningObjectives: string[];
  onboardingCompleted: boolean;
}

export interface ProficiencyProfile {
  strengths: string[];
  areasForImprovement: string[];
  recommendedFocus: string[];
  scores: {
    vocabulary: number;
    grammar: number;
    fluency: number;
    politeness: number;
  };
  lastAssessedAt: string | null;
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash?: string;
  preferences: UserPreferences;
  estimatedLevel: JLPTLevel;
  proficiencyProfile: ProficiencyProfile;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<UserRecord, "passwordHash">;

export interface ConversationRecord {
  id: string;
  userId: string;
  title: string;
  conversationMode: ConversationMode;
  topic: string | null;
  durationSeconds: number;
  startedAt: string;
  endedAt: string | null;
}

export interface ConversationMessageRecord {
  id: string;
  conversationId: string;
  userId: string;
  speaker: "user" | "assistant";
  originalText: string;
  detectedLanguage: DetectedLanguage;
  furiganaSegments: FuriganaSegment[] | null;
  correctedText: string | null;
  correctionExplanation: string | null;
  mistakeCategory: string | null;
  translation: string | null;
  notes: {
    newWords?: string[];
    followUpHint?: string;
    naturalAlternative?: string;
    politenessNote?: string;
    extractedVocabulary?: Array<{ word: string; status: FamiliarityStatus }>;
  } | null;
  timestamp: string;
}

export interface VocabularyDetails {
  usagePatterns?: string[];
  collocations?: string[];
  formalUsage?: string;
  informalUsage?: string;
  relatedWords?: Array<{ word: string; reading: string; meaning: string }>;
  synonyms?: string[];
  antonyms?: string[];
  examples?: Array<{ jp: string; reading?: string; en: string }>;
  conjugations?: Record<string, string>;
  particleNotes?: string;
}

export interface VocabularyRecord {
  id: string;
  userId: string;
  word: string;
  baseForm: string;
  reading: string;
  meaning: string;
  detailedMeaning: string | null;
  partOfSpeech: string;
  jlptLevel: JLPTLevel | null;
  familiarityStatus: FamiliarityStatus;
  encounterCount: number;
  correctUseCount: number;
  mistakeCount: number;
  details: VocabularyDetails | null;
  firstEncountered: string;
  lastEncountered: string;
}

export interface VocabularyContextRecord {
  id: string;
  vocabularyId: string;
  userId: string;
  conversationId: string | null;
  sentence: string;
  translation: string | null;
  contextLabel: string | null;
  usedCorrectly: boolean | null;
  createdAt: string;
}

export interface KanjiEntry {
  character: string;
  meaning: string;
  onyomi: string[];
  kunyomi: string[];
  radical: string;
  strokeCount: number;
  jlptLevel: JLPTLevel | null;
  readingNotes: string;
  commonWords: Array<{ word: string; reading: string; meaning: string; readingType: "on" | "kun" | "special" }>;
  exampleSentences: Array<{ jp: string; en: string }>;
}

export interface UserKanjiRecord {
  id: string;
  userId: string;
  kanjiChar: string;
  familiarityStatus: KanjiFamiliarityStatus;
  encounterCount: number;
  revisionHistory: Array<{ date: string; status: KanjiFamiliarityStatus }>;
  updatedAt: string;
}

export interface GrammarAnalysisRecord {
  id: string;
  userId: string;
  conversationId: string | null;
  originalSentence: string;
  correctedSentence: string;
  mistakeCategory: string;
  explanation: string;
  translation: string | null;
  severity: "minor" | "moderate" | "major";
  createdAt: string;
}

export interface UserProgressRecord {
  id: string;
  userId: string;
  metric: string;
  value: number;
  metadata?: Record<string, unknown>;
  recordedAt: string;
}

export interface ExtractedResumeProfile {
  fullName?: string;
  summary?: string;
  education: Array<{ degree: string; institution: string; year?: string; details?: string }>;
  technicalSkills: string[];
  projects: Array<{ name: string; description: string; technologies?: string[]; outcomes?: string }>;
  internships: Array<{ role: string; company: string; duration?: string; highlights?: string }>;
  experience: Array<{ role: string; company: string; duration?: string; highlights?: string }>;
  achievements: string[];
  certifications: string[];
  strengths: string[];
}

export interface ResumeRecord {
  id: string;
  userId: string;
  fileName: string;
  filePath: string;
  mimeType: string;
  rawText: string;
  extractedProfile: ExtractedResumeProfile;
  extractionStatus: "raw_only" | "ai_extracted" | "reviewed";
  targetRole: string | null;
  companyInfo: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewTurn {
  id: string;
  speaker: "interviewer" | "candidate";
  text: string;
  furiganaSegments?: FuriganaSegment[] | null;
  translation?: string | null;
  detectedLanguage?: DetectedLanguage;
  timestamp: string;
}

export interface InterviewMistake {
  originalAnswer: string;
  correctedAnswer: string;
  explanation: string;
  translation: string;
  modelAnswer: string;
  category: string;
}

export interface InterviewEvaluation {
  overallScore: number;
  estimatedLevel: JLPTLevel;
  scores: {
    grammar: number;
    vocabulary: number;
    fluency: number;
    pronunciation: number | null;
    professionalCommunication: number;
    relevance: number;
    clarity: number;
    keigoUsage: number;
  };
  summary: string;
  strengths: string[];
  improvements: string[];
  mistakes: InterviewMistake[];
  evaluatedAt: string;
}

export interface MockInterviewRecord {
  id: string;
  userId: string;
  resumeId: string | null;
  interviewType: InterviewType;
  targetRole: string | null;
  companyInfo: string | null;
  status: "in_progress" | "completed";
  performanceScore: number | null;
  estimatedLevel: JLPTLevel | null;
  transcript: InterviewTurn[];
  feedback: InterviewEvaluation | null;
  createdAt: string;
  completedAt: string | null;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: "system",
  explanationLanguage: "en",
  autoDetectLanguage: true,
  furiganaEnabled: true,
  voiceOutputEnabled: false,
  speakingSpeed: 1.0,
  voiceName: "",
  correctionIntensity: "balanced",
  vocabularyDifficulty: "adaptive",
  preferredTopics: ["Daily life", "Work", "Food", "Movies", "Travel"],
  learningObjectives: ["Speaking fluency", "Natural conversation"],
  onboardingCompleted: false,
};

export const DEFAULT_PROFICIENCY_PROFILE: ProficiencyProfile = {
  strengths: [],
  areasForImprovement: [],
  recommendedFocus: [],
  scores: {
    vocabulary: 0,
    grammar: 0,
    fluency: 0,
    politeness: 0,
  },
  lastAssessedAt: null,
};

export const EMPTY_RESUME_PROFILE: ExtractedResumeProfile = {
  education: [],
  technicalSkills: [],
  projects: [],
  internships: [],
  experience: [],
  achievements: [],
  certifications: [],
  strengths: [],
};

export const INTERVIEW_TYPE_LABELS: Record<InterviewType, { label: string; jp: string; description: string }> = {
  general: {
    label: "General Japanese Interview",
    jp: "一般面接",
    description: "Balanced conversation covering background, motivation, and role fit.",
  },
  hr: {
    label: "HR Interview",
    jp: "人事面接",
    description: "Culture fit, career goals, work style, and Japanese workplace expectations.",
  },
  technical: {
    label: "Technical Interview",
    jp: "技術面接",
    description: "Architecture, stack choices, problem solving, and technical trade-offs.",
  },
  self_introduction: {
    label: "Self-Introduction (Jikoshoukai)",
    jp: "自己紹介",
    description: "Structured self-introduction with natural keigo and clear pacing.",
  },
  project_explanation: {
    label: "Project Explanation",
    jp: "プロジェクト説明",
    description: "Deep dive into projects from your resume, methodology, challenges, and results.",
  },
  behavioral: {
    label: "Behavioral Questions",
    jp: "行動面接",
    description: "STAR-style answers for teamwork, conflict resolution, and ownership.",
  },
  workplace_etiquette: {
    label: "Workplace Etiquette & Keigo",
    jp: "ビジネスマナー・敬語",
    description: "Practical Japanese corporate etiquette, ho-ren-so, and respectful phrasing.",
  },
  advanced_n2_n1: {
    label: "Advanced N2/N1 Interview",
    jp: "上級面接（N2/N1）",
    description: "Nuanced opinion questions, business strategy, and refined keigo.",
  },
};
