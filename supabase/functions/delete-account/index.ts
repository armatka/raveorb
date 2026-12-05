import { createDeleteAccountHandler } from "./handler.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
}

Deno.serve(createDeleteAccountHandler({
  fetch: globalThis.fetch,
  env: {
    get(name) {
      return Deno.env.get(name);
    },
  },
}));
