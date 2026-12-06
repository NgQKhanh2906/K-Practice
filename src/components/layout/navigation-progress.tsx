"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

interface NavigationContextValue {
  isNavigating: boolean;
  pendingHref: string | null;
  beginNavigation: (targetHref?: string) => void;
  navigate: (href: string) => void;
}

const NavigationContext = React.createContext<NavigationContextValue>({
  isNavigating: false,
  pendingHref: null,
  beginNavigation: () => {},
  navigate: () => {},
});

function NavigationLocationWatcher({
  onLocationChange,
}: {
  onLocationChange: (locationKey: string) => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchStr = searchParams?.toString() ?? "";
  const locationKey = searchStr ? `${pathname}?${searchStr}` : (pathname ?? "");

  React.useEffect(() => {
    onLocationChange(locationKey);
  }, [locationKey, onLocationChange]);

  return null;
}

export function NavigationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [isNavigating, setIsNavigating] = React.useState(false);
  const [pendingHref, setPendingHref] = React.useState<string | null>(null);
  const timeoutRef = React.useRef<number | null>(null);

  const clearPendingTimer = React.useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const completeNavigation = React.useCallback(() => {
    clearPendingTimer();
    setIsNavigating(false);
    setPendingHref(null);
  }, [clearPendingTimer]);

  const beginNavigation = React.useCallback(
    (targetHref?: string) => {
      clearPendingTimer();
      setIsNavigating(true);
      setPendingHref(targetHref ?? null);
      timeoutRef.current = window.setTimeout(() => {
        setIsNavigating(false);
        setPendingHref(null);
      }, 15000);
    },
    [clearPendingTimer]
  );

  const navigate = React.useCallback(
    (href: string) => {
      beginNavigation(href);
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const docWithVt = document as Document & {
        startViewTransition?: (cb: () => void) => void;
      };

      if (!prefersReducedMotion && typeof docWithVt.startViewTransition === "function") {
        docWithVt.startViewTransition(() => {
          router.push(href);
        });
      } else {
        router.push(href);
      }
    },
    [beginNavigation, router]
  );

  React.useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (
        anchor.target === "_blank" ||
        anchor.hasAttribute("download") ||
        anchor.dataset.noNavProgress === "true"
      ) {
        return;
      }

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:")) {
        return;
      }

      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        if (nextUrl.origin !== window.location.origin) return;

        const currentLoc = `${window.location.pathname}${window.location.search}`;
        const nextLoc = `${nextUrl.pathname}${nextUrl.search}`;
        if (nextLoc === currentLoc) return;

        beginNavigation(nextLoc);
      } catch {
        // Ignore invalid URLs
      }
    };

    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
      clearPendingTimer();
    };
  }, [beginNavigation, clearPendingTimer]);

  const value = React.useMemo<NavigationContextValue>(
    () => ({
      isNavigating,
      pendingHref,
      beginNavigation,
      navigate,
    }),
    [beginNavigation, isNavigating, navigate, pendingHref]
  );

  return (
    <NavigationContext.Provider value={value}>
      <React.Suspense fallback={null}>
        <NavigationLocationWatcher onLocationChange={completeNavigation} />
      </React.Suspense>
      {isNavigating && (
        <div
          role="progressbar"
          aria-label="Đang chuyển trang"
          aria-valuetext="Đang tải trang"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden bg-[var(--brand-primary)]/15"
        >
          <div className="animate-nav-bar h-full w-2/3 rounded-full bg-gradient-to-r from-[var(--brand-primary)] via-[var(--brand-sky)] to-[var(--brand-meadow)]" />
        </div>
      )}
      {children}
    </NavigationContext.Provider>
  );
}

export function useNavigationStatus(): NavigationContextValue {
  return React.useContext(NavigationContext);
}
