import type { Metadata } from "next";

import { Hero } from "@/components/hero/Hero";

import styles from "./page.module.css";

// TEMPORARY QA route for Task 7 (robot hero), built while the home page shell
// (Task 5) is in flight. Once Task 5 merges, Hero moves into page.tsx's #top
// slot and this route is deleted.

export const metadata: Metadata = {
  title: "Hero QA — Gurkaran",
  description: "Temporary QA page for the robot hero.",
  robots: { index: false, follow: false },
};

export default function HeroQaPage() {
  return (
    <main id="main">
      <section id="top" data-scene="light">
        <Hero />
      </section>
      {/* Room to scroll the hero off-screen (the stage pauses there). */}
      <section
        className={styles.after}
        data-scene="dark"
        aria-label="After the hero"
      />
    </main>
  );
}
