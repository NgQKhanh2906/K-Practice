import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function CbtSessionLoading() {
  return (
    <div
      className="min-h-screen bg-[var(--bg-canvas)]"
      aria-busy="true"
      aria-label="Đang tải phiên làm bài"
    >
      <div className="border-b border-[var(--border-default)] bg-[var(--bg-glass)] px-3 py-3 md:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-24 rounded-full" />
            <Skeleton className="h-6 w-52 rounded-full" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-full" />
            <Skeleton className="h-9 w-28 rounded-full" />
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 p-3 md:p-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="rounded-[22px]">
          <CardHeader className="space-y-2">
            <Skeleton className="h-6 w-44 rounded-full" />
          </CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-20 w-full rounded-[16px]" />
            {[1, 2, 3, 4].map((idx) => (
              <Skeleton key={idx} className="h-14 w-full rounded-[20px]" />
            ))}
          </CardContent>
        </Card>

        <Skeleton className="h-80 w-full rounded-[22px]" />
      </div>
    </div>
  );
}
