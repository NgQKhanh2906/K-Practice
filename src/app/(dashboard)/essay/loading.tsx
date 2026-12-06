import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function EssayRouteLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải tự luận RAG">
      <Skeleton className="h-24 w-full rounded-[24px]" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-4">
          {[1, 2, 3].map((idx) => (
            <Skeleton key={idx} className="h-28 w-full rounded-[20px]" />
          ))}
        </div>
        <Card className="lg:col-span-8">
          <CardHeader className="space-y-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-16 w-full rounded-[16px]" />
          </CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-40 w-full rounded-[18px]" />
            <Skeleton className="h-10 w-44 rounded-full" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
