import { Pill, Tag } from "@/components/hud";
import { ProjectCover } from "@/components/project/ProjectCover";

import { projectHref, type ProjectCardData } from "./ProjectCard.data";
import styles from "./ProjectCard.module.css";

export type ProjectCardProps = { card: ProjectCardData };

/**
 * One archive row: cover thumbnail, CODE//NN, title, summary, year and
 * status. The title is the row's one link; it stretches over the whole row,
 * so the row is one click target with a short accessible name.
 */
export function ProjectCard({ card }: ProjectCardProps) {
  return (
    <article className={styles.card} data-project-card={card.slug}>
      <ProjectCover
        className={styles.thumb}
        slug={card.slug}
        cover={card.cover}
        widths={[640, 960]}
        sizes="(min-width: 768px) 320px, 92vw"
        alt=""
      />

      <div className={styles.main}>
        <span className={styles.tag} data-card-tag="">
          <Tag label={card.tag} />
        </span>
        <h2 className={styles.title}>
          <a className={styles.link} href={projectHref(card.slug)}>
            {card.title}
          </a>
        </h2>
        <p className={styles.summary}>{card.summary}</p>
      </div>

      <dl className={styles.meta}>
        <div className={styles.metaItem}>
          <dt className="sr-only">Year</dt>
          <dd className={styles.year}>{card.year}</dd>
        </div>
        <div className={styles.metaItem}>
          <dt className="sr-only">Status</dt>
          <dd>
            <Pill variant={card.status === "live" ? "active" : "outline"}>
              {card.statusLabel}
            </Pill>
          </dd>
        </div>
      </dl>
    </article>
  );
}
