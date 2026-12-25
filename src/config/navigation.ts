import type { Role } from "@/types";

export type NavIcon =
  | "overview"
  | "courses"
  | "calendar"
  | "saved"
  | "certificates"
  | "messages"
  | "settings"
  | "schedule"
  | "assignments"
  | "students"
  | "analytics"
  | "reviews"
  | "users"
  | "approvals"
  | "finance"
  | "tests"
  | "broadcast"
  | "team"
  | "hubs"
  | "resale"
  | "library"
  | "cards";

export interface NavItem {
  id: string;
  /** Key inside dictionary.nav.items */
  label: string;
  /** Path without locale prefix */
  href: string;
  icon: NavIcon;
  /** Path prefixes that should also mark this item active */
  match?: string[];
  /** Match only the exact href (used for overview links) */
  exact?: boolean;
}

export interface NavGroup {
  id: string;
  /** Key inside dictionary.nav.groups */
  label: string;
  items: NavItem[];
}

export const NAV_BY_ROLE: Record<Role, NavGroup[]> = {
  student: [
    {
      id: "main",
      label: "main",
      items: [{ id: "overview", label: "overview", href: "/dashboard", icon: "overview", exact: true }],
    },
    {
      id: "learning",
      label: "learning",
      items: [
        {
          id: "courses",
          label: "myCourses",
          href: "/dashboard/courses/live",
          icon: "courses",
          match: ["/dashboard/courses"],
        },
        { id: "library", label: "library", href: "/dashboard/library", icon: "library" },
        { id: "cards", label: "cards", href: "/dashboard/cards", icon: "cards" },
        { id: "tests", label: "tests", href: "/dashboard/tests", icon: "tests" },
        { id: "assignments", label: "assignments", href: "/dashboard/assignments", icon: "assignments" },
        { id: "calendar", label: "calendar", href: "/dashboard/calendar", icon: "calendar" },
        { id: "saved", label: "saved", href: "/dashboard/saved", icon: "saved" },
        { id: "certificates", label: "certificates", href: "/dashboard/certificates", icon: "certificates" },
        { id: "messages", label: "messages", href: "/dashboard/messages", icon: "messages" },
      ],
    },
    {
      id: "account",
      label: "account",
      items: [
        { id: "teach", label: "teach", href: "/dashboard/teach", icon: "approvals" },
        { id: "settings", label: "settings", href: "/dashboard/settings", icon: "settings" },
      ],
    },
  ],
  teacher: [
    {
      id: "main",
      label: "main",
      items: [{ id: "overview", label: "overview", href: "/teacher", icon: "overview", exact: true }],
    },
    {
      id: "teaching",
      label: "teaching",
      items: [
        { id: "courses", label: "courses", href: "/teacher/courses", icon: "courses" },
        { id: "library", label: "library", href: "/teacher/library", icon: "library" },
        { id: "schedule", label: "schedule", href: "/teacher/schedule", icon: "schedule" },
        { id: "cards", label: "cards", href: "/teacher/cards", icon: "cards" },
        { id: "tests", label: "tests", href: "/teacher/tests", icon: "tests" },
        { id: "assignments", label: "assignments", href: "/teacher/assignments", icon: "assignments" },
        { id: "messages", label: "messages", href: "/teacher/messages", icon: "messages" },
      ],
    },
    {
      id: "people",
      label: "people",
      items: [{ id: "students", label: "students", href: "/teacher/students", icon: "students" }],
    },
    {
      id: "insights",
      label: "insights",
      items: [
        { id: "analytics", label: "analytics", href: "/teacher/analytics", icon: "analytics" },
        { id: "reviews", label: "reviews", href: "/teacher/reviews", icon: "reviews" },
      ],
    },
    {
      id: "account",
      label: "account",
      items: [{ id: "settings", label: "settings", href: "/teacher/settings", icon: "settings" }],
    },
  ],
  senior: [
    {
      id: "main",
      label: "main",
      items: [{ id: "overview", label: "overview", href: "/senior", icon: "overview", exact: true }],
    },
    {
      id: "team",
      label: "team",
      items: [
        { id: "team", label: "team", href: "/senior/team", icon: "team" },
        { id: "resale", label: "resale", href: "/senior/resale", icon: "resale" },
      ],
    },
    {
      id: "teaching",
      label: "teaching",
      items: [
        { id: "courses", label: "courses", href: "/teacher/courses", icon: "courses" },
        { id: "library", label: "library", href: "/teacher/library", icon: "library" },
        { id: "schedule", label: "schedule", href: "/teacher/schedule", icon: "schedule" },
        { id: "cards", label: "cards", href: "/teacher/cards", icon: "cards" },
        { id: "tests", label: "tests", href: "/teacher/tests", icon: "tests" },
        { id: "assignments", label: "assignments", href: "/teacher/assignments", icon: "assignments" },
        { id: "messages", label: "messages", href: "/teacher/messages", icon: "messages" },
      ],
    },
    {
      id: "people",
      label: "people",
      items: [{ id: "students", label: "students", href: "/teacher/students", icon: "students" }],
    },
    {
      id: "insights",
      label: "insights",
      items: [
        { id: "analytics", label: "analytics", href: "/teacher/analytics", icon: "analytics" },
        { id: "reviews", label: "reviews", href: "/teacher/reviews", icon: "reviews" },
      ],
    },
    {
      id: "account",
      label: "account",
      items: [{ id: "settings", label: "settings", href: "/senior/settings", icon: "settings" }],
    },
  ],
  mentor: [
    {
      id: "main",
      label: "main",
      items: [
        { id: "broadcasts", label: "broadcasts", href: "/mentor", icon: "broadcast", exact: true },
        { id: "class", label: "class", href: "/mentor/class", icon: "students" },
        { id: "mastery", label: "mastery", href: "/mentor/mastery", icon: "tests" },
        { id: "library", label: "library", href: "/mentor/library", icon: "library" },
        { id: "cards", label: "cards", href: "/mentor/cards", icon: "cards" },
      ],
    },
    {
      id: "account",
      label: "account",
      items: [{ id: "settings", label: "settings", href: "/mentor/settings", icon: "settings" }],
    },
  ],
  admin: [
    {
      id: "main",
      label: "main",
      items: [
        { id: "overview", label: "overview", href: "/admin", icon: "overview", exact: true },
        { id: "analytics", label: "analytics", href: "/admin/analytics", icon: "analytics" },
      ],
    },
    {
      id: "people",
      label: "people",
      items: [
        { id: "users", label: "users", href: "/admin/users", icon: "users" },
        { id: "applications", label: "applications", href: "/admin/applications", icon: "approvals" },
        { id: "hubs", label: "hubs", href: "/admin/hubs", icon: "hubs" },
      ],
    },
    {
      id: "catalog",
      label: "catalog",
      items: [
        { id: "courses", label: "courses", href: "/admin/courses", icon: "courses", exact: true },
        { id: "approvals", label: "approvals", href: "/admin/courses/approvals", icon: "approvals" },
        { id: "certificates", label: "certificates", href: "/admin/certificates", icon: "certificates" },
        { id: "library", label: "library", href: "/admin/library", icon: "library" },
        // Admins reuse the instructor's deck pages (they may open any course's decks), so the link leaves /admin.
        { id: "cards", label: "cards", href: "/teacher/cards", icon: "cards" },
      ],
    },
    {
      id: "finance",
      label: "finance",
      items: [{ id: "finance", label: "finance", href: "/admin/finance", icon: "finance" }],
    },
    {
      id: "account",
      label: "administration",
      items: [{ id: "settings", label: "settings", href: "/admin/settings", icon: "settings" }],
    },
  ],
};

/** The menu of a role. The money pages exist only while payments are switched on in the admin settings. */
export function navFor(role: Role, paymentsEnabled: boolean): NavGroup[] {
  if (paymentsEnabled) return NAV_BY_ROLE[role];
  return NAV_BY_ROLE[role].map((g) => ({ ...g, items: g.items.filter((i) => i.id !== "finance") })).filter((g) => g.items.length > 0);
}

/** Public header links (path without locale). */
export const PUBLIC_NAV = [
  { id: "home", href: "/" },
  { id: "courses", href: "/courses" },
  { id: "instructors", href: "/instructors" },
] as const;
