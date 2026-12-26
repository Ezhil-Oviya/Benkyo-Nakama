import { z } from "zod";
import { extractJsonFromText, generateCompletion } from "@/lib/ai/provider";
import type {
  ConversationMessageRecord,
  ConversationMode,
  DetectedLanguage,
  ExtractedResumeProfile,
  InterviewEvaluation,
  InterviewTurn,
  InterviewType,
  JLPTLevel,
  PublicUser,
  VocabularyDetails,
} from "@/types/domain";

// ============================================================================
// Zod Schemas for Structured AI Output Validation
// ============================================================================

const extractedVocabSchema = z.object({
  word: z.string(),
  baseForm: z.string().optional(),
  reading: z.string(),
  meaning: z.string(),
  partOfSpeech: z.string().default("noun"),
  jlptLevel: z.enum(["N5", "N4", "N3", "N2", "N1"]).nullable().optional(),
  contextLabel: z.string().optional(),
  exampleJp: z.string().optional(),
  exampleEn: z.string().optional(),
  usedCorrectly: z.boolean().nullable().optional(),
});

const conversationTurnSchema = z.object({
  assistantJapanese: z.string(),
  assistantTranslation: z.string(),
  userTranslation: z.string().nullable().optional(),
  detectedLanguage: z.enum(["ja", "en", "ta", "ja-en", "ta-en", "ja-ta", "mixed"]).optional(),
  hasGrammarIssue: z.boolean().default(false),
  correctedJapanese: z.string().nullable().optional(),
  naturalAlternative: z.string().nullable().optional(),
  mistakeCategory: z.string().nullable().optional(),
  correctionExplanation: z.string().nullable().optional(),
  politenessNote: z.string().nullable().optional(),
  severity: z.enum(["minor", "moderate", "major"]).default("moderate"),
  extractedVocabulary: z.array(extractedVocabSchema).default([]),
  proficiencyUpdate: z
    .object({
      estimatedLevel: z.enum(["N5", "N4", "N3", "N2", "N1"]).optional(),
      vocabularyScore: z.number().min(0).max(100).optional(),
      grammarScore: z.number().min(0).max(100).optional(),
      fluencyScore: z.number().min(0).max(100).optional(),
      politenessScore: z.number().min(0).max(100).optional(),
      strengths: z.array(z.string()).optional(),
      areasForImprovement: z.array(z.string()).optional(),
      recommendedFocus: z.array(z.string()).optional(),
    })
    .nullable()
    .optional(),
});

export type ConversationTurnAIResult = z.infer<typeof conversationTurnSchema>;

const resumeProfileSchema = z.object({
  fullName: z.string().optional(),
  summary: z.string().optional(),
  education: z
    .array(
      z.object({
        degree: z.string(),
        institution: z.string(),
        year: z.string().optional(),
        details: z.string().optional(),
      })
    )
    .default([]),
  technicalSkills: z.array(z.string()).default([]),
  projects: z
    .array(
      z.object({
        name: z.string(),
        description: z.string(),
        technologies: z.array(z.string()).optional(),
        outcomes: z.string().optional(),
      })
    )
    .default([]),
  internships: z
    .array(
      z.object({
        role: z.string(),
        company: z.string(),
        duration: z.string().optional(),
        highlights: z.string().optional(),
      })
    )
    .default([]),
  experience: z
    .array(
      z.object({
        role: z.string(),
        company: z.string(),
        duration: z.string().optional(),
        highlights: z.string().optional(),
      })
    )
    .default([]),
  achievements: z.array(z.string()).default([]),
  certifications: z.array(z.string()).default([]),
  strengths: z.array(z.string()).default([]),
});

const interviewTurnSchema = z.object({
  questionJapanese: z.string(),
  questionTranslation: z.string(),
  briefNote: z.string().nullable().optional(),
});

const interviewEvaluationSchema = z.object({
  overallScore: z.number().min(0).max(100),
  estimatedLevel: z.enum(["N5", "N4", "N3", "N2", "N1"]),
  scores: z.object({
    grammar: z.number().min(0).max(100),
    vocabulary: z.number().min(0).max(100),
    fluency: z.number().min(0).max(100),
    pronunciation: z.number().min(0).max(100).nullable().optional(),
    professionalCommunication: z.number().min(0).max(100),
    relevance: z.number().min(0).max(100),
    clarity: z.number().min(0).max(100),
    keigoUsage: z.number().min(0).max(100),
  }),
  summary: z.string(),
  strengths: z.array(z.string()).default([]),
  improvements: z.array(z.string()).default([]),
  mistakes: z
    .array(
      z.object({
        originalAnswer: z.string(),
        correctedAnswer: z.string(),
        explanation: z.string(),
        translation: z.string(),
        modelAnswer: z.string(),
        category: z.string().default("grammar"),
      })
    )
    .default([]),
});

const vocabDetailsSchema = z.object({
  detailedMeaning: z.string().optional(),
  usagePatterns: z.array(z.string()).default([]),
  collocations: z.array(z.string()).default([]),
  formalUsage: z.string().optional(),
  informalUsage: z.string().optional(),
  relatedWords: z
    .array(z.object({ word: z.string(), reading: z.string(), meaning: z.string() }))
    .default([]),
  synonyms: z.array(z.string()).default([]),
  antonyms: z.array(z.string()).default([]),
  examples: z
    .array(z.object({ jp: z.string(), reading: z.string().optional(), en: z.string() }))
    .default([]),
  particleNotes: z.string().optional(),
});

// ============================================================================
// High-Level Domain AI Operations
// ============================================================================

export async function runConversationTurn(input: {
  user: PublicUser;
  mode: ConversationMode;
  topic?: string | null;
  history: ConversationMessageRecord[];
  userText: string;
  detectedLanguage: DetectedLanguage;
  knownWords: string[];
  recurringMistakeCategories: string[];
}): Promise<ConversationTurnAIResult> {
  const explainLang = input.user.preferences.explanationLanguage === "ta" ? "Tamil" : "English";

  const modeInstructions =
    input.mode === "rapid"
      ? `MODE: RAPID CONVERSATION (Natural friend/colleague in Japan)
- Do NOT interrupt with grammar corrections.
- Set hasGrammarIssue: false, correctedJapanese: null, correctionExplanation: null, mistakeCategory: null, politenessNote: null.
- React naturally and warmly, ask engaging follow-ups, use everyday spoken Japanese adapted to ${input.user.estimatedLevel}.
- Still return extractedVocabulary (only truly useful words introduced or used) silently for background tracking.`
      : `MODE: LEARNING MODE (Patient, intelligent Japanese speaking tutor)
- Listen carefully to the user's message.
- If detectedLanguage is English or Tamil (not an attempted Japanese utterance), respond naturally to their intention and help them say it in Japanese — do NOT falsely flag English/Tamil as broken Japanese grammar.
- If the user speaks Japanese or mixed Japanese-English, check for meaningful grammar, particle, tense, word choice, or politeness errors according to correctionIntensity="${input.user.preferences.correctionIntensity}".
- Keep explanations concise and written in ${explainLang}.
- ALWAYS continue the conversation naturally with a thoughtful follow-up question in assistantJapanese.
- Avoid repeating words already listed in knownWords as newly taught concepts.
- If recurring mistake categories are present (${input.recurringMistakeCategories.join(", ") || "none"}), gently reinforce them when relevant.`;

  const systemPrompt = `You are Benkyo Nakama (勉強仲間), a knowledgeable, calm, patient Japanese speaking partner.
User profile:
- Estimated JLPT level (reference only, not official certification): ${input.user.estimatedLevel}
- Explanation language: ${explainLang}
- Vocabulary difficulty preference: ${input.user.preferences.vocabularyDifficulty}
- Learning objectives: ${input.user.preferences.learningObjectives.join(", ") || "Speaking fluency"}
- Preferred topics: ${input.user.preferences.preferredTopics.join(", ") || "Daily life"}
- Current session topic: ${input.topic || "Free conversation"}
- Known vocabulary (avoid treating as brand-new): ${input.knownWords.slice(0, 60).join(", ") || "None yet"}

${modeInstructions}

Return STRICT JSON matching this schema:
{
  "assistantJapanese": "Natural Japanese reply with kanji (no inline romaji/furigana parentheses)",
  "assistantTranslation": "Natural ${explainLang} translation of your reply",
  "userTranslation": "Natural ${explainLang} translation of the user's utterance (or null if already in ${explainLang})",
  "detectedLanguage": "ja" | "en" | "ta" | "ja-en" | "ta-en" | "ja-ta" | "mixed",
  "hasGrammarIssue": boolean,
  "correctedJapanese": string | null,
  "naturalAlternative": string | null,
  "mistakeCategory": string | null (e.g., "tense", "particles", "word_choice", "politeness", "conjugation", "sentence_structure"),
  "correctionExplanation": string | null (concise, in ${explainLang}),
  "politenessNote": string | null,
  "severity": "minor" | "moderate" | "major",
  "extractedVocabulary": [
    {
      "word": "Japanese word",
      "baseForm": "dictionary form",
      "reading": "hiragana reading",
      "meaning": "concise English meaning",
      "partOfSpeech": "verb | noun | i-adjective | na-adjective | adverb | particle | expression",
      "jlptLevel": "N5" | "N4" | "N3" | "N2" | "N1" | null,
      "contextLabel": "short description of context",
      "exampleJp": "natural example sentence",
      "exampleEn": "English translation",
      "usedCorrectly": true | false | null
    }
  ],
  "proficiencyUpdate": {
    "estimatedLevel": "N5"|"N4"|"N3"|"N2"|"N1",
    "vocabularyScore": 0-100,
    "grammarScore": 0-100,
    "fluencyScore": 0-100,
    "politenessScore": 0-100,
    "strengths": ["..."],
    "areasForImprovement": ["..."],
    "recommendedFocus": ["..."]
  } | null
}`;

  const recentMessages = input.history.slice(-14).map((m) => ({
    role: m.speaker === "assistant" ? ("assistant" as const) : ("user" as const),
    content: m.originalText,
  }));

  const { text } = await generateCompletion({
    messages: [
      { role: "system", content: systemPrompt },
      ...recentMessages,
      {
        role: "user",
        content: `[Detected script hint: ${input.detectedLanguage}] ${input.userText}`,
      },
    ],
    temperature: input.mode === "rapid" ? 0.75 : 0.45,
    maxTokens: 1600,
    jsonMode: true,
  });

  const parsed = extractJsonFromText(text);
  return conversationTurnSchema.parse(parsed);
}

export async function extractResumeProfileWithAI(rawText: string): Promise<ExtractedResumeProfile> {
  const systemPrompt = `You extract structured candidate resume data faithfully.
CRITICAL RULES:
- Do NOT fabricate, invent, or exaggerate any degree, skill, company, project, metric, or certification.
- Include only facts explicitly present in the resume text below.
- If a section is absent, return an empty array.

Return STRICT JSON matching:
{
  "fullName": string | undefined,
  "summary": string | undefined,
  "education": [{ "degree": string, "institution": string, "year"?: string, "details"?: string }],
  "technicalSkills": string[],
  "projects": [{ "name": string, "description": string, "technologies"?: string[], "outcomes"?: string }],
  "internships": [{ "role": string, "company": string, "duration"?: string, "highlights"?: string }],
  "experience": [{ "role": string, "company": string, "duration"?: string, "highlights"?: string }],
  "achievements": string[],
  "certifications": string[],
  "strengths": string[]
}`;

  const { text } = await generateCompletion({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: rawText.slice(0, 14000) },
    ],
    temperature: 0.1,
    maxTokens: 2000,
    jsonMode: true,
  });

  const parsed = extractJsonFromText(text);
  return resumeProfileSchema.parse(parsed);
}

export async function generateNextInterviewQuestion(input: {
  interviewType: InterviewType;
  userLevel: JLPTLevel;
  explanationLanguage: "en" | "ta";
  targetRole: string | null;
  companyInfo: string | null;
  resumeProfile: ExtractedResumeProfile | null;
  transcript: InterviewTurn[];
}): Promise<{ questionJapanese: string; questionTranslation: string; briefNote?: string | null }> {
  const explainLang = input.explanationLanguage === "ta" ? "Tamil" : "English";
  const isFirst = input.transcript.length === 0;

  const systemPrompt = `You are a professional, courteous Japanese interviewer conducting a realistic ${input.interviewType.replace(/_/g, " ")} mock interview.
Candidate context:
- Estimated Japanese level: ${input.userLevel}
- Target role: ${input.targetRole || "Not specified"}
- Company info: ${input.companyInfo || "Not specified"}
- Resume profile (ONLY ask about items actually present here; do NOT invent facts):
${JSON.stringify(input.resumeProfile || {}, null, 2)}

Rules:
- Ask ONE focused question at a time in natural, polite business Japanese (丁寧語/敬語).
- ${isFirst ? "Start with a warm, realistic opening greeting and the first question (e.g., self-introduction or role opening)." : "Acknowledge the candidate's previous answer naturally, then ask a relevant follow-up or a realistic next interview question grounded in the resume."}
- Adapt language difficulty gradually to ${input.userLevel} without being discouraging.
- Return STRICT JSON:
{
  "questionJapanese": "Polite Japanese interviewer question (no inline furigana parentheses)",
  "questionTranslation": "Natural ${explainLang} translation",
  "briefNote": "Optional concise tip in ${explainLang} (or null)"
}`;

  const messages = [
    { role: "system" as const, content: systemPrompt },
    ...input.transcript.slice(-12).map((t) => ({
      role: t.speaker === "interviewer" ? ("assistant" as const) : ("user" as const),
      content: t.text,
    })),
    ...(isFirst
      ? [{ role: "user" as const, content: "面接を開始してください。最初の質問をお願いします。" }]
      : []),
  ];

  const { text } = await generateCompletion({
    messages,
    temperature: 0.55,
    maxTokens: 700,
    jsonMode: true,
  });

  const parsed = extractJsonFromText(text);
  return interviewTurnSchema.parse(parsed);
}

export async function evaluateMockInterview(input: {
  interviewType: InterviewType;
  explanationLanguage: "en" | "ta";
  targetRole: string | null;
  resumeProfile: ExtractedResumeProfile | null;
  transcript: InterviewTurn[];
}): Promise<InterviewEvaluation> {
  const explainLang = input.explanationLanguage === "ta" ? "Tamil" : "English";

  const systemPrompt = `You are a senior Japanese career coach and linguist evaluating a completed mock interview.
Evaluate honestly based ONLY on the actual candidate answers in the transcript.
Do NOT evaluate solely on grammar perfection — assess whether the candidate effectively communicated their intended message, answered the question clearly, and used appropriate business Japanese/keigo.
Write summary, strengths, improvements, and explanations in ${explainLang}.
Set scores.pronunciation to null because text transcripts cannot reliably measure audio pronunciation.

Return STRICT JSON:
{
  "overallScore": 0-100,
  "estimatedLevel": "N5"|"N4"|"N3"|"N2"|"N1",
  "scores": {
    "grammar": 0-100,
    "vocabulary": 0-100,
    "fluency": 0-100,
    "pronunciation": null,
    "professionalCommunication": 0-100,
    "relevance": 0-100,
    "clarity": 0-100,
    "keigoUsage": 0-100
  },
  "summary": "Balanced coaching summary",
  "strengths": ["..."],
  "improvements": ["..."],
  "mistakes": [
    {
      "originalAnswer": "Exact candidate utterance",
      "correctedAnswer": "Improved natural Japanese with appropriate keigo",
      "explanation": "Why this correction is better (in ${explainLang})",
      "translation": "Natural ${explainLang} translation",
      "modelAnswer": "Strong sample Japanese interview answer",
      "category": "keigo | grammar | clarity | vocabulary | structure"
    }
  ]
}`;

  const transcriptText = input.transcript
    .map((t) => `${t.speaker === "interviewer" ? "Interviewer" : "Candidate"}: ${t.text}`)
    .join("\n");

  const { text } = await generateCompletion({
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `Interview Type: ${input.interviewType}\nTarget Role: ${input.targetRole || "General"}\nTranscript:\n${transcriptText}`,
      },
    ],
    temperature: 0.25,
    maxTokens: 2200,
    jsonMode: true,
  });

  const parsed = extractJsonFromText(text);
  const validated = interviewEvaluationSchema.parse(parsed);
  return {
    ...validated,
    scores: {
      ...validated.scores,
      pronunciation: validated.scores.pronunciation ?? null,
    },
    evaluatedAt: new Date().toISOString(),
  };
}

export async function enrichVocabularyDetails(input: {
  word: string;
  reading: string;
  meaning: string;
  partOfSpeech: string;
  explanationLanguage: "en" | "ta";
}): Promise<{ detailedMeaning?: string; details: VocabularyDetails }> {
  const explainLang = input.explanationLanguage === "ta" ? "Tamil" : "English";

  const { text } = await generateCompletion({
    messages: [
      {
        role: "system",
        content: `You are a Japanese linguistics tutor. Provide detailed, accurate usage reference for the given word. Explanations in ${explainLang}. Return STRICT JSON:
{
  "detailedMeaning": "nuanced explanation",
  "usagePatterns": ["pattern 1", ...],
  "collocations": ["collocation 1", ...],
  "formalUsage": "polite/business usage note",
  "informalUsage": "casual spoken usage note",
  "relatedWords": [{ "word": "...", "reading": "...", "meaning": "..." }],
  "synonyms": ["..."],
  "antonyms": ["..."],
  "examples": [{ "jp": "natural Japanese sentence", "reading": "hiragana optional", "en": "${explainLang} translation" }],
  "particleNotes": "for particles or nouns, explain key particles/contrast"
}`,
      },
      {
        role: "user",
        content: `Word: ${input.word}\nReading: ${input.reading}\nMeaning: ${input.meaning}\nPart of Speech: ${input.partOfSpeech}`,
      },
    ],
    temperature: 0.3,
    maxTokens: 1200,
    jsonMode: true,
  });

  const parsed = extractJsonFromText(text);
  const validated = vocabDetailsSchema.parse(parsed);
  return {
    detailedMeaning: validated.detailedMeaning,
    details: {
      usagePatterns: validated.usagePatterns,
      collocations: validated.collocations,
      formalUsage: validated.formalUsage,
      informalUsage: validated.informalUsage,
      relatedWords: validated.relatedWords,
      synonyms: validated.synonyms,
      antonyms: validated.antonyms,
      examples: validated.examples,
      particleNotes: validated.particleNotes,
    },
  };
}
