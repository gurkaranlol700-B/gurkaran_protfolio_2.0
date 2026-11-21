---
slug: indigo-deck
title: Indigo deck
summary: "A 15-slide Class 12 English presentation on Louis Fischer's 'Indigo', designed around real archival photographs."
date: "2026-08"
updated: "2026-11-18"
code: design
kind: school
status: shipped
visibility: no-link
role: Deck design and build
stack: ["HTML", "CSS", "JavaScript", "Python"]
cover:
  src: /media/indigo-deck/cover.webp
  alt: "The title slide of the Indigo deck: the word Indigo over a blue-toned archival photograph"
  w: 1600
  h: 1000
featured: 8
proofFor: ["design"]
facts:
  - label: Slides
    value: "15, on a fixed 1920×1080 stage"
    source: indigo-english-ppt/README.md
  - label: Archival photographs
    value: "15 (14 public domain, 1 GODL-India)"
    source: indigo-english-ppt/README.md
  - label: On-screen arrows
    value: "96 px touch targets"
    source: indigo-english-ppt/README.md
---

## What it is

A Class 12 English presentation on "Indigo" by Louis Fischer, the NCERT chapter about Gandhi's 1917 Champaran satyagraha. It's fifteen slides in one HTML file, presented by our group of five on a touch panel.

## What I built

I built the deck in four acts (The Vat, The Dust, The Storm and The Water) on a fixed 1920×1080 stage. Chapter text is quoted word for word. History from outside the textbook, such as the tinkathia system and the 1918 Champaran Agrarian Act, sits in a separate "Beyond the text" block, so what's examinable stays clear. A speaking script comes with it, and each speaker's printable copy is generated from the same source, so the words can't drift apart.

## The hard part

My first designs were type only, and they didn't feel like the history. The fix was to find the archival photographs first and design around them. All the images are real archival images from Wikimedia Commons, and nothing is AI-generated, because a rendered image of Gandhi would pass for a genuine photograph. On the touch panel, each swipe also fired a click, so every swipe skipped two slides until I added a guard that ignores the second one.

## Result

A deck that runs from a single file with no build step: 96-pixel arrows, swipes in both directions and tap to advance. Every image is credited.
