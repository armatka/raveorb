import AsyncStorage from "@react-native-async-storage/async-storage";

import type { CurrencyCode, Night, NightFriend, NightInput } from "../types/Night";
import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import {
  createNightFriendId,
  isValidEmail,
  normalizeNightFriend,
  friendHasIdentity,
} from "./nightPeople";

const STORAGE_KEY = "raveorb.nights.v1";
const STORAGE_BACKUP_KEY = "raveorb.nights.v1.backup-pre-friends";
const PHOTO_DIRECTORY_NAME = "night-photos";

export async function persistNightPhotos(photos: string[]): Promise<string[]> {
  if (Platform.OS === "web") return photos;

  const directory = new Directory(Paths.document, PHOTO_DIRECTORY_NAME);
  directory.create({ idempotent: true, intermediates: true });
  const directoryPrefix = directory.uri.endsWith("/") ? directory.uri : `${directory.uri}/`;

  return Promise.all(photos.map(async (uri, index) => {
    if (uri.startsWith(directoryPrefix)) return uri;

    const source = new File(uri);
    const extension = source.extension || ".jpg";
    const destination = new File(directory, `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}${extension}`);
    await source.copy(destination);
    return destination.uri;
  }));
}

function removeManagedPhotos(photos: string[]): void {
  if (Platform.OS === "web") return;
  const directory = new Directory(Paths.document, PHOTO_DIRECTORY_NAME);
  const directoryPrefix = directory.uri.endsWith("/") ? directory.uri : `${directory.uri}/`;

  for (const uri of photos) {
    if (!uri.startsWith(directoryPrefix)) continue;
    try {
      new File(uri).delete();
    } catch {
      // Journal data should remain usable if a photo was already removed externally.
    }
  }
}

function sortNewestFirst(nights: Night[]): Night[] {
  return [...nights].sort((first, second) => second.date.localeCompare(first.date));
}

function isCurrencyCode(value: unknown): value is CurrencyCode {
  return value === "CAD" || value === "USD" || value === "EUR";
}

type StoredNight = Omit<Night, "currency" | "friends"> & {
  currency?: unknown;
  friends: (NightFriend | string)[];
};

function isNightFriend(value: unknown): value is NightFriend {
  if (!value || typeof value !== "object") return false;
  const friend = value as Partial<NightFriend>;
  return typeof friend.id === "string" && Boolean(friend.id.trim())
    && typeof friend.firstName === "string"
    && typeof friend.lastName === "string"
    && typeof friend.phone === "string"
    && typeof friend.instagram === "string"
    && typeof friend.email === "string"
    && isValidEmail(friend.email)
    && friendHasIdentity(friend as NightFriend);
}

function isNight(value: unknown): value is StoredNight {
  if (!value || typeof value !== "object") return false;
  const night = value as Partial<Night>;
  const friends = night.friends as unknown[] | undefined;
  return typeof night.id === "string"
    && (night.sourceEventId === undefined || typeof night.sourceEventId === "string")
    && typeof night.date === "string"
    && typeof night.eventName === "string"
    && typeof night.venueName === "string"
    && typeof night.city === "string"
    && Array.isArray(night.artistsSeen)
    && night.artistsSeen.every((artist) => typeof artist === "string")
    && Array.isArray(friends)
    && friends.every((friend) => (typeof friend === "string" && Boolean(friend.trim())) || isNightFriend(friend))
    && new Set(friends.filter(isNightFriend).map((friend) => friend.id)).size
      === friends.filter(isNightFriend).length
    && typeof night.rating === "number"
    && typeof night.cost === "number"
    && (night.currency === undefined || isCurrencyCode(night.currency))
    && typeof night.notes === "string"
    && typeof night.favoriteMoment === "string"
    && Array.isArray(night.photos)
    && night.photos.every((photo) => typeof photo === "string")
    && typeof night.createdAt === "string"
    && typeof night.updatedAt === "string";
}

function normalizeStoredFriend(value: NightFriend | string): NightFriend {
  if (typeof value === "string") {
    return {
      id: createNightFriendId(),
      firstName: value,
      lastName: "",
      phone: "",
      instagram: "",
      email: "",
    };
  }
  return normalizeNightFriend(value);
}

function normalizeNight(value: StoredNight): Night {
  return {
    ...value,
    artistsSeen: value.artistsSeen.map((artist) => artist.trim()).filter(Boolean),
    friends: value.friends.map(normalizeStoredFriend),
    currency: isCurrencyCode(value.currency) ? value.currency : "USD",
  };
}

async function readAll(): Promise<Night[]> {
  const stored = await AsyncStorage.getItem(STORAGE_KEY);
  if (!stored) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    throw new Error("Journal data could not be read.");
  }
  if (!Array.isArray(parsed) || !parsed.every(isNight)) {
    throw new Error("Journal data contains unsupported records.");
  }
  const needsFriendsMigration = parsed.some((night) => night.friends.some((friend) => typeof friend === "string"));
  const nights = parsed.map(normalizeNight);
  const needsCurrencyMigration = parsed.some((night) => night.currency === undefined);
  if (needsFriendsMigration) {
    const backup = await AsyncStorage.getItem(STORAGE_BACKUP_KEY);
    if (backup === null) await AsyncStorage.setItem(STORAGE_BACKUP_KEY, stored);
  }
  if (needsFriendsMigration || needsCurrencyMigration) {
    await writeAll(nights);
  }
  return sortNewestFirst(nights);
}

async function writeAll(nights: Night[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sortNewestFirst(nights)));
}

function createId(): string {
  return `night-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const nightsStorage = {
  async list(): Promise<Night[]> {
    return readAll();
  },

  async get(id: string): Promise<Night | null> {
    const nights = await readAll();
    return nights.find((night) => night.id === id) ?? null;
  },

  async getBySourceEventId(sourceEventId: string): Promise<Night | null> {
    const nights = await readAll();
    return nights.find((night) => night.sourceEventId === sourceEventId) ?? null;
  },

  async create(input: NightInput): Promise<Night> {
    const nights = await readAll();
    const now = new Date().toISOString();
    const night: Night = {
      ...input,
      artistsSeen: input.artistsSeen.map((artist) => artist.trim()).filter(Boolean),
      friends: input.friends.map(normalizeNightFriend),
      id: createId(),
      createdAt: now,
      updatedAt: now,
    };
    await writeAll([night, ...nights]);
    return night;
  },

  async update(id: string, input: NightInput): Promise<Night | null> {
    const nights = await readAll();
    const existing = nights.find((night) => night.id === id);
    if (!existing) return null;

    const updated: Night = {
      ...existing,
      ...input,
      artistsSeen: input.artistsSeen.map((artist) => artist.trim()).filter(Boolean),
      friends: input.friends.map(normalizeNightFriend),
      updatedAt: new Date().toISOString(),
    };
    await writeAll(nights.map((night) => (night.id === id ? updated : night)));
    removeManagedPhotos(existing.photos.filter((photo) => !updated.photos.includes(photo)));
    return updated;
  },

  async remove(id: string): Promise<void> {
    const nights = await readAll();
    await writeAll(nights.filter((night) => night.id !== id));
    removeManagedPhotos(nights.find((night) => night.id === id)?.photos ?? []);
  },
};
