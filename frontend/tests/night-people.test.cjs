const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");

const filename = path.resolve(__dirname, "../src/lib/nightPeople.ts");
const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = new Module(filename, module);
loaded._compile(output, filename);
const {
  addArtist,
  distinctFriends,
  friendFormName,
  friendHasIdentity,
  friendMatchKey,
  isEmptyFriend,
  isValidEmail,
  normalizeInstagram,
} = loaded.exports;

function friend(id, firstName = "", extra = {}) {
  return { id, firstName, lastName: "", phone: "", instagram: "", email: "", ...extra };
}

test("artists are trimmed and exact duplicates are ignored case-insensitively", () => {
  assert.deepEqual(addArtist(["ARTBAT"], "  Charlotte de Witte "), {
    artists: ["ARTBAT", "Charlotte de Witte"],
    added: true,
  });
  assert.deepEqual(addArtist(["ARTBAT"], " artbat "), { artists: ["ARTBAT"], added: false });
  assert.deepEqual(addArtist(["ARTBAT"], "   "), { artists: ["ARTBAT"], added: false });
});

test("friend identity prefers Instagram and otherwise uses normalized names", () => {
  assert.equal(friendMatchKey(friend("a", "Alex", { lastName: "River", instagram: "@NightAlex" })), "nightalex");
  assert.equal(friendMatchKey(friend("b", "Alex", { lastName: "River" })), "alex river");
  assert.equal(friendMatchKey(friend("c", "Alex")), "alex");
});

test("friend suggestions deduplicate by match key and preserve the first contact", () => {
  const first = friend("one", "Alex", { instagram: "nightalex", email: "one@example.test" });
  const second = friend("two", "Other", { instagram: "@NightAlex", email: "two@example.test" });
  assert.deepEqual(distinctFriends([first, second]), [first]);
});

test("Instagram, email, empty cards, and form summaries normalize predictably", () => {
  const empty = friend("empty");
  assert.equal(normalizeInstagram("  @@nightalex "), "nightalex");
  assert.equal(isEmptyFriend(empty), true);
  assert.equal(isEmptyFriend({ ...empty, phone: "123" }), false);
  assert.equal(isValidEmail(""), true);
  assert.equal(isValidEmail("alex@example.test"), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(friendFormName(friend("ig", "", { instagram: "@nightalex" })), "@nightalex");
  assert.equal(friendHasIdentity(friend("named", "Alex")), true);
  assert.equal(friendHasIdentity(friend("handle", "", { instagram: "@nightalex" })), true);
  assert.equal(friendHasIdentity(friend("contact", "", { email: "alex@example.test" })), false);
});
