---
slug: skybound
title: Skybound
summary: A 2D game engine and endless-runner written from scratch in C++17 on Win32 and Direct3D 11.
date: "2026-07"
code: game
kind: personal
status: shipped
visibility: public
repo: gurkaranlol800-oss/skybound-endless-runner
links:
  repo: https://github.com/gurkaranlol800-oss/skybound-endless-runner
stack: ["C++17", "Win32", "Direct3D 11", "HLSL", "CMake"]
cover:
  src: /media/_placeholder/cover.svg
  alt: Cover image pending for Skybound
  w: 1200
  h: 630
flagship: false
facts:
  - label: Download size
    value: 204 KB
    source: game-engine/README.md
  - label: Simulation timestep
    value: Fixed 60 Hz
    source: game-engine/README.md
---

Skybound is a 2D endless runner built on a game engine written from scratch. There is no third-party engine underneath: the window, input and rendering all sit directly on Win32 and Direct3D 11.

The engine is written in C++17. Shaders are written in HLSL and the project builds with CMake.

The game logic advances on a fixed 60 Hz timestep, and the whole download is 204 KB.
