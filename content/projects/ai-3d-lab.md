---
slug: ai-3d-lab
title: AI image-to-3D lab
summary: "A fully local lab on my own GPU: type a prompt, get a picture, then a 3D model. Built on ComfyUI and Hunyuan3D."
date: "2026-08"
updated: "2026-11-18"
code: 3d
tags: ["ai"]
kind: personal
status: shipped
visibility: public
stack:
  - ComfyUI
  - Hunyuan3D-2
  - FLUX Schnell
  - SDXL
  - Chroma1-HD
  - BiRefNet
  - PyTorch (CUDA)
  - Blender
cover:
  src: /media/ai-3d-lab/cover.webp
  alt: "An untextured grey sports-car mesh generated from a text prompt, rendered in Blender on a grey floor"
  w: 1600
  h: 1000
model:
  glb: /models/ai-3d-lab/treasure-chest.glb
  poster: /models/ai-3d-lab/poster.webp
featured: 7
flagship: true
proofFor: ["3d"]
facts:
  - label: Time per 3D asset
    value: "About 75 s (18 s image, 55 s mesh)"
    source: D:/AI/HOW-I-BUILT-THIS.md
  - label: GPU
    value: "RTX 5060 Ti, 16 GB"
    source: D:/AI/HOW-I-BUILT-THIS.md
  - label: Custom workflows
    value: "7"
    source: memory/comfyui-3d-pipeline-project.md
  - label: Models in the backup
    value: "9 (49.3 GB)"
    source: memory/comfyui-3d-pipeline-project.md
---

## What it is

This is a free studio for making images and 3D models, and it runs entirely on my own graphics card, an RTX 5060 Ti with 16 GB. Type a prompt and get a picture; feed in a picture and get a 3D mesh you can open in Blender. Nothing runs in the cloud.

## What I built

I built seven custom ComfyUI workflows. The prompt-to-3D ones turn a prompt into an image (FLUX Schnell or SDXL), cut the object out with BiRefNet, and pass it to Hunyuan3D-2, which returns a .glb file. The whole run takes about 75 seconds per asset. The image workflows use Chroma1-HD for text-to-image, edits from a reference image, and inpainting. A step-by-step guide and a backup with a restore script can rebuild the whole setup on a fresh PC.

## The hard part

Most bad results weren't the models' fault. Square images made SDXL draw two or three cars in one picture, and Hunyuan3D fused them into one blob, so I render wide and pad to square. Cropping to square instead cut the nose and tail off a car. Chroma's model file is 17 GB on a 16 GB card, so it loads in fp8. And the RTX 50-series only works with a PyTorch build for CUDA 12.8 or newer.

## Result

I use the lab for real work: SEAWALL's props and the Quill covers both came out of it. The meshes are shape only for now, with no textures.
