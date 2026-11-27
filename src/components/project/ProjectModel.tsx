import { ModelStage } from "./ModelStage";
import styles from "./ProjectModel.module.css";
import type { ModelStagePreset } from "./ModelStagePresets";

export type ProjectModelProps = {
  preset: ModelStagePreset;
};

/**
 * The project page's live 3D model, under the story: a labelled section with
 * the poster first and the turntable after (see ModelStage). The server renders
 * only the poster and the heading; three.js loads when the stage mounts.
 */
export function ProjectModel({ preset }: ProjectModelProps) {
  return (
    <section
      className={styles.section}
      aria-labelledby="model-title"
      data-project-model={preset.slug}
    >
      <h2 id="model-title" className={styles.title}>
        In 3D
      </h2>
      <ModelStage preset={preset} className={styles.stage} />
    </section>
  );
}
