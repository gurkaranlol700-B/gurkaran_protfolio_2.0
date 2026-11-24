import type { CSSProperties, ReactNode } from "react";

import { HudMeta, Pill } from "@/components/hud";
import { PanelSlide } from "@/components/shell/PanelSlide";
import { sceneOf, slidesOver } from "@/components/shell/scenes";
import { getPublicProjects } from "@/lib/content.server";
import { cx } from "@/lib/cx";

import { site } from "../../../content/site";
import { aboutFacts } from "./about-facts";
import { AboutPicture } from "./AboutPicture";
import { AboutStage } from "./AboutStage";
import styles from "./About.module.css";

/**
 * Scene 2, About / Studio (#about, night). A small card between the words
 * ABOUT and STUDIO grows into a full panel as you scroll, the words slide
 * off to the sides, and the panel's two columns come in: me, and the studio.
 * The server renders the static full card; AboutStage adds the pin.
 *
 * Images (public/media/about/, made with scripts/media.ts's settings:
 * lanczos3, WebP q80 under 180 KB, AVIF q55, 1600/960/640 wide, 16:9):
 *   backdrop  blender-mcp/shot_cine1.png, a still from the robot film,
 *             in black and white (luminance, contrast x1.12)
 *   robot     blender-mcp/robot_hero.png, the film's hero frame
 */
export function AboutSection() {
  const facts = aboutFacts(getPublicProjects());
  const { bio, studio, services } = site;

  return (
    <PanelSlide
      id="about"
      scene={sceneOf("about")}
      slide={slidesOver("about")}
      aria-labelledby="about-title"
    >
      <AboutStage className={styles.stage}>
        <div className={styles.backdrop} aria-hidden="true">
          <AboutPicture
            name="backdrop"
            alt=""
            sizes="100vw"
            className={styles.backdropPicture}
          />
          <div className={styles.shade} data-about-shade="" />
        </div>

        <h2 id="about-title" className={styles.title}>
          <span className={styles.word} data-about-word="left">
            About
          </span>{" "}
          <span className="sr-only">and</span>{" "}
          <span className={styles.word} data-about-word="right">
            Studio
          </span>
        </h2>

        <div className={styles.card} data-about-card="">
          <AboutPicture
            name="robot"
            alt="A still from my Blender robot film: a red robot with glowing white joints walking out of the dark"
            sizes="(max-width: 767px) 100vw, 94vw"
            className={styles.cardPicture}
          />
          <div className={styles.scrim} aria-hidden="true" />

          <div className={styles.content} data-about-content="">
            <div className={cx(styles.column, styles.me)}>
              <Line as="h3" row={0} className={styles.label}>
                Me
              </Line>
              <Line as="p" row={1} className={styles.lead}>
                {
                  "I build AI tools, automations, games, websites, design and 3D."
                }
              </Line>
              <Line row={2}>
                <HudMeta
                  className={styles.meta}
                  items={[
                    bio.class,
                    `${bio.school}, ${bio.town}`,
                    `${bio.region}, ${bio.country}`,
                  ]}
                />
              </Line>
              <Line row={3} className={styles.counts}>
                <p className={styles.total}>
                  {`${facts.total} projects on this site`}
                </p>
                <ul
                  className={styles.codes}
                  aria-label="Projects by discipline"
                >
                  {facts.counts.map(({ code, name, count }) => (
                    <li key={code} className={styles.code}>
                      <span>{name}</span>{" "}
                      <span className={styles.count}>{count}</span>
                    </li>
                  ))}
                </ul>
                <p className={styles.note}>
                  {"A project can sit under two disciplines."}
                </p>
              </Line>
            </div>

            <div className={cx(styles.column, styles.studio)}>
              <Line as="h3" row={0} className={styles.label}>
                Studio
              </Line>
              <Line as="p" row={1} className={styles.lead}>
                {`${studio.name} is our studio. This is what we take on.`}
              </Line>
              <Line row={2}>
                <ol className={styles.services} aria-label="What we take on">
                  {services.map(({ id, title }) => (
                    <li key={id} className={styles.service}>
                      {title}
                    </li>
                  ))}
                </ol>
              </Line>
              {facts.clients.length > 0 ? (
                <Line row={3} className={styles.clients}>
                  <h4 className={styles.label}>Client work</h4>
                  {facts.clients.map(({ slug, title, summary }) => (
                    <p key={slug} className={styles.client}>
                      <strong className={styles.clientName}>{title}</strong>
                      {` ${summary}`}
                    </p>
                  ))}
                </Line>
              ) : null}
            </div>

            <Line as="ul" row={4} className={styles.pills}>
              <li>
                <Pill variant="solid" href="#work">
                  See the work
                </Pill>
              </li>
              <li>
                <Pill variant="outline" href="#contact">
                  Hire the studio
                </Pill>
              </li>
            </Line>
          </div>
        </div>
      </AboutStage>
    </PanelSlide>
  );
}

/**
 * One line of the card's content: it rises in (row 0 first, 60ms apart) once
 * the card has grown, and fades up on phones.
 */
function Line({
  as: Tag = "div",
  row,
  className,
  children,
}: {
  as?: "div" | "p" | "h3" | "ul";
  row: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag
      className={cx(styles.line, className)}
      style={{ "--line": row } as CSSProperties}
      data-about-line=""
    >
      {children}
    </Tag>
  );
}
