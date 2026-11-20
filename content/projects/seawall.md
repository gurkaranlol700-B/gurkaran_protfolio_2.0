---
slug: seawall
title: SEAWALL
summary: "A first-person survival horror game in Unreal Engine 5.8, written up session by session in a public build journal."
date: "2026-09"
end: "2026-10"
updated: "2026-11-18"
code: game
kind: personal
status: in-progress
visibility: public
stack:
  - Unreal Engine 5.8
  - C++
  - Blueprints
  - Python
  - Blender
  - Git LFS
repo: gurkaranlol700-B/Billionaires-game-development-journey-
links:
  live: https://billionaires-game-development-journ.vercel.app/
  repo: https://github.com/gurkaranlol700-B/Billionaires-game-development-journey-
cover:
  src: /media/seawall/cover.webp
  alt: "A dim, stained concrete room from SEAWALL, rendered in Unreal Engine 5.8"
  w: 1600
  h: 1000
featured: 2
flagship: true
proofFor: ["games"]
facts:
  - label: Planned length
    value: "4–5 hours"
    source: D:/UnrealProjects/Seawall/README.md
  - label: Generated sounds in the audio pass
    value: "86"
    source: memory/seawall-horror-game-project.md
  - label: Days global illumination was silently off
    value: "9 (5 to 14 September)"
    source: memory/seawall-horror-game-project.md
  - label: Journal pages
    value: "7"
    source: "D:/UnrealProjects/Seawall/*.html (index, pipeline, handbook, fixtures, character, lumen, audio)"
---

## What it is

SEAWALL is a first-person survival horror game I'm building in Unreal Engine 5.8. It's set on Kurogane-jima, a fictional concrete mining island modelled on Gunkanjima. The island is fictional on purpose: the real one was a site of forced labour in the Second World War, and I didn't want to build a monster game on top of that. I write up every session in a public build journal.

## What I built

I wrote the core in C++, with Blueprints for content. So far I've built a first-person character whose camera bobs in step with the footsteps, a corridor lit with Lumen, and a pipeline that turns a text prompt into a finished prop (FLUX, then Hunyuan3D, then a clean-up pass in Blender, then Unreal). On top of that sits an audio engine for footsteps, breathing and a heartbeat that follows how hard you've been running, with 86 generated sounds placed in the corridor.

## The hard part

For nine days, global illumination was off and nothing told me. The config said Lumen was on, but the settings underneath it were missing, so Unreal quietly fell back to cheaper effects. I only caught it by profiling what the GPU actually ran. Footsteps took three rounds: the first sounded like a snare drum, the second like a wooden plank. The fix was a flat, bassy hit with no tail, driven by the same stride value as the head bob, so sound and camera stay in sync.

## Result

A lit corridor with its full sound pass, and seven journal pages. The game is still in progress.
