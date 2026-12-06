import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardGroupLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải nội dung">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-64 rounded-full" />
          <Skeleton className="h-4 w-80 max-w-full rounded-full" />
        </div>
        <Skeleton className="h-10 w-44 rounded-full" />
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Skeleton className="h-12 w-full rounded-[18px]" />
            <Skeleton className="h-12 w-full rounded-[18px]" />
            <Skeleton className="h-12 w-full rounded-[18px]" />
          </div>
          <Skeleton className="h-32 w-full rounded-[20px]" />
        </CardContent>
      </Card>
    </div>
  );
}
