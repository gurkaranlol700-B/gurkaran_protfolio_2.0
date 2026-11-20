import { z } from "zod";
import { SERVICE_IDS, ServiceId } from "./schema";

/**
 * The home hero's copy: the two headline lines (the h1, ending in the coral
 * dot), the HUD tag, and the meta line. `meta` is built from `bio` in
 * content/site.ts, its parts joined by " · " (HudMeta breaks between them).
 */
export const HeroCopy = z.strictObject({
  line1: z.string().min(1),
  line2: z.string().min(1),
  tag: z.string().min(1),
  meta: z.string().min(1),
});
export type HeroCopy = z.infer<typeof HeroCopy>;

export const Site = z.strictObject({
  name: z.string().min(1),
  /**
   * Optional only so a site.ts written before the hero existed still
   * validates (check:content's own fixtures have none); the home hero
   * refuses to build without it.
   */
  hero: HeroCopy.optional(),
  bio: z.strictObject({
    class: z.string().min(1),
    school: z.string().min(1),
    town: z.string().min(1),
    region: z.string().min(1),
    country: z.string().min(1),
  }),
  studio: z.strictObject({
    name: z.string().min(1),
    /** The studio partner's name; null: the owner decided not to name one (2026-11-01). */
    partner: z.string().min(1).nullable(),
  }),
  contact: z.strictObject({
    email: z.email(),
    github: z
      .array(z.strictObject({ handle: z.string().min(1), url: z.url() }))
      .min(1),
  }),
  services: z
    .array(
      z.strictObject({
        id: ServiceId,
        title: z.string().min(1),
        description: z.string().min(1),
      })
    )
    .refine(
      (list) =>
        list.length === SERVICE_IDS.length &&
        new Set(list.map((s) => s.id)).size === SERVICE_IDS.length,
      { message: "services must list each ServiceId exactly once" }
    ),
});
export type Site = z.infer<typeof Site>;
