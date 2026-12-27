import type { NavId } from "./routes";

const NAV_PATHS: Record<NavId, string> = {
  home: "M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  live: "M5 12a7 7 0 0 1 14 0M8.5 12a3.5 3.5 0 0 1 7 0M2 12a10 10 0 0 1 20 0M12 12v8",
  upcoming: "M4 6h16v14H4zM8 3v4M16 3v4M4 10h16M8 14h4",
  results:
    "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3",
  analytics: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  "catch-up": "M13 2L4 14h7l-1 8 9-12h-7z",
  "time-machine": "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  pulse: "M3 12h4l3-7 4 14 3-7h4",
  ask: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 3v3M17.5 4.5h3",
  predictions: "M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l7-7M16 3h5v5",
  leaderboard: "M4 19h16M6 19V11h3v8M10.5 19V5h3v14M15 19v-6h3v6",
  "fan-zone":
    "M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1zM8 10h8M8 13h5",
  profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0",
};

export function NavIcon({ id }: { id: NavId }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={NAV_PATHS[id]} />
    </svg>
  );
}

export function UiIcon({
  name,
  size = 18,
}: {
  name:
    | "menu"
    | "close"
    | "search"
    | "bell"
    | "theme"
    | "collapse"
    | "expand"
    | "eye"
    | "eyeOff"
    | "volume"
    | "mute";
  size?: number;
}) {
  const map: Record<typeof name, string> = {
    menu: "M4 7h16M4 12h16M4 17h16",
    close: "M6 6l12 12M18 6L6 18",
    search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
    bell: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
    theme: "M12 3a9 9 0 1 0 0 18 3 3 0 0 0 0-6 2 2 0 0 1 0-4h4a5 5 0 0 0 0-8z",
    collapse: "M15 18l-6-6 6-6",
    expand: "M9 18l6-6-6-6",
    eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    eyeOff:
      "M3 3l18 18M10.6 10.6A2 2 0 0 0 13.4 13.4M9.9 5.2A9.8 9.8 0 0 1 12 5c6 0 10 7 10 7a16.7 16.7 0 0 1-3.1 4.1M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.7 9.7 0 0 0 4.2-1",
    volume: "M11 5L6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14",
    mute: "M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6",
  };
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={map[name]} />
    </svg>
  );
}

export function PaletteIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="23"
      height="23"
      style={{ display: "block", flexShrink: 0 }}
    >
      <path
        d="M12 2.5 A9.5 9.5 0 0 1 21.5 12 C21.5 15 19.5 16.5 17 15.5 C14.5 14.5 13.5 16.5 14.5 18.5 C15.5 20.5 14 21.5 12 21.5 A9.5 9.5 0 1 1 12 2.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
      />
      <circle cx="7" cy="8.5" r="1.35" fill="#2DD4BF" />
      <circle cx="12" cy="6" r="1.35" fill="#38BDF8" />
      <circle cx="17" cy="9" r="1.35" fill="#A78BFA" />
      <circle cx="18" cy="13" r="1.35" fill="#F59E0B" />
      <circle
        cx="6.5"
        cy="14"
        r="1.35"
        fill="#F1F5F9"
        stroke="currentColor"
        strokeWidth="0.4"
      />
    </svg>
  );
}

export function TeamCrest({
  name,
  size = 34,
}: {
  name: string;
  size?: number;
}) {
  const isKings = name === "Coastal Kings";
  const isHawks = name === "Deccan Hawks";
  const initials = isKings
    ? "CK"
    : isHawks
      ? "DH"
      : name
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? "")
          .join("");
  const fill = isKings ? "#2DD4BF" : isHawks ? "#C4B5FD" : "#F59E0B";
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      style={{ flexShrink: 0 }}
    >
      <path d="M20 2L36 8v12c0 9-7 15-16 18C11 35 4 29 4 20V8z" fill={fill} />
      <text
        x="20"
        y="25"
        fontSize="13"
        fontWeight="800"
        textAnchor="middle"
        fill="#080F1C"
      >
        {initials}
      </text>
    </svg>
  );
}
