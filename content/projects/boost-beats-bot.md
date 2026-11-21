---
slug: boost-beats-bot
title: Boost Beats
summary: "A Discord music bot: type a song, an artist or a lyric, and it works out what you meant and plays a whole set."
date: "2026-09"
updated: "2026-11-18"
code: auto
tags: ["ai"]
kind: personal
status: in-progress
visibility: no-link
stack: ["Python", "discord.py", "yt-dlp", "ytmusicapi", "FFmpeg"]
cover:
  src: /media/boost-beats-bot/cover.webp
  alt: "Typographic cover with the project name, Boost Beats, set in large type"
  w: 1600
  h: 1000
proofFor: ["ai-automation"]
facts:
  - label: Wait before the first song
    value: "About 10–15 s down to 4–5 s"
    source: memory/discord-music-bot-project.md
---

## What it is

Boost Beats is a music bot for the Boost Channel Discord server. You type a song, an artist or a line of lyrics in the music channel, and it works out which one you meant and plays a set built around it.

## What I built

I built it in Python on discord.py. Search results are scored rather than taking the first hit, and YouTube Music's own radio picks what plays next, so there are no playlists or genre tags to maintain. A lyric guess is checked against what YouTube Music actually returns before it's trusted. A new request plays straight away instead of waiting in the queue. There's also a chat channel with a rule-based responder, deliberately not an AI model, so friends spamming it can't tie up my GPU.

## The hard part

The first version was slow, and it had one stubborn bug. The bot now joins the voice channel and searches at the same time, plays the first track immediately, fills the rest of the queue in the background and prefetches the next stream. That cut the wait from about 10–15 seconds to 4–5. The "bot won't sing" bug turned out to be four copies of the bot fighting over one voice session, so it now holds a single-instance lock.

## Result

The bot runs in the server and starts itself when I log in to my PC. An AI remix command, which restyles a song with a local music model, is written but not yet tested end to end.
