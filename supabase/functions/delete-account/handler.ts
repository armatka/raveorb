type Environment = {
  get(name: string): string | undefined;
};

type DeleteAccountHandlerOptions = {
  fetch: typeof fetch;
  env: Environment;
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function bearerToken(request: Request): string | null {
  const match = request.headers.get("authorization")?.match(/^Bearer (.+)$/);
  return match?.[1] ?? null;
}

export function createDeleteAccountHandler(options: DeleteAccountHandlerOptions) {
  return async function handler(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "authorization, apikey, content-type",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
        },
      });
    }
    if (request.method !== "POST") {
      return json({ error: "Method not allowed." }, 405);
    }

    const jwt = bearerToken(request);
    if (!jwt) return json({ error: "Unauthorized." }, 401);

    const supabaseUrl = options.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
    const serviceRoleKey = options.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("Account deletion is not configured.");
      return json({ error: "Account deletion failed. Please try again." }, 500);
    }

    try {
      const userResponse = await options.fetch(`${supabaseUrl}/auth/v1/user`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${jwt}`,
          apikey: serviceRoleKey,
        },
      });
      if (!userResponse.ok) return json({ error: "Unauthorized." }, 401);

      const user = await userResponse.json() as { id?: unknown };
      if (typeof user.id !== "string" || !user.id) {
        return json({ error: "Unauthorized." }, 401);
      }

      const rateLimitResponse = await options.fetch(
        `${supabaseUrl}/rest/v1/rpc/consume_submission_rate_limit`,
        {
          method: "POST",
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            p_bucket: `delete-account:${user.id}`,
            p_window_seconds: 60 * 60,
            p_max_requests: 5,
          }),
        },
      );
      if (!rateLimitResponse.ok) {
        throw new Error("Account deletion rate-limit check failed.");
      }
      if (await rateLimitResponse.json() !== true) {
        return json({ error: "Too many attempts. Please wait and try again." }, 429);
      }

      const deleteResponse = await options.fetch(
        `${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(user.id)}`,
        {
          method: "DELETE",
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
          },
        },
      );
      if (!deleteResponse.ok) {
        throw new Error("Account deletion request failed.");
      }

      return json({ deleted: true });
    } catch {
      console.error("Account deletion failed.");
      return json({ error: "Account deletion failed. Please try again." }, 500);
    }
  };
}
