import * as React from "react";
import { cn } from "@/lib/utils";

export function DriftingClouds({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-x-0 top-0 overflow-hidden",
        className
      )}
    >
      <svg
        viewBox="0 0 1200 220"
        fill="none"
        className="h-auto w-full opacity-90"
        preserveAspectRatio="xMidYMin slice"
      >
        <g className="animate-nature-cloud">
          <path
            d="M72 98c0-17.7 14.3-32 32-32 4.3 0 8.4.8 12.1 2.4C123.5 52.8 139.4 42 158 42c24.9 0 45 20.1 45 45 0 1.4-.1 2.8-.2 4.1 13.7 2.9 24.2 15.1 24.2 29.9 0 16.6-13.4 30-30 30H98c-14.4 0-26-11.6-26-26 0-10.2 5.9-19 14.4-23.3C77.5 100.5 72 99.3 72 98Z"
            fill="#FFFFFF"
            fillOpacity="0.82"
          />
        </g>
        <g className="animate-nature-cloud-slow">
          <path
            d="M936 86c0-15.5 12.5-28 28-28 3.6 0 7.1.7 10.3 2C981.1 45.6 995.7 36 1012.5 36c22.6 0 41 18.4 41 41 0 1-.1 2-.2 3 12.6 2.3 22.2 13.3 22.2 26.5 0 14.9-12.1 27-27 27h-88c-13.5 0-24.5-11-24.5-24.5 0-9.7 5.7-18.1 13.9-22-8.1-.4-13.9-.8-13.9-1Z"
            fill="#FFFFFF"
            fillOpacity="0.78"
          />
        </g>
        <g className="animate-nature-cloud">
          <path
            d="M490 54c0-11 8.9-20 20-20 2.5 0 4.9.5 7.1 1.3C522 25.4 532.3 18.5 544.5 18.5c16.8 0 30.5 13.7 30.5 30.5 0 .7 0 1.5-.1 2.2 9.4 1.6 16.6 9.8 16.6 19.8 0 11-9 20-20 20h-62c-10.8 0-19.5-8.7-19.5-19.5 0-7.7 4.4-14.3 10.9-17.5Z"
            fill="#FFFFFF"
            fillOpacity="0.58"
          />
        </g>
      </svg>
    </div>
  );
}

export function FoliageCornerOverlay({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
    >
      <svg
        viewBox="0 0 220 180"
        fill="none"
        className="animate-nature-leaf absolute -left-4 -top-4 h-36 w-44 opacity-30 sm:h-44 sm:w-52"
      >
        <path
          d="M-6 12C34 26 78 58 118 112"
          stroke="#9EE6B8"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M28 30C40 8 70 4 84 22C66 36 44 38 28 30Z"
          fill="#88D46B"
        />
        <path
          d="M66 58C88 42 114 48 122 68C100 76 78 72 66 58Z"
          fill="#63D2C6"
        />
        <path
          d="M52 62C28 72 18 96 30 112C50 102 58 82 52 62Z"
          fill="#88D46B"
        />
        <path
          d="M96 92C116 84 138 94 142 114C122 118 104 110 96 92Z"
          fill="#A8DF76"
        />
      </svg>

      <svg
        viewBox="0 0 220 180"
        fill="none"
        className="animate-nature-leaf absolute -bottom-4 -right-4 h-36 w-44 rotate-180 opacity-25 sm:h-44 sm:w-52"
      >
        <path
          d="M-6 12C34 26 78 58 118 112"
          stroke="#9EE6B8"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M28 30C40 8 70 4 84 22C66 36 44 38 28 30Z"
          fill="#88D46B"
        />
        <path
          d="M66 58C88 42 114 48 122 68C100 76 78 72 66 58Z"
          fill="#63D2C6"
        />
      </svg>
    </div>
  );
}

export function RollingHillsDivider({
  className,
  fillTop = "#3E8B98",
  fillBottom = "#1D5F6E",
}: {
  className?: string;
  fillTop?: string;
  fillBottom?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none w-full overflow-hidden leading-none", className)}
    >
      <svg
        viewBox="0 0 1200 72"
        preserveAspectRatio="none"
        className="block h-10 w-full sm:h-14"
      >
        <path
          d="M0 44C180 12 340 6 540 34C740 62 930 10 1200 28V72H0V44Z"
          fill={fillTop}
          fillOpacity="0.45"
        />
        <path
          d="M0 54C210 24 410 56 640 38C860 20 1030 44 1200 34V72H0V54Z"
          fill={fillBottom}
        />
      </svg>
    </div>
  );
}
