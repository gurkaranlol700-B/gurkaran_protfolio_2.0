/**
 * Thin GitHub REST/GraphQL client. `fetchImpl` is injectable so tests can
 * swap in a fake; production uses the global `fetch`.
 */
import { type RawRepo } from "./sync";

export type Fetch = typeof fetch;

export class GithubApiError extends Error {}

function headers(
  token: string | undefined,
  extra: Record<string, string> = {}
): Record<string, string> {
  return {
    Accept: "application/vnd.github+json",
    "User-Agent": "gurkaran-portfolio-sync",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function getJson(
  url: string,
  token: string | undefined,
  fetchImpl: Fetch,
  allow404 = false
): Promise<unknown> {
  const res = await fetchImpl(url, { headers: headers(token) });
  if (allow404 && res.status === 404) return null;
  if (!res.ok) {
    const limited = res.headers.get("x-ratelimit-remaining") === "0";
    throw new GithubApiError(
      `GET ${url} failed: ${res.status} ${res.statusText}` +
        (limited ? " (rate limit reached; set GITHUB_TOKEN)" : "")
    );
  }
  return res.json();
}

/** Every public repo an account owns (follows 100-per-page pagination). */
export async function listOwnedRepos(
  user: string,
  token: string | undefined,
  fetchImpl: Fetch = fetch
): Promise<RawRepo[]> {
  const all: RawRepo[] = [];
  for (let page = 1; page <= 10; page++) {
    const url = `https://api.github.com/users/${encodeURIComponent(user)}/repos?per_page=100&type=owner&page=${page}`;
    const body = await getJson(url, token, fetchImpl);
    if (!Array.isArray(body)) {
      throw new GithubApiError(`unexpected response listing ${user}`);
    }
    all.push(...(body as RawRepo[]));
    if (body.length < 100) break;
  }
  return all;
}

/** Base64 README content, or null when the repo has no README. */
export async function fetchReadmeBase64(
  owner: string,
  repo: string,
  token: string | undefined,
  fetchImpl: Fetch = fetch
): Promise<string | null> {
  const body = (await getJson(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
    token,
    fetchImpl,
    true
  )) as { content?: string; encoding?: string } | null;
  if (!body || typeof body.content !== "string") return null;
  if (body.encoding && body.encoding !== "base64") return null;
  return body.content;
}

/** The custom social-preview image URL, or null when not custom. Needs a token. */
export async function fetchCustomOgImageUrl(
  owner: string,
  repo: string,
  token: string,
  fetchImpl: Fetch = fetch
): Promise<string | null> {
  const query =
    "query($o:String!,$n:String!){repository(owner:$o,name:$n){openGraphImageUrl usesCustomOpenGraphImage}}";
  const res = await fetchImpl("https://api.github.com/graphql", {
    method: "POST",
    headers: headers(token, { "Content-Type": "application/json" }),
    body: JSON.stringify({ query, variables: { o: owner, n: repo } }),
  });
  if (!res.ok) {
    throw new GithubApiError(`GraphQL failed: ${res.status} ${res.statusText}`);
  }
  const json = (await res.json()) as {
    data?: {
      repository?: {
        openGraphImageUrl?: string;
        usesCustomOpenGraphImage?: boolean;
      } | null;
    };
    errors?: unknown;
  };
  if (json.errors) throw new GithubApiError("GraphQL returned errors");
  const r = json.data?.repository;
  if (!r?.usesCustomOpenGraphImage || !r.openGraphImageUrl) return null;
  return r.openGraphImageUrl;
}

export async function downloadBytes(
  url: string,
  fetchImpl: Fetch = fetch
): Promise<Uint8Array> {
  const res = await fetchImpl(url, {
    headers: { "User-Agent": "gurkaran-portfolio-sync" },
  });
  if (!res.ok) throw new GithubApiError(`download failed: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}
