import { Dot, GridBackdrop, HudMeta, Pill, Tag } from "@/components/hud";
import { RailDemo } from "./RailDemo";
import { RobotSilhouette } from "./RobotSilhouette";
import { Wordmark } from "./Wordmark";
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

        <div className={styles.center}>
          <div className={styles.hud}>
            <Tag label="AI//00" />
            <Pill variant="active">Active</Pill>
          </div>

          <div className={styles.headlineWrap}>
            <p className={styles.headline}>
              <span className={styles.line}>{lines[0]}</span>{" "}
              <span className={styles.line}>
                <span className={styles.lastLine}>{lines[1]}</span>
                <Dot className={styles.headlineDot} />
              </span>
            </p>

            <div className={styles.robot}>
              <RobotSilhouette className={styles.robotSvg} />
              <span className={styles.drag} aria-hidden="true">
                <span className={styles.dragRule} />
                Drag to inspect
              </span>
            </div>
          </div>
        </div>

        <div className={styles.footer}>
          <HudMeta items={META} />
        </div>

        <RailDemo
          className={styles.rail}
          label={`Scenes, option ${option} ${sceneName.toLowerCase()}`}
        />
      </div>
    </figure>
  );
}
