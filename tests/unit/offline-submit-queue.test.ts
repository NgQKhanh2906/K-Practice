import { describe, expect, it, vi } from "vitest";
import {
  enqueuePendingSubmission,
  flushPendingSubmissions,
  isRetryableSubmissionStatus,
  readPendingSubmissions,
  removePendingSubmission,
  type StorageLike,
} from "@/lib/quiz/offline-submit-queue";

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe("offline-submit-queue", () => {
  it("enqueues, deduplicates by attempt_id, and removes items cleanly", () => {
    const store = createMemoryStorage();
    enqueuePendingSubmission(
      {
        attempt_id: "att-1",
        subject_name: "Mạng máy tính",
        time_spent_sec: 120,
        answers: [
          {
            study_item_id: "item-1",
            selected_index: 2,
            flagged: false,
            duration_ms: 5000,
          },
        ],
      },
      store
    );
    enqueuePendingSubmission(
      {
        attempt_id: "att-1",
        subject_name: "Mạng máy tính",
        time_spent_sec: 150,
        answers: [
          {
            study_item_id: "item-1",
            selected_index: 1,
            flagged: true,
            duration_ms: 6000,
          },
        ],
      },
      store
    );

    const items = readPendingSubmissions(store);
    expect(items).toHaveLength(1);
    expect(items[0].time_spent_sec).toBe(150);

    removePendingSubmission("att-1", store);
    expect(readPendingSubmissions(store)).toHaveLength(0);
  });

  it("flushes successful submissions, retains retryable 503 errors, and discards permanent 400 errors", async () => {
    const store = createMemoryStorage();
    enqueuePendingSubmission(
      {
        attempt_id: "att-ok",
        subject_name: "CSDL",
        time_spent_sec: 60,
        answers: [],
      },
      store
    );
    enqueuePendingSubmission(
      {
        attempt_id: "att-503",
        subject_name: "HĐH",
        time_spent_sec: 80,
        answers: [],
      },
      store
    );
    enqueuePendingSubmission(
      {
        attempt_id: "att-400",
        subject_name: "LSĐ",
        time_spent_sec: 90,
        answers: [],
      },
      store
    );

    const mockFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        attempt_id?: string;
      };
      if (body.attempt_id === "att-ok") {
        return new Response(JSON.stringify({ data: { attempt_id: "att-ok" } }), {
          status: 200,
        });
      }
      if (body.attempt_id === "att-503") {
        return new Response(
          JSON.stringify({ error: { message: "Render cold start" } }),
          { status: 503 }
        );
      }
      return new Response(
        JSON.stringify({ error: { message: "Đã nộp bài trước đó" } }),
        { status: 400 }
      );
    }) as unknown as typeof fetch;

    const result = await flushPendingSubmissions({
      storage: store,
      fetchFn: mockFetch,
    });

    expect(result.submittedAttemptIds).toEqual(["att-ok"]);
    expect(result.discardedAttemptIds).toEqual(["att-400"]);
    expect(result.remaining).toHaveLength(1);
    expect(result.remaining[0].attempt_id).toBe("att-503");
    expect(result.remaining[0].retry_count).toBe(1);
    expect(isRetryableSubmissionStatus(503)).toBe(true);
    expect(isRetryableSubmissionStatus(400)).toBe(false);
  });
});
