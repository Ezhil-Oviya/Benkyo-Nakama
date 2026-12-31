import crypto from "crypto";
import fs from "fs";
import path from "path";
import { isSupabaseConfigured } from "@/lib/config/env";
import { LOCAL_UPLOAD_DIR, mutateLocalDb, readLocalDb } from "@/lib/db/local-store";
import { getSupabaseAdmin } from "@/lib/db/supabase";
import {
  DEFAULT_PREFERENCES,
  DEFAULT_PROFICIENCY_PROFILE,
  EMPTY_RESUME_PROFILE,
  type ConversationMessageRecord,
  type ConversationMode,
  type ConversationRecord,
  type DetectedLanguage,
  type ExtractedResumeProfile,
  type FamiliarityStatus,
  type FuriganaSegment,
  type GrammarAnalysisRecord,
  type InterviewEvaluation,
  type InterviewTurn,
  type InterviewType,
  type JLPTLevel,
  type KanjiFamiliarityStatus,
  type MockInterviewRecord,
  type ProficiencyProfile,
  type PublicUser,
  type ResumeRecord,
  type UserKanjiRecord,
  type UserPreferences,
  type UserProgressRecord,
  type UserRecord,
  type VocabularyContextRecord,
  type VocabularyDetails,
  type VocabularyRecord,
} from "@/types/domain";

function toPublicUser(user: UserRecord): PublicUser {
  const { passwordHash: _omit, ...rest } = user;
  return rest;
}

function nowIso(): string {
  return new Date().toISOString();
}

function uuid(): string {
  return crypto.randomUUID();
}

// ============================================================================
// Row mappers for Supabase snake_case <-> camelCase domain types
// ============================================================================

function mapUserRow(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    preferences: { ...DEFAULT_PREFERENCES, ...((row.preferences as Partial<UserPreferences>) || {}) },
    estimatedLevel: (row.estimated_level as JLPTLevel) || "N5",
    proficiencyProfile: {
      ...DEFAULT_PROFICIENCY_PROFILE,
      ...((row.proficiency_profile as Partial<ProficiencyProfile>) || {}),
    },
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at || row.created_at),
  };
}

function mapConversationRow(row: Record<string, unknown>): ConversationRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title || "Speaking Session"),
    conversationMode: (row.conversation_mode as ConversationMode) || "learning",
    topic: (row.topic as string) || null,
    durationSeconds: Number(row.duration_seconds || 0),
    startedAt: String(row.started_at),
    endedAt: row.ended_at ? String(row.ended_at) : null,
  };
}

function mapMessageRow(row: Record<string, unknown>): ConversationMessageRecord {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    userId: String(row.user_id),
    speaker: row.speaker as "user" | "assistant",
    originalText: String(row.original_text),
    detectedLanguage: (row.detected_language as DetectedLanguage) || "ja",
    furiganaSegments: (row.furigana_segments as FuriganaSegment[]) || null,
    correctedText: row.corrected_text ? String(row.corrected_text) : null,
    correctionExplanation: row.correction_explanation ? String(row.correction_explanation) : null,
    mistakeCategory: row.mistake_category ? String(row.mistake_category) : null,
    translation: row.translation ? String(row.translation) : null,
    notes: (row.notes as ConversationMessageRecord["notes"]) || null,
    timestamp: String(row.timestamp),
  };
}

function mapVocabRow(row: Record<string, unknown>): VocabularyRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    word: String(row.word),
    baseForm: String(row.base_form),
    reading: String(row.reading),
    meaning: String(row.meaning),
    detailedMeaning: row.detailed_meaning ? String(row.detailed_meaning) : null,
    partOfSpeech: String(row.part_of_speech || "noun"),
    jlptLevel: (row.jlpt_level as JLPTLevel) || null,
    familiarityStatus: (row.familiarity_status as FamiliarityStatus) || "new",
    encounterCount: Number(row.encounter_count || 1),
    correctUseCount: Number(row.correct_use_count || 0),
    mistakeCount: Number(row.mistake_count || 0),
    details: (row.details as VocabularyDetails) || null,
    firstEncountered: String(row.first_encountered),
    lastEncountered: String(row.last_encountered),
  };
}

function mapVocabContextRow(row: Record<string, unknown>): VocabularyContextRecord {
  return {
    id: String(row.id),
    vocabularyId: String(row.vocabulary_id),
    userId: String(row.user_id),
    conversationId: row.conversation_id ? String(row.conversation_id) : null,
    sentence: String(row.sentence),
    translation: row.translation ? String(row.translation) : null,
    contextLabel: row.context_label ? String(row.context_label) : null,
    usedCorrectly: typeof row.used_correctly === "boolean" ? row.used_correctly : null,
    createdAt: String(row.created_at),
  };
}

function mapGrammarRow(row: Record<string, unknown>): GrammarAnalysisRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    conversationId: row.conversation_id ? String(row.conversation_id) : null,
    originalSentence: String(row.original_sentence),
    correctedSentence: String(row.corrected_sentence),
    mistakeCategory: String(row.mistake_category || "general"),
    explanation: String(row.explanation),
    translation: row.translation ? String(row.translation) : null,
    severity: (row.severity as GrammarAnalysisRecord["severity"]) || "moderate",
    createdAt: String(row.created_at),
  };
}

function mapResumeRow(row: Record<string, unknown>): ResumeRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    fileName: String(row.file_name),
    filePath: String(row.file_path),
    mimeType: String(row.mime_type),
    rawText: String(row.raw_text),
    extractedProfile: {
      ...EMPTY_RESUME_PROFILE,
      ...((row.extracted_profile as Partial<ExtractedResumeProfile>) || {}),
    },
    extractionStatus: (row.extraction_status as ResumeRecord["extractionStatus"]) || "raw_only",
    targetRole: row.target_role ? String(row.target_role) : null,
    companyInfo: row.company_info ? String(row.company_info) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at || row.created_at),
  };
}

function mapInterviewRow(row: Record<string, unknown>): MockInterviewRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    resumeId: row.resume_id ? String(row.resume_id) : null,
    interviewType: row.interview_type as InterviewType,
    targetRole: row.target_role ? String(row.target_role) : null,
    companyInfo: row.company_info ? String(row.company_info) : null,
    status: (row.status as MockInterviewRecord["status"]) || "in_progress",
    performanceScore: row.performance_score !== null && row.performance_score !== undefined ? Number(row.performance_score) : null,
    estimatedLevel: (row.estimated_level as JLPTLevel) || null,
    transcript: (row.transcript as InterviewTurn[]) || [],
    feedback: (row.feedback as InterviewEvaluation) || null,
    createdAt: String(row.created_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

// ============================================================================
// Users
// ============================================================================

export async function findUserByEmail(email: string): Promise<UserRecord | null> {
  const normalized = email.trim().toLowerCase();
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase.from("users").select("*").eq("email", normalized).maybeSingle();
    return data ? mapUserRow(data) : null;
  }
  const db = readLocalDb();
  return db.users.find((u) => u.email.toLowerCase() === normalized) ?? null;
}

export async function findUserById(userId: string): Promise<PublicUser | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase.from("users").select("*").eq("id", userId).maybeSingle();
    return data ? toPublicUser(mapUserRow(data)) : null;
  }
  const db = readLocalDb();
  const user = db.users.find((u) => u.id === userId);
  return user ? toPublicUser(user) : null;
}

export async function createLocalUser(input: {
  name: string;
  email: string;
  passwordHash: string;
}): Promise<PublicUser> {
  const email = input.email.trim().toLowerCase();
  const now = nowIso();
  return mutateLocalDb((db) => {
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error("EMAIL_EXISTS");
    }
    const record: UserRecord = {
      id: uuid(),
      name: input.name.trim(),
      email,
      passwordHash: input.passwordHash,
      preferences: structuredClone(DEFAULT_PREFERENCES),
      estimatedLevel: "N5",
      proficiencyProfile: structuredClone(DEFAULT_PROFICIENCY_PROFILE),
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(record);
    return toPublicUser(record);
  });
}

export async function ensureSupabaseUserProfile(input: {
  id: string;
  name: string;
  email: string;
}): Promise<PublicUser> {
  const supabase = getSupabaseAdmin();
  const { data: existing } = await supabase.from("users").select("*").eq("id", input.id).maybeSingle();
  if (existing) return toPublicUser(mapUserRow(existing));
  const { data, error } = await supabase
    .from("users")
    .insert({
      id: input.id,
      name: input.name,
      email: input.email.toLowerCase(),
      preferences: DEFAULT_PREFERENCES,
      estimated_level: "N5",
      proficiency_profile: DEFAULT_PROFICIENCY_PROFILE,
    })
    .select("*")
    .single();
  if (error) throw error;
  return toPublicUser(mapUserRow(data));
}

export async function updateUserProfile(
  userId: string,
  patch: {
    name?: string;
    preferences?: Partial<UserPreferences>;
    estimatedLevel?: JLPTLevel;
    proficiencyProfile?: Partial<ProficiencyProfile>;
  }
): Promise<PublicUser | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data: existing } = await supabase.from("users").select("*").eq("id", userId).single();
    if (!existing) return null;
    const current = mapUserRow(existing);
    const updatedPreferences = patch.preferences
      ? { ...current.preferences, ...patch.preferences }
      : current.preferences;
    const updatedProficiency = patch.proficiencyProfile
      ? {
          ...current.proficiencyProfile,
          ...patch.proficiencyProfile,
          scores: {
            ...current.proficiencyProfile.scores,
            ...(patch.proficiencyProfile.scores || {}),
          },
        }
      : current.proficiencyProfile;
    const { data, error } = await supabase
      .from("users")
      .update({
        name: patch.name ?? current.name,
        preferences: updatedPreferences,
        estimated_level: patch.estimatedLevel ?? current.estimatedLevel,
        proficiency_profile: updatedProficiency,
        updated_at: nowIso(),
      })
      .eq("id", userId)
      .select("*")
      .single();
    if (error) throw error;
    return toPublicUser(mapUserRow(data));
  }

  return mutateLocalDb((db) => {
    const user = db.users.find((u) => u.id === userId);
    if (!user) return null;
    if (patch.name !== undefined) user.name = patch.name.trim();
    if (patch.preferences) {
      user.preferences = { ...user.preferences, ...patch.preferences };
    }
    if (patch.estimatedLevel) {
      user.estimatedLevel = patch.estimatedLevel;
    }
    if (patch.proficiencyProfile) {
      user.proficiencyProfile = {
        ...user.proficiencyProfile,
        ...patch.proficiencyProfile,
        scores: {
          ...user.proficiencyProfile.scores,
          ...(patch.proficiencyProfile.scores || {}),
        },
      };
    }
    user.updatedAt = nowIso();
    return toPublicUser(user);
  });
}

export async function deleteUserAccount(userId: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    await supabase.from("users").delete().eq("id", userId);
    await supabase.auth.admin.deleteUser(userId).catch(() => undefined);
    return;
  }
  await mutateLocalDb((db) => {
    const userResumes = db.resumes.filter((r) => r.userId === userId);
    for (const r of userResumes) {
      try {
        if (fs.existsSync(r.filePath)) fs.unlinkSync(r.filePath);
      } catch {
        // ignore cleanup error
      }
    }
    db.users = db.users.filter((u) => u.id !== userId);
    db.conversations = db.conversations.filter((c) => c.userId !== userId);
    db.conversationMessages = db.conversationMessages.filter((m) => m.userId !== userId);
    db.vocabulary = db.vocabulary.filter((v) => v.userId !== userId);
    db.vocabularyContext = db.vocabularyContext.filter((vc) => vc.userId !== userId);
    db.userKanji = db.userKanji.filter((k) => k.userId !== userId);
    db.grammarAnalysis = db.grammarAnalysis.filter((g) => g.userId !== userId);
    db.userProgress = db.userProgress.filter((p) => p.userId !== userId);
    db.resumes = db.resumes.filter((r) => r.userId !== userId);
    db.mockInterviews = db.mockInterviews.filter((i) => i.userId !== userId);
  });
}

// ============================================================================
// Conversations & Messages
// ============================================================================

export async function listConversations(userId: string): Promise<ConversationRecord[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("conversations")
      .select("*")
      .eq("user_id", userId)
      .order("started_at", { ascending: false });
    if (error) throw error;
    return (data || []).map(mapConversationRow);
  }
  const db = readLocalDb();
  return db.conversations
    .filter((c) => c.userId === userId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function getConversationWithMessages(
  userId: string,
  conversationId: string
): Promise<{ conversation: ConversationRecord; messages: ConversationMessageRecord[] } | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data: conv } = await supabase
      .from("conversations")
      .select("*")
      .eq("id", conversationId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!conv) return null;
    const { data: msgs } = await supabase
      .from("conversation_messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .eq("user_id", userId)
      .order("timestamp", { ascending: true });
    return {
      conversation: mapConversationRow(conv),
      messages: (msgs || []).map(mapMessageRow),
    };
  }
  const db = readLocalDb();
  const conv = db.conversations.find((c) => c.id === conversationId && c.userId === userId);
  if (!conv) return null;
  const messages = db.conversationMessages
    .filter((m) => m.conversationId === conversationId && m.userId === userId)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return { conversation: conv, messages };
}

export async function createConversation(input: {
  userId: string;
  title?: string;
  conversationMode: ConversationMode;
  topic?: string | null;
}): Promise<ConversationRecord> {
  const title = input.title?.trim() || (input.topic ? `${input.topic}` : input.conversationMode === "rapid" ? "Rapid Conversation" : "Learning Session");
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("conversations")
      .insert({
        user_id: input.userId,
        title,
        conversation_mode: input.conversationMode,
        topic: input.topic || null,
      })
      .select("*")
      .single();
    if (error) throw error;
    return mapConversationRow(data);
  }
  return mutateLocalDb((db) => {
    const record: ConversationRecord = {
      id: uuid(),
      userId: input.userId,
      title,
      conversationMode: input.conversationMode,
      topic: input.topic || null,
      durationSeconds: 0,
      startedAt: nowIso(),
      endedAt: null,
    };
    db.conversations.push(record);
    return record;
  });
}

export async function updateConversation(
  userId: string,
  conversationId: string,
  patch: { title?: string; conversationMode?: ConversationMode; durationSeconds?: number; endedAt?: string | null }
): Promise<ConversationRecord | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("conversations")
      .update({
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.conversationMode !== undefined ? { conversation_mode: patch.conversationMode } : {}),
        ...(patch.durationSeconds !== undefined ? { duration_seconds: Math.max(0, Math.round(patch.durationSeconds)) } : {}),
        ...(patch.endedAt !== undefined ? { ended_at: patch.endedAt } : {}),
      })
      .eq("id", conversationId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data ? mapConversationRow(data) : null;
  }
  return mutateLocalDb((db) => {
    const conv = db.conversations.find((c) => c.id === conversationId && c.userId === userId);
    if (!conv) return null;
    if (patch.title !== undefined) conv.title = patch.title;
    if (patch.conversationMode !== undefined) conv.conversationMode = patch.conversationMode;
    if (patch.durationSeconds !== undefined) conv.durationSeconds = Math.max(0, Math.round(patch.durationSeconds));
    if (patch.endedAt !== undefined) conv.endedAt = patch.endedAt;
    return conv;
  });
}

export async function deleteConversation(userId: string, conversationId: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    await supabase.from("conversations").delete().eq("id", conversationId).eq("user_id", userId);
    return;
  }
  await mutateLocalDb((db) => {
    db.conversations = db.conversations.filter((c) => !(c.id === conversationId && c.userId === userId));
    db.conversationMessages = db.conversationMessages.filter(
      (m) => !(m.conversationId === conversationId && m.userId === userId)
    );
  });
}

export async function deleteAllConversations(userId: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    await supabase.from("conversations").delete().eq("user_id", userId);
    await supabase.from("grammar_analysis").delete().eq("user_id", userId);
    return;
  }
  await mutateLocalDb((db) => {
    db.conversations = db.conversations.filter((c) => c.userId !== userId);
    db.conversationMessages = db.conversationMessages.filter((m) => m.userId !== userId);
    db.grammarAnalysis = db.grammarAnalysis.filter((g) => g.userId !== userId);
  });
}

export async function addConversationMessage(
  input: Omit<ConversationMessageRecord, "id" | "timestamp">
): Promise<ConversationMessageRecord> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("conversation_messages")
      .insert({
        conversation_id: input.conversationId,
        user_id: input.userId,
        speaker: input.speaker,
        original_text: input.originalText,
        detected_language: input.detectedLanguage,
        furigana_segments: input.furiganaSegments,
        corrected_text: input.correctedText,
        correction_explanation: input.correctionExplanation,
        mistake_category: input.mistakeCategory,
        translation: input.translation,
        notes: input.notes,
      })
      .select("*")
      .single();
    if (error) throw error;
    return mapMessageRow(data);
  }
  return mutateLocalDb((db) => {
    const record: ConversationMessageRecord = {
      ...input,
      id: uuid(),
      timestamp: nowIso(),
    };
    db.conversationMessages.push(record);
    return record;
  });
}

// ============================================================================
// Vocabulary & Context
// ============================================================================

export async function listVocabulary(userId: string): Promise<VocabularyRecord[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("vocabulary")
      .select("*")
      .eq("user_id", userId)
      .order("last_encountered", { ascending: false });
    if (error) throw error;
    return (data || []).map(mapVocabRow);
  }
  const db = readLocalDb();
  return db.vocabulary
    .filter((v) => v.userId === userId)
    .sort((a, b) => b.lastEncountered.localeCompare(a.lastEncountered));
}

export async function getVocabularyDetail(
  userId: string,
  vocabId: string
): Promise<{ item: VocabularyRecord; contexts: VocabularyContextRecord[] } | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data: item } = await supabase
      .from("vocabulary")
      .select("*")
      .eq("id", vocabId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!item) return null;
    const { data: contexts } = await supabase
      .from("vocabulary_context")
      .select("*")
      .eq("vocabulary_id", vocabId)
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    return {
      item: mapVocabRow(item),
      contexts: (contexts || []).map(mapVocabContextRow),
    };
  }
  const db = readLocalDb();
  const item = db.vocabulary.find((v) => v.id === vocabId && v.userId === userId);
  if (!item) return null;
  const contexts = db.vocabularyContext
    .filter((vc) => vc.vocabularyId === vocabId && vc.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { item, contexts };
}

export async function upsertVocabularyEncounter(input: {
  userId: string;
  word: string;
  baseForm: string;
  reading: string;
  meaning: string;
  detailedMeaning?: string | null;
  partOfSpeech: string;
  jlptLevel?: JLPTLevel | null;
  details?: VocabularyDetails | null;
  conversationId?: string | null;
  sentence?: string;
  translation?: string | null;
  contextLabel?: string | null;
  usedCorrectly?: boolean | null;
  initialStatus?: FamiliarityStatus;
}): Promise<{ item: VocabularyRecord; isNew: boolean }> {
  const baseForm = (input.baseForm || input.word).trim();
  const now = nowIso();

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data: existing } = await supabase
      .from("vocabulary")
      .select("*")
      .eq("user_id", input.userId)
      .eq("base_form", baseForm)
      .maybeSingle();

    let item: VocabularyRecord;
    let isNew = false;

    if (existing) {
      const current = mapVocabRow(existing);
      const nextCorrect = current.correctUseCount + (input.usedCorrectly === true ? 1 : 0);
      const nextMistakes = current.mistakeCount + (input.usedCorrectly === false ? 1 : 0);
      let nextStatus = current.familiarityStatus;
      if (input.usedCorrectly === false && nextMistakes >= 2 && nextStatus !== "known") {
        nextStatus = "misunderstood";
      } else if (input.usedCorrectly === true && current.familiarityStatus === "new" && nextCorrect >= 2) {
        nextStatus = "active";
      }
      const { data: updated, error } = await supabase
        .from("vocabulary")
        .update({
          encounter_count: current.encounterCount + 1,
          correct_use_count: nextCorrect,
          mistake_count: nextMistakes,
          familiarity_status: nextStatus,
          last_encountered: now,
          details: input.details ? { ...(current.details || {}), ...input.details } : current.details,
          meaning: current.meaning && current.meaning !== "Pending translation" ? current.meaning : input.meaning,
        })
        .eq("id", current.id)
        .select("*")
        .single();
      if (error) throw error;
      item = mapVocabRow(updated);
    } else {
      isNew = true;
      const { data: inserted, error } = await supabase
        .from("vocabulary")
        .insert({
          user_id: input.userId,
          word: input.word.trim(),
          base_form: baseForm,
          reading: input.reading.trim() || input.word.trim(),
          meaning: input.meaning.trim(),
          detailed_meaning: input.detailedMeaning || null,
          part_of_speech: input.partOfSpeech || "noun",
          jlpt_level: input.jlptLevel || null,
          familiarity_status: input.initialStatus || "new",
          encounter_count: 1,
          correct_use_count: input.usedCorrectly === true ? 1 : 0,
          mistake_count: input.usedCorrectly === false ? 1 : 0,
          details: input.details || null,
          first_encountered: now,
          last_encountered: now,
        })
        .select("*")
        .single();
      if (error) throw error;
      item = mapVocabRow(inserted);
    }

    if (input.sentence) {
      await supabase.from("vocabulary_context").insert({
        vocabulary_id: item.id,
        user_id: input.userId,
        conversation_id: input.conversationId || null,
        sentence: input.sentence,
        translation: input.translation || null,
        context_label: input.contextLabel || null,
        used_correctly: input.usedCorrectly ?? null,
      });
    }

    return { item, isNew };
  }

  return mutateLocalDb((db) => {
    const existing = db.vocabulary.find(
      (v) => v.userId === input.userId && v.baseForm === baseForm
    );
    let item: VocabularyRecord;
    let isNew = false;

    if (existing) {
      existing.encounterCount += 1;
      if (input.usedCorrectly === true) existing.correctUseCount += 1;
      if (input.usedCorrectly === false) existing.mistakeCount += 1;
      if (
        input.usedCorrectly === false &&
        existing.mistakeCount >= 2 &&
        existing.familiarityStatus !== "known"
      ) {
        existing.familiarityStatus = "misunderstood";
      } else if (
        input.usedCorrectly === true &&
        existing.familiarityStatus === "new" &&
        existing.correctUseCount >= 2
      ) {
        existing.familiarityStatus = "active";
      }
      if (input.details) {
        existing.details = { ...(existing.details || {}), ...input.details };
      }
      if ((!existing.meaning || existing.meaning === "Pending translation") && input.meaning) {
        existing.meaning = input.meaning;
      }
      if (!existing.jlptLevel && input.jlptLevel) {
        existing.jlptLevel = input.jlptLevel;
      }
      existing.lastEncountered = now;
      item = existing;
    } else {
      isNew = true;
      item = {
        id: uuid(),
        userId: input.userId,
        word: input.word.trim(),
        baseForm,
        reading: input.reading.trim() || input.word.trim(),
        meaning: input.meaning.trim(),
        detailedMeaning: input.detailedMeaning || null,
        partOfSpeech: input.partOfSpeech || "noun",
        jlptLevel: input.jlptLevel || null,
        familiarityStatus: input.initialStatus || "new",
        encounterCount: 1,
        correctUseCount: input.usedCorrectly === true ? 1 : 0,
        mistakeCount: input.usedCorrectly === false ? 1 : 0,
        details: input.details || null,
        firstEncountered: now,
        lastEncountered: now,
      };
      db.vocabulary.push(item);
    }

    if (input.sentence) {
      const alreadySameSentence = db.vocabularyContext.some(
        (vc) =>
          vc.vocabularyId === item.id &&
          vc.sentence === input.sentence &&
          vc.conversationId === (input.conversationId || null)
      );
      if (!alreadySameSentence) {
        db.vocabularyContext.push({
          id: uuid(),
          vocabularyId: item.id,
          userId: input.userId,
          conversationId: input.conversationId || null,
          sentence: input.sentence,
          translation: input.translation || null,
          contextLabel: input.contextLabel || null,
          usedCorrectly: input.usedCorrectly ?? null,
          createdAt: now,
        });
      }
    }

    return { item, isNew };
  });
}

export async function updateVocabularyItem(
  userId: string,
  vocabId: string,
  patch: {
    familiarityStatus?: FamiliarityStatus;
    meaning?: string;
    detailedMeaning?: string | null;
    jlptLevel?: JLPTLevel | null;
    details?: VocabularyDetails | null;
  }
): Promise<VocabularyRecord | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("vocabulary")
      .update({
        ...(patch.familiarityStatus !== undefined ? { familiarity_status: patch.familiarityStatus } : {}),
        ...(patch.meaning !== undefined ? { meaning: patch.meaning } : {}),
        ...(patch.detailedMeaning !== undefined ? { detailed_meaning: patch.detailedMeaning } : {}),
        ...(patch.jlptLevel !== undefined ? { jlpt_level: patch.jlptLevel } : {}),
        ...(patch.details !== undefined ? { details: patch.details } : {}),
      })
      .eq("id", vocabId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data ? mapVocabRow(data) : null;
  }
  return mutateLocalDb((db) => {
    const item = db.vocabulary.find((v) => v.id === vocabId && v.userId === userId);
    if (!item) return null;
    if (patch.familiarityStatus !== undefined) item.familiarityStatus = patch.familiarityStatus;
    if (patch.meaning !== undefined) item.meaning = patch.meaning;
    if (patch.detailedMeaning !== undefined) item.detailedMeaning = patch.detailedMeaning;
    if (patch.jlptLevel !== undefined) item.jlptLevel = patch.jlptLevel;
    if (patch.details !== undefined) item.details = { ...(item.details || {}), ...patch.details };
    return item;
  });
}

export async function deleteVocabularyItem(userId: string, vocabId: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    await supabase.from("vocabulary").delete().eq("id", vocabId).eq("user_id", userId);
    return;
  }
  await mutateLocalDb((db) => {
    db.vocabulary = db.vocabulary.filter((v) => !(v.id === vocabId && v.userId === userId));
    db.vocabularyContext = db.vocabularyContext.filter(
      (vc) => !(vc.vocabularyId === vocabId && vc.userId === userId)
    );
  });
}

// ============================================================================
// User Kanji Progress
// ============================================================================

export async function listUserKanji(userId: string): Promise<UserKanjiRecord[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("user_kanji")
      .select("*")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((row) => ({
      id: String(row.id),
      userId: String(row.user_id),
      kanjiChar: String(row.kanji_char),
      familiarityStatus: (row.familiarity_status as KanjiFamiliarityStatus) || "learning",
      encounterCount: Number(row.encounter_count || 1),
      revisionHistory: (row.revision_history as UserKanjiRecord["revisionHistory"]) || [],
      updatedAt: String(row.updated_at),
    }));
  }
  const db = readLocalDb();
  return db.userKanji
    .filter((k) => k.userId === userId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function upsertUserKanji(
  userId: string,
  kanjiChar: string,
  status?: KanjiFamiliarityStatus
): Promise<UserKanjiRecord> {
  const now = nowIso();
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data: existing } = await supabase
      .from("user_kanji")
      .select("*")
      .eq("user_id", userId)
      .eq("kanji_char", kanjiChar)
      .maybeSingle();

    if (existing) {
      const history = (existing.revision_history as UserKanjiRecord["revisionHistory"]) || [];
      const nextStatus = status || (existing.familiarity_status as KanjiFamiliarityStatus);
      const nextHistory = status ? [...history, { date: now, status }] : history;
      const { data, error } = await supabase
        .from("user_kanji")
        .update({
          familiarity_status: nextStatus,
          encounter_count: Number(existing.encounter_count || 1) + (status ? 0 : 1),
          revision_history: nextHistory,
          updated_at: now,
        })
        .eq("id", existing.id)
        .select("*")
        .single();
      if (error) throw error;
      return {
        id: String(data.id),
        userId: String(data.user_id),
        kanjiChar: String(data.kanji_char),
        familiarityStatus: data.familiarity_status as KanjiFamiliarityStatus,
        encounterCount: Number(data.encounter_count || 1),
        revisionHistory: (data.revision_history as UserKanjiRecord["revisionHistory"]) || [],
        updatedAt: String(data.updated_at),
      };
    }

    const nextStatus = status || "learning";
    const { data, error } = await supabase
      .from("user_kanji")
      .insert({
        user_id: userId,
        kanji_char: kanjiChar,
        familiarity_status: nextStatus,
        encounter_count: 1,
        revision_history: [{ date: now, status: nextStatus }],
        updated_at: now,
      })
      .select("*")
      .single();
    if (error) throw error;
    return {
      id: String(data.id),
      userId: String(data.user_id),
      kanjiChar: String(data.kanji_char),
      familiarityStatus: data.familiarity_status as KanjiFamiliarityStatus,
      encounterCount: Number(data.encounter_count || 1),
      revisionHistory: (data.revision_history as UserKanjiRecord["revisionHistory"]) || [],
      updatedAt: String(data.updated_at),
    };
  }

  return mutateLocalDb((db) => {
    const existing = db.userKanji.find((k) => k.userId === userId && k.kanjiChar === kanjiChar);
    if (existing) {
      if (status) {
        existing.familiarityStatus = status;
        existing.revisionHistory.push({ date: now, status });
      } else {
        existing.encounterCount += 1;
      }
      existing.updatedAt = now;
      return existing;
    }
    const nextStatus = status || "learning";
    const created: UserKanjiRecord = {
      id: uuid(),
      userId,
      kanjiChar,
      familiarityStatus: nextStatus,
      encounterCount: 1,
      revisionHistory: [{ date: now, status: nextStatus }],
      updatedAt: now,
    };
    db.userKanji.push(created);
    return created;
  });
}

// ============================================================================
// Grammar Analysis
// ============================================================================

export async function listGrammarAnalysis(userId: string): Promise<GrammarAnalysisRecord[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("grammar_analysis")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []).map(mapGrammarRow);
  }
  const db = readLocalDb();
  return db.grammarAnalysis
    .filter((g) => g.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addGrammarAnalysis(
  input: Omit<GrammarAnalysisRecord, "id" | "createdAt">
): Promise<GrammarAnalysisRecord> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("grammar_analysis")
      .insert({
        user_id: input.userId,
        conversation_id: input.conversationId,
        original_sentence: input.originalSentence,
        corrected_sentence: input.correctedSentence,
        mistake_category: input.mistakeCategory,
        explanation: input.explanation,
        translation: input.translation,
        severity: input.severity,
      })
      .select("*")
      .single();
    if (error) throw error;
    return mapGrammarRow(data);
  }
  return mutateLocalDb((db) => {
    const record: GrammarAnalysisRecord = {
      ...input,
      id: uuid(),
      createdAt: nowIso(),
    };
    db.grammarAnalysis.push(record);
    return record;
  });
}

// ============================================================================
// Progress Metrics
// ============================================================================

export async function recordProgressMetric(
  userId: string,
  metric: string,
  value: number,
  metadata?: Record<string, unknown>
): Promise<UserProgressRecord> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("user_progress")
      .insert({
        user_id: userId,
        metric,
        value,
        metadata: metadata || null,
      })
      .select("*")
      .single();
    if (error) throw error;
    return {
      id: String(data.id),
      userId: String(data.user_id),
      metric: String(data.metric),
      value: Number(data.value),
      metadata: (data.metadata as Record<string, unknown>) || undefined,
      recordedAt: String(data.recorded_at),
    };
  }
  return mutateLocalDb((db) => {
    const record: UserProgressRecord = {
      id: uuid(),
      userId,
      metric,
      value,
      metadata,
      recordedAt: nowIso(),
    };
    db.userProgress.push(record);
    return record;
  });
}

export async function listProgressMetrics(userId: string): Promise<UserProgressRecord[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("user_progress")
      .select("*")
      .eq("user_id", userId)
      .order("recorded_at", { ascending: true });
    if (error) throw error;
    return (data || []).map((row) => ({
      id: String(row.id),
      userId: String(row.user_id),
      metric: String(row.metric),
      value: Number(row.value),
      metadata: (row.metadata as Record<string, unknown>) || undefined,
      recordedAt: String(row.recorded_at),
    }));
  }
  const db = readLocalDb();
  return db.userProgress
    .filter((p) => p.userId === userId)
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
}

export async function listReadingStories(userId: string): Promise<Array<Record<string, unknown>>> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("user_progress")
      .select("*")
      .eq("user_id", userId)
      .eq("metric", "reading_story")
      .order("recorded_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((row) => ({
      ...((row.metadata as Record<string, unknown>) || {}),
      id: String(row.id),
      createdAt: String(row.recorded_at),
    }));
  }
  const db = readLocalDb();
  return db.userProgress
    .filter((p) => p.userId === userId && p.metric === "reading_story")
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .map((p) => ({
      ...(p.metadata || {}),
      id: p.id,
      createdAt: p.recordedAt,
    }));
}

export async function saveReadingStory(
  userId: string,
  story: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const saved = await recordProgressMetric(userId, "reading_story", 1, story);
  return {
    ...story,
    id: saved.id,
    createdAt: saved.recordedAt,
  };
}

export async function deleteReadingStory(userId: string, storyId: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    await supabase
      .from("user_progress")
      .delete()
      .eq("id", storyId)
      .eq("user_id", userId)
      .eq("metric", "reading_story");
    return;
  }
  await mutateLocalDb((db) => {
    db.userProgress = db.userProgress.filter(
      (p) => !(p.id === storyId && p.userId === userId && p.metric === "reading_story")
    );
  });
}

// ============================================================================
// Resumes
// ============================================================================

export async function saveResumeFile(
  userId: string,
  fileName: string,
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  const objectKey = `${userId}/${Date.now()}-${safeName}`;
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.storage.from("resumes").upload(objectKey, buffer, {
      contentType: mimeType,
      upsert: false,
    });
    if (error) throw error;
    return objectKey;
  }
  const userDir = path.join(LOCAL_UPLOAD_DIR, userId);
  fs.mkdirSync(userDir, { recursive: true });
  const filePath = path.join(userDir, `${Date.now()}-${safeName}`);
  fs.writeFileSync(filePath, buffer);
  return filePath;
}

export async function listResumes(userId: string): Promise<ResumeRecord[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("resumes")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []).map(mapResumeRow);
  }
  const db = readLocalDb();
  return db.resumes
    .filter((r) => r.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getResumeById(userId: string, resumeId: string): Promise<ResumeRecord | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from("resumes")
      .select("*")
      .eq("id", resumeId)
      .eq("user_id", userId)
      .maybeSingle();
    return data ? mapResumeRow(data) : null;
  }
  const db = readLocalDb();
  return db.resumes.find((r) => r.id === resumeId && r.userId === userId) ?? null;
}

export async function createResume(
  input: Omit<ResumeRecord, "id" | "createdAt" | "updatedAt">
): Promise<ResumeRecord> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("resumes")
      .insert({
        user_id: input.userId,
        file_name: input.fileName,
        file_path: input.filePath,
        mime_type: input.mimeType,
        raw_text: input.rawText,
        extracted_profile: input.extractedProfile,
        extraction_status: input.extractionStatus,
        target_role: input.targetRole,
        company_info: input.companyInfo,
      })
      .select("*")
      .single();
    if (error) throw error;
    return mapResumeRow(data);
  }
  const now = nowIso();
  return mutateLocalDb((db) => {
    const record: ResumeRecord = {
      ...input,
      id: uuid(),
      createdAt: now,
      updatedAt: now,
    };
    db.resumes.push(record);
    return record;
  });
}

export async function updateResume(
  userId: string,
  resumeId: string,
  patch: {
    extractedProfile?: ExtractedResumeProfile;
    extractionStatus?: ResumeRecord["extractionStatus"];
    targetRole?: string | null;
    companyInfo?: string | null;
  }
): Promise<ResumeRecord | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("resumes")
      .update({
        ...(patch.extractedProfile !== undefined ? { extracted_profile: patch.extractedProfile } : {}),
        ...(patch.extractionStatus !== undefined ? { extraction_status: patch.extractionStatus } : {}),
        ...(patch.targetRole !== undefined ? { target_role: patch.targetRole } : {}),
        ...(patch.companyInfo !== undefined ? { company_info: patch.companyInfo } : {}),
        updated_at: nowIso(),
      })
      .eq("id", resumeId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data ? mapResumeRow(data) : null;
  }
  return mutateLocalDb((db) => {
    const r = db.resumes.find((item) => item.id === resumeId && item.userId === userId);
    if (!r) return null;
    if (patch.extractedProfile !== undefined) r.extractedProfile = patch.extractedProfile;
    if (patch.extractionStatus !== undefined) r.extractionStatus = patch.extractionStatus;
    if (patch.targetRole !== undefined) r.targetRole = patch.targetRole;
    if (patch.companyInfo !== undefined) r.companyInfo = patch.companyInfo;
    r.updatedAt = nowIso();
    return r;
  });
}

export async function deleteResume(userId: string, resumeId: string): Promise<void> {
  const existing = await getResumeById(userId, resumeId);
  if (!existing) return;
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    await supabase.storage.from("resumes").remove([existing.filePath]).catch(() => undefined);
    await supabase.from("resumes").delete().eq("id", resumeId).eq("user_id", userId);
    return;
  }
  try {
    if (fs.existsSync(existing.filePath)) fs.unlinkSync(existing.filePath);
  } catch {
    // ignore cleanup error
  }
  await mutateLocalDb((db) => {
    db.resumes = db.resumes.filter((r) => !(r.id === resumeId && r.userId === userId));
  });
}

// ============================================================================
// Mock Interviews
// ============================================================================

export async function listMockInterviews(userId: string): Promise<MockInterviewRecord[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("mock_interviews")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []).map(mapInterviewRow);
  }
  const db = readLocalDb();
  return db.mockInterviews
    .filter((i) => i.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getMockInterviewById(
  userId: string,
  interviewId: string
): Promise<MockInterviewRecord | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from("mock_interviews")
      .select("*")
      .eq("id", interviewId)
      .eq("user_id", userId)
      .maybeSingle();
    return data ? mapInterviewRow(data) : null;
  }
  const db = readLocalDb();
  return db.mockInterviews.find((i) => i.id === interviewId && i.userId === userId) ?? null;
}

export async function createMockInterview(input: {
  userId: string;
  resumeId: string | null;
  interviewType: InterviewType;
  targetRole: string | null;
  companyInfo: string | null;
  transcript: InterviewTurn[];
}): Promise<MockInterviewRecord> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("mock_interviews")
      .insert({
        user_id: input.userId,
        resume_id: input.resumeId,
        interview_type: input.interviewType,
        target_role: input.targetRole,
        company_info: input.companyInfo,
        status: "in_progress",
        transcript: input.transcript,
      })
      .select("*")
      .single();
    if (error) throw error;
    return mapInterviewRow(data);
  }
  return mutateLocalDb((db) => {
    const record: MockInterviewRecord = {
      id: uuid(),
      userId: input.userId,
      resumeId: input.resumeId,
      interviewType: input.interviewType,
      targetRole: input.targetRole,
      companyInfo: input.companyInfo,
      status: "in_progress",
      performanceScore: null,
      estimatedLevel: null,
      transcript: input.transcript,
      feedback: null,
      createdAt: nowIso(),
      completedAt: null,
    };
    db.mockInterviews.push(record);
    return record;
  });
}

export async function updateMockInterview(
  userId: string,
  interviewId: string,
  patch: {
    status?: MockInterviewRecord["status"];
    transcript?: InterviewTurn[];
    performanceScore?: number | null;
    estimatedLevel?: JLPTLevel | null;
    feedback?: InterviewEvaluation | null;
    completedAt?: string | null;
  }
): Promise<MockInterviewRecord | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("mock_interviews")
      .update({
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.transcript !== undefined ? { transcript: patch.transcript } : {}),
        ...(patch.performanceScore !== undefined ? { performance_score: patch.performanceScore } : {}),
        ...(patch.estimatedLevel !== undefined ? { estimated_level: patch.estimatedLevel } : {}),
        ...(patch.feedback !== undefined ? { feedback: patch.feedback } : {}),
        ...(patch.completedAt !== undefined ? { completed_at: patch.completedAt } : {}),
      })
      .eq("id", interviewId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data ? mapInterviewRow(data) : null;
  }
  return mutateLocalDb((db) => {
    const interview = db.mockInterviews.find((i) => i.id === interviewId && i.userId === userId);
    if (!interview) return null;
    if (patch.status !== undefined) interview.status = patch.status;
    if (patch.transcript !== undefined) interview.transcript = patch.transcript;
    if (patch.performanceScore !== undefined) interview.performanceScore = patch.performanceScore;
    if (patch.estimatedLevel !== undefined) interview.estimatedLevel = patch.estimatedLevel;
    if (patch.feedback !== undefined) interview.feedback = patch.feedback;
    if (patch.completedAt !== undefined) interview.completedAt = patch.completedAt;
    return interview;
  });
}

export async function deleteMockInterview(userId: string, interviewId: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    await supabase.from("mock_interviews").delete().eq("id", interviewId).eq("user_id", userId);
    return;
  }
  await mutateLocalDb((db) => {
    db.mockInterviews = db.mockInterviews.filter(
      (i) => !(i.id === interviewId && i.userId === userId)
    );
  });
}
