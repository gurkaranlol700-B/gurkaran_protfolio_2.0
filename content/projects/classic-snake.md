---
slug: classic-snake
title: Classic Snake
summary: "The classic snake game in plain HTML5 Canvas, CSS and JavaScript, with smooth movement and swipe controls."
date: "2026-07"
updated: "2026-11-18"
code: game
kind: personal
status: shipped
visibility: public
stack: ["HTML5 Canvas", "CSS", "JavaScript"]
repo: gurkaranlol800-oss/classic-snake
links:
  repo: https://github.com/gurkaranlol800-oss/classic-snake
cover:
  src: /media/classic-snake/cover.webp
  alt: "Typographic cover with the project name, Classic Snake, set in large type"
  w: 1600
  h: 1000
proofFor: ["games"]
facts:
  - label: Dependencies
    value: "None (no framework, no build step)"
    source: snake-game/README.md
---

## What it is

The classic snake game, built from scratch with an HTML5 canvas, CSS and plain JavaScript. There's no framework, no build step and nothing to install: open the page and play.

## What we built

The code is split three ways: the game loop and rules, input, and drawing. You steer with the arrow keys or WASD and pause with P or Escape. On a phone you swipe anywhere on the board. The snake speeds up a little with every bite, and your best score is saved in the browser. The dark layout works in portrait and landscape.

## The hard part

Two small things that make a snake game feel right. The logic runs on a fixed tick, but the drawing interpolates between grid cells every frame, so the snake glides at any screen refresh rate instead of jumping from square to square. And turns go into a queue that blocks 180-degree reversals, so a fast double key press never eats a turn or runs the snake into itself.

## Result

A finished game that runs on desktop and phone. The source is on GitHub under the MIT licence.
