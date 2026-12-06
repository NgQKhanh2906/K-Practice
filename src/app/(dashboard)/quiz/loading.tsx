import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function QuizRouteLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải bộ tạo đề">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-72 max-w-full rounded-full" />
          <Skeleton className="h-4 w-96 max-w-full rounded-full" />
        </div>
        <Skeleton className="h-10 w-52 rounded-full" />
      </div>

      <Skeleton className="h-11 w-64 rounded-full" />

      <Card>
        <CardHeader className="space-y-2">
          <Skeleton className="h-6 w-60" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((idx) => (
              <Skeleton key={idx} className="h-24 w-full rounded-[20px]" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
            <Skeleton className="h-11 w-full rounded-full xl:col-span-4" />
            <Skeleton className="h-11 w-full rounded-full xl:col-span-5" />
            <Skeleton className="h-11 w-full rounded-full xl:col-span-3" />
          </div>
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5].map((idx) => (
              <Skeleton key={idx} className="h-9 w-36 rounded-[16px]" />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
