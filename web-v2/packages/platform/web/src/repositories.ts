/**
 * 仓储实现（ADR-0005）：所有查询都在键值能力上拼装，业务概念只出现在这里。
 *
 * 三条硬约束，直接对应 S3 的三个风险：
 * 1. **查询必带 `bankId`**：键名前缀就是库，想串库都得多写一行代码（风险：记录串库）。
 * 2. **作答只追加**：`append` 先查存在性，同 ID 直接跳过，永不覆盖（风险：历史被冲掉）。
 * 3. **收藏单独一条线**：不挂在 progress 上，所以进度重算不可能带走收藏（S3 验收 C）。
 *
 * 读的时候一律过 Schema：本地数据被手工改坏、或旧版本残留字段时，
 * 要在这里抛 `corrupt`，而不是把半截对象喂给页面。
 */

import {
  AppSettingsSchema,
  AttemptSchema,
  ExamRecordSchema,
  FavoriteEntrySchema,
  PracticeSessionSchema,
  PracticeSettingsSchema,
  QuestionProgressSchema,
  clearExamSelfRating,
  setExamSelfRating,
  type AppSettings,
  type Attempt,
  type BankContent,
  type BankManifest,
  type ExamRecord,
  type FavoriteEntry,
  type KnowledgeModule,
  type LearningSnapshot,
  type Passage,
  type PracticeSettings,
  type Question,
  type QuestionProgress,
  type PracticeSession,
  type SelfRatingLevel,
} from "@quiz/core";
import {
  DEFAULT_PRACTICE_SETTINGS,
  StorageError,
  type AttemptRepository,
  type AuthAdapter,
  type BankRepository,
  type Clock,
  type ExamRepository,
  type FavoriteRepository,
  type Platform,
  type ProgressRepository,
  type SessionRepository,
  type SessionSnapshotRepository,
  type SettingsRepository,
  type StorageInfo,
} from "@quiz/platform";

import type { KeyValueStore } from "./kv.js";

/** 当前快照版本：导出文件与本地存储共用，改结构时必须 +1 并写迁移 */
export const LEARNING_SNAPSHOT_VERSION = 1;

const K = {
  meta: "__meta__:schemaVersion",
  attempts: (bankId: string): string => `attempt:${bankId}:`,
  progress: (bankId: string): string => `progress:${bankId}:`,
  session: (bankId: string): string => `session:${bankId}`,
  favorites: (bankId: string): string => `favorite:${bankId}:`,
  appSettings: "settings:app",
  practiceSettings: (bankId: string): string => `settings:practice:${bankId}`,
  sessionSnapshot: (bankId: string): string => `session-snapshot:${bankId}`,
  examSessionSnapshot: (bankId: string): string => `exam-session:${bankId}`,
  examRecords: (bankId: string): string => `exam-record:${bankId}:`,
  examRecord: (bankId: string, recordId: string): string => `exam-record:${bankId}:${recordId}`,
  importedBanks: "bank:imported:",
  importedBank: (bankId: string): string => `bank:imported:${bankId}`,
  probe: "__probe__",
  /** 设置行自愈时的原始值备份键：重置偏好不等于销毁证据 */
  settingsCorruptBackup: (key: string): string => `${key}:corrupt-bak`,
  /** 设置行自愈后的一次性提示标记，由 createWebPlatform 翻译成可见提示后清除 */
  settingsRecovered: "__meta__:settings-recovered",
} as const;

function parseRow<T>(
  raw: string | null,
  schema: { safeParse: (v: unknown) => { success: boolean; data?: T } },
  label: string,
): T | null {
  if (raw === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (cause) {
    throw new StorageError("corrupt", `${label} 的本地数据已损坏，无法解析`, { cause });
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success || parsed.data === undefined) {
    throw new StorageError("corrupt", `${label} 的本地数据结构不符合契约`, { cause: parsed });
  }
  return parsed.data;
}

/**
 * 读某前缀下所有原始行。
 *
 * 有 `listByPrefix` 的实现（NAS 模式）一次往返拿全；没有的
 * （IndexedDB / 内存）退回 keys + 逐条 get。调用点因此不用关心后端类型，
 * 但顺序保证一致：都按 key 升序。
 */
async function readRawByPrefix(
  kv: KeyValueStore,
  prefix: string,
): Promise<readonly { key: string; raw: string }[]> {
  if (typeof kv.listByPrefix === "function") {
    const map = await kv.listByPrefix(prefix);
    return [...map.entries()].map(([key, raw]) => ({ key, raw }));
  }
  const keys = await kv.keys(prefix);
  const out: { key: string; raw: string }[] = [];
  for (const key of keys) {
    const raw = await kv.get(key);
    if (raw !== null) out.push({ key, raw });
  }
  return out;
}

const byTimeThenId = (a: Attempt, b: Attempt): number =>
  a.submittedAt === b.submittedAt
    ? a.attemptId.localeCompare(b.attemptId)
    : a.submittedAt.localeCompare(b.submittedAt);

/* ------------------------------------------------------------------ 题库 */

class BankRepositoryImpl implements BankRepository {
  private readonly builtin = new Map<string, BankContent>();

  constructor(
    private readonly kv: KeyValueStore,
    builtin: readonly BankContent[],
  ) {
    for (const bank of builtin) this.builtin.set(bank.manifest.bankId, bank);
  }

  async listBankIds(): Promise<readonly string[]> {
    return [...this.builtin.keys(), ...(await this.listImportedBankIds())];
  }

  async listImportedBankIds(): Promise<readonly string[]> {
    const importedKeys = await this.kv.keys(K.importedBanks);
    return importedKeys
      .map((key) => key.slice(K.importedBanks.length))
      .filter((id) => !this.builtin.has(id))
      .sort((a, b) => a.localeCompare(b));
  }

  private async loadImported(bankId: string): Promise<BankContent | null> {
    const raw = await this.kv.get(K.importedBank(bankId));
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as BankContent;
    } catch (cause) {
      throw new StorageError("corrupt", `导入题库 ${bankId} 的本地数据已损坏`, { cause });
    }
  }

  private async resolve(bankId: string): Promise<BankContent | null> {
    return this.builtin.get(bankId) ?? (await this.loadImported(bankId));
  }

  async getManifest(bankId: string): Promise<BankManifest | null> {
    const bank = await this.resolve(bankId);
    return bank === null ? null : bank.manifest;
  }

  async listQuestions(bankId: string): Promise<readonly Question[]> {
    const bank = await this.resolve(bankId);
    return bank === null ? [] : bank.questions;
  }

  async listKnowledge(bankId: string): Promise<readonly KnowledgeModule[]> {
    const bank = await this.resolve(bankId);
    return bank === null ? [] : bank.knowledge;
  }

  async listPassages(bankId: string): Promise<readonly Passage[]> {
    const bank = await this.resolve(bankId);
    return bank === null ? [] : (bank.passages ?? []);
  }

  async saveImportedBank(pkg: BankContent): Promise<void> {
    const bankId = pkg.manifest.bankId;
    if (this.builtin.has(bankId)) {
      throw new StorageError(
        "corrupt",
        `题库 ${bankId} 是内置题库，不能被导入覆盖；请换一个 bankId`,
      );
    }
    await this.kv.set(K.importedBank(bankId), JSON.stringify(pkg));
  }

  async removeImportedBank(bankId: string): Promise<void> {
    if (this.builtin.has(bankId)) return; // 内置题库不可删，静默忽略而不是报错
    await this.kv.delete(K.importedBank(bankId));
  }
}

/* ------------------------------------------------------------- 答题事件 */

class AttemptRepositoryImpl implements AttemptRepository {
  constructor(private readonly kv: KeyValueStore) {}

  async append(attempt: Attempt): Promise<void> {
    const key = `${K.attempts(attempt.bankId)}${attempt.attemptId}`;
    const existing = await this.kv.get(key);
    // 幂等：同 ID 重放是空操作，绝不覆盖已有事件
    if (existing !== null) return;
    await this.kv.set(key, JSON.stringify(attempt));
  }

  async appendMany(attempts: readonly Attempt[]): Promise<void> {
    for (const attempt of attempts) await this.append(attempt);
  }

  async listByBank(bankId: string): Promise<readonly Attempt[]> {
    const rows = await readRawByPrefix(this.kv, K.attempts(bankId));
    const out: Attempt[] = [];
    for (const { raw } of rows) {
      const row = parseRow<Attempt>(raw, AttemptSchema, "答题记录");
      if (row !== null) out.push(row);
    }
    return out.sort(byTimeThenId);
  }

  async listByQuestion(bankId: string, questionId: string): Promise<readonly Attempt[]> {
    const all = await this.listByBank(bankId);
    return all.filter((a) => a.questionId === questionId);
  }

  async clearByBank(bankId: string): Promise<void> {
    for (const key of await this.kv.keys(K.attempts(bankId))) await this.kv.delete(key);
  }
}

/* ------------------------------------------------------------------ 进度 */

class ProgressRepositoryImpl implements ProgressRepository {
  constructor(
    private readonly kv: KeyValueStore,
    private readonly clock: Clock,
  ) {}

  async get(bankId: string, questionId: string): Promise<QuestionProgress | null> {
    return parseRow<QuestionProgress>(
      await this.kv.get(`${K.progress(bankId)}${questionId}`),
      QuestionProgressSchema,
      "学习进度",
    );
  }

  async listByBank(bankId: string): Promise<readonly QuestionProgress[]> {
    const rows = await readRawByPrefix(this.kv, K.progress(bankId));
    const out: QuestionProgress[] = [];
    for (const { raw } of rows) {
      const row = parseRow<QuestionProgress>(raw, QuestionProgressSchema, "学习进度");
      if (row !== null) out.push(row);
    }
    return out;
  }

  /**
   * 写入时补时间戳：没带就盖当前时间（本地写入），带了就原样保留（同步回落 / 重算）。
   * 关键在于"带了就保留"——`reprojectProgress` 会用旧时间戳回写派生值，
   * 每次同步都重新盖章会让 LWW 永远偏向最后同步的那台设备。
   */
  async save(progress: QuestionProgress): Promise<void> {
    const row: QuestionProgress =
      progress.updatedAt === undefined
        ? { ...progress, updatedAt: this.clock.now().toISOString() }
        : progress;
    await this.kv.set(`${K.progress(row.bankId)}${row.questionId}`, JSON.stringify(row));
  }

  async saveMany(progress: readonly QuestionProgress[]): Promise<void> {
    for (const p of progress) await this.save(p);
  }

  async clearByBank(bankId: string): Promise<void> {
    for (const key of await this.kv.keys(K.progress(bankId))) await this.kv.delete(key);
  }
}

/* ------------------------------------------------------------------ 会话 */

class SessionRepositoryImpl implements SessionRepository {
  constructor(private readonly kv: KeyValueStore) {}

  async getCurrent(bankId: string): Promise<PracticeSession | null> {
    return parseRow<PracticeSession>(
      await this.kv.get(K.session(bankId)),
      PracticeSessionSchema,
      "练习会话",
    );
  }

  async save(session: PracticeSession): Promise<void> {
    await this.kv.set(K.session(session.bankId), JSON.stringify(session));
  }

  async clear(bankId: string): Promise<void> {
    await this.kv.delete(K.session(bankId));
  }
}

/* ------------------------------------------------------------------ 收藏 */

class FavoriteRepositoryImpl implements FavoriteRepository {
  constructor(
    private readonly kv: KeyValueStore,
    private readonly clock: Clock,
  ) {}

  private async read(bankId: string, questionId: string): Promise<FavoriteEntry | null> {
    return parseRow<FavoriteEntry>(
      await this.kv.get(`${K.favorites(bankId)}${questionId}`),
      FavoriteEntrySchema,
      "收藏记录",
    );
  }

  async put(entry: FavoriteEntry): Promise<void> {
    await this.kv.set(`${K.favorites(entry.bankId)}${entry.questionId}`, JSON.stringify(entry));
  }

  async add(bankId: string, questionId: string, addedAt: string): Promise<void> {
    // 重新收藏即覆盖墓碑：新行没有 removedAt
    await this.put({ bankId, questionId, addedAt });
  }

  /** 取消收藏留墓碑而不是删行：删掉行，"取消"这个动作就无从同步 */
  async remove(bankId: string, questionId: string): Promise<void> {
    const previous = await this.read(bankId, questionId);
    if (previous === null) return; // 本来就没有，不必留墓碑
    const removedAt = this.clock.now().toISOString();
    await this.put({ bankId, questionId, addedAt: previous.addedAt, removedAt });
  }

  async has(bankId: string, questionId: string): Promise<boolean> {
    const row = await this.read(bankId, questionId);
    return row !== null && row.removedAt === undefined;
  }

  async listByBank(bankId: string): Promise<readonly FavoriteEntry[]> {
    const rows = await this.listForSync(bankId);
    return rows
      .filter((row) => row.removedAt === undefined)
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  }

  async listForSync(bankId: string): Promise<readonly FavoriteEntry[]> {
    const rows = await readRawByPrefix(this.kv, K.favorites(bankId));
    const out: FavoriteEntry[] = [];
    for (const { raw } of rows) {
      const row = parseRow<FavoriteEntry>(raw, FavoriteEntrySchema, "收藏记录");
      if (row !== null) out.push(row);
    }
    return out;
  }
}

/* ------------------------------------------------------------ 会话快照 */

class SessionSnapshotRepositoryImpl implements SessionSnapshotRepository {
  constructor(private readonly kv: KeyValueStore) {}

  async load(bankId: string): Promise<string | null> {
    return this.kv.get(K.sessionSnapshot(bankId));
  }

  async save(bankId: string, raw: string): Promise<void> {
    await this.kv.set(K.sessionSnapshot(bankId), raw);
  }

  async clear(bankId: string): Promise<void> {
    await this.kv.delete(K.sessionSnapshot(bankId));
  }
}

/* ------------------------------------------------------------------ 模考 */

class ExamRepositoryImpl implements ExamRepository {
  constructor(private readonly kv: KeyValueStore) {}

  async getSessionSnapshot(bankId: string): Promise<string | null> {
    return this.kv.get(K.examSessionSnapshot(bankId));
  }

  async saveSessionSnapshot(bankId: string, raw: string): Promise<void> {
    await this.kv.set(K.examSessionSnapshot(bankId), raw);
  }

  async clearSessionSnapshot(bankId: string): Promise<void> {
    await this.kv.delete(K.examSessionSnapshot(bankId));
  }

  /** 幂等：同 recordId 重放是空操作（成绩只增不改） */
  async appendRecord(record: ExamRecord): Promise<void> {
    const key = K.examRecord(record.bankId, record.recordId);
    if ((await this.kv.get(key)) !== null) return;
    await this.kv.set(key, JSON.stringify(record));
  }

  async listRecords(bankId: string): Promise<readonly ExamRecord[]> {
    const rows = await readRawByPrefix(this.kv, K.examRecords(bankId));
    const out: ExamRecord[] = [];
    for (const { raw } of rows) {
      const row = parseRow<ExamRecord>(raw, ExamRecordSchema, "模考成绩");
      if (row !== null) out.push(row);
    }
    // 新成绩在前；同一秒内按 recordId 稳定排序
    return out.sort((a, b) =>
      a.submittedAt === b.submittedAt
        ? b.recordId.localeCompare(a.recordId)
        : b.submittedAt.localeCompare(a.submittedAt),
    );
  }

  async getRecord(bankId: string, recordId: string): Promise<ExamRecord | null> {
    return parseRow<ExamRecord>(
      await this.kv.get(K.examRecord(bankId, recordId)),
      ExamRecordSchema,
      "模考成绩",
    );
  }

  /**
   * 自评是唯一可更新字段。走 core 的纯函数变换，
   * 客观得分/作答/明细在结构上就没有被写的路径。
   */
  async updateSelfRating(
    bankId: string,
    recordId: string,
    questionId: string,
    level: SelfRatingLevel | null,
    ratedAt: string,
  ): Promise<void> {
    const record = await this.getRecord(bankId, recordId);
    if (record === null) {
      throw new StorageError("corrupt", `成绩记录 ${recordId} 不存在，无法写入自评`);
    }
    const next =
      level === null
        ? clearExamSelfRating(record, questionId)
        : setExamSelfRating(record, questionId, level, ratedAt);
    await this.kv.set(K.examRecord(bankId, recordId), JSON.stringify(next));
  }

  async clearRecords(bankId: string): Promise<void> {
    for (const key of await this.kv.keys(K.examRecords(bankId))) await this.kv.delete(key);
    await this.clearSessionSnapshot(bankId);
  }
}

/* ------------------------------------------------------------------ 设置 */
/**
 * 设置仓储与记录仓储有一条刻意的分界线：
 * 记录（作答/成绩）是**事实**，坏行宁可抛错也不能静默吞掉；
 * 设置（activeBankId / 练习偏好）是**偏好**，随时可重建——
 * 让一行坏掉的偏好把整个应用卡死在「无法启动」，代价远大于重置它。
 * 所以这里对坏行做**自愈**：原始值备份到 `*:corrupt-bak`、写回默认、留一次性提示标记，
 * 读不抛错；写入侧反向从严（saveApp/savePractice 拒绝契约外数据），杜绝再写坏。
 */
class SettingsRepositoryImpl implements SettingsRepository {
  constructor(
    private readonly kv: KeyValueStore,
    private readonly clock: Clock,
  ) {}

  private defaultApp(): AppSettings {
    return { activeBankId: null, practice: {}, updatedAt: this.clock.now().toISOString() };
  }

  /** 坏行自愈：备份原值 → 写回默认 → 留提示标记。任何一步失败都不阻塞启动 */
  private async recover<T>(key: string, raw: string, fallback: T, label: string): Promise<T> {
    try {
      await this.kv.set(K.settingsCorruptBackup(key), raw);
      await this.kv.set(key, JSON.stringify(fallback));
      await this.kv.set(K.settingsRecovered, "1");
    } catch {
      /* 存储不可写时也要返回可用默认值，提示由 degraded 链路兜底 */
    }
    console.warn(`${label} 的本地数据不符合契约，已备份原值并重置为默认`);
    return fallback;
  }

  async getApp(): Promise<AppSettings> {
    const raw = await this.kv.get(K.appSettings);
    if (raw === null) return this.defaultApp();
    try {
      return parseRow<AppSettings>(raw, AppSettingsSchema, "应用设置") ?? this.defaultApp();
    } catch (cause) {
      if (cause instanceof StorageError && cause.kind === "corrupt") {
        return this.recover(K.appSettings, raw, this.defaultApp(), "应用设置");
      }
      throw cause;
    }
  }

  async saveApp(settings: AppSettings): Promise<void> {
    const parsed = AppSettingsSchema.safeParse(settings);
    if (!parsed.success) {
      throw new StorageError(
        "corrupt",
        "拒绝写入：应用设置不符合契约（activeBankId 不能是空字符串，应使用 null 或真实题库 ID）",
        { cause: parsed.error },
      );
    }
    await this.kv.set(K.appSettings, JSON.stringify(parsed.data));
  }

  async getPractice(bankId: string): Promise<PracticeSettings> {
    const app = await this.getApp();
    const key = K.practiceSettings(bankId);
    const raw = await this.kv.get(key);
    if (raw === null) return app.practice[bankId] ?? DEFAULT_PRACTICE_SETTINGS;
    try {
      return parseRow<PracticeSettings>(raw, PracticeSettingsSchema, "练习设置") ?? DEFAULT_PRACTICE_SETTINGS;
    } catch (cause) {
      if (cause instanceof StorageError && cause.kind === "corrupt") {
        return this.recover(key, raw, app.practice[bankId] ?? DEFAULT_PRACTICE_SETTINGS, "练习设置");
      }
      throw cause;
    }
  }

  async savePractice(bankId: string, settings: PracticeSettings): Promise<void> {
    const parsed = PracticeSettingsSchema.safeParse(settings);
    if (!parsed.success) {
      throw new StorageError("corrupt", "拒绝写入：练习设置不符合契约", { cause: parsed.error });
    }
    await this.kv.set(K.practiceSettings(bankId), JSON.stringify(parsed.data));
    // 同时写回 app.practice，导出文件里才不会丢掉"每题库存了什么筛选条件"
    const app = await this.getApp();
    await this.saveApp({
      ...app,
      practice: { ...app.practice, [bankId]: parsed.data },
      updatedAt: this.clock.now().toISOString(),
    });
  }
}

/* ------------------------------------------------------------------ 组装 */

export interface CreatePlatformOptions {
  readonly kv: KeyValueStore;
  readonly builtinBanks: readonly BankContent[];
  readonly clock: Clock;
  /** 真实认证适配器（S6 云登录）；不传则为本地游客模式 */
  readonly auth?: AuthAdapter;
}

/** 游客态：S3 不做登录，S6 换成真实适配器，接口不变 */
function createAnonymousAuth(): Platform["auth"] {
  return {
    getUser: async () => ({ userId: "local-guest", displayName: null, isAnonymous: true }),
    onAuthStateChange: () => () => {
      /* S6 才有登录态变化 */
    },
    signOut: async () => {
      /* 游客无会话可退 */
    },
  };
}

export function createPlatform(options: CreatePlatformOptions): Platform {
  const { kv, builtinBanks, clock } = options;
  const banks = new BankRepositoryImpl(kv, builtinBanks);
  const attempts = new AttemptRepositoryImpl(kv);
  const progress = new ProgressRepositoryImpl(kv, clock);
  const sessions = new SessionRepositoryImpl(kv);
  const sessionSnapshots = new SessionSnapshotRepositoryImpl(kv);
  const exams = new ExamRepositoryImpl(kv);
  const favorites = new FavoriteRepositoryImpl(kv, clock);
  const settings = new SettingsRepositoryImpl(kv, clock);

  const info = async (): Promise<StorageInfo> => {
    let writable = true;
    let reason: string | null = null;
    try {
      await kv.set(K.probe, "1");
      await kv.delete(K.probe);
    } catch (cause) {
      writable = false;
      reason =
        cause instanceof StorageError
          ? cause.message
          : "本地存储不可写，本次记录只保存在内存中";
    }
    const usageBytes = await kv.usageBytes().catch(() => null);
    return { usageBytes, writable, reason };
  };

  const exportAll = async (): Promise<LearningSnapshot> => {
    const bankIds = await banks.listBankIds();
    const allAttempts: Attempt[] = [];
    const allProgress: QuestionProgress[] = [];
    const allFavorites: FavoriteEntry[] = [];
    const allSessions: PracticeSession[] = [];
    const allExamRecords: ExamRecord[] = [];
    for (const bankId of bankIds) {
      allAttempts.push(...(await attempts.listByBank(bankId)));
      allProgress.push(...(await progress.listByBank(bankId)));
      allFavorites.push(...(await favorites.listByBank(bankId)));
      allExamRecords.push(...(await exams.listRecords(bankId)));
      const session = await sessions.getCurrent(bankId);
      if (session !== null) allSessions.push(session);
    }
    return {
      schemaVersion: LEARNING_SNAPSHOT_VERSION,
      exportedAt: clock.now().toISOString(),
      attempts: allAttempts,
      progress: allProgress,
      favorites: allFavorites,
      sessions: allSessions,
      settings: await settings.getApp(),
      examRecords: allExamRecords,
    };
  };

  /**
   * 清空学习记录：保留导入的题库与 schema 版本标记。
   * 题库内容不是"学习记录"，清记录连题库一起删会让「清空后重练」变成「要重新导入」。
   */
  const clearLearningData = async (bankId?: string): Promise<void> => {
    if (bankId !== undefined) {
      await attempts.clearByBank(bankId);
      await progress.clearByBank(bankId);
      await sessions.clear(bankId);
      await exams.clearRecords(bankId);
      for (const key of await kv.keys(K.favorites(bankId))) await kv.delete(key);
      await kv.delete(K.practiceSettings(bankId));
      return;
    }
    for (const key of await kv.keys()) {
      if (key === K.meta || key.startsWith(K.importedBanks)) continue;
      await kv.delete(key);
    }
  };

  /**
   * 删除导入题库 + 级联清理（V2.2 · R3 / 默认值 Q6）。
   *
   * 八个键类一个都不能漏：漏一个就会留下「题库已经没了，错题列表还指着它」的悬空记录。
   * 内置题库直接返回：既不能删内容，也不能删记录——否则下次启动题库又回来了，记录却没了。
   */
  const deleteImportedBank = async (bankId: string): Promise<void> => {
    if (builtinBanks.some((bank) => bank.manifest.bankId === bankId)) return;

    await banks.removeImportedBank(bankId);
    await attempts.clearByBank(bankId);
    await progress.clearByBank(bankId);
    await sessions.clear(bankId);
    await sessionSnapshots.clear(bankId);
    await exams.clearRecords(bankId); // 成绩记录 + 模考会话快照
    for (const key of await kv.keys(K.favorites(bankId))) await kv.delete(key);
    await kv.delete(K.practiceSettings(bankId));

    // 当前库被删时自动切到剩余的第一个库；练习偏好里也不能留下该库的键
    const app = await settings.getApp();
    const practice = { ...app.practice };
    delete practice[bankId];
    if (app.activeBankId === bankId || app.practice[bankId] !== undefined) {
      const remaining = (await banks.listBankIds()).filter((id) => id !== bankId);
      await settings.saveApp({
        ...app,
        activeBankId: app.activeBankId === bankId ? (remaining[0] ?? null) : app.activeBankId,
        practice,
        updatedAt: clock.now().toISOString(),
      });
    }
  };

  return {
    clock,
    banks,
    attempts,
    progress,
    sessions,
    sessionSnapshots,
    exams,
    favorites,
    settings,
    auth: options.auth ?? createAnonymousAuth(),
    info,
    exportAll,
    clearLearningData,
    deleteImportedBank,
  };
}

export { K as STORAGE_KEYS };
