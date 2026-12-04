import type { Member } from "../app/member-types";

function memberArrival(member: { joinedAt?: string }) {
  const time = Date.parse(member.joinedAt ?? "");
  return Number.isFinite(time) ? time : -Infinity;
}

function subMillisecond(joinedAt?: string) {
  return Number("0." + (joinedAt?.match(/\.\d{3}(\d+)/)?.[1] ?? "0"));
}

export function latestMembers<T extends { id: string; joinedAt?: string }>(members: readonly T[]) {
  return [...members].sort((a, b) => {
    const first = memberArrival(a);
    const second = memberArrival(b);
    if (first !== second) return second - first;
    return Number.isFinite(first)
      ? subMillisecond(b.joinedAt) - subMillisecond(a.joinedAt) || a.id.localeCompare(b.id, "en")
      : 0;
  });
}

export function homePortraits(members: readonly Member[], limit = 3) {
  return latestMembers(members.filter(member => member.photo?.trim())).slice(0, limit)
    .map(({ id, name, role, photo }) => ({ id, name, role, photo }));
}
