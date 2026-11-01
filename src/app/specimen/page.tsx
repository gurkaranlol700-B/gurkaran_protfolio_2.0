import type { Metadata } from "next";
import {
  Dot,
  GridBackdrop,
  Hairline,
  HudMeta,
  Pill,
  Tag,
} from "@/components/hud";
import { cx } from "@/lib/cx";
import { HeroMock } from "./_components/HeroMock";
import { RailDemo } from "./_components/RailDemo";
import { Wordmark } from "./_components/Wordmark";
import { jost } from "./fonts";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Specimen — Gurkaran",
  description: "Phase 1 visual system for sign-off.",
  robots: { index: false },
};

/** The owner's pick (2026-11-01): headline B. A stays on the page, smaller. */
const CHOSEN = { option: "B", lines: ["Code, games,", "agents, 3D"] } as const;
const ALTERNATIVE = {
  option: "A",
  lines: ["I build things", "with AI"],
} as const;

const SCENES = ["light", "dark"] as const;

/*
 * Swatch hex values and contrast ratios are pre-computed from the oklch
 * tokens: OKLCH -> OKLab -> linear sRGB -> WCAG 2.x relative luminance.
 * Alpha tokens are composited over their scene colour first.
 */
const SWATCHES = [
  {
    key: "paper",
    name: "Paper",
    value: "oklch(96.5% 0.004 260)",
    hex: "#f2f3f6",
    use: "Light scenes",
  },
  {
    key: "ink",
    name: "Ink",
    value: "oklch(16% 0.01 260)",
    hex: "#0b0d12",
    use: "Type, rules, the robot",
  },
  {
    key: "night",
    name: "Night",
    value: "oklch(12% 0.012 265)",
    hex: "#04060a",
    use: "Dark scenes",
  },
  {
    key: "hairline",
    name: "Hairline",
    value: "ink at 14%",
    hex: "#d1d3d6 on paper",
    use: "Rules, outlines",
  },
  {
    key: "muted",
    name: "Muted",
    value: "ink at 58%",
    hex: "#6c6e72 on paper",
    use: "Secondary text, separators",
  },
  {
    key: "coral",
    name: "Coral",
    value: "oklch(68% 0.2 33)",
    hex: "#fb5c3d",
    use: "The dot and active states",
  },
] as const;

type Pair = {
  key: string;
  fg: string;
  bg: string;
  ratio: string;
  verdict: string;
  note: string;
};

const CONTRAST: readonly Pair[] = [
  {
    key: "ink-paper",
    fg: "Ink",
    bg: "Paper",
    ratio: "17.54",
    verdict: "AAA",
    note: "All text on light scenes.",
  },
  {
    key: "paper-night",
    fg: "Paper",
    bg: "Night",
    ratio: "18.34",
    verdict: "AAA",
    note: "All text on dark scenes.",
  },
  {
    key: "muted-paper",
    fg: "Muted",
    bg: "Paper",
    ratio: "4.62",
    verdict: "AA",
    note: "58% is the lowest alpha that clears 4.5:1, so small secondary text is fine.",
  },
  {
    key: "coral-night",
    fg: "Coral",
    bg: "Night",
    ratio: "6.46",
    verdict: "AA",
    note: "Clears 3:1 for the focus ring on dark.",
  },
  {
    key: "muted-night",
    fg: "Muted",
    bg: "Night",
    ratio: "6.32",
    verdict: "AA",
    note: "Paper at 58% on night.",
  },
  {
    key: "coral-paper",
    fg: "Coral",
    bg: "Paper",
    ratio: "2.84",
    verdict: "Fails",
    note: "Why coral is never text or the only cue on light scenes.",
  },
];

const META = [
  "Class 12",
  "Cambridge International School, Dasuya",
  "Punjab, India",
] as const;

export default function SpecimenPage() {
  return (
    <main className={jost.variable} data-scene="light">
      {/* --- masthead ----------------------------------------------------- */}
      <header className={styles.masthead}>
        <div className={styles.mastheadTop}>
          <dl className={styles.facts}>
            <div>
              <dt>Phase</dt>
              <dd>1</dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>
                <time dateTime="2026-11-01">1 Nov 2026</time>
              </dd>
            </div>
            <div>
              <dt>Indexed</dt>
              <dd>No</dd>
            </div>
          </dl>
        </div>

        <div className={styles.mastheadBody}>
          <h1 className={styles.title}>Specimen</h1>
          <div className={styles.intro}>
            <p className={styles.lede}>
              The portfolio&rsquo;s look on one page, before any of it is built.
              In the hero mock-ups the dark figure stands in for the 3D robot.
              Both open choices were made on 1 November: headline B, set in
              Archivo.
            </p>
            <ul className={styles.decisions}>
              <li>
                <Pill variant="active" href="#option-b">
                  Headline B
                </Pill>
              </li>
              <li>
                <Pill variant="active" href="#faces">
                  Archivo
                </Pill>
              </li>
            </ul>
          </div>
        </div>
      </header>

      {/* --- hero options ------------------------------------------------- */}
      <section className={styles.heroes} aria-labelledby="heroes-title">
        <h2 id="heroes-title" className="sr-only">
          Hero headline
        </h2>
        {SCENES.map((scene, s) => (
          <div
            key={scene}
            id={s === 0 ? `option-${CHOSEN.option.toLowerCase()}` : undefined}
          >
            <HeroMock
              option={CHOSEN.option}
              scene={scene}
              lines={CHOSEN.lines}
              frame={s + 1}
              frames={SCENES.length}
            />
          </div>
        ))}

        <figure
          id={`option-${ALTERNATIVE.option.toLowerCase()}`}
          className={styles.alternative}
          data-option={ALTERNATIVE.option}
          aria-label={`Option ${ALTERNATIVE.option}, the alternative`}
        >
          <figcaption className={styles.alternativeCaption}>
            <span className={styles.alternativeKey}>
              {`Option ${ALTERNATIVE.option}`}
            </span>
            <span>Alternative, not chosen</span>
          </figcaption>
          <p className={styles.alternativeHeadline}>
            <span className={styles.alternativeLine}>
              {ALTERNATIVE.lines[0]}
            </span>{" "}
            <span className={styles.alternativeLine}>
              {ALTERNATIVE.lines[1]}
              <Dot />
            </span>
          </p>
        </figure>
      </section>

      {/* --- type ----------------------------------------------------------- */}
      <section className={styles.section} aria-labelledby="type-title">
        <div className={styles.sectionHead}>
          <h2 id="type-title" className={styles.sectionTitle}>
            Type
          </h2>
          <p className={styles.sectionNote}>
            Two families. Archivo carries every word you read, wide for titles
            and normal for text; JetBrains Mono only labels real data: codes,
            dates, counts, places.
          </p>
        </div>

        <div className={styles.typeRows}>
          <div className={styles.typeRow}>
            <dl className={styles.spec}>
              <dt>Display</dt>
              <dd>clamp(40px, 10.4vw, 200px)</dd>
              <dd>Archivo 650, width 125%</dd>
              <dd>0.9 / −0.05em</dd>
            </dl>
            <p className={styles.sampleDisplay}>
              Gurkaran
              <Dot />
            </p>
          </div>

          <div className={styles.typeRow}>
            <dl className={styles.spec}>
              <dt>Section</dt>
              <dd>clamp(36px, 6vw, 96px)</dd>
              <dd>Archivo 600, width 125%</dd>
              <dd>1 / −0.04em</dd>
            </dl>
            <p className={styles.sampleSection}>
              AI, automation, games, web, design and 3D
            </p>
          </div>

          <div className={styles.typeRow}>
            <dl className={styles.spec}>
              <dt>Body</dt>
              <dd>16 → 18px</dd>
              <dd>Archivo 400, width 100%</dd>
              <dd>1.5</dd>
            </dl>
            <p className={styles.sampleBody}>
              Voice Typer turns speech into text without the internet. Whisper
              runs on the laptop&rsquo;s own graphics card, so nothing you say
              leaves the machine, and it still works on a train.
            </p>
          </div>

          <div className={styles.typeRow}>
            <dl className={styles.spec}>
              <dt>HUD</dt>
              <dd>10–11px</dd>
              <dd>JetBrains Mono 500</dd>
              <dd>caps / +0.08em</dd>
            </dl>
            <div className={styles.sampleHud}>
              <Tag label="AI//01" />
              <span>Voice Typer</span>
              <span>Jul 2026</span>
              <span>Offline, CUDA</span>
            </div>
          </div>
        </div>
      </section>

      {/* --- Archivo, with Jost for comparison ------------------------------ */}
      <section
        id="faces"
        className={styles.section}
        data-scene="dark"
        aria-labelledby="faces-title"
      >
        <div className={styles.sectionHead}>
          <h2 id="faces-title" className={styles.sectionTitle}>
            Archivo, not Jost
          </h2>
          <p className={styles.sectionNote}>
            Chosen on 1 November. Same words, weight and tracking: Archivo at
            125% width is flatter and louder than the round, narrow Jost, and
            needs about a quarter more line, so the display size was cut to keep
            headline B on two lines.
          </p>
        </div>

        <div className={styles.faceGrid}>
          <figure className={styles.face}>
            <p className={cx(styles.faceSample, styles.archivo)}>
              <span className={styles.faceLine}>Code, games,</span>{" "}
              <span className={styles.faceLine}>
                agents, 3D
                <Dot />
              </span>
            </p>
            <figcaption className={styles.faceCaption}>
              <Tag label="Archivo" />
              <span>650</span>
              <span>Width 125%</span>
              <span>Chosen</span>
            </figcaption>
          </figure>

          <figure className={styles.face}>
            <p className={cx(styles.faceSample, styles.jost)}>
              <span className={styles.faceLine}>Code, games,</span>{" "}
              <span className={styles.faceLine}>
                agents, 3D
                <Dot />
              </span>
            </p>
            <figcaption className={styles.faceCaption}>
              <Tag label="Jost" />
              <span>650</span>
              <span>Geometric, round</span>
              <span>For comparison</span>
            </figcaption>
          </figure>
        </div>

        <div className={styles.widths} aria-label="Archivo widths">
          {[100, 112, 125].map((wdth) => (
            <div key={wdth} className={styles.widthRow}>
              <span className={styles.widthLabel}>{`wdth ${wdth}`}</span>
              <span
                className={styles.widthSample}
                style={{ fontStretch: `${wdth}%` }}
              >
                Code, games, agents, 3D
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* --- colour --------------------------------------------------------- */}
      <section className={styles.section} aria-labelledby="colour-title">
        <div className={styles.sectionHead}>
          <h2 id="colour-title" className={styles.sectionTitle}>
            Colour
          </h2>
          <p className={styles.sectionNote}>
            Black and white, and one coral dot. Hairline and muted are ink at
            14% and 58%, so on night they become paper at the same strengths.
          </p>
        </div>

        <ul className={styles.swatches}>
          {SWATCHES.map((s) => (
            <li key={s.key} className={styles.swatch} data-swatch={s.key}>
              <span className={styles.chip} aria-hidden="true" />
              <span className={styles.swatchName}>{s.name}</span>
              <span className={styles.swatchData}>{s.value}</span>
              <span className={styles.swatchData}>{s.hex}</span>
              <span className={styles.swatchUse}>{s.use}</span>
            </li>
          ))}
        </ul>

        <div className={styles.contrast}>
          <h3 className={styles.subTitle}>Contrast</h3>
          <table className={styles.table}>
            <caption className="sr-only">
              WCAG 2 contrast ratios, computed from the oklch tokens
            </caption>
            <thead>
              <tr>
                <th scope="col">Pair</th>
                <th scope="col">Sample</th>
                <th scope="col">Ratio</th>
                <th scope="col">WCAG</th>
                <th scope="col" className={styles.noteCol}>
                  Use
                </th>
              </tr>
            </thead>
            <tbody>
              {CONTRAST.map((p) => (
                <tr key={p.key}>
                  <th scope="row" className={styles.pair}>
                    {`${p.fg} on ${p.bg.toLowerCase()}`}
                  </th>
                  <td>
                    <span className={styles.pairSample} data-pair={p.key}>
                      Aa
                    </span>
                  </td>
                  <td className={styles.ratio}>{`${p.ratio}:1`}</td>
                  <td className={styles.verdict}>{p.verdict}</td>
                  <td className={styles.noteCol}>{p.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* --- HUD components --------------------------------------------------- */}
      <section
        id="hud"
        className={cx(styles.section, styles.hudSection)}
        aria-labelledby="hud-title"
      >
        <div className={styles.sectionHead}>
          <h2 id="hud-title" className={styles.sectionTitle}>
            HUD
          </h2>
          <p className={styles.sectionNote}>
            The small parts, shown on both scenes. They only ever carry real
            data, and they stay tiny so the headline can stay huge.
          </p>
        </div>

        <div className={styles.hudPanels}>
          {SCENES.map((scene) => (
            <div key={scene} className={styles.hudPanel} data-scene={scene}>
              <p className={styles.panelLabel}>
                {scene === "light" ? "Paper" : "Night"}
              </p>

              <dl className={styles.parts}>
                <div className={styles.part}>
                  <dt>Tag</dt>
                  <dd className={styles.partDemo}>
                    <Tag label="AI//01" />
                    <Tag label="GAME//04" />
                    <Tag label="3D//02" />
                  </dd>
                </div>

                <div className={styles.part}>
                  <dt>Pill</dt>
                  <dd className={styles.partDemo}>
                    <Pill variant="active">Active</Pill>
                    <Pill variant="outline">Outline</Pill>
                    <Pill variant="solid">Solid</Pill>
                    <Pill variant="outline" href="#hud">
                      Link
                    </Pill>
                  </dd>
                </div>

                <div className={styles.part}>
                  <dt>Rail</dt>
                  <dd className={styles.partDemo}>
                    <RailDemo
                      initialIndex={2}
                      label={`Scenes, ${scene === "light" ? "paper" : "night"} sample`}
                    />
                    <span className={styles.partNote}>
                      Click a dot. Hidden below 768px; phones get a progress
                      bar.
                    </span>
                  </dd>
                </div>

                <div className={styles.part}>
                  <dt>Hairline</dt>
                  <dd className={cx(styles.partDemo, styles.hairlineDemo)}>
                    <Hairline />
                    <Hairline orientation="vertical" />
                    <Hairline />
                  </dd>
                </div>

                <div className={styles.part}>
                  <dt>Grid</dt>
                  <dd className={cx(styles.partDemo, styles.gridDemo)}>
                    <GridBackdrop cell={32} />
                  </dd>
                </div>

                <div className={styles.part}>
                  <dt>Meta</dt>
                  <dd className={styles.partDemo}>
                    <HudMeta items={META} />
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </section>

      {/* --- coral budget ----------------------------------------------------- */}
      <section
        className={styles.section}
        data-scene="dark"
        aria-labelledby="budget-title"
      >
        <div className={styles.sectionHead}>
          <h2 id="budget-title" className={styles.sectionTitle}>
            Coral budget
          </h2>
          <p className={styles.sectionNote}>
            Coral marks a state, never an area. It is never a fill and never
            text, and it is never the only cue: the active rail dot is also
            bigger, and the pill also says active.
          </p>
        </div>

        <ol className={styles.uses}>
          <li className={styles.use}>
            <span className={styles.useDemo}>
              <Wordmark />
            </span>
            <span className={styles.useName}>Wordmark dot</span>
            <span className={styles.useSize}>6px</span>
          </li>
          <li className={styles.use}>
            <span className={styles.useDemo}>
              <span className={styles.useHeadline}>
                3D
                <Dot />
              </span>
            </span>
            <span className={styles.useName}>Headline full stop</span>
            <span className={styles.useSize}>0.15em</span>
          </li>
          <li className={styles.use}>
            <span className={styles.useDemo}>
              <Pill variant="active">Active</Pill>
            </span>
            <span className={styles.useName}>Active pill</span>
            <span className={styles.useSize}>6px</span>
          </li>
          <li className={styles.use}>
            <span className={styles.useDemo}>
              <span className={styles.railDot} />
            </span>
            <span className={styles.useName}>Active rail dot</span>
            <span className={styles.useSize}>9px</span>
          </li>
          <li className={styles.use}>
            <span className={styles.useDemo}>
              <span className={styles.focusDemo}>Focus</span>
            </span>
            <span className={styles.useName}>Focus ring, dark only</span>
            <span className={styles.useSize}>2px</span>
          </li>
        </ol>

        <dl className={cx(styles.facts, styles.budgetFacts)}>
          <div>
            <dt>Coral on screen</dt>
            <dd data-coral-share="">0.04%</dd>
          </div>
          <div>
            <dt>Cap</dt>
            <dd>5%</dd>
          </div>
          <div>
            <dt>Measured</dt>
            <dd>Hero B, 1440 × 900</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
