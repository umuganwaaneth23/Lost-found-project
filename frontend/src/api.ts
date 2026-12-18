export type ApiEnvelope<T> = {
  success: boolean;
  message?: string;
  data?: T;
};

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const configuredBase = (import.meta.env.VITE_API_BASE_URL || "/api").trim().replace(/\/+$/, "");
const apiOrigin = /^https?:\/\//i.test(configuredBase) ? new URL(configuredBase).origin : "";
const apiBaseUrl = configuredBase === apiOrigin ? `${apiOrigin}/api` : configuredBase;
export const documentationUrl = `${apiOrigin}/documentation/swagger.html`;

export function imageUrl(path: string): string {
  return path.startsWith("/api/uploads/") ? apiOrigin + path : path;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers = new Headers();
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);

  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const payload = await response.json().catch(() => {
    throw new ApiError("The API did not return JSON. Check the backend URL.", response.status);
  }) as {
    message?: string;
  };
  if (!response.ok) {
    throw new ApiError(payload.message || "The request could not be completed.", response.status);
  }
  return payload as T;
}

export async function uploadImage(file: File, token: string): Promise<string> {
  const form = new FormData();
  form.append("image", file);
  const response = await fetch(`${apiBaseUrl}/uploads/image`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const payload = await response.json().catch(() => ({})) as {
    message?: string;
    data?: { image_path?: string };
  };
  if (!response.ok || !payload.data?.image_path) {
    throw new ApiError(payload.message || "The image could not be uploaded.", response.status);
  }
  return payload.data.image_path;
}
