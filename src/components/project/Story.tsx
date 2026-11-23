import type { PublicProject } from "@/lib/schema";

import styles from "./Story.module.css";

export type StoryProps = {
  /** Build-time HTML from the project's markdown (content-core). */
  bodyHtml: string;
  facts?: PublicProject["facts"];
};

/**
 * The project's story, rendered at build time (no client JS): the markdown
 * body in a readable measure, its four h2 parts numbered in the HUD voice.
 * Sourced numbers sit beside it as "In numbers" (their sources stay in the
 * content files). Renders nothing when there is neither.
 */
export function Story({ bodyHtml, facts }: StoryProps) {
  const hasFacts = Boolean(facts && facts.length > 0);
  if (!bodyHtml && !hasFacts) return null;

  return (
    <div className={styles.story}>
      {bodyHtml ? (
        <div
          className={styles.prose}
          data-story=""
          // Our own markdown, rendered by marked at build time; for a no-link
          // project the content layer has already removed every anchor.
          dangerouslySetInnerHTML={{ __html: bodyHtml }}
        />
      ) : null}

      {hasFacts ? (
        <aside className={styles.numbers} aria-labelledby="numbers-title">
          <h2 id="numbers-title" className={styles.numbersTitle}>
            In numbers
          </h2>
          <dl className={styles.facts}>
            {facts!.map((fact) => (
              <div key={fact.label} className={styles.fact}>
                <dt className={styles.factLabel}>{fact.label}</dt>
                <dd className={styles.factValue}>{fact.value}</dd>
              </div>
            ))}
          </dl>
        </aside>
      ) : null}
    </div>
  );
}
