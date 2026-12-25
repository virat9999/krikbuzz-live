export type NavGroup =
  | "MATCH CENTRE"
  | "SMART EXPERIENCE"
  | "COMMUNITY"
  | "ACCOUNT";

export type NavId =
  | "home"
  | "live"
  | "upcoming"
  | "results"
  | "analytics"
  | "catch-up"
  | "time-machine"
  | "pulse"
  | "ask"
  | "predictions"
  | "leaderboard"
  | "fan-zone"
  | "profile";

export type RouteId =
  | NavId
  | "match"
  | "login"
  | "register"
  | "forgot"
  | "reset"
  | "verify";

export type NavItem = {
  id: NavId;
  label: string;
  path: string;
  group: NavGroup;
};

export const NAV_GROUPS: NavGroup[] = [
  "MATCH CENTRE",
  "SMART EXPERIENCE",
  "COMMUNITY",
  "ACCOUNT",
];

// Exact 13 locked primary sidebar destinations (Section 4)
export const NAV_ITEMS: NavItem[] = [
  { id: "home", label: "Home", path: "/", group: "MATCH CENTRE" },
  { id: "live", label: "Live Matches", path: "/live", group: "MATCH CENTRE" },
  {
    id: "upcoming",
    label: "Upcoming",
    path: "/upcoming",
    group: "MATCH CENTRE",
  },
  { id: "results", label: "Results", path: "/results", group: "MATCH CENTRE" },
  {
    id: "analytics",
    label: "Analytics",
    path: "/analytics",
    group: "MATCH CENTRE",
  },
  {
    id: "catch-up",
    label: "Smart Catch-Up",
    path: "/catch-up",
    group: "SMART EXPERIENCE",
  },
  {
    id: "time-machine",
    label: "Time Machine",
    path: "/time-machine",
    group: "SMART EXPERIENCE",
  },
  {
    id: "pulse",
    label: "Match Pulse",
    path: "/pulse",
    group: "SMART EXPERIENCE",
  },
  { id: "ask", label: "Ask AI", path: "/ask", group: "SMART EXPERIENCE" },
  {
    id: "predictions",
    label: "Predictions",
    path: "/predictions",
    group: "COMMUNITY",
  },
  {
    id: "leaderboard",
    label: "Leaderboard",
    path: "/leaderboard",
    group: "COMMUNITY",
  },
  { id: "fan-zone", label: "Fan Zone", path: "/fan-zone", group: "COMMUNITY" },
  { id: "profile", label: "My Profile", path: "/profile", group: "ACCOUNT" },
];

export type ParsedRoute = {
  id: RouteId;
  matchId?: string;
  token?: string;
};

export function parseLocation(pathname: string, hash: string): ParsedRoute {
  if (hash.startsWith("#reset=")) {
    return { id: "reset", token: hash.slice("#reset=".length) };
  }
  if (hash.startsWith("#verify=")) {
    return { id: "verify", token: hash.slice("#verify=".length) };
  }
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/login") return { id: "login" };
  if (clean === "/register" || clean === "/signup") return { id: "register" };
  if (clean === "/forgot-password") return { id: "forgot" };
  if (clean.startsWith("/match/")) {
    const id = decodeURIComponent(clean.slice("/match/".length)) || "demo";
    return { id: "match", matchId: id };
  }
  const found = NAV_ITEMS.find((item) => item.path === clean);
  return { id: found?.id ?? "home" };
}

export function safeReturnPath(path: string | null | undefined): string {
  if (!path || !path.startsWith("/") || path.startsWith("//")) return "/";
  if (
    path.startsWith("/login") ||
    path.startsWith("/register") ||
    path.startsWith("/forgot-password")
  )
    return "/";
  return path;
}
