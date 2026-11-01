import { z } from "zod";
import { SERVICE_IDS, ServiceId } from "./schema";

export const Site = z.strictObject({
  name: z.string().min(1),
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
