import type {
  AsyncSubmissionStore,
  Submission,
  SubmissionChange,
  SubmissionInput,
} from "../../../shared/src/submissions/store.ts";
import type {
  EventStatus,
  RaveOrbCategory,
  SubmissionStatus,
} from "../../../shared/src/types/index.ts";

type SubmissionRow = {
  id: string;
  status: SubmissionStatus;
  created_at: string;
  reviewed_at: string | null;
  reject_reason: string | null;
  event_status: EventStatus;
  last_changed_at: string | null;
  change_note: string | null;
  submitter_email: string | null;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  timezone: string;
  venue_name: string;
  address: string;
  city: string;
  region: string;
  country_code: string;
  latitude: number;
  longitude: number;
  artists: string[];
  style: RaveOrbCategory;
  description: string;
  ticket_url: string | null;
  price_min: number | null;
  price_max: number | null;
  currency: string | null;
  age_restriction: string | null;
};

export class PostgresStoreError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "PostgresStoreError";
  }
}

function mapRow(row: SubmissionRow): Submission {
  return {
    id: row.id,
    status: row.status,
    createdAt: row.created_at,
    ...(row.reviewed_at ? { reviewedAt: row.reviewed_at } : {}),
    ...(row.reject_reason ? { rejectReason: row.reject_reason } : {}),
    eventStatus: row.event_status,
    ...(row.last_changed_at ? { lastChangedAt: row.last_changed_at } : {}),
    ...(row.change_note ? { changeNote: row.change_note } : {}),
    ...(row.submitter_email ? { submitterEmail: row.submitter_email } : {}),
    title: row.title,
    date: row.date,
    startTime: row.start_time.slice(0, 5),
    endTime: row.end_time.slice(0, 5),
    timezone: row.timezone,
    venueName: row.venue_name,
    address: row.address,
    city: row.city,
    region: row.region,
    countryCode: row.country_code,
    latitude: row.latitude,
    longitude: row.longitude,
    artists: row.artists,
    style: row.style,
    description: row.description,
    ...(row.ticket_url ? { ticketUrl: row.ticket_url } : {}),
    ...(row.price_min !== null ? { priceMin: row.price_min } : {}),
    ...(row.price_max !== null ? { priceMax: row.price_max } : {}),
    ...(row.currency ? { currency: row.currency } : {}),
    ...(row.age_restriction ? { ageRestriction: row.age_restriction } : {}),
  };
}

export function createPostgresSubmissionStore(
  supabaseUrl: string,
  serviceRoleKey: string,
): AsyncSubmissionStore {
  const endpoint = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/submissions`;
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  async function requestRows(
    path: string,
    init: RequestInit = {},
  ): Promise<SubmissionRow[]> {
    const response = await fetch(`${endpoint}${path}`, {
      ...init,
      headers: { ...headers, Prefer: "return=representation", ...init.headers },
    });
    if (!response.ok) {
      throw new PostgresStoreError(
        `Submissions store request failed (${response.status}).`,
        response.status,
      );
    }
    if (response.status === 204) return [];
    return await response.json() as SubmissionRow[];
  }

  const update = async (id: string, values: Record<string, unknown>) => {
    const rows = await requestRows(`?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(values),
    });
    return rows[0] ? mapRow(rows[0]) : null;
  };

  return {
    async create(input: SubmissionInput) {
      const rows = await requestRows("", {
        method: "POST",
        body: JSON.stringify({
          id: crypto.randomUUID(),
          status: "pending",
          submitter_email: input.submitterEmail ?? null,
          title: input.title,
          date: input.date,
          start_time: input.startTime,
          end_time: input.endTime,
          timezone: input.timezone,
          venue_name: input.venueName,
          address: input.address,
          city: input.city,
          region: input.region ?? "",
          country_code: input.countryCode,
          latitude: input.latitude,
          longitude: input.longitude,
          artists: input.artists,
          style: input.style,
          description: input.description,
          ticket_url: input.ticketUrl ?? null,
          price_min: input.priceMin ?? null,
          price_max: input.priceMax ?? null,
          currency: input.currency ?? null,
          age_restriction: input.ageRestriction ?? null,
        }),
      });
      return mapRow(rows[0]);
    },
    async get(id) {
      const rows = await requestRows(`?id=eq.${encodeURIComponent(id)}&limit=1`);
      return rows[0] ? mapRow(rows[0]) : null;
    },
    async list(status) {
      const filter = status ? `?status=eq.${status}&order=created_at.desc`
        : "?order=created_at.desc";
      return (await requestRows(filter)).map(mapRow);
    },
    approve(id) {
      return update(id, {
        status: "approved",
        reviewed_at: new Date().toISOString(),
        reject_reason: null,
      });
    },
    reject(id, reason) {
      return update(id, {
        status: "rejected",
        reviewed_at: new Date().toISOString(),
        reject_reason: reason ?? null,
      });
    },
    updateEvent(id, change: SubmissionChange) {
      return requestRows(
        `?id=eq.${encodeURIComponent(id)}&status=eq.approved`,
        {
          method: "PATCH",
          body: JSON.stringify({
            event_status: change.eventStatus,
            date: change.date,
            start_time: change.startTime,
            end_time: change.endTime,
            venue_name: change.venueName,
            address: change.address,
            city: change.city,
            latitude: change.latitude,
            longitude: change.longitude,
            last_changed_at: new Date().toISOString(),
            change_note: change.changeNote ?? null,
          }),
        },
      ).then((rows) => rows[0] ? mapRow(rows[0]) : null);
    },
    async remove(id) {
      const rows = await requestRows(`?id=eq.${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      return rows.length > 0;
    },
  };
}
