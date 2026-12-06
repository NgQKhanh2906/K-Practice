import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function SqlLabDetailLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Đang tải bài SQL Lab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-9 w-48 rounded-full" />
        <Skeleton className="h-8 w-36 rounded-full" />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="space-y-2">
            <Skeleton className="h-6 w-56" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-32 w-full rounded-[16px]" />
            <Skeleton className="h-44 w-full rounded-[16px]" />
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <Skeleton className="h-10 w-64 rounded-full" />
          </CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-64 w-full rounded-[18px]" />
            <Skeleton className="h-28 w-full rounded-[18px]" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
