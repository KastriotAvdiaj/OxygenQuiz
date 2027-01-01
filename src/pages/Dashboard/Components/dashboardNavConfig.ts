// Uniform outline icon set (lucide-react) — consistent stroke weight across
// the whole sidebar, matching the premium Cloudflare / GitHub look.
import {
  Activity,
  Folder,
  MessageSquareText,
  Users,
  Lock,
  Ticket,
  History,
  Tag,
  Signal,
  Languages,
  GraduationCap,
  Presentation,
  School,
  Flag,
} from "lucide-react";

export type DashboardNavItem = {
  id: string;
  label: string;
  icon: React.ElementType;
  roles?: string[];
  /**
   * Optional section this item belongs to. Items that share a `group` are
   * rendered together under a small section label (Cloudflare / GitHub style).
   * Items without a group fall into the leading, unlabelled section.
   */
  group?: string;
  /**
   * Show this item in the floating phone island (`DashboardIsland`), which is icon-only
   * and holds **at most three**. Everything else stays reachable through the island's
   * "More" button, which opens the full nav in a drawer.
   *
   * Keep it to three. A pill nav is sized by its content, and a fourth icon starts to
   * read as a toolbar bolted to the bottom of the screen rather than an island. The
   * island renders flagged items in the order they appear in this array, so reordering
   * the island means moving a block here — which also moves it in the sidebar. If the
   * two orders ever need to differ, that is the moment to add an explicit index, not
   * before.
   *
   * Role gating still applies: the island filters by `roles` exactly like the sidebar,
   * so an item the viewer can't reach never takes a slot.
   */
  island?: boolean;
  /**
   * Other first path segments that belong to this item, so a page *under* a section keeps that
   * section lit — `/dashboard/quiz/37` is the Quizzes section, though its URL says `quiz`.
   * The active item is the one whose `id` or `activeOn` matches the first segment after the
   * dashboard root (`activeNavId` in dashboard-layout.tsx).
   */
  activeOn?: string[];
};

// Admin / SuperAdmin dashboard (/dashboard)
export const adminDashboardNavButtons: DashboardNavItem[] = [
  {
    id: "application",
    // The landing page holds the system checks (email first); the id stays, it is the URL.
    label: "System checks",
    icon: Activity,
    roles: ["Admin", "SuperAdmin"],
    group: "Overview",
  },
  {
    id: "quizzes",
    label: "Quizzes",
    icon: Folder,
    group: "Overview",
    island: true,
    // The single-quiz page is `quiz/:quizId`, a sibling of `quizzes` rather than under it.
    activeOn: ["quiz"],
  },
  {
    id: "questions",
    label: "Questions",
    icon: MessageSquareText,
    group: "Overview",
    island: true,
  },
  {
    // Viewer reports of questions and quizzes — the moderation queue (docs/media/moderation.md).
    // The owner statistics this slot once held are parked as StatisticsExport.tsx
    // (docs/quiz/statistics-export.md).
    id: "reports",
    label: "Reports",
    icon: Flag,
    roles: ["Admin", "SuperAdmin"],
    group: "Overview",
  },
  {
    id: "users",
    label: "Users",
    icon: Users,
    roles: ["Admin", "SuperAdmin"],
    group: "Access",
    island: true,
  },
  {
    id: "permissions",
    label: "Permissions",
    icon: Lock,
    roles: ["SuperAdmin"],
    group: "Access",
  },
  {
    id: "invite-codes",
    label: "Invite Codes",
    icon: Ticket,
    roles: ["Admin", "SuperAdmin"],
    group: "Access",
  },
  {
    id: "teacher-requests",
    label: "Teacher Requests",
    icon: GraduationCap,
    roles: ["Admin", "SuperAdmin"],
    group: "Access",
  },
  {
    id: "audit-logs",
    label: "Audit Log",
    icon: History,
    roles: ["Admin", "SuperAdmin"],
    group: "System",
  },
  {
    id: "categories",
    label: "Categories",
    icon: Tag,
    roles: ["Admin", "SuperAdmin"],
    group: "System",
  },
  {
    id: "difficulties",
    label: "Difficulties",
    icon: Signal,
    roles: ["Admin", "SuperAdmin"],
    group: "System",
  },
  {
    id: "languages",
    label: "Languages",
    icon: Languages,
    roles: ["Admin", "SuperAdmin"],
    group: "System",
  },
];

// Regular-user dashboard (/my-dashboard). No `roles` -> always visible.
// Profile and Settings deliberately absent: they live in the account overlay now
// (docs/development/account-overlay.md), reachable from the header drawer on any page. The
// dashboard keeps only what is genuinely a workspace — your content, and your play history.
//
// "Reports" here is the author's inbox of wrong-answer reports (docs/media/moderation.md) —
// not the statistics screen that once sat in this slot (docs/quiz/statistics-export.md).
export const userDashboardNavButtons: DashboardNavItem[] = [
  {
    id: "quizzes",
    label: "My Quizzes",
    icon: Folder,
    group: "Overview",
    island: true,
    // The owner's quiz page, `quiz/:quizId` — same as the admin nav's Quizzes item.
    activeOn: ["quiz"],
  },
  {
    id: "questions",
    label: "My Questions",
    icon: MessageSquareText,
    group: "Overview",
    island: true,
  },
  {
    // The full list behind the Quiz Stats panel's "View quiz history" button.
    id: "history",
    label: "Quiz History",
    icon: History,
    group: "Overview",
    island: true,
  },
  {
    id: "friends",
    label: "Friends",
    icon: Users,
    group: "Overview",
  },
  {
    id: "reports",
    label: "Reports",
    icon: Flag,
    group: "Overview",
  },
  // Teachers and SuperAdmins — HOST_ROLES (docs/auth/teacher-role.md §1.1). Hosting starts here
  // or from a board's start dialog.
  {
    id: "host",
    label: "Host a board",
    icon: Presentation,
    roles: ["Teacher", "SuperAdmin"],
    group: "Classroom",
  },
  {
    id: "hosted-games",
    label: "Hosted games",
    icon: History,
    roles: ["Teacher", "SuperAdmin"],
    group: "Classroom",
  },
  {
    id: "classes",
    label: "Classes",
    icon: School,
    roles: ["Teacher", "SuperAdmin"],
    group: "Classroom",
  },
];
