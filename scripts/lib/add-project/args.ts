/**
 * Command-line options for scripts/add-project.ts. Pure: no fs, no git.
 */
import { CODES, type Code } from "../../../src/lib/codes";

export const VISIBILITIES = ["public", "no-link", "hidden"] as const;
export type Visibility = (typeof VISIBILITIES)[number];
export const KINDS = ["personal", "studio", "client", "school"] as const;
export type Kind = (typeof KINDS)[number];
export const STATUSES = ["live", "shipped", "in-progress", "paused"] as const;
export type Status = (typeof STATUSES)[number];

export type Options = {
  /** `add` writes a new entry; `recheck` re-runs the checks on one. */
  mode: "add" | "recheck";
  from?: string;
  slug?: string;
  code?: Code;
  /** Defaults to `no-link`, the choice that never publishes a link. */
  visibility: Visibility;
  date?: string;
  featured?: number;
  flagship: boolean;
  summary?: string;
  cover?: string;
  dryRun: boolean;
  title?: string;
  kind?: Kind;
  status?: Status;
  live?: string;
  body?: string;
  alt?: string;
  stack?: string[];
  help: boolean;
};

export const USAGE = `Add a project to the portfolio (run from the portfolio folder):

  npx tsx scripts/add-project.ts --from <project folder> --code <code> [options]
  npx tsx scripts/add-project.ts --recheck <slug>

Required for a real run:
  --from <folder>        the project's own folder (README, package.json, git remote)
  --code <code>          ${CODES.join(" | ")}

Options:
  --visibility <v>       public | no-link | hidden   (default: no-link)
  --slug <slug>          kebab-case name (default: the GitHub repo name, else the folder name)
  --date YYYY-MM         month the project started (default: its first git commit)
  --featured <N>         rank on the home ribbon (1 = first)
  --flagship             the home-page pick for its code
  --summary "<text>"     one line, at most 140 characters (default: from the README)
  --body <file>          a Markdown file with the finished body (default: a skeleton with TODOs)
  --cover <image>        png/jpg/jpeg/webp screenshot (default: a typographic cover)
  --alt "<text>"         what the cover image shows (needed with --cover)
  --title "<text>"       display name (default: the README's first heading)
  --stack "A, B, C"      replace the detected stack
  --kind <k>             personal | studio | client | school   (default: personal)
  --status <s>           live | shipped | in-progress | paused (default: live with --live, else shipped)
  --live <url>           a live URL you have checked loads (public projects only)
  --dry-run              show everything it would do and write nothing
  --recheck <slug>       re-run the TODO, privacy, content and build checks on an entry

It never commits or pushes. It prints the exact paths to stage instead.
`;

export class UsageError extends Error {}

const VALUE_FLAGS = new Set([
  "from",
  "slug",
  "code",
  "visibility",
  "date",
  "featured",
  "summary",
  "cover",
  "title",
  "kind",
  "status",
  "live",
  "body",
  "alt",
  "stack",
  "recheck",
]);
const BOOL_FLAGS = new Set(["flagship", "dry-run", "help"]);

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function oneOf<T extends string>(
  flag: string,
  value: string,
  allowed: readonly T[]
): T {
  if (!(allowed as readonly string[]).includes(value)) {
    throw new UsageError(
      `--${flag} must be one of ${allowed.join(", ")} (got "${value}")`
    );
  }
  return value as T;
}

/** Parses `process.argv.slice(2)`. Throws UsageError with a plain message. */
export function parseArgs(argv: readonly string[]): Options {
  const raw = new Map<string, string>();
  const bools = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      throw new UsageError(
        `unexpected argument "${arg}" (flags start with --)`
      );
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    if (BOOL_FLAGS.has(name)) {
      if (eq !== -1) throw new UsageError(`--${name} takes no value`);
      bools.add(name);
      continue;
    }
    if (!VALUE_FLAGS.has(name)) throw new UsageError(`unknown flag --${name}`);
    let value: string | undefined;
    if (eq !== -1) value = arg.slice(eq + 1);
    else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
      value = argv[++i];
    }
    if (value === undefined || value.trim() === "") {
      throw new UsageError(`--${name} needs a value`);
    }
    if (raw.has(name)) throw new UsageError(`--${name} given twice`);
    raw.set(name, value.trim());
  }

  const opts: Options = {
    mode: raw.has("recheck") ? "recheck" : "add",
    visibility: "no-link",
    flagship: bools.has("flagship"),
    dryRun: bools.has("dry-run"),
    help: bools.has("help"),
  };
  if (opts.help) return opts;

  if (opts.mode === "recheck") {
    const others = [...raw.keys(), ...bools].filter((k) => k !== "recheck");
    if (others.length > 0) {
      throw new UsageError(
        `--recheck takes no other flags (got --${others.join(", --")})`
      );
    }
    const slug = raw.get("recheck")!;
    if (!KEBAB.test(slug))
      throw new UsageError(`--recheck needs a kebab-case slug`);
    opts.slug = slug;
    return opts;
  }

  opts.from = raw.get("from");
  if (!opts.from) throw new UsageError("--from <project folder> is required");

  const slug = raw.get("slug");
  if (slug !== undefined) {
    if (!KEBAB.test(slug)) {
      throw new UsageError(
        `--slug must be kebab-case: a-z, 0-9 and single dashes (got "${slug}")`
      );
    }
    opts.slug = slug;
  }

  const code = raw.get("code");
  if (code !== undefined) opts.code = oneOf("code", code, CODES);
  else if (!opts.dryRun) {
    throw new UsageError(`--code is required (${CODES.join(", ")})`);
  }

  const vis = raw.get("visibility");
  if (vis !== undefined)
    opts.visibility = oneOf("visibility", vis, VISIBILITIES);

  const date = raw.get("date");
  if (date !== undefined) {
    if (!MONTH.test(date))
      throw new UsageError(`--date must be YYYY-MM (got "${date}")`);
    opts.date = date;
  }

  const featured = raw.get("featured");
  if (featured !== undefined) {
    const n = Number(featured);
    if (!/^\d+$/.test(featured) || !Number.isInteger(n) || n < 1) {
      throw new UsageError(
        `--featured must be a whole number from 1 (got "${featured}")`
      );
    }
    opts.featured = n;
  }

  const summary = raw.get("summary");
  if (summary !== undefined) {
    if (summary.length > 140) {
      throw new UsageError(
        `--summary is ${summary.length} characters; the site allows 140`
      );
    }
    opts.summary = summary;
  }

  const kind = raw.get("kind");
  if (kind !== undefined) opts.kind = oneOf("kind", kind, KINDS);
  const status = raw.get("status");
  if (status !== undefined) opts.status = oneOf("status", status, STATUSES);

  const live = raw.get("live");
  if (live !== undefined) {
    let ok = false;
    try {
      const u = new URL(live);
      ok = u.protocol === "https:" || u.protocol === "http:";
    } catch {
      ok = false;
    }
    if (!ok)
      throw new UsageError(`--live must be an http(s) URL (got "${live}")`);
    opts.live = live;
  }

  const stack = raw.get("stack");
  if (stack !== undefined) {
    const items = stack
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length === 0)
      throw new UsageError("--stack needs at least one item");
    opts.stack = items;
  }

  for (const k of ["cover", "body", "alt", "title"] as const) {
    const v = raw.get(k);
    if (v !== undefined) opts[k] = v;
  }

  // Combinations that would publish something a visibility forbids.
  if (opts.visibility !== "public" && opts.live) {
    throw new UsageError(
      `--live is only for public projects: ${opts.visibility} projects never show links`
    );
  }
  if (opts.visibility === "hidden") {
    const shown = [
      opts.featured !== undefined && "--featured",
      opts.flagship && "--flagship",
      opts.cover && "--cover",
    ].filter(Boolean);
    if (shown.length > 0) {
      throw new UsageError(
        `${shown.join(", ")} cannot be used with --visibility hidden: hidden projects are never shown and get no media`
      );
    }
  }
  if (opts.alt && !opts.cover) {
    throw new UsageError("--alt describes a --cover image; pass --cover too");
  }
  return opts;
}
