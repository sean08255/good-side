export const DEMO = import.meta.env.MODE === 'demo';
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

/** Talks to the shop's server, or in the demo to the same server code running in this browser. */
export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, link?: string): Promise<T> {
  const init: RequestInit = { method, headers: { 'Content-Type': 'application/json', ...(link ? { 'X-Booking-Link': link } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) };
  let response: Response;
  try {
    response = import.meta.env.MODE === 'demo'
      ? await (await (await import('./demo.ts')).demo).request(`http://demo.local/api${path}`, init)
      : await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, 'No connection to the shop. Check the internet, then try again.');
  }
  const data = await response.json().catch(() => ({ error: 'The server sent something unexpected.' }));
  if (!response.ok) throw new ApiError(response.status, data.error);
  return data as T;
}
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
