import type { ReactNode } from "react";

import { Pill, Tag } from "@/components/hud";
import type { PublicProject } from "@/lib/schema";
import { cx } from "@/lib/cx";

import { Arrow } from "./Arrow";
import { STATUS_LABEL, yearLabel } from "./project-meta";
import styles from "./FactsStrip.module.css";

export type FactsStripProps = {
  project: Pick<
    PublicProject,
    "date" | "end" | "role" | "stack" | "status" | "visibility" | "links"
  >;
  /** The site's catalogue number, e.g. `WEB//03`. */
  tag: string;
};

const LINKS = [
  ["live", "Live"],
  ["repo", "Repo"],
  ["download", "Download"],
] as const;

/**
 * The HUD facts row under the summary: CODE//NN · year · role · stack ·
 * status · links. Links are drawn only for a public project. The content
 * layer already strips them from no-link ones; this checks again.
 */
export function FactsStrip({ project, tag }: FactsStripProps) {
  const links =
    project.visibility === "public" && project.links
      ? LINKS.flatMap(([key, label]) => {
          const href = project.links?.[key];
          return href ? [{ key, label, href }] : [];
        })
      : [];

  return (
    <section className={styles.strip} aria-labelledby="facts-title">
      <h2 id="facts-title" className="sr-only">
        Project facts
      </h2>
      <dl className={styles.list}>
        <Cell label="Code">
          <Tag label={tag} />
        </Cell>
        <Cell label="Year">{yearLabel(project.date, project.end)}</Cell>
        {project.role ? <Cell label="Role">{project.role}</Cell> : null}
        <Cell label="Stack" wide>
          <ul className={styles.stack}>
            {project.stack.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Cell>
        <Cell label="Status">
          <Pill variant={project.status === "live" ? "active" : "outline"}>
            {STATUS_LABEL[project.status]}
          </Pill>
        </Cell>
        {links.length > 0 ? (
          <Cell label="Links">
            <ul className={styles.links}>
              {links.map(({ key, label, href }) => (
                <li key={key}>
                  <Pill variant="outline" href={href} data-project-link={key}>
                    {label}
                    <Arrow direction="out" className={styles.arrow} />
                  </Pill>
                </li>
              ))}
            </ul>
          </Cell>
        ) : null}
      </dl>
    </section>
  );
}

function Cell({
  label,
  wide = false,
  children,
}: {
  label: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cx(styles.cell, wide && styles.wide)}>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>{children}</dd>
    </div>
  );
}
