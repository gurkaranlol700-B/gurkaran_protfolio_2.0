import { Dot, HudMeta, Pill } from "@/components/hud";
import { getLastSynced } from "@/lib/content.server";

import { site } from "../../../content/site";
import { splitEmail, spokenEmail } from "./email";
import { EmailPill } from "./EmailPill";
import { legalItems } from "./footer-format";
import { githubLabel } from "./GitHubMark";
import { PanelSlide } from "./PanelSlide";
import { ReplayIntroPill } from "./ReplayIntroPill";
import { slidesOver } from "./scenes";
import styles from "./Footer.module.css";

/**
 * The closing scene (#contact, night): a massive LET'S BUILD with the coral
 * dot, the contact pills, and the tiny legal row. The email address is split
 * here on the server and only ever joined in the visitor's browser on click;
 * without JavaScript it is spelled out in words instead.
 */
export function Footer() {
  const email = splitEmail(site.contact.email);
  const legal = legalItems({
    year: new Date().getUTCFullYear(),
    name: site.name,
    studio: site.studio.name,
    lastSynced: getLastSynced(),
  });

  return (
    <PanelSlide
      as="footer"
      id="contact"
      scene="dark"
      slide={slidesOver("contact")}
      className={styles.footer}
      aria-labelledby="contact-title"
    >
      <h2 id="contact-title" className={styles.title}>
        Let’s build
        <Dot className={styles.dot} />
      </h2>

      <div className={styles.actions}>
        <ul className={styles.pills}>
          <li>
            <EmailPill user={email.user} domain={email.domain} />
          </li>
          {site.contact.github.map((profile) => (
            <li key={profile.url}>
              <Pill
                variant="outline"
                href={profile.url}
                aria-label={githubLabel(profile.handle)}
              >
                {`GitHub · ${profile.handle}`}
              </Pill>
            </li>
          ))}
          <li>
            <Pill variant="outline" href="/work/">
              All work
            </Pill>
          </li>
          <li>
            <ReplayIntroPill />
          </li>
        </ul>
        <noscript>
          <p className={styles.noscript}>{`email: ${spokenEmail(email)}`}</p>
        </noscript>
      </div>

      <HudMeta className={styles.legal} items={legal} />
    </PanelSlide>
  );
}
