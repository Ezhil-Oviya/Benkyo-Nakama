"use client";

/**
 * Benkyo Nakama — Offline-First IndexedDB Store & Background Sync Queue
 *
 * Uses zero external dependencies (native browser IndexedDB API).
 * Provides:
 *  - Cached snapshot of user profile, vocabulary, kanji progress, grammar,
 *    conversations, and progress metrics for instant offline startup.
 *  - Optimistic offline mutations (add/update/delete vocabulary, kanji status,
 *    preferences, drafted utterances) persisted in an outbox queue.
 *  - Automatic replay/sync when connectivity returns.
 */

import type {
  ConversationMessageRecord,
  ConversationRecord,
  GrammarAnalysisRecord,
  MockInterviewRecord,
  PublicUser,
  UserKanjiRecord,
  VocabularyRecord,
} from "@/types/domain";

const DB_NAME = "benkyo-nakama-offline";
const DB_VERSION = 1;

export type OfflineStoreName =
  | "meta"
  | "vocabulary"
  | "userKanji"
  | "grammar"
  | "conversations"
  | "messages"
  | "interviews"
  | "outbox";

export interface OutboxItem {
  id: string;
  method: "POST" | "PATCH" | "DELETE";
  url: string;
  body?: unknown;
  description: string;
  createdAt: string;
  retries: number;
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openOfflineDb(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    if (!isBrowser()) {
      cachedDbPromise = null;
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("vocabulary")) {
        db.createObjectStore("vocabulary", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("userKanji")) {
        db.createObjectStore("userKanji", { keyPath: "kanjiChar" });
      }
      if (!db.objectStoreNames.contains("grammar")) {
        db.createObjectStore("grammar", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("conversations")) {
        db.createObjectStore("conversations", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("messages")) {
        const msgStore = db.createObjectStore("messages", { keyPath: "id" });
        msgStore.createIndex("conversationId", "conversationId", { unique: false });
      }
      if (!db.objectStoreNames.contains("interviews")) {
        db.createObjectStore("interviews", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("outbox")) {
        db.createObjectStore("outbox", { keyPath: "id" });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        cachedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error || new Error("Failed to open IndexedDB"));
    };
  });
  return cachedDbPromise;
}

async function withStore<T>(
  storeName: OfflineStoreName,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  if (!isBrowser()) return undefined;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    let result: T | undefined;
    if (req) {
      req.onsuccess = () => {
        result = req.result;
      };
      req.onerror = () => reject(req.error || new Error("IndexedDB request failed"));
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
  });
}

// ============================================================================
// Generic collection helpers
// ============================================================================

async function replaceAll<T extends Record<string, unknown>>(
  storeName: OfflineStoreName,
  items: T[]
): Promise<void> {
  if (!isBrowser()) return;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    store.clear();
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
  });
}

async function getAll<T>(storeName: OfflineStoreName): Promise<T[]> {
  try {
    const result = await withStore<T[]>(storeName, "readonly", (store) => store.getAll());
    return result || [];
  } catch {
    return [];
  }
}

// ============================================================================
// Meta (User profile snapshot, last sync timestamp, offline drafts)
// ============================================================================

export async function setMeta<T>(key: string, value: T): Promise<void> {
  try {
    await withStore("meta", "readwrite", (store) => {
      store.put({ key, value, updatedAt: new Date().toISOString() });
    });
  } catch {
    // ignore storage quota errors
  }
}

export async function getMeta<T>(key: string): Promise<T | null> {
  try {
    const record = await withStore<{ key: string; value: T }>(
      "meta",
      "readonly",
      (store) => store.get(key)
    );
    return record ? record.value : null;
  } catch {
    return null;
  }
}

export async function saveOfflineUser(user: PublicUser): Promise<void> {
  await setMeta("user", user);
  try {
    localStorage.setItem("bn_offline_user", JSON.stringify(user));
  } catch {
    // ignore
  }
}

export async function loadOfflineUser(): Promise<PublicUser | null> {
  const fromDb = await getMeta<PublicUser>("user");
  if (fromDb) return fromDb;
  try {
    const raw = localStorage.getItem("bn_offline_user");
    return raw ? (JSON.parse(raw) as PublicUser) : null;
  } catch {
    return null;
  }
}

export async function clearOfflineUser(): Promise<void> {
  try {
    localStorage.removeItem("bn_offline_user");
    await withStore("meta", "readwrite", (store) => {
      store.delete("user");
    });
  } catch {
    // ignore
  }
}

// ============================================================================
// Vocabulary offline cache
// ============================================================================

export async function cacheVocabularyList(items: VocabularyRecord[]): Promise<void> {
  await replaceAll("vocabulary", items as unknown as Record<string, unknown>[]);
  await setMeta("vocab_synced_at", new Date().toISOString());
}

export async function getCachedVocabulary(): Promise<VocabularyRecord[]> {
  const items = await getAll<VocabularyRecord>("vocabulary");
  return items.sort((a, b) => b.lastEncountered.localeCompare(a.lastEncountered));
}

export async function putCachedVocabularyItem(item: VocabularyRecord): Promise<void> {
  await withStore("vocabulary", "readwrite", (store) => {
    store.put(item);
  });
}

export async function deleteCachedVocabularyItem(id: string): Promise<void> {
  await withStore("vocabulary", "readwrite", (store) => {
    store.delete(id);
  });
}

// ============================================================================
// Kanji progress offline cache
// ============================================================================

export async function cacheUserKanji(items: UserKanjiRecord[]): Promise<void> {
  await replaceAll("userKanji", items as unknown as Record<string, unknown>[]);
}

export async function getCachedUserKanji(): Promise<UserKanjiRecord[]> {
  return getAll<UserKanjiRecord>("userKanji");
}

export async function putCachedUserKanji(item: UserKanjiRecord): Promise<void> {
  await withStore("userKanji", "readwrite", (store) => {
    store.put(item);
  });
}

// ============================================================================
// Grammar, Conversations, Messages, Interviews offline cache
// ============================================================================

export async function cacheGrammar(items: GrammarAnalysisRecord[]): Promise<void> {
  await replaceAll("grammar", items as unknown as Record<string, unknown>[]);
}

export async function getCachedGrammar(): Promise<GrammarAnalysisRecord[]> {
  const items = await getAll<GrammarAnalysisRecord>("grammar");
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function cacheConversations(items: ConversationRecord[]): Promise<void> {
  await replaceAll("conversations", items as unknown as Record<string, unknown>[]);
}

export async function getCachedConversations(): Promise<ConversationRecord[]> {
  const items = await getAll<ConversationRecord>("conversations");
  return items.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function cacheMessages(items: ConversationMessageRecord[]): Promise<void> {
  if (!isBrowser() || items.length === 0) return;
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("messages", "readwrite");
    const store = tx.objectStore("messages");
    for (const item of items) store.put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedMessagesForConversation(
  conversationId: string
): Promise<ConversationMessageRecord[]> {
  if (!isBrowser()) return [];
  const db = await openOfflineDb();
  return new Promise((resolve) => {
    const tx = db.transaction("messages", "readonly");
    const idx = tx.objectStore("messages").index("conversationId");
    const req = idx.getAll(conversationId);
    req.onsuccess = () => {
      const list = (req.result as ConversationMessageRecord[]) || [];
      resolve(list.sort((a, b) => a.timestamp.localeCompare(b.timestamp)));
    };
    req.onerror = () => resolve([]);
  });
}

export async function cacheInterviews(items: MockInterviewRecord[]): Promise<void> {
  await replaceAll("interviews", items as unknown as Record<string, unknown>[]);
}

export async function getCachedInterviews(): Promise<MockInterviewRecord[]> {
  const items = await getAll<MockInterviewRecord>("interviews");
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ============================================================================
// Offline Outbox Queue & Sync
// ============================================================================

export async function enqueueOfflineMutation(
  entry: Omit<OutboxItem, "id" | "createdAt" | "retries">
): Promise<OutboxItem> {
  const item: OutboxItem = {
    ...entry,
    id:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `offline-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    createdAt: new Date().toISOString(),
    retries: 0,
  };
  await withStore("outbox", "readwrite", (store) => {
    store.put(item);
  });
  return item;
}

export async function getOutboxItems(): Promise<OutboxItem[]> {
  const items = await getAll<OutboxItem>("outbox");
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeOutboxItem(id: string): Promise<void> {
  await withStore("outbox", "readwrite", (store) => {
    store.delete(id);
  });
}

export async function flushOfflineOutbox(): Promise<{
  synced: number;
  failed: number;
  remaining: number;
}> {
  if (!isBrowser() || !navigator.onLine) {
    const rem = (await getOutboxItems()).length;
    return { synced: 0, failed: 0, remaining: rem };
  }

  const items = await getOutboxItems();
  let synced = 0;
  let failed = 0;

  for (const item of items) {
    try {
      const res = await fetch(item.url, {
        method: item.method,
        headers: item.body !== undefined ? { "Content-Type": "application/json" } : undefined,
        body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
      });
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 429)) {
        // Remove on success or permanent client error so queue never deadlocks
        await removeOutboxItem(item.id);
        if (res.ok) synced++;
      } else {
        failed++;
      }
    } catch {
      failed++;
      break; // Network dropped again; preserve remaining queue
    }
  }

  const remaining = (await getOutboxItems()).length;
  return { synced, failed, remaining };
}

/**
 * Eagerly download and cache the user's learning data + core app pages
 * so the PWA works reliably on planes, trains, or without Wi-Fi.
 */
export async function warmOfflineCache(): Promise<{
  cachedRoutes: number;
  vocabularyCount: number;
  grammarCount: number;
  conversationCount: number;
}> {
  const routes = [
    "/",
    "/dashboard",
    "/speak",
    "/rapid",
    "/vocabulary",
    "/kanji",
    "/grammar",
    "/interview",
    "/progress",
    "/settings",
    "/offline",
  ];

  let cachedRoutes = 0;
  // Trigger service worker caching for app routes
  await Promise.allSettled(
    routes.map(async (route) => {
      try {
        const res = await fetch(route, { credentials: "same-origin" });
        if (res.ok) cachedRoutes++;
      } catch {
        // ignore individual failure
      }
    })
  );

  let vocabularyCount = 0;
  let grammarCount = 0;
  let conversationCount = 0;

  try {
    const vRes = await fetch("/api/vocabulary", { cache: "no-store" });
    if (vRes.ok) {
      const data = (await vRes.json()) as { vocabulary: VocabularyRecord[] };
      await cacheVocabularyList(data.vocabulary || []);
      vocabularyCount = data.vocabulary?.length || 0;
    }
  } catch {
    // ignore
  }

  try {
    const kRes = await fetch("/api/kanji", { cache: "no-store" });
    if (kRes.ok) {
      const data = (await kRes.json()) as {
        kanji: Array<{ userProgress: UserKanjiRecord | null }>;
        encounteredExtra?: Array<{ userProgress: UserKanjiRecord }>;
      };
      const allProg: UserKanjiRecord[] = [];
      for (const k of data.kanji || []) if (k.userProgress) allProg.push(k.userProgress);
      for (const e of data.encounteredExtra || []) if (e.userProgress) allProg.push(e.userProgress);
      await cacheUserKanji(allProg);
    }
  } catch {
    // ignore
  }

  try {
    const gRes = await fetch("/api/grammar", { cache: "no-store" });
    if (gRes.ok) {
      const data = (await gRes.json()) as { analyses: GrammarAnalysisRecord[] };
      await cacheGrammar(data.analyses || []);
      grammarCount = data.analyses?.length || 0;
    }
  } catch {
    // ignore
  }

  try {
    const cRes = await fetch("/api/conversations", { cache: "no-store" });
    if (cRes.ok) {
      const data = (await cRes.json()) as { conversations: ConversationRecord[] };
      const list = data.conversations || [];
      await cacheConversations(list);
      conversationCount = list.length;
      // Cache up to 15 most recent conversation transcripts
      await Promise.allSettled(
        list.slice(0, 15).map(async (c) => {
          const mRes = await fetch(`/api/conversations/${c.id}`, { cache: "no-store" });
          if (mRes.ok) {
            const detail = (await mRes.json()) as { messages: ConversationMessageRecord[] };
            await cacheMessages(detail.messages || []);
          }
        })
      );
    }
  } catch {
    // ignore
  }

  try {
    const iRes = await fetch("/api/interviews", { cache: "no-store" });
    if (iRes.ok) {
      const data = (await iRes.json()) as { interviews: MockInterviewRecord[] };
      await cacheInterviews(data.interviews || []);
    }
  } catch {
    // ignore
  }

  try {
    const pRes = await fetch("/api/progress", { cache: "no-store" });
    if (pRes.ok) {
      const data = await pRes.json();
      await setMeta("progress_snapshot", data);
    }
  } catch {
    // ignore
  }

  await setMeta("last_full_offline_sync", new Date().toISOString());
  return { cachedRoutes, vocabularyCount, grammarCount, conversationCount };
}

/**
 * Compute real progress analytics locally from IndexedDB when offline.
 */
export async function buildOfflineProgressSnapshot(user: PublicUser | null) {
  const cached = await getMeta<Record<string, unknown>>("progress_snapshot");
  const [conversations, vocabulary, userKanji, grammar, interviews] = await Promise.all([
    getCachedConversations(),
    getCachedVocabulary(),
    getCachedUserKanji(),
    getCachedGrammar(),
    getCachedInterviews(),
  ]);

  if (cached && conversations.length === 0 && vocabulary.length === 0) {
    return cached;
  }

  const totalSpeakingSeconds = conversations.reduce((a, c) => a + (c.durationSeconds || 0), 0);
  const completedInterviews = interviews.filter((i) => i.status === "completed");
  const days = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { weekday: "short" });
    const daySecs = conversations
      .filter((c) => c.startedAt.startsWith(iso))
      .reduce((a, c) => a + (c.durationSeconds || 0), 0);
    days.push({
      date: iso,
      label,
      speakingMinutes: Number((daySecs / 60).toFixed(1)),
      conversations: conversations.filter((c) => c.startedAt.startsWith(iso)).length,
      vocabLearned: vocabulary.filter((v) => v.firstEncountered.startsWith(iso)).length,
    });
  }

  const grammarCategories: Record<string, number> = {};
  for (const g of grammar) {
    grammarCategories[g.mistakeCategory] = (grammarCategories[g.mistakeCategory] || 0) + 1;
  }

  return {
    estimatedLevel: user?.estimatedLevel || "N5",
    proficiencyProfile: user?.proficiencyProfile || {
      strengths: [],
      areasForImprovement: [],
      recommendedFocus: [],
      scores: { vocabulary: 0, grammar: 0, fluency: 0, politeness: 0 },
      lastAssessedAt: null,
    },
    stats: {
      totalSpeakingSeconds,
      totalSpeakingMinutes: Math.round(totalSpeakingSeconds / 60),
      conversationCount: conversations.length,
      vocabularyTotal: vocabulary.length,
      vocabularyKnown: vocabulary.filter((v) => v.familiarityStatus === "known").length,
      vocabularyActive: vocabulary.filter((v) => v.familiarityStatus === "active").length,
      vocabularyNeedsRevision: vocabulary.filter(
        (v) => v.familiarityStatus === "needs_revision" || v.familiarityStatus === "misunderstood"
      ).length,
      kanjiEncountered: userKanji.length,
      kanjiKnown: userKanji.filter((k) => k.familiarityStatus === "known").length,
      grammarAnalysesCount: grammar.length,
      interviewsTotal: interviews.length,
      interviewsCompleted: completedInterviews.length,
      avgInterviewScore:
        completedInterviews.length > 0
          ? Math.round(
              completedInterviews.reduce((a, b) => a + (b.performanceScore || 0), 0) /
                completedInterviews.length
            )
          : null,
    },
    weekly: days,
    interviewTrend: completedInterviews
      .slice()
      .reverse()
      .map((i, idx) => ({
        name: `#${idx + 1}`,
        date: i.completedAt ? i.completedAt.slice(0, 10) : i.createdAt.slice(0, 10),
        type: i.interviewType.replace(/_/g, " "),
        score: i.performanceScore ?? 0,
      })),
    grammarCategories,
    recentConversations: conversations.slice(0, 5),
    recentVocabulary: vocabulary.slice(0, 6),
    recentGrammar: grammar.slice(0, 5),
    recentInterviews: interviews.slice(0, 5),
    offlineSource: true,
  };
}
