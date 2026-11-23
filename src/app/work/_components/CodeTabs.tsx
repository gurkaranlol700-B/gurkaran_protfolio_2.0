import { Pill } from "@/components/hud";
import { CODES, CODE_LABEL, type Code } from "@/lib/codes";

import { workHref } from "./work-routes";
import styles from "./CodeTabs.module.css";

export type CodeTabsProps = {
  /** The page being shown: all work, or one code. */
  current: Code | "all";
};

const TABS: readonly { code: Code | "all"; label: string }[] = [
  { code: "all", label: "All" },
  ...CODES.map((code) => ({ code, label: `${CODE_LABEL[code]}//` })),
];

/**
 * The code filter: ALL · AI// · AUTO// · GAME// · WEB// · DESIGN// · 3D//.
 * Each is a link to a static page (no query state, works without JS); the
 * page you are on carries aria-current and the coral dot.
 */
export function CodeTabs({ current }: CodeTabsProps) {
  return (
    <nav className={styles.tabs} aria-label="Filter by code">
      <ul className={styles.list}>
        {TABS.map(({ code, label }) => {
          const here = code === current;
          return (
            <li key={code}>
              <Pill
                variant={here ? "active" : "outline"}
                href={workHref(code)}
                aria-current={here ? "page" : undefined}
                data-code-tab={code}
              >
                {label}
              </Pill>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
