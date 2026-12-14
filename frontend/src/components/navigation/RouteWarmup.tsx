import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { prefetchLandingData } from "@/lib/landingQueries";
import {
  prefetchLandingRoute,
  prefetchCoursesRoute,
  prefetchPptLibraryRoute,
  prefetchStudentDashboardRoute,
  prefetchInstructorDashboardRoute,
  prefetchAdminDashboardRoute,
} from "@/lib/routePrefetch";
import { useUserStore, isAdminRole } from "@/store/userStore";

/** Idle-time warmup so navigation to core pages feels instant without preloading unused role bundles. */
export function RouteWarmup() {
  const queryClient = useQueryClient();
  const role = useUserStore((s) => s.user?.role);

  useEffect(() => {
    const warm = () => {
      prefetchLandingData(queryClient);
      prefetchLandingRoute();
      prefetchCoursesRoute();
      prefetchPptLibraryRoute();
      if (role === "student") {
        prefetchStudentDashboardRoute();
      } else if (role === "instructor") {
        prefetchInstructorDashboardRoute();
      } else if (isAdminRole(role)) {
        prefetchAdminDashboardRoute();
      }
    };

    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }

    const timer = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(timer);
  }, [queryClient, role]);

  return null;
}
