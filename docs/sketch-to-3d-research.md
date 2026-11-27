# Sketch → 3D research (Nov 2026)

**Key finding:** mainstream image-to-3D models expect shaded photos/renders, not line drawings.
Standard workaround: sketch → shaded image (ControlNet / sketch-conditioned image model) → image-to-3D.
Risk with that chain: "multiple frontal faces" artifacts (arXiv 2401.14257).
Only sketch-native open model found: **TripoSG-scribble** (scribble + text prompt → GLB, MIT, 8 GB+ GPU).

| Model | Sketch input? | Run / cost | License |
|---|---|---|---|
| TripoSG-scribble | Yes | HF Space (free to try); self-host | MIT |
| TripoSR | Photos | Self-host, ~6 GB | MIT |
| Stable Fast 3D | Photos | Stability API $0.10 | Free < $1M revenue |
| SPAR3D | Photos | Stability API $0.04 | Free < $1M revenue |
| Hunyuan3D 2.1 | Photos | fal $0.05 | Not valid in EU/UK/South Korea |
| Hunyuan3D v3 (hosted) | Photos | fal $0.225 geometry-only | Hosted terms |
| TRELLIS.2 | Photos | fal $0.25–0.35; 24 GB self-host | MIT |
| Meshy API | Has sketch-to-3D | credits, $ unpublished | Commercial |
| Tripo API | Photos | ~$0.20–0.30 | Commercial |

No model guarantees watertight output → plan a cleanup pass (remesh, fill holes, smooth) before slicing into rounds.

## Recommendation
- **Prototype (no GPU):** small serverless proxy (API keys never in the browser) →
  (1) Stability "Control: Sketch" ($0.05) with prompt like "soft plush crochet toy, white background, studio lighting" →
  (2) SPAR3D ($0.04) or fal Hunyuan3D v3 Geometry ($0.225). ≈ $0.10–0.30 per design, GLB loads into three.js.
- **First, by hand:** try real sketches in the free TripoSG-scribble HF Space vs. the shaded-image route.
- **Longer term:** self-host TripoSG(-scribble) or TRELLIS.2 (both MIT) on rented GPU (Modal/RunPod) + own remesh step.

Sources: huggingface.co/VAST-AI/TripoSG-scribble · github.com/VAST-AI-Research/TripoSG · github.com/VAST-AI-Research/TripoSR · docs.stability.ai/pricing · github.com/Tencent-Hunyuan/Hunyuan3D-2.1 · fal.ai/models/fal-ai/hunyuan3d-v3 · github.com/microsoft/TRELLIS.2 · docs.meshy.ai/en/api/pricing · developers.tripo3d.ai · arxiv.org/pdf/2401.14257

## Decision (2026-11-26)
- Chosen model: **TripoSG-scribble**. Budget: $0.
- Can't run locally: TripoSG requires a CUDA (NVIDIA) GPU with 8 GB+ VRAM, and its `diso` dependency is CUDA-only. The dev Mac is an M3 with 8 GB of shared RAM.
- Plan: call the free HF Space (`VAST-AI/TripoSG-scribble`) from the browser with `@gradio/client`. Free, but queued and subject to daily GPU quotas, so OK for development and not for a public launch.
- Free fallbacks for experiments: Google Colab or Kaggle notebooks with free GPUs.
