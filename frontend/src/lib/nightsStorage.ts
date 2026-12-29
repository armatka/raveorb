import AsyncStorage from "@react-native-async-storage/async-storage";

import type {
  ConsumableCategory,
  CurrencyCode,
  Night,
  NightConsumable,
  NightFriend,
  NightInput,
  NightTextEntry,
  NightVoiceNote,
  NightsPayload,
} from "../types/Night";
import {
  isManagedNightPhotoFileName,
  migrateNightPhotoReferences,
  removeManagedPhotos,
  removeManagedVoiceNotes,
} from "./nightMediaStorage";
import {
  createNightFriendId,
  friendHasIdentity,
  isValidEmail,
  normalizeNightFriend,
} from "./nightPeople";

const STORAGE_KEY = "raveorb.nights.v1";
const BACKUP_KEY = "raveorb.nights.v1.backup-pre-migration";
const LEGACY_BACKUP_KEY = "raveorb.nights.v1.backup-pre-friends";
const LEGACY_SCHEMA_VERSION = 0;
const CURRENT_SCHEMA_VERSION = 2;

let migrationPromise: Promise<Night[]> | null = null;
let migrationPerformedThisLaunch = false;

type LegacyNight = Omit<Night, "currency" | "friends" | "notes" | "favoriteMoments" | "consumables" | "voiceNotes"> & {
  currency?: unknown;
  friends: (NightFriend | string)[];
  notes: string;
  favoriteMoment: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sortNewestFirst(nights: Night[]): Night[] {
  return [...nights].sort((first, second) => second.date.localeCompare(first.date));
}

function isCurrencyCode(value: unknown): value is CurrencyCode {
  return value === "CAD" || value === "USD" || value === "EUR";
}

function isConsumableCategory(value: unknown): value is ConsumableCategory {
  return value === "food" || value === "alcohol" || value === "cigarettes" || value === "drugs" || value === "other";
}

function isNightFriend(value: unknown): value is NightFriend {
  if (!isRecord(value)) return false;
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

function isNightTextEntry(value: unknown): value is NightTextEntry {
  return isRecord(value)
    && typeof value.id === "string"
    && Boolean(value.id.trim())
    && typeof value.text === "string";
}

function hasUniqueIds(values: { id: string }[]): boolean {
  return new Set(values.map(({ id }) => id)).size === values.length;
}

function isNightConsumable(value: unknown): value is NightConsumable {
  return isRecord(value)
    && typeof value.id === "string"
    && Boolean(value.id.trim())
    && isConsumableCategory(value.category)
    && typeof value.item === "string"
    && typeof value.amount === "string"
    && typeof value.time === "string"
    && typeof value.notes === "string";
}

function isNightVoiceNote(value: unknown): value is NightVoiceNote {
  return isRecord(value)
    && typeof value.id === "string"
    && Boolean(value.id.trim())
    && typeof value.fileName === "string"
    && isManagedNightPhotoFileName(value.fileName)
    && (value.source === "recorded" || value.source === "imported")
    && typeof value.durationMs === "number"
    && Number.isFinite(value.durationMs)
    && value.durationMs >= 0
    && typeof value.createdAt === "string"
    && (value.title === undefined || typeof value.title === "string");
}

function isLegacyNight(value: unknown): value is LegacyNight {
  if (!isRecord(value)) return false;
  const night = value as Partial<LegacyNight>;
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

function isCurrentNight(value: unknown, allowAbsolutePhotoUris = false): value is Night {
  if (!isRecord(value)) return false;
  const night = value as Partial<Night>;
  return typeof night.id === "string"
    && (night.sourceEventId === undefined || typeof night.sourceEventId === "string")
    && typeof night.date === "string"
    && typeof night.eventName === "string"
    && typeof night.venueName === "string"
    && typeof night.city === "string"
    && Array.isArray(night.artistsSeen)
    && night.artistsSeen.every((artist) => typeof artist === "string")
    && Array.isArray(night.friends)
    && night.friends.every(isNightFriend)
    && hasUniqueIds(night.friends)
    && typeof night.rating === "number"
    && typeof night.cost === "number"
    && isCurrencyCode(night.currency)
    && Array.isArray(night.notes)
    && night.notes.every(isNightTextEntry)
    && hasUniqueIds(night.notes)
    && Array.isArray(night.favoriteMoments)
    && night.favoriteMoments.every(isNightTextEntry)
    && hasUniqueIds(night.favoriteMoments)
    && Array.isArray(night.consumables)
    && night.consumables.every(isNightConsumable)
    && hasUniqueIds(night.consumables)
    && Array.isArray(night.voiceNotes)
    && night.voiceNotes.every(isNightVoiceNote)
    && hasUniqueIds(night.voiceNotes)
    && Array.isArray(night.photos)
    && night.photos.every((photo) => typeof photo === "string"
      && (isManagedNightPhotoFileName(photo) || (allowAbsolutePhotoUris && /^[a-z][a-z\d+.-]*:/i.test(photo))))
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

function textEntry(text: string, prefix: string): NightTextEntry[] {
  return text.length ? [{ id: `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, text }] : [];
}

async function migrateLegacyNight(value: LegacyNight): Promise<Night> {
  return {
    ...value,
    artistsSeen: value.artistsSeen.map((artist) => artist.trim()).filter(Boolean),
    friends: value.friends.map(normalizeStoredFriend),
    currency: isCurrencyCode(value.currency) ? value.currency : "USD",
    notes: textEntry(value.notes, "note"),
    favoriteMoments: textEntry(value.favoriteMoment, "moment"),
    consumables: [],
    voiceNotes: [],
    photos: await migrateNightPhotoReferences(value.photos),
  };
}

async function writeAll(nights: Night[]): Promise<void> {
  const sortedNights = sortNewestFirst(nights);
  if (!sortedNights.every((night) => isCurrentNight(night))) {
    throw new Error("Journal data failed validation and was not saved.");
  }
  const payload: NightsPayload = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    nights: sortedNights,
  };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

async function clearBackupsAfterValidatedRead(): Promise<void> {
  if (migrationPerformedThisLaunch) return;
  await AsyncStorage.removeItem(BACKUP_KEY);
  await AsyncStorage.removeItem(LEGACY_BACKUP_KEY);
}

async function migrateLegacy(raw: string, legacyNights: LegacyNight[]): Promise<Night[]> {
  await saveMigrationBackup(raw, LEGACY_SCHEMA_VERSION);
  const nights = await Promise.all(legacyNights.map(migrateLegacyNight));
  if (!nights.every((night) => isCurrentNight(night))) {
    throw new Error("Migrated journal data failed validation.");
  }
  await writeAll(nights);
  migrationPerformedThisLaunch = true;
  return sortNewestFirst(nights);
}

async function saveMigrationBackup(raw: string, fromSchemaVersion: number): Promise<void> {
  const existingBackup = await AsyncStorage.getItem(BACKUP_KEY);
  if (existingBackup === null) {
    await AsyncStorage.setItem(BACKUP_KEY, JSON.stringify({
      fromSchemaVersion,
      createdAt: new Date().toISOString(),
      raw,
    }));
  }
}

async function migrateSchemaOne(raw: string, legacyNights: Night[]): Promise<Night[]> {
  await saveMigrationBackup(raw, 1);
  const nights = await Promise.all(legacyNights.map(async (night) => ({
    ...night,
    photos: await migrateNightPhotoReferences(night.photos),
  })));
  if (!nights.every((night) => isCurrentNight(night))) {
    throw new Error("Migrated journal data failed validation.");
  }
  await writeAll(nights);
  migrationPerformedThisLaunch = true;
  return sortNewestFirst(nights);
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

  const schemaVersion = isRecord(parsed) && "schemaVersion" in parsed
    ? parsed.schemaVersion
    : LEGACY_SCHEMA_VERSION;

  if (schemaVersion === LEGACY_SCHEMA_VERSION) {
    if (!Array.isArray(parsed) || !parsed.every(isLegacyNight)) {
      throw new Error("Journal data contains unsupported legacy records.");
    }
    if (migrationPromise) return migrationPromise;
    migrationPromise = migrateLegacy(stored, parsed)
      .finally(() => { migrationPromise = null; });
    return migrationPromise;
  }

  if (schemaVersion === 1) {
    if (!isRecord(parsed) || !Array.isArray(parsed.nights)
      || !parsed.nights.every((night) => isCurrentNight(night, true))) {
      throw new Error("Journal data contains unsupported schema 1 records.");
    }
    if (migrationPromise) return migrationPromise;
    migrationPromise = migrateSchemaOne(stored, parsed.nights)
      .finally(() => { migrationPromise = null; });
    return migrationPromise;
  }

  if (schemaVersion !== CURRENT_SCHEMA_VERSION || !isRecord(parsed) || !Array.isArray(parsed.nights)
    || !parsed.nights.every((night) => isCurrentNight(night))) {
    throw new Error("Journal data contains unsupported records.");
  }

  const nights = parsed.nights;
  await clearBackupsAfterValidatedRead();
  return sortNewestFirst(nights);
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
    removeManagedVoiceNotes(existing.voiceNotes.filter(
      (voiceNote) => !updated.voiceNotes.some((updatedNote) => updatedNote.fileName === voiceNote.fileName),
    ));
    return updated;
  },

  async remove(id: string): Promise<void> {
    const nights = await readAll();
    const removed = nights.find((night) => night.id === id);
    await writeAll(nights.filter((night) => night.id !== id));
    removeManagedPhotos(removed?.photos ?? []);
    removeManagedVoiceNotes(removed?.voiceNotes ?? []);
  },
};
