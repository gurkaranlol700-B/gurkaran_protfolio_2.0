import { HeroLayout } from "@/components/hero/HeroLayout";
import { GridBackdrop, HudMeta, Pill, Tag, Wordmark } from "@/components/hud";
import { RailDemo } from "./RailDemo";
import { RobotSilhouette } from "./RobotSilhouette";
import styles from "./HeroMock.module.css";

const NAV_LINKS = ["Work", "About", "Timeline", "Studio", "Contact"] as const;

const META = [
  "Class 12",
  "Cambridge International School, Dasuya",
  "Punjab, India",
] as const;

export type HeroMockProps = {
  option: "A" | "B";
  scene: "light" | "dark";
  lines: readonly [string, string];
  /** Position of this frame among all frames, for the caption. */
  frame: number;
  frames: number;
};

/**
 * A static, full-bleed mock-up of the home hero. The stage is exactly one
 * viewport tall so the screenshot shows the real first screen: nav, HUD
 * tag + pill, the two-line headline ending in the coral dot, the robot
 * placeholder standing in front of line 2, the meta line and the rail.
 * Everything but the nav sample, grid and rail is the shared HeroLayout.
 */
export function HeroMock({
  option,
  scene,
  lines,
  frame,
  frames,
}: HeroMockProps) {
  const sceneName = scene === "light" ? "Paper" : "Night";

  return (
    <figure
      className={styles.frame}
      data-scene={scene}
      data-option={option}
      aria-label={`Option ${option} on ${sceneName.toLowerCase()}`}
    >
      <figcaption className={styles.caption}>
        <span className={styles.captionKey}>{`Option ${option}`}</span>
        <span>{sceneName}</span>
        <span className={styles.captionCount}>
          {`${String(frame).padStart(2, "0")} / ${String(frames).padStart(2, "0")}`}
        </span>
      </figcaption>

      <div className={styles.stage}>
        <div className={styles.grid}>
          <GridBackdrop cell={56} />
        </div>

        <div className={styles.nav}>
          <Wordmark />
          <ul className={styles.links}>
            {NAV_LINKS.map((link) => (
              <li key={link}>{link}</li>
            ))}
          </ul>
          <Pill variant="outline" className={styles.menu}>
            Menu
          </Pill>
        </div>

        <HeroLayout
          headlineAs="p"
          tag={
            <>
              <Tag label="AI//00" />
              <Pill variant="active">Active</Pill>
            </>
          }
          headline={lines}
          figure={<RobotSilhouette className={styles.robotSvg} />}
          callout={<span aria-hidden="true">Drag to inspect</span>}
          meta={<HudMeta items={META} />}
        />

        <RailDemo
          className={styles.rail}
          label={`Scenes, option ${option} ${sceneName.toLowerCase()}`}
        />
      </div>
    </figure>
  );
}
