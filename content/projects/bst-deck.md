---
slug: bst-deck
title: Marketing deck
summary: "A Class 12 Business Studies deck on marketing, coded slide by slide, with every definition taken from the NCERT chapter."
date: "2026-08"
updated: "2026-11-18"
code: design
kind: school
status: shipped
visibility: no-link
role: Deck design and build
stack: ["Python", "HTML", "CSS", "Headless Chrome", "Pillow"]
cover:
  src: /media/bst-deck/cover.webp
  alt: "The title slide of a Class 12 marketing deck, with a chrome-lettered MARKETING headline on an iridescent gradient"
  w: 1600
  h: 1000
proofFor: ["design"]
facts:
  - label: Slides
    value: "14"
    source: bst-marketing-ppt/slides/slides.json
  - label: Textbook definitions extracted
    value: "66, word for word"
    source: memory/bst-marketing-ppt-project.md
  - label: Speakers
    value: "6"
    source: memory/bst-marketing-ppt-project.md
---

## What it is

A Class 12 Business Studies presentation on Marketing, NCERT Part II, Chapter 10, for a six-person group. I built it as code rather than in a slide app: the content is data, and every slide is rendered from a template.

## What I built

All the slide text lives in one JSON file. A Python script renders each slide as HTML, headless Chrome screenshots them, and Pillow assembles the PDF, plus a rehearsal copy with speaker labels. I chose the look from three coded mock-ups: chrome lettering, iridescent gradients and black cards with hard offset shadows. Every definition comes from the textbook: I extracted 66 word for word and cut anything that isn't in the current chapter. A later interactive version adds a 3D cube for the four Ps, a price slider and a five-question quiz, all in CSS 3D rather than WebGL, so nothing can stutter on a weak display machine.

## The hard part

The worst bug was a white band along the bottom of every slide. Chrome counts its own window frame in the window size, so a 1080-pixel window gave a 985-pixel page but still wrote a 1080-pixel image. The fix was to render taller and crop back to 1920×1080, then check the bottom rows of every image instead of trusting a thumbnail.

## Result

A 14-slide deck, exported as a clean PDF and a rehearsal copy, with every definition traceable to the chapter.
