import type { NightFriend, NightInput } from "../types/Night";
import { nightsStorage } from "./nightsStorage";
import { eventStatusStorage } from "./eventStatusStorage";
import { beaconStorage } from "./beaconStorage";
import { createSampleEvent, sampleEventStorage } from "./sampleEvent";

function friend(id: string, firstName: string): NightFriend {
  return { id, firstName, lastName: "", phone: "", instagram: "", email: "" };
}

const samples: NightInput[] = [
  { date: "2026-01-09", eventName: "[Sample] Winter Frequencies", venueName: "The Lantern", city: "Toronto", artistsSeen: ["Nova Echo", "Glass Current"], friends: [friend("sample-friend-sam", "Sam"), friend("sample-friend-alex", "Alex")], rating: 5, cost: 65, currency: "CAD", favoriteMoments: [{ id: "sample-moment-1", text: "The room lit up for the final track." }], notes: [], consumables: [], voiceNotes: [], photos: [] },
  { date: "2026-01-18", eventName: "[Sample] Sunday Afterglow", venueName: "Le Passage", city: "Montreal", artistsSeen: ["Nova Echo b2b Lunar Phase"], friends: [friend("sample-friend-sam", "Sam"), friend("sample-friend-maya", "Maya")], rating: 4, cost: 45, currency: "CAD", favoriteMoments: [{ id: "sample-moment-2", text: "Dancing through the closing set." }], notes: [], consumables: [], voiceNotes: [], photos: [] },
  { date: "2026-03-14", eventName: "[Sample] Neon Assembly", venueName: "The Lantern", city: "Toronto", artistsSeen: ["Lunar Phase", "Static Bloom"], friends: [friend("sample-friend-alex", "Alex")], rating: 4, cost: 55, currency: "CAD", favoriteMoments: [{ id: "sample-moment-3", text: "A surprise remix brought everyone together." }], notes: [], consumables: [], voiceNotes: [], photos: [] },
  { date: "2026-04-24", eventName: "[Sample] Spring Circuit", venueName: "La Vague", city: "Montreal", artistsSeen: ["Glass Current", "Nova Echo"], friends: [friend("sample-friend-maya", "Maya"), friend("sample-friend-jordan", "Jordan")], rating: 5, cost: 42, currency: "USD", favoriteMoments: [{ id: "sample-moment-4", text: "The first sunrise on the terrace." }], notes: [], consumables: [], voiceNotes: [], photos: [] },
  { date: "2026-05-30", eventName: "[Sample] City Pulse", venueName: "Warehouse North", city: "Toronto", artistsSeen: ["Static Bloom", "Silver Lines"], friends: [friend("sample-friend-jordan", "Jordan"), friend("sample-friend-sam", "Sam")], rating: 3, cost: 70, currency: "CAD", favoriteMoments: [{ id: "sample-moment-5", text: "Finding a new favourite artist." }], notes: [], consumables: [], voiceNotes: [], photos: [] },
  { date: "2026-07-11", eventName: "[Sample] Summer Signals", venueName: "La Vague", city: "Montreal", artistsSeen: ["Lunar Phase", "Silver Lines"], friends: [friend("sample-friend-maya", "Maya")], rating: 5, cost: 58, currency: "USD", favoriteMoments: [{ id: "sample-moment-6", text: "The crowd singing along outside." }], notes: [], consumables: [], voiceNotes: [], photos: [] },
  { date: "2026-09-19", eventName: "[Sample] Midnight Transit", venueName: "Warehouse North", city: "Toronto", artistsSeen: ["Nova Echo", "Static Bloom"], friends: [friend("sample-friend-alex", "Alex"), friend("sample-friend-jordan", "Jordan")], rating: 4, cost: 60, currency: "CAD", favoriteMoments: [{ id: "sample-moment-7", text: "Meeting friends on the dance floor." }], notes: [], consumables: [], voiceNotes: [], photos: [] },
  { date: "2026-11-07", eventName: "[Sample] Northern Lights", venueName: "Le Passage", city: "Montreal", artistsSeen: ["Glass Current", "Lunar Phase"], friends: [friend("sample-friend-sam", "Sam"), friend("sample-friend-maya", "Maya")], rating: 5, cost: 48, currency: "CAD", favoriteMoments: [{ id: "sample-moment-8", text: "The last track of the night." }], notes: [], consumables: [], voiceNotes: [], photos: [] },
];

export async function loadSampleNights(): Promise<void> {
  for (const sample of samples) await nightsStorage.create(sample);
  await removeSampleEvent();
  const event = createSampleEvent();
  await sampleEventStorage.set(event);
  await eventStatusStorage.set(event.id, "going", event);
}

async function removeSampleEvent(): Promise<void> {
  const event = await sampleEventStorage.get();
  if (!event) return;
  await eventStatusStorage.remove(event.id);
  await beaconStorage.remove(event.id);
  await sampleEventStorage.remove();
}

export async function removeSampleNights(): Promise<void> {
  const nights = await nightsStorage.list();
  for (const night of nights) {
    if (night.eventName.startsWith("[Sample]")) await nightsStorage.remove(night.id);
  }
  await removeSampleEvent();
}
