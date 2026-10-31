---
slug: voice-typer
title: Voice Typer
summary: Offline, GPU-powered voice dictation that types into any Windows app.
date: "2026-07"
code: ai
kind: personal
status: shipped
visibility: public
repo: gurkaranlol800-oss/voice-type
links:
  repo: https://github.com/gurkaranlol800-oss/voice-type
stack:
  - Python
  - faster-whisper
  - CUDA
  - Silero VAD
  - Win32 SendInput
  - PyInstaller
cover:
  src: /media/_placeholder/cover.svg
  alt: Cover image pending for Voice Typer
  w: 1200
  h: 630
flagship: true
---

Voice Typer is a dictation tool that runs entirely on the local machine. Speech is transcribed offline with faster-whisper, accelerated on the GPU through CUDA.

Silero VAD detects when speech starts and stops, and the recognised text is typed into whichever Windows app has focus using Win32 SendInput.

It is written in Python and packaged as a Windows executable with PyInstaller.
