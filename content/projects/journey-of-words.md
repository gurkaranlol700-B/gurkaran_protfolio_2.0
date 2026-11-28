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
model:
  glb: /models/journey-of-words/typewriter.glb
  poster: /models/journey-of-words/poster.webp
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

I made a web exhibition on how writing evolved for a parent–teacher meeting at Cambridge International School, Dasuya. Parents scan a printed QR code and explore it on their own phones, across four stations: Ancient, Medieval, Printed and Industrial, and the age of AI.

## What I built

I built four station pages in TypeScript with Vite, animated them with GSAP and ScrollTrigger, and used three.js for three 3D models: an ancient tablet, a typewriter and a robot for the final station. Every photograph is real. Most come from Wikimedia Commons, picked from the relevant Wikipedia article rather than a keyword search, and a few backgrounds come from Unsplash, all under licences that allow reuse.

## The hard part

I held the whole exhibition to a few honesty rules. I used no AI-generated pictures of historical objects, because a rendered clay tablet would pass for a real photograph and mislead visitors; where no honest photograph exists, I set the panel in type instead. Credits appear exactly where a licence requires them. The medieval station is about how books were made (skin, nib, pigment, hours of labour), not about what they said. Every station opens in dark mode, whatever the phone's own setting.

## Result

All four stations were finished in time for the meeting on 3 October 2026, and the exhibition is still online.
