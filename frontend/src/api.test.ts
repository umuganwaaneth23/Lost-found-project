import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "./api";

describe("API client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("uses the configured backend for API calls, documentation and uploads", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.com/api/");
    vi.resetModules();
    const client = await import("./api");
    const mock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ success: true }));
    await client.apiRequest("/health");
    expect(mock).toHaveBeenCalledWith("https://api.example.com/api/health", expect.anything());
    expect(client.documentationUrl).toBe("https://api.example.com/documentation/swagger.html");
    expect(client.imageUrl("/api/uploads/item.png")).toBe("https://api.example.com/api/uploads/item.png");
    expect(client.imageUrl("https://cdn.example.com/image.png")).toBe("https://cdn.example.com/image.png");
  });

  it("rejects HTML returned by a frontend fallback", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<!doctype html>"));
    await expect(apiRequest("/auth/login")).rejects.toThrow("The API did not return JSON");
  });

  it("sends bearer auth and JSON bodies to the Express API", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { user_id: 7 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(apiRequest("/auth/profile", {
      method: "PUT",
      token: "test-token",
      body: { full_name: "Test User" },
    })).resolves.toEqual({ success: true, data: { user_id: 7 } });

    expect(fetchMock).toHaveBeenCalledWith("/api/auth/profile", expect.objectContaining({
      method: "PUT",
      headers: expect.any(Headers),
      body: JSON.stringify({ full_name: "Test User" }),
    }));
    const request = fetchMock.mock.calls[0][1] as RequestInit;
    expect(new Headers(request.headers).get("Authorization")).toBe("Bearer test-token");
  });

  it("surfaces API errors with the HTTP status", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ message: "Invalid email or password." }), { status: 401 }),
    );

    await expect(apiRequest("/auth/login", {
      method: "POST",
      body: { email: "bad@example.com", password: "wrong" },
    })).rejects.toMatchObject({
      name: "ApiError",
      message: "Invalid email or password.",
      status: 401,
    });
  });
});
