---
slug: ai-email-agent
title: AI Email Agent
summary: "A Gmail agent that sorts every new email with Gemini, applies the right label and replies to personal mail on its own."
date: "2026-07"
updated: "2026-11-18"
code: auto
tags: ["ai"]
kind: personal
status: shipped
visibility: public
stack:
  - Python
  - FastAPI
  - Gemini API
  - Gmail API
  - SQLAlchemy
  - SQLite
  - Docker
  - pytest
repo: gurkaranlol700-B/This-is-going-to-be-a-billion-dollar-idea.-
links:
  repo: https://github.com/gurkaranlol700-B/This-is-going-to-be-a-billion-dollar-idea.-
cover:
  src: /media/ai-email-agent/cover.webp
  alt: "Typographic cover with the project name, AI Email Agent, set in large type"
  w: 1600
  h: 1000
proofFor: ["ai-automation"]
facts:
  - label: Gemini calls per email
    value: "1 (label and reply together)"
    source: email-agent/README.md
  - label: Labels
    value: "7, defined in config"
    source: email-agent/app/config/labels.json
  - label: Default poll interval
    value: "60 s"
    source: email-agent/app/config/settings.py
---

## What it is

An agent that looks after an inbox on its own. It checks Gmail for new mail, asks Gemini what kind of email each one is, applies the matching label, and writes a reply only to personal messages. It started as an n8n workflow. I rebuilt it as a Python service that can run unattended.

## What I built

I built a FastAPI app that runs the polling loop and a small health and admin API in one process. Each email gets one structured Gemini call that returns the label, a confidence score and an optional reply. The seven labels live in a config file, so they can be renamed without touching code. Only Personal mail can get an automatic reply, and that rule is enforced in code whatever the model says. The prompt includes recent messages from the thread, so a reply doesn't repeat what was already said.

## The hard part

Everything had to fit inside free tiers. Gemini's free quota is tiny, so mail that Gmail has already sorted (promotions, social, updates, forums) gets its label without any model call. The free host has no permanent disk either, so a restart could wipe a local database. Instead, every handled email gets a hidden Gmail label, and the agent skips anything that carries it, so a restart won't cause a double reply.

## Result

I deployed it to a free cloud host with a keep-alive ping. Every Gmail and Gemini call retries with backoff, and a pytest suite covers it with both services mocked. The code is on GitHub.
