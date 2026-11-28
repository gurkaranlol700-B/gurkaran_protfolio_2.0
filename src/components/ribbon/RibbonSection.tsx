import { Pill } from "@/components/hud";
import { PanelSlide } from "@/components/shell/PanelSlide";
import { sceneOf, slidesOver } from "@/components/shell/scenes";
import { getFeatured } from "@/lib/content.server";

import { formatCount } from "./ribbon-math";
import { ribbonItems, type RibbonItem } from "./ribbon-items";
import { RibbonStage } from "./RibbonStage";
import styles from "./ribbon.module.css";

/**
 * Scene 4, Selected work (#work, light): the featured projects on a bent
 * ribbon. The server renders the baseline, a CSS scroll-snap row of real
 * links (what phones, reduced motion, ?qa=freeze and no-JS visitors see:
 * every card with its own caption). RibbonStage enhances it from 768px wide
 * (and 600px tall) with the pin, the DOM ribbon and, once its textures
 * load, the WebGL ribbon.
 *
 * Pictures: the 640 and 960 renditions only (the cards are never wider
 * than ~640 CSS px), at low priority. The static row loads them lazily (on
 * a phone it is screens down the page); the pin switches them to eager
 * the moment it mounts, as a pinned row's images are (master plan section
 * 12). The 960 is also the texture size.
 */
export function RibbonSection() {
  const items = ribbonItems(getFeatured());
  const n = items.length;

  return (
    <PanelSlide
      id="work"
      scene={sceneOf("work")}
      slide={slidesOver("work")}
      className={styles.scene}
      aria-labelledby="work-title"
    >
      <RibbonStage
        items={items}
        head={
          <div className={styles.head}>
            <div className={styles.headRow}>
              <p className={styles.kicker}>{`${n} projects`}</p>
              {/* Server markup, in the heading's flow: a link, not a card.
                  Reachable with no JS, on the static row and on the pin. */}
              <Pill variant="solid" href="/work/" data-ribbon-archive="">
                {"All work "}
                <span aria-hidden="true">→</span>
              </Pill>
            </div>
            <h2 id="work-title" className={styles.title}>
              Selected work
            </h2>
          </div>
        }
      >
        <ol className={styles.track} data-ribbon-track="">
          {items.map((item, i) => (
            <RibbonCard key={item.slug} item={item} index={i} count={n} />
          ))}
        </ol>
      </RibbonStage>
    </PanelSlide>
  );
}

/**
 * One card: a real link to the project's page, its cover, and its caption
 * (title · summary · 03 / 08). On the pinned ribbon the caption moves to
 * the shared line under the centre card and stays here for screen readers.
 */
function RibbonCard({
  item,
  index,
  count,
}: {
  item: RibbonItem;
  index: number;
  count: number;
}) {
  const { cover } = item;
  return (
    <li className={styles.item} data-ribbon-item="">
      <a
        className={styles.card}
        href={item.href}
        data-ribbon-card=""
        data-index={index}
        draggable={false}
      >
        <span className={styles.media}>
          <picture>
            {cover.avifSrcSet ? (
              <source
                type="image/avif"
                srcSet={cover.avifSrcSet}
                sizes={SIZES}
              />
            ) : null}
            {/* A plain <img>: a static export cannot optimise, and the
                media pipeline already wrote every rendition. Decorative:
                the title beside it names the project. */}
            <img
              src={cover.src}
              srcSet={cover.srcSet}
              sizes={cover.srcSet ? SIZES : undefined}
              width={cover.w}
              height={cover.h}
              alt=""
              decoding="async"
              loading="lazy"
              fetchPriority="low"
              draggable={false}
            />
          </picture>
        </span>
        <span className={styles.caption}>
          <span className={styles.name}>{item.title}</span>
          <span className={styles.sep} aria-hidden="true">
            {" · "}
          </span>
          <span className={styles.summary}>{item.summary}</span>
          <span className={styles.sep} aria-hidden="true">
            {" · "}
          </span>
          <span className={styles.count}>{formatCount(index, count)}</span>
        </span>
      </a>
    </li>
  );
}

/** The card's width in each layout (ribbon.module.css). */
const SIZES = "(min-width: 1280px) 38vw, (min-width: 768px) 46vw, 80vw";
