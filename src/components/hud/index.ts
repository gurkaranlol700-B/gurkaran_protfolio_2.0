// Server-safe HUD components and types. `Rail` is a client component: import
// it directly from "@/components/hud/Rail" — never re-export its value here,
// so Server Components can use this barrel without crossing the boundary.

export { Dot, type DotProps } from "./Dot";
export { GridBackdrop, type GridBackdropProps } from "./GridBackdrop";
export { Hairline, type HairlineProps } from "./Hairline";
export { HudMeta, type HudMetaProps } from "./HudMeta";
export { Pill, type PillProps, type PillVariant } from "./Pill";
export type { RailItem, RailProps } from "./Rail";
export { Tag, type TagProps } from "./Tag";
export { Wordmark, type WordmarkProps } from "./Wordmark";
