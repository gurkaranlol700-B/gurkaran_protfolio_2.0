import { Tag } from "@/components/hud";
import { projectHref } from "@/components/works/ProjectCard.data";

import { ProjectCover } from "./ProjectCover";
import styles from "./NextProject.module.css";

export type NextProjectProps = {
  slug: string;
  title: string;
  tag: string;
  cover: { src: string; alt: string; w: number; h: number };
};

/**
 * The closing link of a project page: the next project in the archive's
 * date order, big, with its cover. The title is the link; it stretches over
 * the panel.
 */
export function NextProject({ slug, title, tag, cover }: NextProjectProps) {
  return (
    <nav className={styles.next} aria-labelledby="next-title">
      <h2 id="next-title" className={styles.label}>
        Next project
      </h2>
      <div className={styles.card}>
        <div className={styles.text}>
          <Tag label={tag} />
          <a className={styles.link} href={projectHref(slug)}>
            {title}
          </a>
        </div>
        <ProjectCover
          className={styles.thumb}
          slug={slug}
          cover={cover}
          widths={[640, 960]}
          sizes="(min-width: 768px) 420px, 92vw"
          alt=""
        />
      </div>
    </nav>
  );
}
