import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardRouteLoading() {
  return (
    <div
      className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12"
      aria-busy="true"
      aria-label="Đang tải tổng quan lịch học"
    >
      <div className="flex flex-col gap-4 md:gap-5 xl:col-span-8">
        <Skeleton className="h-60 w-full rounded-[28px]" />
        <Skeleton className="h-80 w-full rounded-[24px]" />
        <Skeleton className="h-64 w-full rounded-[24px]" />
      </div>
      <div className="flex flex-col gap-4 md:gap-5 xl:col-span-4">
        <Skeleton className="h-72 w-full rounded-[24px]" />
        <Skeleton className="h-56 w-full rounded-[24px]" />
        <Skeleton className="h-64 w-full rounded-[24px]" />
      </div>
    </div>
  );
}
