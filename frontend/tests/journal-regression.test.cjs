const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");

let stored = null;
let writes = [];
let storageFails = false;
const deletedPhotos = [];
const copiedPhotos = [];
const values = new Map();

const asyncStorage = {
  async getItem(key) {
    if (storageFails) throw new Error("Storage unavailable");
    return key === "raveorb.nights.v1" ? stored : values.get(key) ?? null;
  },
  async setItem(key, value) {
    if (storageFails) throw new Error("Storage unavailable");
    writes.push([key, value]);
    if (key === "raveorb.nights.v1") stored = value;
    else values.set(key, value);
  },
  async removeItem(key) {
    if (storageFails) throw new Error("Storage unavailable");
    values.delete(key);
  },
};

class Directory {
  constructor(...parts) {
    this.uri = `${parts[0]}/${parts.at(-1)}`;
  }
  create() {}
  get exists() { return true; }
}

class File {
  constructor(...parts) {
    this.uri = parts.length === 1 ? parts[0] : `${parts[0].uri}/${parts[1]}`;
    this.name = decodeURIComponent(this.uri.split("/").at(-1) ?? "");
    this.extension = path.extname(this.name);
    this.exists = true;
    this.size = 0;
    this.modificationTime = Date.now();
    this.lastModified = Date.now();
  }
  async copy(destination) { copiedPhotos.push([this.uri, destination.uri]); }
  delete() { deletedPhotos.push(this.uri); }
}

function loadTypeScript(relativePath) {
  const filename = path.resolve(__dirname, "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = (name) => {
    if (name === "@react-native-async-storage/async-storage") return asyncStorage;
    if (name === "expo-file-system") return { Directory, File, Paths: { document: "file:///documents" } };
    if (name === "react-native") return { Platform: { OS: "ios" } };
    if (name === "./nightPeople") return loadTypeScript("src/lib/nightPeople.ts");
    if (name === "./nightMediaStorage") return loadTypeScript("src/lib/nightMediaStorage.ts");
    if (name === "./eventChanges") return loadTypeScript("src/lib/eventChanges.ts");
    return require(name);
  };
  loaded._compile(output, filename);
  return loaded.exports;
}

function loadNightsStorage() {
  return loadTypeScript("src/lib/nightsStorage.ts").nightsStorage;
}

const nightPeople = loadTypeScript("src/lib/nightPeople.ts");
const nightsStorage = loadNightsStorage();
const mediaStorage = loadTypeScript("src/lib/nightMediaStorage.ts");
const { calculateNightStats } = loadTypeScript("src/lib/nightStats.ts");
const { eventStatusStorage } = loadTypeScript("src/lib/eventStatusStorage.ts");

function legacyNight(overrides = {}) {
  return {
    id: "night-1", date: "2026-03-20", eventName: "Example", venueName: "Venue", city: "City",
    artistsSeen: [" Artist "], friends: [{ id: "friend-1", firstName: "Friend", lastName: "", phone: "", instagram: "", email: "" }],
    rating: 4, cost: 25, currency: "CAD", notes: "Notes", favoriteMoment: "Moment",
    photos: ["file:///documents/night-photos/one.jpg", "file:///cache/legacy.jpg"],
    createdAt: "2026-03-20T00:00:00.000Z", updatedAt: "2026-03-20T00:00:00.000Z",
    ...overrides,
  };
}

function currentNight(overrides = {}) {
  return {
    id: "night-1", date: "2026-03-20", eventName: "Example", venueName: "Venue", city: "City",
    artistsSeen: ["Artist"], friends: [{ id: "friend-1", firstName: "Friend", lastName: "", phone: "", instagram: "", email: "" }],
    rating: 4, cost: 25, currency: "CAD",
    notes: [{ id: "note-1", text: "Notes" }],
    favoriteMoments: [{ id: "moment-1", text: "Moment" }],
    consumables: [],
    voiceNotes: [],
    photos: ["one.jpg"],
    createdAt: "2026-03-20T00:00:00.000Z", updatedAt: "2026-03-20T00:00:00.000Z",
    ...overrides,
  };
}

function versioned(nights) {
  return JSON.stringify({ schemaVersion: 2, nights });
}

test.beforeEach(() => {
  stored = null;
  values.clear();
  writes = [];
  storageFails = false;
  deletedPhotos.length = 0;
  copiedPhotos.length = 0;
});

test("unversioned legacy records migrate once with stable IDs and relative photo filenames", async () => {
  const legacy = legacyNight({ sourceEventId: "event-1", friends: [" Jeremy Smith "] });
  delete legacy.currency;
  const raw = JSON.stringify([legacy, legacyNight({ id: "night-2", currency: "EUR", photos: [] })]);
  stored = raw;

  const result = await nightsStorage.list();
  const migrated = result.find((item) => item.id === "night-1");
  assert.equal(migrated.currency, "USD");
  assert.equal(migrated.sourceEventId, "event-1");
  assert.equal(migrated.friends[0].firstName, " Jeremy Smith ");
  assert.ok(migrated.friends[0].id.startsWith("friend-"));
  assert.deepEqual(migrated.notes, [{ id: migrated.notes[0].id, text: "Notes" }]);
  assert.deepEqual(migrated.favoriteMoments, [{ id: migrated.favoriteMoments[0].id, text: "Moment" }]);
  assert.deepEqual(migrated.consumables, []);
  assert.deepEqual(migrated.voiceNotes, []);
  assert.equal(migrated.photos[0], "one.jpg");
  assert.match(migrated.photos[1], /\.jpg$/);
  assert.equal(copiedPhotos.length, 1);
  assert.equal(copiedPhotos[0][0], "file:///cache/legacy.jpg");
  assert.equal(copiedPhotos[0][1], `file:///documents/night-photos/${migrated.photos[1]}`);

  const payload = JSON.parse(stored);
  assert.equal(payload.schemaVersion, 2);
  assert.equal(payload.nights.length, 2);
  assert.equal(JSON.parse(writes[0][1]).raw, raw);
  assert.equal(JSON.parse(writes[0][1]).fromSchemaVersion, 0);
  assert.ok(JSON.parse(writes[0][1]).createdAt);
  assert.equal(writes[0][0], "raveorb.nights.v1.backup-pre-migration");

  const ids = [migrated.friends[0].id, migrated.notes[0].id, migrated.favoriteMoments[0].id];
  const reread = await nightsStorage.list();
  assert.deepEqual([
    reread.find((item) => item.id === "night-1").friends[0].id,
    reread.find((item) => item.id === "night-1").notes[0].id,
    reread.find((item) => item.id === "night-1").favoriteMoments[0].id,
  ], ids);
});

test("a validated read on the next launch removes both migration backup keys", async () => {
  stored = JSON.stringify([legacyNight({ friends: ["Jeremy"] })]);
  values.set("raveorb.nights.v1.backup-pre-friends", "legacy-friends-backup");
  await nightsStorage.list();

  assert.ok(values.has("raveorb.nights.v1.backup-pre-migration"));
  assert.equal(values.get("raveorb.nights.v1.backup-pre-friends"), "legacy-friends-backup");
  await nightsStorage.list();
  assert.ok(values.has("raveorb.nights.v1.backup-pre-migration"));
  assert.equal(values.get("raveorb.nights.v1.backup-pre-friends"), "legacy-friends-backup");

  await loadNightsStorage().list();
  assert.equal(values.has("raveorb.nights.v1.backup-pre-migration"), false);
  assert.equal(values.has("raveorb.nights.v1.backup-pre-friends"), false);
});

test("an existing pre-migration backup is preserved rather than overwritten", async () => {
  const existing = JSON.stringify({ fromSchemaVersion: 0, createdAt: "older", raw: "older raw" });
  values.set("raveorb.nights.v1.backup-pre-migration", existing);
  stored = JSON.stringify([legacyNight()]);
  await nightsStorage.list();
  assert.equal(values.get("raveorb.nights.v1.backup-pre-migration"), existing);
});

test("versioned payloads round-trip structured entries and voice-note metadata", async () => {
  const input = {
    ...currentNight(),
    notes: [{ id: "note-a", text: "first" }, { id: "note-b", text: "second" }],
    favoriteMoments: [{ id: "moment-a", text: "first moment" }],
    consumables: [{ id: "food-a", category: "food", item: "", amount: "", time: "", notes: "" }],
    voiceNotes: [{ id: "voice-a", fileName: "voice-a.m4a", source: "recorded", durationMs: 1200, createdAt: "2026-03-20T00:00:00.000Z" }],
  };
  stored = versioned([input]);

  const result = await nightsStorage.list();
  assert.deepEqual(result[0], input);
  assert.deepEqual(JSON.parse(stored), { schemaVersion: 2, nights: [input] });
  assert.deepEqual(writes, []);
});

test("managed photo filenames resolve relative to the app document directory", () => {
  assert.equal(mediaStorage.resolveNightPhotoUri("one.jpg"), "file:///documents/night-photos/one.jpg");
  assert.throws(() => mediaStorage.resolveNightPhotoUri("../outside.jpg"), /Invalid managed media filename/);
});

test("schema 1 absolute photo URIs migrate once to schema 2 relative filenames", async () => {
  const legacyCurrent = currentNight({
    photos: ["file:///documents/night-photos/kept.jpg", "file:///cache/camera.jpg"],
  });
  stored = JSON.stringify({ schemaVersion: 1, nights: [legacyCurrent] });

  const migrated = await nightsStorage.list();
  assert.equal(migrated[0].photos[0], "kept.jpg");
  assert.match(migrated[0].photos[1], /\.jpg$/);
  assert.equal(JSON.parse(stored).schemaVersion, 2);
  assert.equal(JSON.parse(writes[0][1]).fromSchemaVersion, 1);
  assert.equal(JSON.parse(writes[0][1]).raw, JSON.stringify({ schemaVersion: 1, nights: [legacyCurrent] }));
  assert.equal(copiedPhotos[0][1], `file:///documents/night-photos/${migrated[0].photos[1]}`);
});

test("malformed and unsupported versioned data is never rewritten", async () => {
  const originals = [
    "{",
    JSON.stringify([legacyNight({ currency: "GBP" })]),
    JSON.stringify({ schemaVersion: 3, nights: [] }),
    versioned([currentNight({ consumables: [{ id: "bad", category: "unknown", item: "", amount: "", time: "", notes: "" }] })]),
    versioned([currentNight({ photos: ["file:///private/photo.jpg"] })]),
    versioned([currentNight({ voiceNotes: [{ id: "v", fileName: "file:///private/voice.m4a", source: "recorded", durationMs: 1, createdAt: "now" }] })]),
  ];
  for (const original of originals) {
    stored = original;
    writes = [];
    await assert.rejects(nightsStorage.list());
    assert.equal(stored, original);
    assert.deepEqual(writes, []);
  }
});

test("overlapping legacy reads share one in-flight migration", async () => {
  stored = JSON.stringify([legacyNight({ friends: ["Jeremy"] })]);
  const [listed, found] = await Promise.all([nightsStorage.list(), nightsStorage.get("night-1")]);
  assert.equal(listed[0].friends[0].id, found.friends[0].id);
  assert.equal(writes.filter(([key]) => key === "raveorb.nights.v1").length, 1);
  assert.equal(writes.filter(([key]) => key === "raveorb.nights.v1.backup-pre-migration").length, 1);
});

test("edit preserves creation time and deletes only removed managed media", async () => {
  const original = currentNight({
    sourceEventId: "event-1",
    photos: ["one.jpg", "two.jpg"],
    voiceNotes: [{ id: "voice-1", fileName: "one.m4a", source: "recorded", durationMs: 1200, createdAt: "2026-03-20T00:00:00.000Z" }],
  });
  stored = versioned([original]);
  const updated = await nightsStorage.update(original.id, { ...original, eventName: "Edited", photos: ["two.jpg"], voiceNotes: [] });
  assert.equal(updated.createdAt, original.createdAt);
  assert.equal(updated.sourceEventId, "event-1");
  assert.equal((await nightsStorage.get(original.id)).eventName, "Edited");
  assert.deepEqual(deletedPhotos, ["file:///documents/night-photos/one.jpg", "file:///documents/night-audio/one.m4a"]);
});

test("deleting a Night removes its managed photos and voice notes", async () => {
  const original = currentNight({
    photos: ["one.jpg"],
    voiceNotes: [{ id: "voice-1", fileName: "one.m4a", source: "imported", durationMs: 3000, createdAt: "2026-03-20T00:00:00.000Z" }],
  });
  stored = versioned([original]);
  await nightsStorage.remove(original.id);
  assert.equal(await nightsStorage.get(original.id), null);
  assert.deepEqual(deletedPhotos, ["file:///documents/night-photos/one.jpg", "file:///documents/night-audio/one.m4a"]);
});

test("storage errors propagate to callers", async () => {
  storageFails = true;
  await assert.rejects(nightsStorage.list(), /Storage unavailable/);
  await assert.rejects(nightsStorage.create(currentNight()), /Storage unavailable/);
});

test("mixed currencies are aggregated separately", () => {
  const stats = calculateNightStats([currentNight({ cost: 10 }), currentNight({ id: "2", cost: 20, currency: "USD" }), currentNight({ id: "3", cost: 5 })], null);
  assert.deepEqual(stats.spending.map(({ currency, total }) => ({ currency, total })), [{ currency: "CAD", total: 15 }, { currency: "USD", total: 20 }]);
});

test("event status changes preserve other statuses", async () => {
  values.set("raveorb.event-statuses.v1", JSON.stringify({ first: "going", second: "attended" }));
  await eventStatusStorage.set("first", "interested");
  assert.deepEqual(await eventStatusStorage.list(), { first: "interested", second: "attended" });
});

test("invalid event statuses cannot be silently overwritten", async () => {
  values.set("raveorb.event-statuses.v1", JSON.stringify({ first: "going", second: "unknown" }));
  const original = values.get("raveorb.event-statuses.v1");
  await assert.rejects(eventStatusStorage.set("first", "attended"));
  assert.equal(values.get("raveorb.event-statuses.v1"), original);
  assert.equal(writes.length, 0);
});
