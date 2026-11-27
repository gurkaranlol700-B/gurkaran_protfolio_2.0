---
slug: blender-mcp-robot
title: Blender MCP and the robot film
summary: "An MCP server that lets Claude drive Blender, and the rigged, animated robot and short film made with it."
date: "2026-07"
updated: "2026-11-18"
code: auto
tags: ["3d"]
kind: personal
status: shipped
visibility: public
stack:
  - Python
  - Model Context Protocol (FastMCP)
  - Blender 5.2
  - EEVEE
  - ffmpeg
  - uv
cover:
  src: /media/blender-mcp-robot/cover.webp
  alt: "A red and black robot with glowing white joint rings and a chest reactor, mid-stride on a dark background, rendered in Blender"
  w: 1600
  h: 1000
model:
  glb: /models/blender-mcp-robot/robot.glb
  poster: /models/blender-mcp-robot/poster.webp
  animation: Idle
featured: 4
flagship: true
proofFor: ["ai-automation", "3d"]
facts:
  - label: MCP tools
    value: "4"
    source: blender-mcp/README.md
  - label: Bones in the rig
    value: "16"
    source: blender-mcp/JOURNAL.md
  - label: Animation clips
    value: "5"
    source: memory/blender-mcp-project.md
  - label: Film length
    value: "About 31 s at 24 fps"
    source: blender-mcp/JOURNAL.md
---

## What it is

I built two things in one day. First, an MCP server that gives Claude hands-on control of Blender 5.2. Then a real test of it: a rigged, animated robot and a 31-second film.

## What I built

The bridge has two halves. A Blender add-on opens a small socket that only listens on my own machine and runs each command on Blender's main thread, which is the safe way to touch its Python API. A FastMCP server, run with uv, passes Claude's requests to it. There are four tools: list the scene, inspect one object, run Python inside Blender, and take a viewport screenshot so Claude can see its own work.

With it, I built a mannequin-style robot from primitives, a 16-bone rig, five animations (idle, walk, jump, attack and a travelling walk), glowing emission materials with bloom, and an edit of several camera moves rendered to video with ffmpeg.

## The hard part

Blender 5.2 changed parts of the API that older examples rely on: animation curves moved into layers and channel bags, and the compositor works differently. And one wrong sign had the elbows bending backwards, so I rebuilt every animation after testing which way the rig really bends.

## Result

A working bridge between Claude and Blender, plus the rigged robot and the film. SEAWALL's own MCP server later reused the same design. A step-by-step guide explains how to redo it all in Blender without the MCP.
