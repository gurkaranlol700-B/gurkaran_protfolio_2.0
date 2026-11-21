import { GridBackdrop, HudMeta, Pill, Tag } from "@/components/hud";
import type { HeroCopy } from "@/lib/site-schema";
import { cx } from "@/lib/cx";

import { site } from "../../../content/site";
import { HeroLayout } from "./HeroLayout";
import { RobotStage } from "./RobotStage";
import styles from "./hero.module.css";

/** The meta line's parts, as content/site.ts joins them. */
export const META_SEPARATOR = " · ";

export type HeroProps = {
  /** Defaults to content/site.ts. */
  copy?: HeroCopy;
  className?: string;
};

/**
 * The home hero (server component): the HUD tag and ACTIVE pill, the
 * two-line h1 ending in the coral dot, AI01 standing in front of line 2 on
 * the hairline grid, the "drag to inspect" hint (mouse and pen only, once
 * the 3D is live) and the meta line on the floor.
 *
 * The h1 is plain server-rendered text, painted at full opacity from the first
 * frame: it is the page's LCP. The robot's poster and canvas sit in front of
 * line 2 but are transparent around the figure, and absolutely placed, so
 * the 3D mounting later shifts nothing.
 *
 * It sizes itself to the first screen of the home page's #top panel: the
 * sticky nav floats over its top (--hero-top, 68px) and the next panel's
 * rounded top slides over its bottom (--hero-under, 24px); both are CSS
 * variables on the root (hero.module.css) for any other page.
 */
export function Hero({ copy = site.hero, className }: HeroProps) {
  if (!copy) {
    throw new Error(
      "content/site.ts has no `hero` copy: the home hero needs it"
    );
  }
  return (
    <div className={cx(styles.root, className)} data-hero-root="">
      <div className={styles.grid}>
        <GridBackdrop cell={56} />
      </div>
      <HeroLayout
        tag={
          <>
            <Tag label={copy.tag} />
            <Pill variant="active">Active</Pill>
          </>
        }
        headline={[copy.line1, copy.line2]}
        figure={<RobotStage />}
        callout={<span aria-hidden="true">Drag to inspect</span>}
        meta={<HudMeta items={copy.meta.split(META_SEPARATOR)} />}
      />
    </div>
  );
}
