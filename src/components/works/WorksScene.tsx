import { codeNumbers } from "@/components/project/project-meta";
import { PanelSlide } from "@/components/shell/PanelSlide";
import { sceneOf, slidesOver } from "@/components/shell/scenes";
import { getFlagships, getPublicProjects } from "@/lib/content.server";

import { toCardData } from "./ProjectCard.data";
import { WorksRing } from "./WorksRing";
import styles from "./works.module.css";

/** The archive: the WORKS scene's way out (the first link to /work on home). */
const ARCHIVE_HREF = "/work/";

/**
 * The home page's `#works` scene: the six flagships (one per code) as the
 * WORKS '26 ring -> drum. Server side, so only public, link-stripped card
 * data reaches the client island; CODE//NN is counted over every public
 * project, the same number the archive and project pages show.
 */
export function WorksScene() {
  const tags = codeNumbers(getPublicProjects());
  const cards = getFlagships().map((p) => toCardData(p, tags.get(p.slug)!));
  return (
    <PanelSlide
      id="works"
      scene={sceneOf("works")}
      slide={slidesOver("works")}
      className={styles.scene}
      aria-labelledby="works-title"
    >
      <WorksRing cards={cards} archiveHref={ARCHIVE_HREF} />
    </PanelSlide>
  );
}
