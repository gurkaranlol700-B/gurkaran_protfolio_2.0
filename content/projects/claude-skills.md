---
slug: claude-skills
title: Custom Claude skills
summary: "Skills that teach Claude Code a job: building a custom 2D game engine, and coaching my gym training, tested with evals."
date: "2026-07"
end: "2026-10"
updated: "2026-11-18"
code: ai
kind: personal
status: shipped
visibility: public
stack: ["Claude Code", "Agent Skills", "Markdown", "JSON evals"]
cover:
  src: /media/claude-skills/cover.webp
  alt: "Typographic cover with the project name, Custom Claude skills, set in large type"
  w: 1600
  h: 1000
proofFor: ["ai-automation"]
facts:
  - label: Gym coach eval scenarios
    value: "3, run 3 times each"
    source: .claude/skills/gym-training-coach-workspace/evals/evals.json
  - label: Pass rate with / without the skill
    value: "100% / 66%"
    source: .claude/skills/gym-training-coach-workspace/iteration-1/benchmark.md
---

## What it is

A skill is a set of instructions that Claude Code loads when a task matches it. I write my own for jobs I do more than once, so Claude doesn't start from zero each time.

## What I built

I built two main ones. The game-engine skill captures how Skybound was built: ask the right questions first (genre; raw Win32 and Direct3D 11, or a library underneath; how much C++ the person knows), then build in phases that each end with something playable. It comes with a reference list of the bugs this kind of engine tends to produce.

The gym coach keeps a profile and a training log in plain files, checks in on what I lifted last week, and writes a weekly plan that progresses each lift from the logged history rather than a template.

## The hard part

A skill is only worth keeping if it measurably helps, so I tested the gym coach. I set up three scenarios: a first-time onboarding, a returning week with a new shoulder pinch, and a lifter stuck on the same bench weight for three weeks who needs a deload. Each ran three times with the skill and three times without, against written expectations, such as holding a lift that felt hard and not progressing a day that was skipped.

## Result

With the skill, the coach passed every check; without it, about two thirds. Both skills are wired to their own slash commands, /game-dev and /gym.
