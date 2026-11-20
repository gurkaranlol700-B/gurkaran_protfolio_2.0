---
slug: voice-typer
title: Voice Typer
summary: "Offline, GPU-powered voice dictation that types into any Windows app. Nothing leaves the PC."
date: "2026-07"
updated: "2026-11-18"
code: ai
kind: personal
status: shipped
visibility: public
stack:
  - Python
  - faster-whisper
  - CUDA
  - Silero VAD
  - Win32 SendInput
  - PyInstaller
repo: gurkaranlol800-oss/voice-type
links:
  repo: https://github.com/gurkaranlol800-oss/voice-type
cover:
  src: /media/voice-typer/cover.webp
  alt: "Typographic cover with the project name, Voice Typer, set in large type"
  w: 1600
  h: 1000
flagship: true
proofFor: ["ai-automation"]
facts:
  - label: Speech model
    value: "Whisper distil-large-v3.5 (English)"
    source: voice-typer/README.md
  - label: Single-file download
    value: "About 3.3 GB, model included"
    source: voice-typer/README.md
  - label: Default typing delay
    value: "25 ms per character"
    source: voice-typer/config.yaml
---

## What it is

Voice Typer is dictation that runs entirely on my own PC. Press Ctrl+Alt+Space, talk, and the words are typed into whatever app has focus: a browser, Notion, a chat box. Nothing is uploaded and there's no account.

## What I built

I built it as a pipeline. Silero voice-activity detection splits the microphone audio into phrases, Whisper (distil-large-v3.5, through faster-whisper on CUDA) transcribes each one on the GPU, and Win32 SendInput types the text as Unicode keystrokes. A tray icon and a small waveform pill show when it's listening, without stealing focus. Everything, including the model and the CUDA runtime, is packed into one .exe with PyInstaller.

## The hard part

Most of the problems only showed up once I used it for real. Typing too fast corrupted text in some apps, and Electron-based editors still repeated characters at 10 ms per key, so the default is now 25 ms. On my RTX 50-series card, int8 mode hit a known library bug, so it runs in float16. And the global hotkey quietly died after long uptimes. I replaced that hook with Windows' own RegisterHotKey and added a single-instance lock and a watchdog that relaunches the app if it ever stops.

## Result

A finished tool, shipped as one 3.3 GB download with no install and no Python needed. The source is on GitHub under the MIT licence.
