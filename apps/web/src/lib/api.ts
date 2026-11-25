import { WORKSPACE_HEADER, type ApiErrorBody } from "@wtflo/shared";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// The active workspace, set by WorkspaceProvider. Sent as X-Workspace-Id on workspace routes.
let activeWorkspaceId: string | null = null;

export function setActiveWorkspaceId(id: string | null) {
  activeWorkspaceId = id;
}

function errorMessage(body: unknown, status: number): string {
  const msg = (body as ApiErrorBody | undefined)?.message;
  const first = Array.isArray(msg) ? msg[0] : msg;
  if (typeof first === "string" && first) {
    // Validation messages look like "email: Enter a valid email"; show only the message.
    return first.replace(/^[\w.[\]]+:\s/, "");
  }
  if (status === 429) return "Too many attempts. Please wait a minute and try again.";
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return "Request failed";
}

type Options = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** Send the active workspace header. Defaults to true. */
  workspace?: boolean;
};

/** Calls the API through the Next.js /api proxy. Throws ApiError on non-2xx responses. */
export async function api<T = void>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.workspace !== false && activeWorkspaceId) headers[WORKSPACE_HEADER] = activeWorkspaceId;

  const res = await fetch(`/api/v1${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) throw new ApiError(res.status, errorMessage(data, res.status), data);
  return data as T;
}
