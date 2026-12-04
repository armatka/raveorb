import type { TicketmasterCache } from "../../../shared/src/providers/ticketmaster/client.ts";

type CacheRow = { value: unknown; expires_at: string };

export function createEdgePersistence(supabaseUrl: string, serviceRoleKey: string) {
  const restUrl = `${supabaseUrl.replace(/\/$/, "")}/rest/v1`;
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  const cache: TicketmasterCache = {
    async get(key) {
      const url = new URL(`${restUrl}/edge_cache`);
      url.searchParams.set("key", `eq.${key}`);
      url.searchParams.set("expires_at", `gt.${new Date().toISOString()}`);
      url.searchParams.set("select", "value,expires_at");
      url.searchParams.set("limit", "1");
      const response = await fetch(url, { headers });
      if (!response.ok) throw new Error(`Edge cache read failed (${response.status}).`);
      const rows = await response.json() as CacheRow[];
      return rows[0]?.value ?? null;
    },
    async set(key, value, ttlMs) {
      const response = await fetch(`${restUrl}/edge_cache?on_conflict=key`, {
        method: "POST",
        headers: { ...headers, Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({
          key,
          value,
          expires_at: new Date(Date.now() + ttlMs).toISOString(),
        }),
      });
      if (!response.ok) throw new Error(`Edge cache write failed (${response.status}).`);
    },
  };

  async function consumeRateLimit(
    bucket: string,
    windowSeconds: number,
    maximumRequests: number,
  ) {
    const response = await fetch(`${restUrl}/rpc/consume_submission_rate_limit`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        p_bucket: bucket,
        p_window_seconds: windowSeconds,
        p_max_requests: maximumRequests,
      }),
    });
    if (!response.ok) {
      throw new Error(`Submission rate-limit check failed (${response.status}).`);
    }
    return await response.json() as boolean;
  }

  return { cache, consumeRateLimit };
}
