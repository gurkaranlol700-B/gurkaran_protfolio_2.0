import type { ReactNode } from "react";

import { Footer } from "@/components/shell/Footer";
import { Nav } from "@/components/shell/Nav";
import { SmoothScroll } from "@/components/shell/SmoothScroll";

import styles from "./PageFrame.module.css";

/**
 * The shell around an inner page (/work, /projects/*): the same Nav, motion
 * engine and LET'S BUILD footer as the home page, with the page between them
 * in the skip link's <main>. The home page's scene rail is not here: it maps
 * the home scenes only.
 */
export function PageFrame({ children }: { children: ReactNode }) {
  return (
    <SmoothScroll>
      <Nav />
      <main id="main" tabIndex={-1} className={styles.main}>
        {children}
      </main>
      <Footer />
    </SmoothScroll>
  );
}
