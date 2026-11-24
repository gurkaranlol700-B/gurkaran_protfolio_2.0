import { PanelSlide } from "@/components/shell/PanelSlide";
import { sceneOf, slidesOver } from "@/components/shell/scenes";
import { getRecentlyShipped } from "@/lib/content.server";

import { tickerItems, type TickerItem } from "./ticker";
import styles from "./ticker.module.css";

/** How many entries run along the ticker. */
const COUNT = 5;

function Items({ items }: { items: readonly TickerItem[] }) {
  return (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={item.slug} className={styles.item}>
          <a href={item.href} className={styles.link}>
            <span className={styles.when}>{item.when}</span>
            <span className={styles.name}>{item.title}</span>
            <span className={styles.code}>{item.code}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * Recently shipped (#ticker): the newest entries (content files plus the
 * nightly GitHub sync) as a mono marquee. It is plain CSS: no scroll or
 * animation code. It pauses on hover and while a link inside has focus; with
 * reduced motion (or ?qa=freeze) it is a static, wrapping list. The second
 * copy that makes the loop seamless is hidden from keyboards and screen
 * readers. With nothing to show it keeps the section and says so.
 */
export function ShippedTicker() {
  const items = tickerItems(getRecentlyShipped(COUNT));

  return (
    <PanelSlide
      id="ticker"
      scene={sceneOf("ticker")}
      slide={slidesOver("ticker")}
      className={styles.band}
      aria-labelledby="ticker-title"
    >
      <h2 id="ticker-title" className={styles.label}>
        Recently shipped
      </h2>
      {items.length === 0 ? (
        // keep #ticker (and its place on the rail and in scroll-spy) even
        // when nothing has shipped yet
        <p className={styles.empty}>Nothing shipped yet.</p>
      ) : (
        <div className={styles.marquee}>
          <div className={styles.track}>
            <Items items={items} />
            <div className={styles.copy} aria-hidden="true" inert>
              <Items items={items} />
            </div>
          </div>
        </div>
      )}
    </PanelSlide>
  );
}
