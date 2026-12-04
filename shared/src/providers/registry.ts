import { ticketmasterProvider } from "./ticketmaster/index.ts";
import type { EventProvider } from "./types.ts";

export const providers: EventProvider[] = [ticketmasterProvider];
