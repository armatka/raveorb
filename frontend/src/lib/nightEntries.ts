import type { ConsumableCategory, NightConsumable, NightTextEntry } from "../types/Night";

export type ConsumableDraft = Omit<NightConsumable, "category"> & {
  category: ConsumableCategory | "";
};

const consumableCategories: ConsumableCategory[] = ["food", "alcohol", "cigarettes", "drugs", "other"];

export function createNightEntryId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeTextEntries(entries: NightTextEntry[]): NightTextEntry[] {
  return entries
    .map(({ id, text }) => ({ id, text: text.trim() }))
    .filter(({ text }) => Boolean(text));
}

export function isConsumableCategory(value: string): value is ConsumableCategory {
  return consumableCategories.includes(value as ConsumableCategory);
}

export function normalizeConsumableDrafts(drafts: ConsumableDraft[]): {
  entries: NightConsumable[];
  invalid: boolean;
} {
  const entries: NightConsumable[] = [];
  let invalid = false;

  for (const draft of drafts) {
    const item = draft.item.trim();
    const amount = draft.amount.trim();
    const time = draft.time.trim();
    const notes = draft.notes.trim();
    const hasContent = Boolean(item || amount || time || notes);

    if (!draft.category) {
      if (hasContent) invalid = true;
      continue;
    }
    if (!isConsumableCategory(draft.category)) {
      invalid = true;
      continue;
    }
    entries.push({ id: draft.id, category: draft.category, item, amount, time, notes });
  }

  return { entries, invalid };
}
