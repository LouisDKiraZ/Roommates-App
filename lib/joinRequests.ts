// Pure display helpers for incoming join requests — formatting request
// timestamps and deriving fallback avatar visuals if older server payloads
// omit initials/avatarColor.

const AVATAR_FALLBACK_COLORS = [
  "#6C5CE7",
  "#F2A33C",
  "#3DB2A8",
  "#E0566C",
  "#6C7CE0",
  "#3BB273",
  "#D9822B",
  "#B15EE0",
];

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function getRequesterInitials(name: string, provided?: string): string {
  if (provided && provided.trim()) {
    return provided.trim().slice(0, 2).toUpperCase();
  }
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getRequesterAvatarColor(requesterId: string, provided?: string): string {
  if (provided && provided.trim()) {
    return provided.trim();
  }
  const sum = requesterId.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return AVATAR_FALLBACK_COLORS[sum % AVATAR_FALLBACK_COLORS.length];
}

export function formatRequestTimestamp(isoDate: string, now: Date = new Date()): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return "Recently";
  }

  const diffMs = now.getTime() - date.getTime();
  if (diffMs >= 0) {
    const diffMins = Math.floor(diffMs / 60_000);
    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;

    const diffHours = Math.floor(diffMins / 60);
    const sameDay =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();

    if (sameDay && diffHours < 12) {
      return `${diffHours}h ago`;
    }
    if (sameDay) {
      return `Today, ${formatTime(date)}`;
    }

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday =
      date.getFullYear() === yesterday.getFullYear() &&
      date.getMonth() === yesterday.getMonth() &&
      date.getDate() === yesterday.getDate();
    if (isYesterday) {
      return `Yesterday, ${formatTime(date)}`;
    }
  }

  const month = SHORT_MONTHS[date.getMonth()];
  const day = date.getDate();
  if (date.getFullYear() === now.getFullYear()) {
    return `${month} ${day}, ${formatTime(date)}`;
  }
  return `${month} ${day}, ${date.getFullYear()}`;
}
