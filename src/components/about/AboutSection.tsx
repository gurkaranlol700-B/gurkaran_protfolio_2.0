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
 * Images (public/media/about/): the robot film's backdrop still
 * (shot_cine1.png, in black and white) and its hero frame (robot_hero.png).
 * The exact recipe is ABOUT_RECIPE in about-media.ts; make-about-media.ts
 * makes them.
 *
 * Both pictures are drawn object-fit: cover over a box that can be taller
 * than 16:9, so `sizes` asks for the cropped width: 178vh (16/9 of the
 * height) on a portrait or 16:10 stage, 100vw on a wider one. On phones the
 * card picture is a square about 100vw - 40px wide, drawn ~160vw wide.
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
            sizes="(max-aspect-ratio: 16/9) 178vh, 100vw"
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
            sizes="(max-width: 767px) 160vw, (max-aspect-ratio: 16/9) 178vh, 100vw"
            className={styles.cardPicture}
          />
          <div
            className={styles.scrim}
            aria-hidden="true"
            data-about-scrim=""
          />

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
                {facts.multiCoded ? (
                  <p className={styles.note}>
                    {"A project can count under more than one discipline."}
                  </p>
                ) : null}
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
                      <a
                        className={styles.clientName}
                        href={`/projects/${slug}/`}
                      >
                        {title}
                      </a>
                      <span className={styles.clientSummary}>{summary}</span>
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
