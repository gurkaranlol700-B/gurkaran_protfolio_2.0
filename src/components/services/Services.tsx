import { PanelSlide } from "@/components/shell/PanelSlide";
import { splitEmail, spokenEmail } from "@/components/shell/email";
import { sceneOf, slidesOver } from "@/components/shell/scenes";
import { getPublicProjects } from "@/lib/content.server";

import { site } from "../../../content/site";
import { proofChips } from "./proof";
import { ServicesAccordion, type ServiceRow } from "./ServicesAccordion";
import styles from "./services.module.css";

/**
 * With no JavaScript the buttons cannot open anything, so every panel is shown
 * open instead (and the address is spelled out, as in the footer).
 */
const NO_SCRIPT_CSS =
  "[data-acc-panel]{grid-template-rows:1fr!important;visibility:visible!important;transition:none!important}";

/**
 * The Studio scene (#studio, light): the services as an accordion. Rows come
 * from content/site.ts; each row's Proof chips are the public projects whose
 * `proofFor` lists that service.
 */
export function Services() {
  const projects = getPublicProjects();
  const rows: ServiceRow[] = site.services.map((service) => ({
    id: service.id,
    title: service.title,
    description: service.description,
    proof: proofChips(projects, service.id),
  }));
  const email = splitEmail(site.contact.email);

  return (
    <PanelSlide
      id="studio"
      scene={sceneOf("studio")}
      slide={slidesOver("studio")}
      className={styles.scene}
      aria-labelledby="studio-title"
    >
      <div className={styles.head}>
        <p className={styles.kicker}>{site.studio.name}</p>
        <h2 id="studio-title" className={styles.title}>
          Services we provide
        </h2>
        <span className={styles.echo} aria-hidden="true">
          Services we provide
        </span>
      </div>
      <p className={styles.lede}>
        Small builds, start to finish. Open a row to see what is included and
        what we have already shipped.
      </p>

      <ServicesAccordion rows={rows} email={email} />

      <noscript>
        <style>{NO_SCRIPT_CSS}</style>
        <p className={styles.noscript}>{`email: ${spokenEmail(email)}`}</p>
      </noscript>
    </PanelSlide>
  );
}
