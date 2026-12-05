import assert from "node:assert/strict";

import { createDeleteAccountHandler } from "./handler.ts";

type RecordedRequest = {
  url: string;
  init?: RequestInit;
};

function setup(options: {
  userStatus?: number;
  rateLimitStatus?: number;
  rateLimitAllowed?: boolean;
  deleteStatus?: number;
} = {}) {
  const requests: RecordedRequest[] = [];
  const responses = [
    new Response(JSON.stringify(options.userStatus === 200 || options.userStatus === undefined
      ? { id: "user-123" }
      : { error: "invalid" }), { status: options.userStatus ?? 200 }),
    new Response(JSON.stringify(options.rateLimitAllowed ?? true), {
      status: options.rateLimitStatus ?? 200,
    }),
    new Response(null, { status: options.deleteStatus ?? 200 }),
  ];
  const fetch = ((url: string | URL | Request, init?: RequestInit) => {
    requests.push({ url: String(url), init });
    return Promise.resolve(responses.shift()!);
  }) as typeof globalThis.fetch;
  const handler = createDeleteAccountHandler({
    fetch,
    env: {
      get(name) {
        return {
          SUPABASE_URL: "https://example.supabase.co/",
          SUPABASE_SERVICE_ROLE_KEY: "service-role-secret",
        }[name];
      },
    },
  });
  return { handler, requests };
}

Deno.test("requires POST and a bearer token", async () => {
  const { handler } = setup();
  assert.equal((await handler(new Request("http://localhost/delete-account"))).status, 405);
  assert.equal((await handler(new Request("http://localhost/delete-account", {
    method: "POST",
  }))).status, 401);
});

Deno.test("rejects invalid JWTs before rate limiting or deletion", async () => {
  const { handler, requests } = setup({ userStatus: 401 });
  const response = await handler(new Request("http://localhost/delete-account", {
    method: "POST",
    headers: { Authorization: "Bearer invalid" },
  }));
  assert.equal(response.status, 401);
  assert.equal(requests.length, 1);
});

Deno.test("verifies and deletes only the authenticated caller", async () => {
  const { handler, requests } = setup();
  const response = await handler(new Request("http://localhost/delete-account", {
    method: "POST",
    headers: {
      Authorization: "Bearer caller-jwt",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ userId: "someone-else", email: "other@example.test" }),
  }));

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { deleted: true });
  assert.equal(requests.length, 3);
  assert.equal(requests[0].url, "https://example.supabase.co/auth/v1/user");
  assert.deepEqual(requests[0].init?.headers, {
    Authorization: "Bearer caller-jwt",
    apikey: "service-role-secret",
  });
  assert.equal(requests[1].url, "https://example.supabase.co/rest/v1/rpc/consume_submission_rate_limit");
  assert.deepEqual(JSON.parse(String(requests[1].init?.body)), {
    p_bucket: "delete-account:user-123",
    p_window_seconds: 3600,
    p_max_requests: 5,
  });
  assert.equal(requests[2].url, "https://example.supabase.co/auth/v1/admin/users/user-123");
  assert.equal(requests[2].init?.method, "DELETE");
  assert.deepEqual(requests[2].init?.headers, {
    apikey: "service-role-secret",
    Authorization: "Bearer service-role-secret",
  });
});

Deno.test("returns 429 without deletion when rate limited", async () => {
  const { handler, requests } = setup({ rateLimitAllowed: false });
  const response = await handler(new Request("http://localhost/delete-account", {
    method: "POST",
    headers: { Authorization: "Bearer caller-jwt" },
  }));
  assert.equal(response.status, 429);
  assert.equal(requests.length, 2);
});

Deno.test("hides rate-limit and deletion failures", async () => {
  for (const failure of [
    setup({ rateLimitStatus: 500 }),
    setup({ deleteStatus: 500 }),
  ]) {
    const response = await failure.handler(new Request("http://localhost/delete-account", {
      method: "POST",
      headers: { Authorization: "Bearer caller-jwt" },
    }));
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), {
      error: "Account deletion failed. Please try again.",
    });
  }
});
