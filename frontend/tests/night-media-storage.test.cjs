const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");

const files = new Map();
const deleted = [];

class Directory {
  constructor(...parts) {
    const tail = parts.at(-1);
    this.uri = tail instanceof Directory ? tail.uri : `${parts[0]}/${tail}`;
  }
  get exists() {
    return [...files.keys()].some((uri) => uri.startsWith(`${this.uri}/`));
  }
  create() {}
  list() {
    return [...files.keys()]
      .filter((uri) => uri.startsWith(`${this.uri}/`))
      .map((uri) => new File(uri));
  }
  delete() {
    for (const uri of [...files.keys()]) {
      if (uri.startsWith(`${this.uri}/`)) files.delete(uri);
    }
  }
}

class File {
  constructor(...parts) {
    this.uri = parts.length === 1
      ? parts[0]
      : `${parts[0].uri}/${parts.at(-1)}`;
    this.name = decodeURIComponent(this.uri.split("/").at(-1) ?? "");
    this.extension = path.extname(this.name);
  }
  get exists() { return files.has(this.uri); }
  get size() { return files.get(this.uri)?.size ?? null; }
  get modificationTime() { return files.get(this.uri)?.modifiedAt ?? null; }
  get lastModified() { return files.get(this.uri)?.modifiedAt ?? null; }
  async copy(destination) {
    files.set(destination.uri, { ...files.get(this.uri), modifiedAt: Date.now() });
  }
  delete() {
    deleted.push(this.uri);
    files.delete(this.uri);
  }
}

function loadMediaStorage() {
  const filename = path.resolve(__dirname, "../src/lib/nightMediaStorage.ts");
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = (name) => {
    if (name === "expo-file-system") return { Directory, File, Paths: { document: "file:///documents" } };
    if (name === "react-native") return { Platform: { OS: "ios" } };
    if (name === "../types/Night") return {};
    return require(name);
  };
  loaded._compile(output, filename);
  return loaded.exports;
}

const media = loadMediaStorage();

test.beforeEach(() => {
  files.clear();
  deleted.length = 0;
  media.discardAllStagedNightMedia();
});

test("photos and voice notes copy into managed directories and persist only safe filenames", async () => {
  files.set("file:///cache/camera.jpg", { size: 1200, modifiedAt: Date.now() });
  files.set("file:///cache/voice.m4a", { size: 4600, modifiedAt: Date.now() });

  const photoName = await media.stageNightPhoto("file:///cache/camera.jpg");
  const voiceName = await media.stageNightVoiceNote("file:///cache/voice.m4a");

  assert.equal(media.isManagedNightMediaFileName(photoName), true);
  assert.equal(media.isManagedNightMediaFileName(voiceName), true);
  assert.equal(photoName.includes("/"), false);
  assert.equal(voiceName.includes("/"), false);
  assert.equal(media.resolveNightPhotoUri(photoName), `file:///documents/night-photos/${photoName}`);
  assert.equal(media.resolveNightVoiceNoteUri(voiceName), `file:///documents/night-audio/${voiceName}`);
  assert.equal(await media.getNightMediaSize({ photos: [photoName], voiceNotes: [{ fileName: voiceName }] }), 5800);
});

test("entry removal deletes managed media while preserving unmanaged files", () => {
  files.set("file:///documents/night-photos/keep.jpg", { size: 50, modifiedAt: Date.now() });
  files.set("file:///documents/night-audio/remove.m4a", { size: 100, modifiedAt: Date.now() });
  files.set("file:///other/external.m4a", { size: 100, modifiedAt: Date.now() });

  media.removeManagedPhotos(["keep.jpg", "file:///other/external.jpg"]);
  media.removeManagedVoiceNotes([{ fileName: "remove.m4a" }]);

  assert.deepEqual(deleted, [
    "file:///documents/night-photos/keep.jpg",
    "file:///documents/night-audio/remove.m4a",
  ]);
  assert.equal(files.has("file:///other/external.m4a"), true);
});

test("orphan cleanup skips staged files and only removes unreferenced media older than 24 hours", async () => {
  const now = 2_000_000_000_000;
  const old = now - 24 * 60 * 60 * 1000 - 1;
  const young = now - 60_000;
  files.set("file:///documents/night-photos/saved.jpg", { size: 1, modifiedAt: old });
  files.set("file:///documents/night-photos/orphan.jpg", { size: 2, modifiedAt: old });
  files.set("file:///documents/night-photos/young.jpg", { size: 3, modifiedAt: young });
  files.set("file:///documents/night-audio/saved.m4a", { size: 4, modifiedAt: old });
  files.set("file:///documents/night-audio/orphan.m4a", { size: 5, modifiedAt: old });
  files.set("file:///cache/staged.jpg", { size: 6, modifiedAt: young });
  const stagedName = await media.stageNightPhoto("file:///cache/staged.jpg");

  assert.deepEqual(await media.cleanupOrphanedNightMedia([{
    photos: ["saved.jpg"],
    voiceNotes: [{ fileName: "saved.m4a" }],
  }], now), []);
  assert.equal(files.has(`file:///documents/night-photos/${stagedName}`), true);

  media.discardStagedNightMedia(stagedName, "photo");
  const unregisterForm = media.registerNightForm();
  assert.deepEqual(await media.cleanupOrphanedNightMedia([], now), []);
  unregisterForm();
  const removed = await media.cleanupOrphanedNightMedia([{
    photos: ["saved.jpg"],
    voiceNotes: [{ fileName: "saved.m4a" }],
  }], now);
  assert.deepEqual(removed.sort(), ["photo/orphan.jpg", "voice/orphan.m4a"]);
  assert.equal(files.has("file:///documents/night-photos/saved.jpg"), true);
  assert.equal(files.has("file:///documents/night-photos/young.jpg"), true);
  assert.equal(files.has("file:///documents/night-audio/saved.m4a"), true);
});

test("unsafe names cannot be resolved into the managed media directories", () => {
  assert.throws(() => media.resolveNightPhotoUri("../private.jpg"), /Invalid managed media filename/);
  assert.throws(() => media.resolveNightVoiceNoteUri("file:///private/recording.m4a"), /Invalid managed media filename/);
});
