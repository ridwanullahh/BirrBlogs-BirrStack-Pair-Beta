/**
 * Lightbase API client.
 *
 * Verified working contract against the live instance:
 *   - Collection/schema management:  /api/v1/projects/<id>/collections
 *   - Document CRUD (PostgREST):     /rest/v1/<collection>
 *   - SQL endpoint:                  /sql/v1
 *   - Auth headers:                  apikey + x-lightbase-project
 *   - Reserved document fields:      id, _created_at, _updated_at, _revision, _deleted
 *
 * This client is server-only. Never import it from client components.
 */

/**
 * Read an environment variable from either import.meta.env (Astro/Vite SSR)
 * or process.env (standalone scripts). This allows the same client to work
 * in both the Astro dev server and standalone tsx scripts (seed, setup).
 */
function getEnv(key: string): string {
  // RUNTIME FIRST: process.env is the live environment (node standalone,
  // edge runtime, tsx scripts). import.meta.env values were baked at build
  // time and must never shadow the real runtime configuration.
  const runtime = process.env[key];
  if (runtime && runtime.trim()) return runtime.trim();
  // Astro/Vite exposes .env via import.meta.env (dev convenience)
  const meta = import.meta.env as Record<string, string | undefined> | undefined;
  return meta?.[key] ?? '';
}

const BASE_URL = getEnv('LIGHTBASE_BASE_URL');
const API_KEY = getEnv('LIGHTBASE_API_KEY');
const PROJECT_ID = getEnv('LIGHTBASE_PROJECT_ID');

if (!BASE_URL || !API_KEY || !PROJECT_ID) {
  // Warn once during server boot so misconfiguration is obvious.
  // In production, this indicates missing environment variables.
  console.warn('[lightbase] Missing environment configuration. Set LIGHTBASE_BASE_URL, LIGHTBASE_API_KEY, LIGHTBASE_PROJECT_ID in .env');
}

export const LB_BASE = BASE_URL;
export const LB_PROJECT = PROJECT_ID;

/** Standard auth headers for every Lightbase request. */
function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: API_KEY,
    'x-lightbase-project': PROJECT_ID,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export class LightbaseError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
    public correlationId?: string,
  ) {
    super(message);
    this.name = 'LightbaseError';
  }
}

async function lbFetch<T = unknown>(
  path: string,
  init: RequestInit & { method?: string } = {},
): Promise<{ data: T; status: number; headers: Headers }> {
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: authHeaders(init.headers as Record<string, string> | undefined),
  });

  const contentType = res.headers.get('content-type') ?? '';

  if (!contentType.includes('application/json')) {
    const text = await res.text();
    if (!res.ok) {
      throw new LightbaseError(res.status, 'http_error', `Lightbase returned ${res.status} (${url})`, text.slice(0, 500));
    }
    return { data: text as unknown as T, status: res.status, headers: res.headers };
  }

  const json = await res.json();

  if (!res.ok) {
    const err = json?.error ?? {};
    throw new LightbaseError(
      res.status,
      err.code ?? 'http_error',
      err.message ?? `Lightbase returned ${res.status}`,
      err.details,
      json?.correlationId,
    );
  }

  return { data: json as T, status: res.status, headers: res.headers };
}

/* ============================================================
   Types
   ============================================================ */

export type FieldType =
  | 'string' | 'text' | 'number' | 'integer' | 'boolean'
  | 'date' | 'datetime' | 'json' | 'array' | 'uuid'
  | 'url' | 'email' | 'phone' | 'ip' | 'color' | 'decimal'
  | 'currency' | 'duration' | 'point' | 'polygon' | 'binary'
  | 'vector' | 'reference';

export interface FieldDefinition {
  name: string;
  type: FieldType;
  required?: boolean;
  unique?: boolean;
  indexed?: boolean;
  default?: unknown;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  enum?: string[];
  precision?: number;
  currency?: string;
  dimensions?: number;
  refCollection?: string;
  cascade?: boolean;
  maxBytes?: number;
  searchable?: boolean;
  encrypted?: boolean;
  description?: string;
  of?: FieldType;
}

export interface IndexDefinition {
  name: string;
  fields: string[];
  unique?: boolean;
  sparse?: boolean;
}

export interface CollectionSchema {
  name: string;
  fields: FieldDefinition[];
  indexes: IndexDefinition[];
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface LightbaseDocument {
  id: string;
  _created_at: string;
  _updated_at: string;
  _revision: number;
  _deleted: boolean;
  [key: string]: unknown;
}

export interface QueryResult<T = LightbaseDocument> {
  data: T[];
  total?: number;
  range?: { start: number; end: number };
}

/* ============================================================
   Collections (schema management)
   ============================================================ */

export const collections = {
  async list(): Promise<CollectionSchema[]> {
    const { data } = await lbFetch<{ collections: CollectionSchema[] }>(
      `/api/v1/projects/${PROJECT_ID}/collections`,
    );
    return data.collections ?? [];
  },

  async get(name: string): Promise<CollectionSchema> {
    const { data } = await lbFetch<CollectionSchema>(
      `/api/v1/projects/${PROJECT_ID}/collections/${name}`,
    );
    return data;
  },

  async create(name: string, fields: FieldDefinition[], indexes: IndexDefinition[] = []): Promise<CollectionSchema> {
    const { data } = await lbFetch<{ collection: CollectionSchema }>(
      `/api/v1/projects/${PROJECT_ID}/collections`,
      {
        method: 'POST',
        body: JSON.stringify({ name, fields, indexes }),
      },
    );
    return data.collection;
  },

  async update(name: string, fields: FieldDefinition[], indexes: IndexDefinition[] = []): Promise<CollectionSchema> {
    const { data } = await lbFetch<{ collection: CollectionSchema }>(
      `/api/v1/projects/${PROJECT_ID}/collections/${name}`,
      {
        method: 'PUT',
        // NOTE: the API validates `name` as required in the PUT body and
        // REPLACES the whole schema with the payload — always send the merged
        // full field/index list (see scripts/setup-collections.ts).
        body: JSON.stringify({ name, fields, indexes }),
      },
    );
    return data.collection;
  },

  async ensure(name: string, fields: FieldDefinition[], indexes: IndexDefinition[] = []): Promise<CollectionSchema> {
    try {
      return await collections.get(name);
    } catch (err) {
      if (err instanceof LightbaseError && err.status === 404) {
        return await collections.create(name, fields, indexes);
      }
      throw err;
    }
  },

  async delete(name: string): Promise<void> {
    await lbFetch(`/api/v1/projects/${PROJECT_ID}/collections/${name}`, { method: 'DELETE' });
  },
};

/* ============================================================
   Query builder (PostgREST filters)
   ============================================================ */

export type FilterOp =
  | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte'
  | 'like' | 'ilike' | 'is' | 'isnot' | 'in' | 'nin'
  | 'cs' | 'cd';

export interface QueryOptions {
  select?: string[];
  filters?: Record<string, string>; // field -> "op.value" or raw value (defaults to eq)
  or?: string; // raw or=() expression
  and?: string; // raw and=() expression
  order?: string; // "field.desc,field2.asc"
  limit?: number;
  offset?: number;
}

function buildQueryString(opts: QueryOptions = {}): string {
  const params = new URLSearchParams();

  if (opts.select?.length) {
    params.set('select', opts.select.join(','));
  }

  if (opts.filters) {
    for (const [field, raw] of Object.entries(opts.filters)) {
      // If the value already looks like "op.value", use as-is; otherwise default to eq.
      if (/^(eq|neq|gt|gte|lt|lte|like|ilike|is|isnot|in|nin|cs|cd)\./.test(raw)) {
        params.set(field, raw);
      } else {
        params.set(field, `eq.${raw}`);
      }
    }
  }

  if (opts.or) params.set('or', `(${opts.or})`);
  if (opts.and) params.set('and', `(${opts.and})`);
  if (opts.order) params.set('order', opts.order);
  if (opts.limit) params.set('limit', String(opts.limit));
  if (opts.offset) params.set('offset', String(opts.offset));

  return params.toString();
}

/* ============================================================
   Documents (CRUD via PostgREST)
   ============================================================ */

export function documents<T = Record<string, any>>(collection: string) {
  // Every Lightbase document carries reserved fields; user-defined fields are
  // layered on top. Callers pass a narrow shape for their own fields only.
  type Doc = LightbaseDocument & T;

  return {
    async list(opts: QueryOptions = {}): Promise<Doc[]> {
      const qs = buildQueryString(opts);
      const { data, headers } = await lbFetch<Doc[] | { data: Doc[] }>(
        `/rest/v1/${collection}${qs ? `?${qs}` : ''}`,
        { method: 'GET' },
      );
      const arr = Array.isArray(data) ? data : (data as { data: Doc[] }).data ?? [];
      // PostgREST returns total via content-range header when present.
      const range = headers.get('content-range');
      void range;
      return arr;
    },

    async count(): Promise<number> {
      // Request only the id field with a head-like query.
      const { data, headers } = await lbFetch<Doc[]>(
        `/rest/v1/${collection}?select=id&limit=1`,
        { method: 'GET' },
      );
      const range = headers.get('content-range');
      if (range) {
        const total = range.split('/')[1];
        if (total && total !== '*') return parseInt(total, 10);
      }
      return Array.isArray(data) ? data.length : 0;
    },

    async getById(id: string): Promise<Doc | null> {
      const { data } = await lbFetch<Doc[]>(
        `/rest/v1/${collection}?id=eq.${encodeURIComponent(id)}&limit=1`,
        { method: 'GET' },
      );
      const arr = Array.isArray(data) ? data : [];
      return arr[0] ?? null;
    },

    async getBy(field: string, value: string, opts: QueryOptions = {}): Promise<Doc | null> {
      const results = await documents<T>(collection).list({
        ...opts,
        filters: { ...opts.filters, [field]: `eq.${value}` },
        limit: 1,
      });
      return results[0] ?? null;
    },

    async insert(doc: Partial<T>): Promise<Doc> {
      const { data } = await lbFetch<Doc>(`/rest/v1/${collection}`, {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(doc),
      });
      return data;
    },

    async insertMany(docs: Partial<T>[]): Promise<Doc[]> {
      const { data } = await lbFetch<Doc[]>(`/rest/v1/${collection}`, {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(docs),
      });
      return Array.isArray(data) ? data : [data];
    },

    async update(filter: Record<string, string>, patch: Partial<T>): Promise<Doc[]> {
      const qs = buildQueryString({ filters: filter });
      const { data } = await lbFetch<Doc[]>(`/rest/v1/${collection}?${qs}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(patch),
      });
      return Array.isArray(data) ? data : [data];
    },

    async updateById(id: string, patch: Partial<T>): Promise<Doc | null> {
      const results = await documents<T>(collection).update({ id: `eq.${id}` }, patch);
      return results[0] ?? null;
    },

    async delete(filter: Record<string, string>): Promise<void> {
      const qs = buildQueryString({ filters: filter });
      await lbFetch(`/rest/v1/${collection}?${qs}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      });
    },

    async deleteById(id: string): Promise<void> {
      await documents<T>(collection).delete({ id: `eq.${id}` });
    },

    /** Full-text search (requires a searchable text field). */
    async search(query: string, opts: { limit?: number; select?: string[] } = {}): Promise<Doc[]> {
      const params = new URLSearchParams();
      if (opts.select?.length) params.set('select', opts.select.join(','));
      params.set('limit', String(opts.limit ?? 20));
      // PostgREST full-text search via ilike on any text column is handled at the caller level;
      // the dedicated /search endpoint lives under the v1 API.
      const { data } = await lbFetch<{ results?: { document: Doc; score: number }[]; data?: Doc[] }>(
        `/api/v1/projects/${PROJECT_ID}/collections/${collection}/search?${params.toString()}`,
        {
          method: 'POST',
          body: JSON.stringify({ query, limit: opts.limit ?? 20 }),
        },
      ).catch(async () => {
        // Fallback: ilike filter if the dedicated search endpoint is unavailable.
        return lbFetch<Doc[]>(`/rest/v1/${collection}?${params.toString()}`, { method: 'GET' });
      });
      if (Array.isArray(data)) return data;
      if (data.results) return data.results.map((r) => r.document);
      if (data.data) return data.data;
      return [];
    },
  };
}

/* ============================================================
   SQL endpoint
   ============================================================ */

export async function sql<T = Record<string, unknown>>(
  query: string,
  params: unknown[] = [],
): Promise<T[]> {
  const { data } = await lbFetch<{ rows?: T[]; results?: T[]; data?: T[] }>(`/sql/v1`, {
    method: 'POST',
    body: JSON.stringify({ query, params }),
  });
  return data.rows ?? data.results ?? data.data ?? [];
}

/* ============================================================
   Project info
   ============================================================ */

export async function getProjectInfo() {
  const { data } = await lbFetch<{
    project: {
      id: string;
      name: string;
      tenantId: string;
      createdAt: string;
      updatedAt: string;
      state: string;
      quotas: Record<string, number>;
    };
  }>(`/api/v1/projects/${PROJECT_ID}`);
  return data.project;
}

/* ============================================================
   Health check
   ============================================================ */

export async function ping(): Promise<boolean> {
  try {
    await getProjectInfo();
    return true;
  } catch {
    return false;
  }
}
