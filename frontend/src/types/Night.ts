export type CurrencyCode = "CAD" | "USD" | "EUR";

export type NightFriend = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  instagram: string;
  email: string;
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
  notes: string;
  favoriteMoment: string;
  photos: string[];
  createdAt: string;
  updatedAt: string;
};

export type NightInput = Omit<Night, "id" | "createdAt" | "updatedAt">;
