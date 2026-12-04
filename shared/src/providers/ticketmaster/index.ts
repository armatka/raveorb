import { EventQueryError, type EventProvider } from "../types.ts";
import { readSecret } from "../../runtime/env.ts";
import {
  getTicketmasterEvent,
  searchTicketmasterEvents,
  type TicketmasterCache,
} from "./client.ts";

export function createTicketmasterProvider(cache?: TicketmasterCache): EventProvider {
  return {
    id: "ticketmaster",
    displayName: "Ticketmaster",
    isConfigured: () => Boolean(readSecret("TICKETMASTER_API_KEY")?.trim()),
    queryKeys: ["classificationName", "genreId", "genre", "type"],
    parseQuery(value) {
      const classificationName = value("classificationName") ?? "Music";
      const genreId = value("genreId");
      const type = value("type");
      if (type && !["festival", "rave", "concert", "club"].includes(type)) {
        throw new EventQueryError("type is not supported.");
      }
      const genre = value("genre");
      return {
        classificationName,
        ...(genreId ? { genreId } : {}),
        ...(type ? { type } : {}),
        ...(genre ? { genre } : {}),
      };
    },
    search: (query) => searchTicketmasterEvents(query, cache),
    getById: (id) => getTicketmasterEvent(id, cache),
  };
}

export const ticketmasterProvider = createTicketmasterProvider();
