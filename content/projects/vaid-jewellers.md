---
slug: vaid-jewellers
title: Vaid Jewellers
summary: "Four website demos for a jeweller in Tanda, Punjab, from a one-page shopfront to a 3D store. A client demo, not yet launched."
date: "2026-10"
updated: "2026-11-18"
code: web
tags: ["3d"]
kind: client
status: in-progress
visibility: public
role: Studio build (Boost Channel)
stack:
  - Next.js 16
  - React 19
  - TypeScript
  - Tailwind CSS v4
  - React Three Fiber
  - three.js
  - GSAP
  - Lenis
  - Vitest
  - Playwright
links:
  live: https://vaid-jewellers.vercel.app
cover:
  src: /media/vaid-jewellers/cover.webp
  alt: "A 3D gold ring in the V4 store demo for Vaid Jewellers"
  w: 1600
  h: 1000
featured: 1
flagship: true
proofFor: ["websites"]
facts:
  - label: Demo versions
    value: "4 (V1 to V4)"
    source: vaid-jewellers-assets/HANDOFF.md
  - label: V1 JavaScript
    value: "14.9 KB"
    source: vaid-jewellers-assets/HANDOFF.md
  - label: Unit tests across the demo
    value: "810 (at the V3 merge)"
    source: vaid-jewellers-assets/HANDOFF.md
  - label: Shop photos checked for personal data
    value: "214 crops"
    source: memory/vaid-jewellers-project.md
---

## What it is

Vaid Jewellers is a jewellery shop in Tanda, Punjab, founded in 1950. At Boost Channel we built four different front-end demos for the owner, from a one-page shopfront to a full 3D store. He picks one, and that version gets a real backend. These are client demos: he hasn't chosen yet, so none of them is the shop's live website.

## What we built

- **V1, Counter Card:** one page modelled on the printed card that sits on every jeweller's counter, in under 15 KB of JavaScript.
- **V2, Passe-partout:** a multi-page catalogue where you build an enquiry list and send it on WhatsApp.
- **V3, Kasauti:** a heritage site in English and Punjabi.
- **V4, Vitrine:** a 3D store with a real-time ring, a shop, a cart and checkout screens.

All four share one data layer: the shop's details, the product catalogue and the legal pages.

## The hard part

The real challenge was making four sites that don't look like one site in four colours. Each version has a locked art direction, and no two share a typeface, a palette or a layout system. Honesty was the other constraint: the copy promises no delivery times, and every photo cropped from the shop's Instagram was checked for personal data, with seven withdrawn.

## Result

All four versions are deployed together as one demo site, covered by 810 unit tests. The Punjabi copy still needs a native speaker's review. The owner is choosing, and the backend comes after that.
