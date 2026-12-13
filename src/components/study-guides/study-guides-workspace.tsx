"use client";

import * as React from "react";
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  StudyGuideOrchestratorWizard,
  type AvailableSubjectDocs,
  type StudyGuideRecordDTO,
} from "./study-guide-orchestrator-wizard";
import { StudyGuideReader } from "./study-guide-reader";

export function StudyGuidesWorkspace({
  availableSubjects,
}: {
  availableSubjects: AvailableSubjectDocs[];
}) {
  const [guides, setGuides] = React.useState<StudyGuideRecordDTO[]>([]);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [showWizard, setShowWizard] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    fetch("/api/study-guides", { cache: "no-store" })
      .then(async (res) => {
        const payload = (await res.json()) as {
          data?: { guides?: StudyGuideRecordDTO[] };
          error?: { message?: string };
        };
        if (!res.ok || !Array.isArray(payload.data?.guides)) {
          throw new Error(
            payload.error?.message || "Không tải được danh sách đề cương."
          );
        }
        return payload.data.guides;
      })
      .then((list) => {
        if (!active) return;
        setGuides(list);
        if (list.length > 0) {
          setSelectedId((prev) =>
            prev && list.some((g) => g.id === prev) ? prev : list[0].id
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Lỗi kết nối API đề cương."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const activeGuide = React.useMemo(
    () => guides.find((g) => g.id === selectedId) ?? null,
    [guides, selectedId]
  );

  const handleCreated = (created: StudyGuideRecordDTO) => {
    setGuides((prev) => [created, ...prev]);
    setSelectedId(created.id);
    setShowWizard(false);
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/study-guides/${id}`, { method: "DELETE" });
      if (res.ok) {
        setGuides((prev) => {
          const next = prev.filter((g) => g.id !== id);
          if (selectedId === id) {
            setSelectedId(next[0]?.id ?? null);
          }
          return next;
        });
      }
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <Card className="border-slate-200 bg-white p-8">
        <div className="flex items-center justify-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
          <span>Đang tải danh sách Đề cương Chuẩn hóa...</span>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {errorMsg && (
        <Alert variant="danger">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Lỗi tải Đề cương</AlertTitle>
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      {/* Selector Bar */}
      <Card className="border-slate-200 bg-white print:hidden">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <BookMarked className="h-4 w-4 text-emerald-700" />
            <span className="text-sm font-semibold text-slate-900">
              Bộ Đề cương ({guides.length}):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {guides.map((g) => (
                <div key={g.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(g.id);
                      setShowWizard(false);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition",
                      selectedId === g.id && !showWizard
                        ? "border-emerald-700 bg-emerald-50 text-emerald-950"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    )}
                  >
                    {g.audit_status === "PASS" ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-600" />
                    )}
                    <span>{g.subject_name}</span>
                    {g.is_system && (
                      <Badge variant="secondary" className="text-[10px]">
                        Mẫu chuẩn
                      </Badge>
                    )}
                  </button>
                  {!g.is_system && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={deletingId === g.id}
                      onClick={() => handleDelete(g.id)}
                      className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                      aria-label={`Xóa ${g.subject_name}`}
                    >
                      {deletingId === g.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={() => setShowWizard((v) => !v)}
            className="gap-1.5 bg-emerald-700 text-white hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4" />
            {showWizard ? "Xem đề cương" : "Biên soạn / Nạp .v1.json"}
          </Button>
        </CardContent>
      </Card>

      {showWizard ? (
        <StudyGuideOrchestratorWizard
          availableSubjects={availableSubjects}
          onCreated={handleCreated}
          onCancel={() => setShowWizard(false)}
        />
      ) : activeGuide ? (
        <StudyGuideReader
          guide={activeGuide.guide}
          auditReport={activeGuide.audit_report}
        />
      ) : (
        <Card className="border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Chưa có đề cương nào. Nhấn &ldquo;Biên soạn / Nạp .v1.json&rdquo; để bắt
          đầu.
        </Card>
      )}
    </div>
  );
}
