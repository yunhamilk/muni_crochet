---
title: Scribble to 3D for Crochet
emoji: 🧶
colorFrom: pink
colorTo: purple
sdk: gradio
sdk_version: 5.25.2
app_file: app.py
python_version: "3.10"
short_description: Turn a scribble + prompt into a 3D shape (TripoSG)
startup_duration_timeout: 1h
pinned: false
license: mit
models:
  - VAST-AI/TripoSG-scribble
---

Demo of [VAST-AI/TripoSG-scribble](https://huggingface.co/VAST-AI/TripoSG-scribble): draw a rough sketch, add a short text prompt, and get a 3D mesh (GLB). Built as a prototype for the "3D model" stage of a crochet amigurumi pattern designer.

Based on the official [TripoSG Scribble Space](https://huggingface.co/spaces/VAST-AI/TripoSG-scribble) (MIT).
