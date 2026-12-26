import fs from "fs";
import path from "path";
import type {
  ConversationMessageRecord,
  ConversationRecord,
  GrammarAnalysisRecord,
  MockInterviewRecord,
  ResumeRecord,
  UserKanjiRecord,
  UserProgressRecord,
  UserRecord,
  VocabularyContextRecord,
  VocabularyRecord,
} from "@/types/domain";

export interface LocalDatabase {
  users: UserRecord[];
  conversations: ConversationRecord[];
  conversationMessages: ConversationMessageRecord[];
  vocabulary: VocabularyRecord[];
  vocabularyContext: VocabularyContextRecord[];
  userKanji: UserKanjiRecord[];
  grammarAnalysis: GrammarAnalysisRecord[];
  userProgress: UserProgressRecord[];
  resumes: ResumeRecord[];
  mockInterviews: MockInterviewRecord[];
}

const EMPTY_DB: LocalDatabase = {
  users: [],
  conversations: [],
  conversationMessages: [],
  vocabulary: [],
  vocabularyContext: [],
  userKanji: [],
  grammarAnalysis: [],
  userProgress: [],
  resumes: [],
  mockInterviews: [],
};

const DATA_DIR = path.join(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "benkyo-nakama.json");
export const LOCAL_UPLOAD_DIR = path.join(DATA_DIR, "uploads");

let writeQueue: Promise<unknown> = Promise.resolve();

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(LOCAL_UPLOAD_DIR)) {
    fs.mkdirSync(LOCAL_UPLOAD_DIR, { recursive: true });
  }
}

export function readLocalDb(): LocalDatabase {
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    return structuredClone(EMPTY_DB);
  }
  try {
    const raw = fs.readFileSync(DB_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    return {
      users: parsed.users ?? [],
      conversations: parsed.conversations ?? [],
      conversationMessages: parsed.conversationMessages ?? [],
      vocabulary: parsed.vocabulary ?? [],
      vocabularyContext: parsed.vocabularyContext ?? [],
      userKanji: parsed.userKanji ?? [],
      grammarAnalysis: parsed.grammarAnalysis ?? [],
      userProgress: parsed.userProgress ?? [],
      resumes: parsed.resumes ?? [],
      mockInterviews: parsed.mockInterviews ?? [],
    };
  } catch {
    return structuredClone(EMPTY_DB);
  }
}

function writeLocalDbAtomic(db: LocalDatabase) {
  ensureDirs();
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmpFile, DB_FILE);
}

export async function mutateLocalDb<T>(fn: (db: LocalDatabase) => T | Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    const db = readLocalDb();
    const result = await fn(db);
    writeLocalDbAtomic(db);
    return result;
  };
  const next = writeQueue.then(run, run);
  writeQueue = next.catch(() => undefined);
  return next;
}
