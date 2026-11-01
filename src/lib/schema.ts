import { z } from "zod";
import { CODES } from "./codes";

export const SERVICE_IDS = [
  "websites",
  "ai-automation",
  "games",
  "3d",
  "design",
  "webapps",
] as const;
export const ServiceId = z.enum(SERVICE_IDS);
export type ServiceId = z.infer<typeof ServiceId>;

const CodeSchema = z.enum(CODES);
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "must be YYYY-MM");
/**
 * A real calendar day, `YYYY-MM-DD`. YAML reads an unquoted 2026-10-31 as a
 * Date (midnight UTC), so that is accepted and turned back into the same day.
 */
const Day = z.preprocess(
  (v) =>
    v instanceof Date && !Number.isNaN(v.getTime())
      ? v.toISOString().slice(0, 10)
      : v,
  z.iso.date({ error: "must be YYYY-MM-DD" })
);
const Kebab = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be kebab-case (a-z, 0-9, -)");

const Image = z.strictObject({
  src: z.string().min(1),
  alt: z.string().min(1),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
});

const Fact = z.strictObject({
  label: z.string().min(1),
  value: z.string().min(1),
  source: z.string().min(1, "every fact needs a source"),
});

export const ProjectFrontmatter = z
  .strictObject({
    slug: Kebab,
    title: z.string().min(1),
    summary: z.string().min(1).max(140),
    date: Month,
    end: Month.optional(),
    /** Day the entry was last revised; feeds getLastSynced(). */
    updated: Day.optional(),
    code: CodeSchema,
    tags: z.array(CodeSchema).optional(),
    kind: z.enum(["personal", "studio", "client", "school"]),
    status: z.enum(["live", "shipped", "in-progress", "paused"]),
    visibility: z.enum(["public", "no-link", "hidden"]),
    role: z.string().min(1).optional(),
    stack: z.array(z.string().min(1)).min(1),
    credits: z.array(z.string().min(1)).optional(),
    /** `owner/name`. Internal merge key against GitHub data; never published. */
    repo: z
      .string()
      .regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, "must be owner/name")
      .optional(),
    links: z
      .strictObject({
        live: z.url().optional(),
        repo: z.url().optional(),
        download: z.url().optional(),
      })
      .optional(),
    cover: Image,
    loop: z
      .strictObject({
        mp4: z.string().min(1),
        webm: z.string().min(1),
        poster: z.string().min(1),
      })
      .optional(),
    gallery: z.array(Image).optional(),
    model: z
      .strictObject({
        glb: z.string().min(1),
        poster: z.string().min(1),
        animation: z.string().min(1).optional(),
      })
      .optional(),
    featured: z.number().int().min(1).optional(),
    flagship: z.boolean().optional(),
    proofFor: z.array(ServiceId).optional(),
    facts: z.array(Fact).optional(),
  })
  .refine((p) => p.end === undefined || p.end >= p.date, {
    path: ["end"],
    message: "end must not be before date",
  });
export type ProjectFrontmatter = z.infer<typeof ProjectFrontmatter>;

export type Project = ProjectFrontmatter & {
  /** Rendered markdown body (HTML). Empty for auto-generated GitHub cards. */
  bodyHtml: string;
  source: "manual" | "github";
};

/**
 * What the site is allowed to see. No `repo`; `links` only when
 * `visibility === "public"`; hidden projects never exist in this type.
 */
export type PublicProject = Omit<Project, "repo" | "visibility" | "links"> & {
  visibility: "public" | "no-link";
  links?: ProjectFrontmatter["links"];
};

export const GithubRepo = z.strictObject({
  owner: z.string().min(1),
  name: z.string().min(1),
  description: z.string().nullable(),
  homepage: z.string().nullable(),
  language: z.string().nullable(),
  pushedAt: z.iso.datetime({ offset: true }),
  topics: z.array(z.string()),
  readmeExcerpt: z.string().nullable(),
  socialImage: z.string().nullable(),
});
export type GithubRepo = z.infer<typeof GithubRepo>;

export const GithubGenerated = z.strictObject({
  repos: z.array(GithubRepo),
});
export type GithubGenerated = z.infer<typeof GithubGenerated>;
