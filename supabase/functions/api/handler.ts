import { events, venues } from "../../../shared/src/data/mockData.ts";
import { createSubmittedProvider } from "../../../shared/src/providers/submitted/index.ts";
import type { EventProvider } from "../../../shared/src/providers/types.ts";
import { isLikelySameEvent } from "../../../shared/src/services/deduplication.ts";
import {
  EventQueryError,
  ProviderError,
  createEventService,
  type EventSearchResult,
} from "../../../shared/src/services/events.ts";
import { GeocodingError, GeocodingQueryError, searchCities } from "../../../shared/src/services/geocoding.ts";
import { getStats } from "../../../shared/src/services/stats.ts";
import {
  SubmissionValidationError,
  validateSubmissionChange,
  validateSubmissionInput,
} from "../../../shared/src/services/submissions.ts";
import type {
  AsyncSubmissionStore,
  Submission,
  SubmissionStatus,
  SubmissionStore,
} from "../../../shared/src/submissions/store.ts";
import type { EventEntry, EventSubmissionInput } from "../../../shared/src/types/index.ts";

type EventService = ReturnType<typeof createEventService>;

export type ApiHandlerOptions = {
  store: AsyncSubmissionStore;
  ticketmasterProvider: EventProvider;
  adminToken?: string;
  consumeRateLimit: (
    bucket: string,
    windowSeconds: number,
    maximumRequests: number,
  ) => Promise<boolean>;
  eventServiceFactory?: () => Promise<EventService>;
};

const exposedHeaders = "X-Page, X-Total-Pages, X-Total-Elements, X-Provider-Errors";

function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "application/json");
  responseHeaders.set("Access-Control-Allow-Origin", "*");
  responseHeaders.set("Access-Control-Expose-Headers", exposedHeaders);
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}

function apiPath(url: URL): string {
  const index = url.pathname.indexOf("/api/");
  return index >= 0 ? url.pathname.slice(index + 4) : url.pathname.replace(/^\/+/, "/");
}

function queryObject(url: URL): Record<string, unknown> {
  const query: Record<string, unknown> = {};
  for (const key of new Set(url.searchParams.keys())) {
    const values = url.searchParams.getAll(key);
    query[key] = values.length === 1 ? values[0] : values;
  }
  return query;
}

async function body(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new SubmissionValidationError("Request body must be valid JSON.");
  }
}

function shiftDate(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function snapshotStore(submissions: Submission[]): SubmissionStore {
  const unavailable = (): never => {
    throw new Error("Submission snapshot is read-only.");
  };
  return {
    create: unavailable,
    get: (id) => submissions.find((item) => item.id === id) ?? null,
    list: (status) => status ? submissions.filter((item) => item.status === status) : [...submissions],
    approve: unavailable,
    reject: unavailable,
    updateEvent: unavailable,
    remove: unavailable,
  };
}

async function isAdmin(request: Request, configuredToken: string | undefined): Promise<Response | null> {
  if (!configuredToken) return json({ error: "Admin review is not configured." }, 503);
  const match = request.headers.get("authorization")?.match(/^Bearer (.+)$/);
  if (!match) return json({ error: "Admin authorization required." }, 401);
  const encoder = new TextEncoder();
  const [expected, supplied] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(configuredToken)),
    crypto.subtle.digest("SHA-256", encoder.encode(match[1])),
  ]);
  const expectedBytes = new Uint8Array(expected);
  const suppliedBytes = new Uint8Array(supplied);
  let difference = expectedBytes.length ^ suppliedBytes.length;
  for (let index = 0; index < expectedBytes.length; index++) {
    difference |= expectedBytes[index] ^ suppliedBytes[index];
  }
  return difference === 0 ? null : json({ error: "Admin authorization required." }, 401);
}

function eventError(error: unknown): Response {
  if (error instanceof EventQueryError) return json({ error: error.message }, 400);
  if (error instanceof ProviderError) {
    console.error("Event request failed", {
      kind: error.kind,
      statusCode: error.statusCode,
      upstreamStatus: error.upstreamStatus,
    });
    return json({ error: error.message }, error.statusCode);
  }
  console.error("Event request failed", { kind: "internal" });
  return json({ error: "Event search is temporarily unavailable." }, 500);
}

function eventHeaders(page: EventSearchResult): Headers {
  const headers = new Headers();
  headers.set("X-Page", String(page.page));
  headers.set("X-Total-Pages", String(page.totalPages));
  headers.set("X-Total-Elements", String(page.totalElements));
  if (page.providerErrors.length) headers.set("X-Provider-Errors", page.providerErrors.join(","));
  return headers;
}

function ipBucket(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")
    ?.split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .at(-1);
  return forwarded || request.headers.get("cf-connecting-ip")?.trim() || "unknown";
}

export function createApiHandler(options: ApiHandlerOptions) {
  const eventService = async () => {
    if (options.eventServiceFactory) return options.eventServiceFactory();
    const approved = await options.store.list("approved");
    return createEventService([
      options.ticketmasterProvider,
      createSubmittedProvider(snapshotStore(approved)),
    ]);
  };

  return async function handler(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = apiPath(url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "authorization, content-type",
          "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
          "Access-Control-Expose-Headers": exposedHeaders,
        },
      });
    }

    try {
      if (request.method === "GET" && (path === "/health" || path === "/")) {
        return json({ status: "ok", service: "raveorb-backend" });
      }

      if (request.method === "GET" && path === "/locations/search") {
        if (!await options.consumeRateLimit(`read:${ipBucket(request)}`, 10 * 60, 120)) {
          return json({ error: "Too many requests. Please try again later." }, 429);
        }
        const values = url.searchParams.getAll("q");
        if (values.length !== 1) {
          return json({ error: "Enter a city name between 2 and 80 characters." }, 400);
        }
        try {
          return json(await searchCities(values[0]), 200, { "Cache-Control": "public, max-age=86400" });
        } catch (error) {
          if (error instanceof GeocodingQueryError) return json({ error: error.message }, 400);
          if (error instanceof GeocodingError) {
            console.error("City search request failed", { kind: error.kind });
            return json({ error: error.message }, 502);
          }
          throw error;
        }
      }

      if (request.method === "GET" && path === "/events") {
        if (!await options.consumeRateLimit(`read:${ipBucket(request)}`, 10 * 60, 120)) {
          return json({ error: "Too many requests. Please try again later." }, 429);
        }
        try {
          const service = await eventService();
          const page = await service.searchEvents(service.parseEventSearchQuery(queryObject(url)));
          const headers = eventHeaders(page);
          headers.set("Cache-Control", "public, max-age=60");
          return json(page.events, 200, headers);
        } catch (error) {
          return eventError(error);
        }
      }

      if (request.method === "GET" && path.startsWith("/events/")) {
        try {
          const id = decodeURIComponent(path.slice("/events/".length));
          const event = await (await eventService()).getEventById(id);
          return event ? json(event) : json({ error: "Event not found" }, 404);
        } catch (error) {
          return eventError(error);
        }
      }

      if (request.method === "POST" && path === "/submissions") {
        const input = validateSubmissionInput(await body(request));
        if (!await options.consumeRateLimit(`submissions:${ipBucket(request)}`, 60 * 60, 5)) {
          return json({ error: "Too many submissions. Please try again later." }, 429);
        }
        const submission = await options.store.create(input as EventSubmissionInput);
        return json({ id: submission.id, status: "pending" }, 201);
      }

      if (path.startsWith("/admin/")) {
        const authError = await isAdmin(request, options.adminToken);
        if (authError) return authError;
      }

      if (request.method === "GET" && path === "/admin/submissions") {
        const values = url.searchParams.getAll("status");
        if (values.length > 1) {
          return json({ error: "status must be pending, approved, or rejected." }, 400);
        }
        const rawStatus = values[0] ?? "pending";
        if (!["pending", "approved", "rejected"].includes(rawStatus)) {
          return json({ error: "status must be pending, approved, or rejected." }, 400);
        }
        const submissions = await options.store.list(rawStatus as SubmissionStatus);
        if (rawStatus !== "pending" || !submissions.length || !options.ticketmasterProvider.isConfigured()) {
          return json(submissions);
        }
        try {
          const service = await eventService();
          const searches = new Map<string, Promise<EventEntry[]>>();
          for (const submission of submissions) {
            const key = `${submission.date}|${submission.city}|${submission.countryCode}`;
            if (!searches.has(key)) {
              const query = service.parseEventSearchQuery({
                city: submission.city,
                countryCode: submission.countryCode,
                startDate: shiftDate(submission.date, -1),
                endDate: shiftDate(submission.date, 1),
                page: "0",
                size: "50",
              });
              searches.set(key, options.ticketmasterProvider.search(query).then((page) => page.events));
            }
          }
          const pages = new Map<string, EventEntry[]>();
          await Promise.all([...searches].map(async ([key, result]) => pages.set(key, await result)));
          return json(submissions.map((submission) => {
            const candidate: EventEntry = {
              id: `submitted-${submission.id}`,
              source: "submitted",
              title: submission.title,
              type: submission.style === "Festival" ? "festival" : "rave",
              venueId: `submitted-${submission.id}`,
              venueName: submission.venueName,
              city: submission.city,
              countryCode: submission.countryCode,
              province: submission.region,
              latitude: submission.latitude,
              longitude: submission.longitude,
              date: submission.date,
              startTime: submission.startTime,
              endTime: submission.endTime,
              timezone: submission.timezone,
              artists: submission.artists,
              genres: [submission.style],
              description: submission.description,
            };
            const possibleDuplicates = pages
              .get(`${submission.date}|${submission.city}|${submission.countryCode}`)!
              .flatMap((event) => {
                const result = isLikelySameEvent(candidate, event);
                return result.match
                  ? [{ id: event.id, title: event.title, venueName: event.venueName, score: result.score }]
                  : [];
              });
            return { ...submission, possibleDuplicates };
          }));
        } catch (error) {
          return eventError(error);
        }
      }

      const adminSubmission = /^\/admin\/submissions\/([^/]+)$/.exec(path);
      if (adminSubmission && request.method === "DELETE") {
        return await options.store.remove(decodeURIComponent(adminSubmission[1]))
          ? new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*" } })
          : json({ error: "Submission not found." }, 404);
      }

      const adminAction = /^\/admin\/submissions\/([^/]+)\/(approve|reject|event)$/.exec(path);
      if (adminAction) {
        const id = decodeURIComponent(adminAction[1]);
        if (adminAction[2] === "approve" && request.method === "POST") {
          const submission = await options.store.approve(id);
          return submission ? json(submission) : json({ error: "Submission not found." }, 404);
        }
        if (adminAction[2] === "reject" && request.method === "POST") {
          const input = await body(request);
          const reason = typeof input === "object" && input !== null && "reason" in input
            ? (input as { reason?: unknown }).reason
            : undefined;
          if (reason !== undefined && (typeof reason !== "string" || reason.length > 500)) {
            return json({ error: "reason must be text of 500 characters or fewer." }, 400);
          }
          const submission = await options.store.reject(id, typeof reason === "string" ? reason.trim() : undefined);
          return submission ? json(submission) : json({ error: "Submission not found." }, 404);
        }
        if (adminAction[2] === "event" && request.method === "PATCH") {
          const current = await options.store.get(id);
          if (!current) return json({ error: "Submission not found." }, 404);
          if (current.status !== "approved") {
            return json({ error: "Only approved submissions can be changed." }, 409);
          }
          const changed = await options.store.updateEvent(id, validateSubmissionChange(await body(request), current));
          return changed
            ? json(changed)
            : json({ error: "Submission is no longer approved." }, 409);
        }
      }

      if (request.method === "GET" && path === "/venues") return json(venues);
      if (request.method === "GET" && path.startsWith("/venues/")) {
        const venue = venues.find((item) => item.id === decodeURIComponent(path.slice("/venues/".length)));
        return venue ? json(venue) : json({ error: "Venue not found" }, 404);
      }
      if (request.method === "GET" && path === "/stats") return json(getStats(events));
      return json({ error: "Route not found" }, 404);
    } catch (error) {
      if (error instanceof SubmissionValidationError) {
        return json({ error: error.message }, 400);
      }
      console.error("Unhandled API error", error);
      return json({ error: "Internal server error" }, 500);
    }
  };
}
