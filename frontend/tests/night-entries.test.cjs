const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const test = require("node:test");
const ts = require("typescript");

const filename = path.resolve(__dirname, "../src/lib/nightEntries.ts");
const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const loaded = new Module(filename, module);
loaded._compile(output, filename);
const { isConsumableCategory, normalizeConsumableDrafts, normalizeTextEntries } = loaded.exports;

test("text lists trim text, discard blank entries and preserve stable IDs", () => {
  assert.deepEqual(normalizeTextEntries([
    { id: "keep", text: "  remember this  " },
    { id: "blank", text: "  " },
  ]), [{ id: "keep", text: "remember this" }]);
});

test("consumable categories are constrained and category-only cards remain valid", () => {
  for (const category of ["food", "alcohol", "cigarettes", "drugs", "other"]) {
    assert.equal(isConsumableCategory(category), true);
  }
  assert.equal(isConsumableCategory("medicine"), false);
  assert.deepEqual(normalizeConsumableDrafts([
    { id: "category-only", category: "food", item: "", amount: "", time: "", notes: "" },
    { id: "empty", category: "", item: "", amount: "", time: "", notes: "" },
  ]), {
    entries: [{ id: "category-only", category: "food", item: "", amount: "", time: "", notes: "" }],
    invalid: false,
  });
});

test("consumable details require a category and retain free-text amount and time", () => {
  assert.deepEqual(normalizeConsumableDrafts([
    { id: "valid", category: "other", item: "item", amount: "a handful", time: "after midnight", notes: "private" },
    { id: "missing-category", category: "", item: "details", amount: "", time: "", notes: "" },
  ]), {
    entries: [{ id: "valid", category: "other", item: "item", amount: "a handful", time: "after midnight", notes: "private" }],
    invalid: true,
  });
});
