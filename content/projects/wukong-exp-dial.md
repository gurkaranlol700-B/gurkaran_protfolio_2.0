---
slug: wukong-exp-dial
title: Wukong EXP Dial
summary: "A Black Myth: Wukong mod that multiplies level-up EXP with in-game hotkeys, with a one-click installer."
date: "2026-10"
updated: "2026-11-18"
code: game
kind: personal
status: shipped
visibility: no-link
stack: ["C#", ".NET Framework 4.7.2", "CSharpLoader", "PowerShell"]
cover:
  src: /media/wukong-exp-dial/cover.webp
  alt: "Typographic cover with the project name, Wukong EXP Dial, set in large type"
  w: 1600
  h: 1000
facts:
  - label: Multipliers
    value: "10×, 25×, 100× (F6, F7, F8; F9 resets)"
    source: memory/wukong-exp-dial-project.md
  - label: Installer test checks
    value: "41, all passing"
    source: memory/wukong-exp-dial-project.md
  - label: Guide
    value: "10 pages"
    source: memory/wukong-exp-dial-project.md
---

## What it is

This is a mod for Black Myth: Wukong, a single-player game I own. Press F6, F7 or F8 in the game for 10×, 25× or 100× level-up EXP, and F9 to go back to normal.

## What I built

I wrote a small C# mod that runs inside the game through a community mod loader. It doesn't patch game functions or do any work every frame. It raises a stat the game already uses for EXP-boosting gear, and only keeps it topped up while a boost is on. A beep confirms each key, and the settings file is re-read on every key press, so tuning needs no rebuild. I also built a one-click installer that finds the game through Steam, backs up the saves, and downloads the loader from its author's own release and checks its hash, because the loader has no licence that allows bundling it.

## The hard part

The game has no simple "add EXP" function; the real maths happens deep in the engine. The working route was that gear stat, but its unit was unknown. On my first test at the 100× setting, a kill worth 105 EXP gave 106 instead of the roughly 10,500 I expected, which showed the stat counts in ten-thousandths. Once I fixed the scale, all three multipliers worked in the game.

## Result

A working mod with an installer, an uninstaller and a 10-page guide. An experimental one-hit mode may break scripted boss fights, so it carries a warning to keep it off for story bosses.
