---
slug: journey-of-words
title: The Journey of Words
summary: "A QR-code web exhibition in four stations on how writing evolved, built for a school parent–teacher meeting."
date: "2026-10"
updated: "2026-11-18"
code: web
tags: ["3d"]
kind: school
status: shipped
visibility: no-link
role: Design and build
stack: ["Vite", "TypeScript", "GSAP", "three.js"]
credits: ["Gurkaran"]
cover:
  src: /media/journey-of-words/cover.webp
  alt: "The AI station of The Journey of Words: a white robot beside the headline 'The machine learned to continue the sentence.'"
  w: 1600
  h: 1000
featured: 5
proofFor: ["websites"]
facts:
  - label: Stations
    value: "4"
    source: journey-of-words/station-1.html to station-4.html
  - label: 3D models
    value: "3"
    source: journey-of-words/public/models
  - label: Exhibition day
    value: "3 October 2026"
    source: journey-of-words/README.md
---

## What it is

A web exhibition on how writing evolved, made for a parent–teacher meeting at Cambridge International School, Dasuya. Parents scan a printed QR code and explore on their own phones, across four stations: Ancient, Medieval, Printed and Industrial, and the age of AI.

## What we built

Four station pages written in TypeScript with Vite, animated with GSAP and ScrollTrigger, with three.js for three 3D models: an ancient tablet, a typewriter and a robot for the final station. The photographs are all real. Most come from Wikimedia Commons, picked from the relevant Wikipedia article rather than a keyword search, plus a few Unsplash backgrounds, all under licences that allow reuse.

## The hard part

Keeping it honest. There are no AI-generated pictures of historical objects: a rendered clay tablet would pass for a real photograph and mislead visitors. Where no honest photograph exists, the panel is set in type instead. Credits appear exactly where a licence requires them. The medieval station is about how books were made (skin, nib, pigment, hours of handwork), not about what they said. Every station opens in dark mode, whatever the phone's own setting.

## Result

All four stations were built for the meeting on 3 October 2026. Every page was checked at real phone sizes with animation switched off, so the screenshots showed the finished layout rather than a frame caught mid-animation.
