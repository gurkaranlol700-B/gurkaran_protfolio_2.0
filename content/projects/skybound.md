---
slug: skybound
title: Skybound
summary: "A custom 2D game engine and endless runner in C++17, built straight on Win32 and Direct3D 11."
date: "2026-07"
updated: "2026-11-18"
code: game
kind: personal
status: shipped
visibility: public
stack: ["C++17", "Win32", "Direct3D 11", "HLSL", "CMake"]
repo: gurkaranlol800-oss/skybound-endless-runner
links:
  repo: https://github.com/gurkaranlol800-oss/skybound-endless-runner
  download: https://github.com/gurkaranlol800-oss/skybound-endless-runner/releases/download/v1.0.0/Skybound-v1.0.0-win64.zip
cover:
  src: /media/skybound/cover.webp
  alt: "Typographic cover with the project name, Skybound, set in large type"
  w: 1600
  h: 1000
proofFor: ["games"]
facts:
  - label: Download size
    value: "204 KB"
    source: game-engine/README.md
  - label: Simulation timestep
    value: "Fixed 60 Hz"
    source: game-engine/README.md
  - label: Coyote time / jump buffer
    value: "0.10 s / 0.12 s"
    source: game-engine/README.md
---

## What it is

Skybound is a 2D endless runner, and the engine underneath it. I built both in C++17, straight on top of Win32 and Direct3D 11, with no third-party engine or framework: the only outside code is one header for loading images.

## What I built

The engine has a Direct3D 11 sprite renderer with HLSL shaders compiled at runtime, sprite-sheet animation, AABB physics with tile collision, a smoothed follow camera, keyboard input and a bitmap-font HUD. Each one lives in its own small module.

The game builds the level in 16-tile chunks as you run: pits, spikes, platforms topped with coins, and enemies that patrol a ledge and chase you once they spot you. It gets harder over the first 500 tiles.

## The hard part

I wanted it to feel good to play, not just to work. The simulation runs on a fixed 60 Hz timestep with an accumulator, so the physics behaves the same on any monitor. Jumping has coyote time (0.10 s) and jump buffering (0.12 s), and the player's hitbox is trimmed smaller than the sprite, so near misses feel fair.

## Result

Version 1.0.0 is a 204 KB download that runs on any 64-bit Windows 10 or 11 PC with nothing to install. The source is on GitHub under the MIT licence.
