export const OFFLINE_SUBMIT_QUEUE_STORAGE_KEY =
  "kpractice_pending_submissions_v1";

export interface OfflineSubmitAnswerPayload {
  study_item_id: string;
  selected_index: number | null;
  flagged: boolean;
  duration_ms: number;
}

export interface PendingQuizSubmission {
  attempt_id: string;
  subject_name: string;
  time_spent_sec: number;
  answers: OfflineSubmitAnswerPayload[];
  queued_at: number;
  retry_count: number;
  last_error?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readPendingSubmissions(
  storage?: StorageLike | null
): PendingQuizSubmission[] {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(OFFLINE_SUBMIT_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is PendingQuizSubmission =>
        Boolean(entry) &&
        typeof entry === "object" &&
        typeof (entry as PendingQuizSubmission).attempt_id === "string" &&
        Array.isArray((entry as PendingQuizSubmission).answers)
    );
  } catch {
    return [];
  }
}

function writePendingSubmissions(
  entries: PendingQuizSubmission[],
  storage?: StorageLike | null
): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    if (entries.length === 0) {
      store.removeItem(OFFLINE_SUBMIT_QUEUE_STORAGE_KEY);
    } else {
      store.setItem(OFFLINE_SUBMIT_QUEUE_STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {
    // Ignore quota/storage errors
  }
}

export function enqueuePendingSubmission(
  entry: Omit<PendingQuizSubmission, "queued_at" | "retry_count"> & {
    queued_at?: number;
    retry_count?: number;
  },
  storage?: StorageLike | null
): PendingQuizSubmission[] {
  const existing = readPendingSubmissions(storage);
  const existingItem = existing.find((e) => e.attempt_id === entry.attempt_id);
  const nextEntry: PendingQuizSubmission = {
    attempt_id: entry.attempt_id,
    subject_name: entry.subject_name,
    time_spent_sec: entry.time_spent_sec,
    answers: entry.answers,
    queued_at: entry.queued_at ?? existingItem?.queued_at ?? Date.now(),
    retry_count: entry.retry_count ?? (existingItem?.retry_count ?? 0),
    last_error: entry.last_error,
  };
  const filtered = existing.filter((e) => e.attempt_id !== entry.attempt_id);
  const nextList = [nextEntry, ...filtered].slice(0, 20);
  writePendingSubmissions(nextList, storage);
  return nextList;
}

export function removePendingSubmission(
  attemptId: string,
  storage?: StorageLike | null
): PendingQuizSubmission[] {
  const existing = readPendingSubmissions(storage);
  const nextList = existing.filter((e) => e.attempt_id !== attemptId);
  writePendingSubmissions(nextList, storage);
  return nextList;
}

export function isRetryableSubmissionStatus(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

export interface FlushQueueResult {
  submittedAttemptIds: string[];
  discardedAttemptIds: string[];
  remaining: PendingQuizSubmission[];
}

export async function flushPendingSubmissions(options: {
  storage?: StorageLike | null;
  fetchFn?: typeof fetch;
  onlyAttemptId?: string;
} = {}): Promise<FlushQueueResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const current = readPendingSubmissions(options.storage);
  if (current.length === 0) {
    return { submittedAttemptIds: [], discardedAttemptIds: [], remaining: [] };
  }

  const submittedAttemptIds: string[] = [];
  const discardedAttemptIds: string[] = [];
  const remaining: PendingQuizSubmission[] = [];

  for (const item of current) {
    if (options.onlyAttemptId && item.attempt_id !== options.onlyAttemptId) {
      remaining.push(item);
      continue;
    }

    try {
      const res = await fetchFn("/api/quiz/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attempt_id: item.attempt_id,
          time_spent_sec: item.time_spent_sec,
          answers: item.answers,
        }),
      });

      if (res.ok) {
        submittedAttemptIds.push(item.attempt_id);
        continue;
      }

      let errMsg = `HTTP ${res.status}`;
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        if (body.error?.message) errMsg = body.error.message;
      } catch {
        // Ignore parse error
      }

      if (isRetryableSubmissionStatus(res.status)) {
        remaining.push({
          ...item,
          retry_count: item.retry_count + 1,
          last_error: errMsg,
        });
      } else {
        // Permanent 4xx (e.g. attempt already submitted or not found): discard cleanly
        discardedAttemptIds.push(item.attempt_id);
      }
    } catch (error) {
      remaining.push({
        ...item,
        retry_count: item.retry_count + 1,
        last_error:
          error instanceof Error ? error.message : "Mất kết nối máy chủ.",
      });
    }
  }

  writePendingSubmissions(remaining, options.storage);
  return { submittedAttemptIds, discardedAttemptIds, remaining };
}
