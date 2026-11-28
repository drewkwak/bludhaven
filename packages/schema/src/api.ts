// C5: API envelope. Paths are versioned (/api/v1/<resource>); errors are RFC 9457 problem+json.
export interface Envelope<T> {
  data: T;
  meta: { version: string; source_updated_at?: string; cursor?: string };
}
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
}
export const MAX_LIST = 500;
export const MAX_QUERY_CHARS = 100;
