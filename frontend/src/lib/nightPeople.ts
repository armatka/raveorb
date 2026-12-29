import type { NightFriend } from "../types/Night";

export function createNightFriendId(): string {
  return `friend-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeInstagram(value: string): string {
  return value.trim().replace(/^@+/, "");
}

export function friendDisplayName(friend: NightFriend): string {
  return [friend.firstName.trim(), friend.lastName.trim()].filter(Boolean).join(" ");
}

export function friendFormName(friend: NightFriend): string {
  return friendDisplayName(friend) || (normalizeInstagram(friend.instagram) ? `@${normalizeInstagram(friend.instagram)}` : "");
}

export function friendMatchKey(friend: NightFriend): string {
  const instagram = normalizeInstagram(friend.instagram).toLocaleLowerCase();
  if (instagram) return instagram;
  const fullName = [friend.firstName.trim(), friend.lastName.trim()].filter(Boolean).join(" ");
  return (fullName || friend.firstName.trim()).toLocaleLowerCase();
}

export function normalizeNightFriend(friend: NightFriend): NightFriend {
  return {
    id: friend.id.trim(),
    firstName: friend.firstName.trim(),
    lastName: friend.lastName.trim(),
    phone: friend.phone.trim(),
    instagram: normalizeInstagram(friend.instagram),
    email: friend.email.trim(),
  };
}

export function isValidEmail(value: string): boolean {
  if (!value.trim()) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function isEmptyFriend(friend: NightFriend): boolean {
  return !friend.firstName.trim()
    && !friend.lastName.trim()
    && !friend.phone.trim()
    && !normalizeInstagram(friend.instagram)
    && !friend.email.trim();
}

export function friendHasIdentity(friend: NightFriend): boolean {
  return Boolean(friend.firstName.trim() || normalizeInstagram(friend.instagram));
}

export function addArtist(artists: string[], draft: string): { artists: string[]; added: boolean } {
  const artist = draft.trim();
  if (!artist) return { artists, added: false };
  const key = artist.toLocaleLowerCase();
  if (artists.some((item) => item.trim().toLocaleLowerCase() === key)) {
    return { artists, added: false };
  }
  return { artists: [...artists, artist], added: true };
}

export function distinctFriends(friends: NightFriend[]): NightFriend[] {
  const seen = new Set<string>();
  return friends.filter((friend) => {
    const key = friendMatchKey(friend);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function friendMatchesQuery(friend: NightFriend, query: string): boolean {
  const normalized = query.trim().replace(/^@/, "").toLocaleLowerCase();
  if (!normalized) return false;
  return friend.firstName.toLocaleLowerCase().includes(normalized)
    || normalizeInstagram(friend.instagram).toLocaleLowerCase().includes(normalized);
}
