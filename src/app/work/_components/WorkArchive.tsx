import { Dot, HudMeta } from "@/components/hud";
import { PageFrame } from "@/components/project/PageFrame";
import { codeNumbers } from "@/components/project/project-meta";
import { PanelSlide } from "@/components/shell/PanelSlide";
import { ArchiveDrum } from "@/components/works/ArchiveDrum";
import { ListView } from "@/components/works/ListView";
import { toCardData } from "@/components/works/ProjectCard.data";
import { CODE_LABEL, CODE_NAME, type Code } from "@/lib/codes";
import { getByCode, getPublicProjects } from "@/lib/content.server";

import { CodeTabs } from "./CodeTabs";
import { countLabel } from "./count-label";
import styles from "./WorkArchive.module.css";

/**
 * /work and /work/[code]: the archive as a server-rendered list, newest
 * first, under the code filter. Numbers (CODE//NN) are counted over every
 * public project, so a project keeps its number on every filtered page.
 * With the motion engine the list is enhanced into the full-screen drum
 * (ArchiveDrum); the list stays the baseline and the "List" view.
 */
export function WorkArchive({ code }: { code: Code | "all" }) {
  const all = getPublicProjects();
  const shown = code === "all" ? all : getByCode(code);
  const tags = codeNumbers(all);
  const cards = shown.map((p) => toCardData(p, tags.get(p.slug)!));
  const title = code === "all" ? "Work" : CODE_NAME[code];
  const label = code === "all" ? "All projects" : `${CODE_NAME[code]} projects`;

  return (
    <PageFrame>
      <PanelSlide
        id="archive"
        scene="light"
        className={styles.archive}
        aria-labelledby="archive-title"
      >
        <header className={styles.header}>
          <HudMeta
            className={styles.meta}
            items={[
              code === "all" ? "Archive" : `${CODE_LABEL[code]}//`,
              countLabel(cards.length),
            ]}
          />
          <h1 id="archive-title" className={styles.title}>
            {title}
            <Dot className={styles.dot} />
          </h1>
          <CodeTabs current={code} />
        </header>

        <ArchiveDrum cards={cards} label={label}>
          <ListView cards={cards} label={label} />
        </ArchiveDrum>
      </PanelSlide>
    </PageFrame>
  );
}
