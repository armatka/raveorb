import assert from "node:assert/strict";

import { createEventService } from "../../../shared/src/services/events.ts";
import type { AsyncSubmissionStore, Submission } from "../../../shared/src/submissions/store.ts";
import type { EventProvider } from "../../../shared/src/providers/types.ts";
import { createApiHandler } from "./handler.ts";

function submission(overrides: Partial<Submission> = {}): Submission {
  return {
    id: "c7b1f80a-6a3b-4b42-a1a1-cf0e3bb14e12",
    status: "pending",
    createdAt: "2026-11-27T00:00:00Z",
    title: "Warehouse Night",
    date: "2027-01-10",
    startTime: "22:00",
    endTime: "04:00",
    timezone: "Europe/Paris",
    venueName: "Warehouse",
    address: "1 Example Street",
    city: "Paris",
    region: "",
    countryCode: "FR",
    latitude: 48.8,
    longitude: 2.3,
    artists: ["DJ Example"],
    style: "Techno",
    description: "Techno all night.",
    ...overrides,
  };
}

class MemoryStore implements AsyncSubmissionStore {
  items: Submission[] = [];
  create(input: Parameters<AsyncSubmissionStore["create"]>[0]) {
    const item = submission({ ...input, id: crypto.randomUUID() });
    this.items.push(item);
    return Promise.resolve(item);
  }
  get(id: string) {
    return Promise.resolve(this.items.find((item) => item.id === id) ?? null);
  }
  list(status?: Submission["status"]) {
    return Promise.resolve(this.items.filter((item) => !status || item.status === status));
  }
  async approve(id: string) {
    const item = await this.get(id);
    if (!item) return null;
    item.status = "approved";
    return item;
  }
  async reject(id: string, reason?: string) {
    const item = await this.get(id);
    if (!item) return null;
    item.status = "rejected";
    item.rejectReason = reason;
    return item;
  }
  async updateEvent(id: string, change: Parameters<AsyncSubmissionStore["updateEvent"]>[1]) {
    const item = await this.get(id);
    return item ? Object.assign(item, change) : null;
  }
  remove(id: string) {
    const before = this.items.length;
    this.items = this.items.filter((item) => item.id !== id);
    return Promise.resolve(this.items.length !== before);
  }
}

function provider(): EventProvider {
  return {
    id: "ticketmaster",
    displayName: "Ticketmaster",
    isConfigured: () => true,
    search(query) {
      return Promise.resolve({
        events: [],
        page: query.page,
        totalPages: 3,
        totalElements: 42,
      });
    },
    getById() {
      return Promise.resolve(null);
    },
  };
}

function setup(options: { token?: string; rateLimit?: boolean } = {}) {
  const store = new MemoryStore();
  const ticketmasterProvider = provider();
  const service = createEventService([ticketmasterProvider]);
  const rateChecks: Array<{
    bucket: string;
    windowSeconds: number;
    maximumRequests: number;
  }> = [];
  const handler = createApiHandler({
    store,
    ticketmasterProvider,
    adminToken: options.token,
    eventServiceFactory: () => Promise.resolve(service),
    consumeRateLimit: (bucket, windowSeconds, maximumRequests) => {
      rateChecks.push({ bucket, windowSeconds, maximumRequests });
      return Promise.resolve(options.rateLimit ?? true);
    },
  });
  return { handler, store, rateChecks: () => rateChecks };
}

Deno.test("preserves event pagination and provider-error headers", async () => {
  const { handler } = setup();
  const response = await handler(new Request("http://localhost/api/events?countryCode=US&page=0"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("X-Page"), "0");
  assert.equal(response.headers.get("X-Total-Pages"), "3");
  assert.equal(response.headers.get("X-Total-Elements"), "42");
  assert.equal(response.headers.get("Access-Control-Expose-Headers")?.includes("X-Provider-Errors"), true);
});

Deno.test("preserves partial provider failures and query errors", async () => {
  const ticketmasterProvider = provider();
  const failed: EventProvider = {
    id: "failed",
    displayName: "Failed provider",
    isConfigured: () => true,
    search: () => Promise.reject(new Error("provider secret")),
    getById: () => Promise.resolve(null),
  };
  const store = new MemoryStore();
  const handler = createApiHandler({
    store,
    ticketmasterProvider,
    adminToken: "secret",
    eventServiceFactory: () => Promise.resolve(createEventService([ticketmasterProvider, failed])),
    consumeRateLimit: () => Promise.resolve(true),
  });
  const partial = await handler(new Request(
    "http://localhost/api/events?countryCode=US",
  ));
  assert.equal(partial.status, 200);
  assert.equal(partial.headers.get("X-Provider-Errors"), "failed");
  const invalid = await handler(new Request(
    "http://localhost/api/events?countryCode=USA",
  ));
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), {
    error: "countryCode must be a two-letter code.",
  });
});

Deno.test("validates before consuming a submission rate limit", async () => {
  const { handler, rateChecks } = setup();
  const invalid = await handler(new Request("http://localhost/api/submissions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  }));
  assert.equal(invalid.status, 400);
  assert.equal(rateChecks().length, 0);
  const malformed = await handler(new Request("http://localhost/api/submissions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  }));
  assert.equal(malformed.status, 400);
  assert.equal(rateChecks().length, 0);
});

Deno.test("returns the existing rate-limit response", async () => {
  const { handler, rateChecks } = setup({ rateLimit: false });
  const response = await handler(new Request("http://localhost/api/submissions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "198.51.100.10, 192.0.2.1",
    },
    body: JSON.stringify(submission()),
  }));
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), {
    error: "Too many submissions. Please try again later.",
  });
  assert.deepEqual(rateChecks(), [{
    bucket: "submissions:192.0.2.1",
    windowSeconds: 3600,
    maximumRequests: 5,
  }]);
});

Deno.test("rate limits public event and city reads with a shared read bucket", async () => {
  const { handler, rateChecks } = setup({ rateLimit: false });
  const eventResponse = await handler(new Request(
    "http://localhost/api/events?countryCode=US",
    { headers: { "x-forwarded-for": "198.51.100.10, 192.0.2.25" } },
  ));
  const locationResponse = await handler(new Request(
    "http://localhost/api/locations/search?q=Paris",
    { headers: { "x-forwarded-for": "203.0.113.10, 192.0.2.25" } },
  ));
  assert.equal(eventResponse.status, 429);
  assert.equal(locationResponse.status, 429);
  assert.deepEqual(await eventResponse.json(), {
    error: "Too many requests. Please try again later.",
  });
  assert.deepEqual(await locationResponse.json(), {
    error: "Too many requests. Please try again later.",
  });
  assert.deepEqual(rateChecks(), [
    { bucket: "read:192.0.2.25", windowSeconds: 600, maximumRequests: 120 },
    { bucket: "read:192.0.2.25", windowSeconds: 600, maximumRequests: 120 },
  ]);
});

Deno.test("requires configured bearer admin authentication", async () => {
  const unconfigured = setup();
  assert.equal((await unconfigured.handler(
    new Request("http://localhost/api/admin/submissions"),
  )).status, 503);

  const configured = setup({ token: "secret" });
  assert.equal((await configured.handler(
    new Request("http://localhost/api/admin/submissions"),
  )).status, 401);
  assert.equal((await configured.handler(
    new Request("http://localhost/api/admin/submissions", {
      headers: { Authorization: "Bearer wrong" },
    }),
  )).status, 401);
  assert.equal((await configured.handler(
    new Request("http://localhost/api/admin/submissions", {
      headers: { Authorization: "Bearer secret" },
    }),
  )).status, 200);
});
