import type { QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { fetchLibraryTopics, fetchLibraryResources } from "@/lib/pptLibrary/api";

/** One-shot JS chunk prefetch — safe to call repeatedly; each id runs once. */
const prefetchedChunks = new Set<string>();

export function prefetchRouteChunk(loader: () => Promise<unknown>, id: string): void {
  if (prefetchedChunks.has(id)) return;
  prefetchedChunks.add(id);
  void loader();
}

export function prefetchLandingRoute(): void {
  prefetchRouteChunk(() => import("@/pages/public/LandingPage"), "landing");
}

export function prefetchCoursesRoute(): void {
  prefetchRouteChunk(
    () => import("@/pages/student/BrowseCourses").then((m) => m.BrowseCourses),
    "browse-courses"
  );
}

export function prefetchHelpRoute(): void {
  prefetchRouteChunk(
    () => import("@/pages/help/HelpHomePage").then((m) => m.HelpHomePage),
    "help-home"
  );
}

export function prefetchResourcesRoute(): void {
  prefetchRouteChunk(() => import("@/pages/ResourcesPage"), "resources");
}

export function prefetchPptLibraryRoute(): void {
  prefetchRouteChunk(
    () => import("@/pages/public/ppt-library/PptLibraryPage").then((m) => m.PptLibraryPage),
    "ppt-library"
  );
}

export function prefetchStudentDashboardRoute(): void {
  prefetchRouteChunk(
    () => import("@/pages/student/StudentDashboard").then((m) => m.StudentDashboard),
    "student-dashboard"
  );
}

export function prefetchStudentMyCoursesRoute(): void {
  prefetchRouteChunk(
    () => import("@/pages/student/MyCourses").then((m) => m.MyCourses),
    "student-my-courses"
  );
}

export function prefetchInstructorDashboardRoute(): void {
  prefetchRouteChunk(
    () => import("@/pages/instructor/InstructorDashboard").then((m) => m.InstructorDashboard),
    "instructor-dashboard"
  );
}

export function prefetchInstructorCoursesRoute(): void {
  prefetchRouteChunk(
    () => import("@/pages/instructor/MyCoursesInstructor").then((m) => m.MyCoursesInstructor),
    "instructor-courses"
  );
}

export function prefetchAdminDashboardRoute(): void {
  prefetchRouteChunk(
    () => import("@/pages/admin/AdminDashboard").then((m) => m.AdminDashboard),
    "admin-dashboard"
  );
}

export function prefetchAdminApprovalsRoute(): void {
  prefetchRouteChunk(
    () => import("@/pages/admin/AdminInstructorApprovals").then((m) => m.AdminInstructorApprovals),
    "admin-instructor-approvals"
  );
}

/** Preload PPT query data so clicking PPT Library opens instantaneously with zero loading delay */
export function prefetchPptLibraryData(queryClient: QueryClient): void {
  void queryClient.prefetchQuery({
    queryKey: ["ppt-library", "topics"],
    queryFn: () => fetchLibraryTopics(),
    staleTime: 5 * 60 * 1000,
  });
  void queryClient.prefetchQuery({
    queryKey: ["ppt-library", "resources", 1, "", "", "", "newest", "all"],
    queryFn: () => fetchLibraryResources({ page: 1, limit: 12, sort: "newest" }),
    staleTime: 5 * 60 * 1000,
  });
}

/** Warm common routes during idle time */
export function prefetchCoreRoutes(): void {
  prefetchLandingRoute();
  prefetchCoursesRoute();
  prefetchPptLibraryRoute();
  prefetchHelpRoute();
  prefetchResourcesRoute();
  prefetchStudentDashboardRoute();
  prefetchInstructorDashboardRoute();
  prefetchAdminDashboardRoute();
}

const DASHBOARD_CHUNK_PREFETCHERS: Record<string, () => Promise<unknown>> = {
  "/instructor": () => import("@/pages/instructor/InstructorDashboard").then((m) => m.InstructorDashboard),
  "/instructor/courses": () => import("@/pages/instructor/MyCoursesInstructor").then((m) => m.MyCoursesInstructor),
  "/instructor/courses/new": () => import("@/pages/instructor/CreateCoursePage").then((m) => m.CreateCoursePage),
  "/instructor/students": () => import("@/pages/instructor/InstructorStudents").then((m) => m.InstructorStudents),
  "/instructor/quiz-room": () => import("@/pages/instructor/quiz-room/QuizRoomDashboardPage").then((m) => m.QuizRoomDashboardPage),
  "/instructor/interactive-classroom": () => import("@/pages/instructor/interactive-classroom/InteractiveClassroomDashboard").then((m) => m.InteractiveClassroomDashboard),
  "/instructor/ppt-library": () => import("@/pages/instructor/ppt-library/InstructorPptManagementPage").then((m) => m.InstructorPptManagementPage),
  "/instructor/project-reviews": () => import("@/pages/instructor/InstructorProjectReviewPage").then((m) => m.InstructorProjectReviewPage),
  "/instructor/certificates": () => import("@/pages/instructor/InstructorCertificatesPage").then((m) => m.InstructorCertificatesPage),
  "/instructor/reviews": () => import("@/pages/instructor/InstructorReviews").then((m) => m.InstructorReviews),
  "/instructor/reports": () => import("@/pages/instructor/InstructorReportsHub").then((m) => m.InstructorReportsHub),
  "/instructor/analytics": () => import("@/pages/instructor/InstructorAnalytics").then((m) => m.InstructorAnalytics),
  "/instructor/earnings": () => import("@/pages/instructor/InstructorEarnings").then((m) => m.InstructorEarnings),
  "/student": () => import("@/pages/student/StudentDashboard").then((m) => m.StudentDashboard),
  "/student/my-courses": () => import("@/pages/student/MyCourses").then((m) => m.MyCourses),
  "/student/browse": () => import("@/pages/student/BrowseCourses").then((m) => m.BrowseCourses),
  "/student/certificates": () => import("@/pages/student/CertificatesPage").then((m) => m.CertificatesPage),
  "/ppt-library": () => import("@/pages/public/ppt-library/PptLibraryPage").then((m) => m.PptLibraryPage),
  "/admin": () => import("@/pages/admin/AdminDashboard").then((m) => m.AdminDashboard),
  "/admin/instructor-approvals": () => import("@/pages/admin/AdminInstructorApprovals").then((m) => m.AdminInstructorApprovals),
  "/admin/users": () => import("@/pages/admin/AdminUsers").then((m) => m.AdminUsers),
  "/admin/courses": () => import("@/pages/admin/AdminCourses").then((m) => m.AdminCourses),
  "/admin/learning-universes": () => import("@/pages/admin/AdminLearningUniverses").then((m) => m.AdminLearningUniverses),
};

/**
 * Prefetch both the lazy JS chunk and the primary API query when hovering/focusing a sidebar link
 * so navigating between pages feels instantaneous.
 */
export function prefetchDashboardRoute(path: string, queryClient: QueryClient): void {
  const chunkLoader = DASHBOARD_CHUNK_PREFETCHERS[path];
  if (chunkLoader) {
    prefetchRouteChunk(chunkLoader, `dash:${path}`);
  }

  const staleTime = 60 * 1000;
  switch (path) {
    case "/instructor":
    case "/instructor/courses":
      void queryClient.prefetchQuery({
        queryKey: ["courses", "my-instructor"],
        queryFn: async () => {
          const res = await api("/courses/my-instructor");
          if (res.error) throw new Error(res.error);
          return res.data;
        },
        staleTime,
      });
      if (path === "/instructor") {
        void queryClient.prefetchQuery({
          queryKey: ["learning-universes", "mine"],
          queryFn: async () => {
            const res = await api<{ data: unknown[] }>("/learning-universes/mine");
            if (res.error) throw new Error(res.error);
            return res.data?.data ?? [];
          },
          staleTime,
        });
      }
      break;
    case "/instructor/students":
      void queryClient.prefetchQuery({
        queryKey: ["instructor", "students"],
        queryFn: async () => {
          const res = await api("/enrollments/instructor/students");
          if (res.error) throw new Error(res.error);
          return res.data;
        },
        staleTime,
      });
      break;
    case "/ppt-library":
      prefetchPptLibraryData(queryClient);
      break;
    case "/admin/instructor-approvals":
      void queryClient.prefetchQuery({
        queryKey: ["admin", "instructor-approvals", "counts"],
        queryFn: async () => {
          const res = await api<{ counts: unknown }>("/admin/instructor-approvals/counts");
          if (res.error) throw new Error(res.error);
          return res.data!.counts;
        },
        staleTime: 30_000,
      });
      break;
    default:
      break;
  }
}
