---
slug: beacon
title: Beacon
summary: "A phone web app for my PC: live screen with touch control, system health, quick actions and a rule-based helper."
date: "2026-08"
end: "2026-10"
updated: "2026-11-18"
code: auto
kind: personal
status: in-progress
visibility: no-link
stack: ["Python", "FastAPI", "WebSockets", "JavaScript", "PWA", "pytest"]
cover:
  src: /media/beacon/cover.webp
  alt: "Typographic cover with the project name, Beacon, set in large type"
  w: 1600
  h: 1000
proofFor: ["ai-automation"]
facts:
  - label: Game-mode video
    value: "About 47 fps, measured"
    source: memory/beacon-remote-pc-project.md
---

## What it is

Beacon is a web app on my iPhone that connects to my own PC. From it I can check the PC's health, ask a helper what's wrong, run quick actions, and see and control the screen by touch.

## What we built

A FastAPI agent on the PC and a phone web app that installs to the home screen. The agent reads system stats and the Windows event log, and a rules engine turns them into plain findings, such as a nearly full drive or repeated crash shutdowns, each with a one-tap fix. The chat helper is deliberately rule-based, not an AI model, so its answers are predictable. Risky actions always ask for confirmation first. The Screen tab streams the desktop with touch, trackpad and keyboard control, and a game mode adds sound and an on-screen controller.

## The hard part

Knowing when to stop. The first goal was to wake the PC from sleep, from anywhere, for free. Testing showed my home connection refuses every unrequested incoming connection, so there was no free way to deliver a wake signal, and I dropped it. Video was the other limit: JPEG frames over a WebSocket are fine for control but can't match a dedicated game streamer, so game mode pushes the stream to about 47 frames per second and stops there.

## Result

Beacon works from my phone whenever the PC is on. It's still in progress: next is an optional local AI model alongside the rule-based helper.
