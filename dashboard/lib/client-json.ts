// Response.json() is unknown in the Workers runtime. Keep the boundary explicit.
type ApiResponse = {
  error?: string;
  messages?: unknown[];
  reply?: string;
  transcript?: string;
  queued?: boolean;
  commandId?: string;
  status?: string;
  alarm?: unknown;
};

export function readJson<T = ApiResponse>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}
