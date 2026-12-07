"use client";

import * as React from "react";
import {
  Bot,
  Calculator,
  ChevronDown,
  ChevronUp,
  Code2,
  HelpCircle,
  Lightbulb,
  RotateCcw,
  Send,
  User,
} from "lucide-react";
import { KatexRenderer } from "@/components/shared/katex-renderer";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface TutorMessage {
  id: string;
  role: "user" | "model";
  text: string;
}

interface TutorSessionState {
  interactionId: string | null;
  messages: TutorMessage[];
}

const QUICK_PROMPTS: Array<{
  label: string;
  prompt: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    label: "Ví dụ số từng bước",
    icon: Calculator,
    prompt:
      "Hãy cho một ví dụ bài tập bằng số cụ thể cho câu hỏi này và giải từng bước rõ ràng kèm bảng kết quả để tôi dễ hiểu bản chất.",
  },
  {
    label: "Giải thích sơ đồ / code",
    icon: Code2,
    prompt:
      "Hãy giải thích trực quan từng bước hoạt động của sơ đồ, công thức hoặc đoạn mã trong đáp án này, chỉ rõ các chỗ dễ nhầm khi đi thi.",
  },
  {
    label: "Mẹo nhớ 30 giây",
    icon: Lightbulb,
    prompt:
      "Tóm tắt câu trả lời này thành 3-5 từ khóa xương sống và mẹo nhớ nhanh trong 30 giây để không mất ý khi viết tự luận.",
  },
  {
    label: "Hỏi xoáy kiểm tra",
    icon: HelpCircle,
    prompt:
      "Hãy đặt 2 câu hỏi vấn đáp ngắn (kèm đáp án ẩn hoặc gợi ý trả lời bên dưới) để kiểm tra xem tôi có thực sự hiểu câu này chưa.",
  },
];

export interface EssayTutorPanelProps {
  studyItemId: string;
  questionLabel: string;
}

export function EssayTutorPanel({
  studyItemId,
  questionLabel,
}: EssayTutorPanelProps) {
  const { toast } = useToast();
  const [expanded, setExpanded] = React.useState(false);
  const [inputText, setInputText] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [errorById, setErrorById] = React.useState<Record<string, string | null>>({});
  const [sessionsById, setSessionsById] = React.useState<
    Record<string, TutorSessionState>
  >({});
  const msgSeqRef = React.useRef(0);

  const currentSession = sessionsById[studyItemId] ?? {
    interactionId: null,
    messages: [],
  };
  const errorMsg = errorById[studyItemId] ?? null;

  const sendMessage = React.useCallback(
    async (rawMessage: string) => {
      const trimmed = rawMessage.trim();
      if (!trimmed || loading) return;

      setExpanded(true);
      setLoading(true);
      setErrorById((prev) => ({ ...prev, [studyItemId]: null }));
      setInputText("");

      msgSeqRef.current += 1;
      const userMsg: TutorMessage = {
        id: `u-${msgSeqRef.current}`,
        role: "user",
        text: trimmed,
      };

      const prevSession = sessionsById[studyItemId] ?? {
        interactionId: null,
        messages: [],
      };
      const prevMessages = prevSession.messages;

      setSessionsById((prev) => ({
        ...prev,
        [studyItemId]: {
          interactionId: prev[studyItemId]?.interactionId ?? null,
          messages: [...prevMessages, userMsg],
        },
      }));

      try {
        const res = await fetch("/api/essay/tutor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            study_item_id: studyItemId,
            user_message: trimmed,
            previous_interaction_id: prevSession.interactionId,
            history: prevMessages.slice(-8).map((m) => ({
              role: m.role,
              text: m.text,
            })),
          }),
        });

        const payload = (await res.json()) as {
          data?: {
            answer_markdown: string;
            interaction_id: string | null;
            model: string;
          };
          error?: { message?: string };
        };

        if (!res.ok || !payload.data) {
          const msg =
            payload.error?.message ??
            "Không thể kết nối Gia sư AI lúc này. Vui lòng thử lại.";
          setErrorById((prev) => ({ ...prev, [studyItemId]: msg }));
          toast.error("Gia sư AI tạm gián đoạn", msg);
          return;
        }

        msgSeqRef.current += 1;
        const modelMsg: TutorMessage = {
          id: `m-${msgSeqRef.current}`,
          role: "model",
          text: payload.data.answer_markdown,
        };

        setSessionsById((prev) => {
          const existing = prev[studyItemId] ?? {
            interactionId: null,
            messages: [],
          };
          return {
            ...prev,
            [studyItemId]: {
              interactionId:
                payload.data?.interaction_id ?? existing.interactionId,
              messages: [...existing.messages, modelMsg],
            },
          };
        });
      } catch {
        const msg = "Mất kết nối máy chủ khi hỏi Gia sư AI.";
        setErrorById((prev) => ({ ...prev, [studyItemId]: msg }));
        toast.error("Lỗi kết nối", msg);
      } finally {
        setLoading(false);
      }
    },
    [loading, sessionsById, studyItemId, toast]
  );

  const handleResetConversation = () => {
    setSessionsById((prev) => ({
      ...prev,
      [studyItemId]: { interactionId: null, messages: [] },
    }));
    setErrorById((prev) => ({ ...prev, [studyItemId]: null }));
  };

  return (
    <Card className="border-[var(--brand-primary)]/25 bg-[var(--bg-surface)]">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex min-w-0 items-center gap-2 text-left"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
              <Bot className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <CardTitle className="flex flex-wrap items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <span>Gia sư AI theo câu hỏi</span>
                <Badge variant="info" className="font-mono text-[10px]">
                  Gemini 3.8 Flash
                </Badge>
              </CardTitle>
              <p className="truncate text-xs text-[var(--text-secondary)]">
                Hỏi thêm ví dụ số, phân tích sơ đồ/code hoặc kiểm tra hiểu bài cho{" "}
                {questionLabel}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5">
            {currentSession.messages.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleResetConversation}
                className="h-8 px-2.5 text-xs text-[var(--text-secondary)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Làm mới
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setExpanded((prev) => !prev)}
              className="h-8 px-2.5 text-xs"
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  Thu gọn
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  Mở Gia sư
                </>
              )}
            </Button>
          </div>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="space-y-3 pt-0">
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  disabled={loading}
                  onClick={() => void sendMessage(item.prompt)}
                  className="inline-flex items-center gap-1.5 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] transition-[background-color,border-color] hover:border-[var(--brand-primary)]/50 hover:bg-[var(--bg-surface-muted)] disabled:opacity-50"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--brand-primary)]" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {currentSession.messages.length > 0 && (
            <div className="max-h-[460px] space-y-3 overflow-y-auto rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/25 p-3">
              {currentSession.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.role === "user"
                      ? "ml-auto max-w-[92%] rounded-[16px] border border-[var(--brand-primary)]/25 bg-[var(--brand-primary)]/10 px-3.5 py-2.5"
                      : "mr-auto max-w-full rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-3 shadow-2xs"
                  }
                >
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                    {msg.role === "user" ? (
                      <>
                        <User className="h-3 w-3 text-[var(--brand-primary)]" />
                        <span>Bạn</span>
                      </>
                    ) : (
                      <>
                        <Bot className="h-3 w-3 text-[var(--brand-primary)]" />
                        <span>Gia sư AI</span>
                      </>
                    )}
                  </div>
                  {msg.role === "user" ? (
                    <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                      {msg.text}
                    </p>
                  ) : (
                    <KatexRenderer content={msg.text} />
                  )}
                </div>
              ))}
            </div>
          )}

          {errorMsg && (
            <Alert variant="danger">
              <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
            </Alert>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(inputText);
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <Input
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Đặt câu hỏi riêng cho Gia sư AI về bài này..."
              disabled={loading}
              className="min-w-0 flex-1"
            />
            <Button
              type="submit"
              loading={loading}
              loadingText="Đang trả lời..."
              disabled={!inputText.trim()}
              className="shrink-0"
            >
              <Send className="h-4 w-4" />
              <span>Hỏi Gia sư</span>
            </Button>
          </form>
        </CardContent>
      )}
    </Card>
  );
}
