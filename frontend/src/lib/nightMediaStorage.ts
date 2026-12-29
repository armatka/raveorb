import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

import type { Night } from "../types/Night";

const PHOTO_DIRECTORY_NAME = "night-photos";
const VOICE_DIRECTORY_NAME = "night-audio";
const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;

type MediaKind = "photo" | "voice";

const stagedMedia = new Set<string>();
let activeNightForms = 0;

function mediaDirectory(kind: MediaKind): Directory {
  return new Directory(Paths.document, kind === "photo" ? PHOTO_DIRECTORY_NAME : VOICE_DIRECTORY_NAME);
}

function requireNativeMediaStorage(): void {
  if (Platform.OS === "web") throw new Error("Managed Night media storage is available in the iOS and Android apps.");
}

function mediaKey(kind: MediaKind, fileName: string): string {
  return `${kind}:${fileName}`;
}

function isUri(value: string): boolean {
  return /^[a-z][a-z\d+.-]*:/i.test(value);
}

function safeFileName(value: string): boolean {
  return Boolean(value) && value !== "." && value !== ".." && !value.includes("/") && !value.includes("\\");
}

export function isManagedNightMediaFileName(value: string): boolean {
  return safeFileName(value) && !isUri(value);
}

export const isManagedNightPhotoFileName = isManagedNightMediaFileName;

function managedFileName(uri: string, directory: Directory): string | null {
  const prefix = directory.uri.endsWith("/") ? directory.uri : `${directory.uri}/`;
  if (!uri.startsWith(prefix)) return null;
  let name: string;
  try {
    name = decodeURIComponent(uri.slice(prefix.length));
  } catch {
    return null;
  }
  return safeFileName(name) ? name : null;
}

function createFileName(index: number, extension: string): string {
  return `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}${extension}`;
}

function resolveMediaUri(fileNameOrUri: string, kind: MediaKind): string {
  if (!isManagedNightMediaFileName(fileNameOrUri)) throw new Error("Invalid managed media filename.");
  if (Platform.OS === "web") return "";
  return new File(mediaDirectory(kind), fileNameOrUri).uri;
}

export function resolveNightPhotoUri(fileName: string): string {
  return resolveMediaUri(fileName, "photo");
}

export function resolveNightVoiceNoteUri(fileName: string): string {
  return resolveMediaUri(fileName, "voice");
}

async function persistMedia(uri: string, kind: MediaKind, index = 0): Promise<string> {
  requireNativeMediaStorage();
  const directory = mediaDirectory(kind);
  directory.create({ idempotent: true, intermediates: true });

  const existingFileName = managedFileName(uri, directory);
  if (existingFileName) return existingFileName;
  if (!isUri(uri)) {
    if (!isManagedNightMediaFileName(uri)) throw new Error("Invalid managed media filename.");
    return uri;
  }

  const source = new File(uri);
  const extension = source.extension || (kind === "voice" ? ".m4a" : ".jpg");
  const fileName = createFileName(index, extension);
  await source.copy(new File(directory, fileName));
  return fileName;
}

async function stageMedia(uri: string, kind: MediaKind, index = 0): Promise<string> {
  const alreadyManaged = Boolean(managedFileName(uri, mediaDirectory(kind))) || !isUri(uri);
  const fileName = await persistMedia(uri, kind, index);
  if (!alreadyManaged) stagedMedia.add(mediaKey(kind, fileName));
  return fileName;
}

export async function persistNightPhotos(photos: string[]): Promise<string[]> {
  return Promise.all(photos.map((photo, index) => persistMedia(photo, "photo", index)));
}

export async function stageNightPhoto(uri: string, index = 0): Promise<string> {
  return stageMedia(uri, "photo", index);
}

export async function persistNightVoiceNote(uri: string): Promise<string> {
  return persistMedia(uri, "voice");
}

export async function stageNightVoiceNote(uri: string): Promise<string> {
  return stageMedia(uri, "voice");
}

export function removeTemporaryNightMediaFile(uri: string): void {
  if (Platform.OS === "web") return;
  const file = new File(uri);
  if (file.exists) file.delete();
}

export async function migrateNightPhotoReferences(photos: string[]): Promise<string[]> {
  return persistNightPhotos(photos);
}

export function isNightMediaStaged(fileName: string, kind: MediaKind): boolean {
  return stagedMedia.has(mediaKey(kind, fileName));
}

export function releaseStagedNightMedia(fileName: string, kind: MediaKind): void {
  stagedMedia.delete(mediaKey(kind, fileName));
}

export function registerStagedNightMedia(fileName: string, kind: MediaKind): void {
  stagedMedia.add(mediaKey(kind, fileName));
}

export function hasStagedNightMedia(): boolean {
  return stagedMedia.size > 0 || activeNightForms > 0;
}

export function registerNightForm(): () => void {
  activeNightForms += 1;
  return () => { activeNightForms = Math.max(0, activeNightForms - 1); };
}

function removeManagedFiles(values: string[], kind: MediaKind): void {
  if (Platform.OS === "web") return;
  const directory = mediaDirectory(kind);
  for (const value of values) {
    const fileName = managedFileName(value, directory) ?? (!isUri(value) && safeFileName(value) ? value : null);
    if (!fileName) continue;
    const file = new File(directory, fileName);
    if (file.exists) file.delete();
    stagedMedia.delete(mediaKey(kind, fileName));
  }
}

export function removeManagedPhotos(photos: string[]): void {
  removeManagedFiles(photos, "photo");
}

export function removeManagedVoiceNotes(voiceNotes: Night["voiceNotes"]): void {
  removeManagedFiles(voiceNotes.map(({ fileName }) => fileName), "voice");
}

export function discardStagedNightMedia(fileName: string, kind: MediaKind): void {
  if (!isNightMediaStaged(fileName, kind)) return;
  removeManagedFiles([fileName], kind);
}

export function commitStagedNightMedia(): void {
  stagedMedia.clear();
}

export function discardAllStagedNightMedia(): void {
  for (const key of [...stagedMedia]) {
    const separator = key.indexOf(":");
    const kind = key.slice(0, separator) as MediaKind;
    const fileName = key.slice(separator + 1);
    removeManagedFiles([fileName], kind);
  }
}

export async function getNightMediaSize(night: Pick<Night, "photos" | "voiceNotes">): Promise<number> {
  if (Platform.OS === "web") return 0;
  const files = [
    ...night.photos.map((fileName) => new File(mediaDirectory("photo"), fileName)),
    ...night.voiceNotes.map(({ fileName }) => new File(mediaDirectory("voice"), fileName)),
  ];
  return files.reduce((total, file) => total + (file.exists ? file.size ?? 0 : 0), 0);
}

export async function cleanupOrphanedNightMedia(nights: Night[], now = Date.now()): Promise<string[]> {
  if (Platform.OS === "web" || hasStagedNightMedia()) return [];

  const referenced = new Set([
    ...nights.flatMap((night) => night.photos.map((fileName) => mediaKey("photo", fileName))),
    ...nights.flatMap((night) => night.voiceNotes.map(({ fileName }) => mediaKey("voice", fileName))),
  ]);
  const removed: string[] = [];

  for (const kind of ["photo", "voice"] as const) {
    const directory = mediaDirectory(kind);
    if (!directory.exists) continue;
    for (const entry of directory.list()) {
      if (!(entry instanceof File)) continue;
      const fileName = entry.name;
      const modifiedAt = entry.modificationTime ?? entry.lastModified;
      if (!isManagedNightMediaFileName(fileName)
        || referenced.has(mediaKey(kind, fileName))
        || modifiedAt === null
        || modifiedAt === undefined
        || now - modifiedAt <= ORPHAN_AGE_MS) continue;
      entry.delete();
      removed.push(`${kind}/${fileName}`);
    }
  }

  if (removed.length) console.info("Removed orphaned Night media files", removed);
  return removed;
}
