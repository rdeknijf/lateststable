import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { github, NotFoundError, UpstreamError } from "../../src/platforms";

const mockFetch = vi.fn();
beforeEach(() => vi.stubGlobal("fetch", mockFetch));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe("github", () => {
  it("strips v-prefix and parses date", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        tag_name: "v1.42.0",
        published_at: "2024-03-15T10:00:00Z",
      }),
    );

    const res = await github("denoland", "deno");
    expect(res).toEqual({
      name: "denoland/deno",
      version: "1.42.0",
      major: "1",
      minor: "42",
      patch: "0",
      date: "2024-03-15",
      platform: "github",
    });
  });

  it("works without v-prefix", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ tag_name: "2.0.1", published_at: "2024-01-01T00:00:00Z" }),
    );

    const res = await github("user", "repo");
    expect(res.version).toBe("2.0.1");
  });

  it("returns null date when published_at is missing", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ tag_name: "v3.0.0" }),
    );

    const res = await github("user", "repo");
    expect(res.date).toBeNull();
  });

  it("throws NotFoundError when the repository does not exist", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, 404));
    mockFetch.mockResolvedValueOnce(jsonResponse({}, 404));

    const err = await github("user", "nope").catch((e) => e);
    expect(err).toBeInstanceOf(NotFoundError);
    expect(err.message).toBe("No releases or numeric tags found for 'user/nope'");
  });

  it("falls back to the highest numeric tag when the repository has no releases", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, 404));
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    mockFetch.mockResolvedValueOnce(
      jsonResponse(
        ["v3.16.0a2", "v3.15.2", "v3.15.0rc3", "v3.9.9", "v3.15.10", "v3.15", "latest"].map((name) => ({ name })),
      ),
    );

    const res = await github("python", "cpython");
    expect(res).toEqual({
      name: "python/cpython",
      version: "3.15.10",
      major: "3",
      minor: "15",
      patch: "10",
      date: null,
      platform: "github",
    });
    expect(mockFetch.mock.lastCall![0]).toBe("https://api.github.com/repos/python/cpython/tags?per_page=100");
  });

  it("gives no tag fallback when every release is a prerelease or a draft", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, 404));
    mockFetch.mockResolvedValueOnce(jsonResponse([{ tag_name: "v0.4.0", prerelease: true }]));

    const err = await github("user", "beta-only").catch((e) => e);
    expect(err).toBeInstanceOf(NotFoundError);
    expect(err.message).toBe("No stable release found for 'user/beta-only'");
    expect(mockFetch.mock.lastCall![0]).toBe("https://api.github.com/repos/user/beta-only/releases?per_page=1");
  });

  it("prefers the most specific tag when two tags compare equal", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, 404));
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    mockFetch.mockResolvedValueOnce(jsonResponse([{ name: "v2.1" }, { name: "v2.1.0" }]));

    const res = await github("user", "repo");
    expect(res.version).toBe("2.1.0");
  });

  it("throws NotFoundError when no tag is numeric", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, 404));
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    mockFetch.mockResolvedValueOnce(jsonResponse([{ name: "go1.27.3" }, { name: "weekly.2012-03-27" }]));

    const err = await github("golang", "go").catch((e) => e);
    expect(err).toBeInstanceOf(NotFoundError);
    expect(err.message).toBe("No releases or numeric tags found for 'golang/go'");
  });

  it("reports a failed tags lookup as an upstream failure", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}, 404));
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    mockFetch.mockResolvedValueOnce(jsonResponse({ message: "API rate limit exceeded" }, 403));

    const err = await github("python", "cpython").catch((e) => e);
    expect(err).toBeInstanceOf(UpstreamError);
  });

  it("sends GITHUB_TOKEN on the tags lookup too", async () => {
    vi.stubEnv("GITHUB_TOKEN", "test-token");
    mockFetch.mockResolvedValueOnce(jsonResponse({}, 404));
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    mockFetch.mockResolvedValueOnce(jsonResponse([{ name: "v1.0.0" }]));

    await github("user", "repo");
    expect(mockFetch.mock.lastCall![1].headers.Authorization).toBe("Bearer test-token");
  });

  it("reports a rate limit (403) as an upstream failure, not as no releases", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ message: "API rate limit exceeded" }, 403));

    const err = await github("denoland", "deno").catch((e) => e);
    expect(err).toBeInstanceOf(UpstreamError);
    expect(err).not.toBeInstanceOf(NotFoundError);
  });

  it("sends GITHUB_TOKEN as a bearer token when set", async () => {
    vi.stubEnv("GITHUB_TOKEN", "test-token");
    mockFetch.mockResolvedValueOnce(jsonResponse({ tag_name: "v1.0.0" }));

    await github("user", "repo");
    const headers = mockFetch.mock.lastCall![1].headers;
    expect(headers.Authorization).toBe("Bearer test-token");
    expect(headers["User-Agent"]).toBe("lateststable.org");
  });

  it("sends no Authorization header without GITHUB_TOKEN", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");
    mockFetch.mockResolvedValueOnce(jsonResponse({ tag_name: "v1.0.0" }));

    await github("user", "repo");
    expect(mockFetch.mock.lastCall![1].headers.Authorization).toBeUndefined();
  });
});
