import { createTicketmasterProvider } from "../../../shared/src/providers/ticketmaster/index.ts";
import { createApiHandler } from "./handler.ts";
import { createEdgePersistence } from "./persistence.ts";
import { createPostgresSubmissionStore } from "./store.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
}

const persistence = createEdgePersistence(supabaseUrl, serviceRoleKey);
const handler = createApiHandler({
  store: createPostgresSubmissionStore(supabaseUrl, serviceRoleKey),
  ticketmasterProvider: createTicketmasterProvider(persistence.cache),
  adminToken: Deno.env.get("ADMIN_TOKEN"),
  consumeRateLimit: persistence.consumeRateLimit,
});

Deno.serve(handler);
