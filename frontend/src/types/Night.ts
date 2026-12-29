export type CurrencyCode = "CAD" | "USD" | "EUR";

export type NightFriend = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  instagram: string;
  email: string;
};

export type NightTextEntry = {
  id: string;
  text: string;
};

export type ConsumableCategory = "food" | "alcohol" | "cigarettes" | "drugs" | "other";

export type NightConsumable = {
  id: string;
  category: ConsumableCategory;
  item: string;
  amount: string;
  time: string;
  notes: string;
};

export type NightVoiceNote = {
  id: string;
  fileName: string;
  source: "recorded" | "imported";
  durationMs: number;
  createdAt: string;
  title?: string;
};

export type Night = {
  id: string;
  sourceEventId?: string;
  date: string;
  eventName: string;
  venueName: string;
  city: string;
  artistsSeen: string[];
  friends: NightFriend[];
  rating: number;
  cost: number;
  currency: CurrencyCode;
  notes: NightTextEntry[];
  favoriteMoments: NightTextEntry[];
  consumables: NightConsumable[];
  voiceNotes: NightVoiceNote[];
  photos: string[];
  createdAt: string;
  updatedAt: string;
};

export type NightInput = Omit<Night, "id" | "createdAt" | "updatedAt">;

export type NightsPayload = {
  schemaVersion: number;
  nights: Night[];
};
