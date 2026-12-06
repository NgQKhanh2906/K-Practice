import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function CbtLauncherLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải phòng thi CBT">
      <div className="space-y-2">
        <Skeleton className="h-7 w-40 rounded-full" />
        <Skeleton className="h-8 w-72 max-w-full rounded-full" />
        <Skeleton className="h-4 w-96 max-w-full rounded-full" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[1, 2, 3].map((idx) => (
          <Skeleton key={idx} className="h-28 w-full rounded-[24px]" />
        ))}
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-12 w-full rounded-full" />
          <Skeleton className="h-28 w-full rounded-[20px]" />
        </CardContent>
      </Card>
    </div>
  );
}
