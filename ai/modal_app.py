"""
The drawing-to-3D AI (TripoSG-scribble, MIT licence) on Modal's rented GPUs.
Same model and settings as the free Hugging Face page we started with.

Put it live:   ~/.venvs/modal/bin/modal deploy ai/modal_app.py
Stop it:       ~/.venvs/modal/bin/modal app stop muni-crochet-ai
How it's used: server/api.ts. Setup and costs: docs/launch.md.

It sleeps (and costs nothing) when nobody needs it. Modal's "proxy auth"
turns strangers away before a GPU starts.
"""
import os

import modal

CODE = "442ee0bc7fd849b8e14f53acd8079e6ee60bf529"  # TripoSG, branch "scribble"
WEIGHTS = "e70b06bad2dece5b6a359aa8cd12f538cabd7095"  # VAST-AI/TripoSG-scribble
SLEEP_AFTER = 20  # seconds without work. Idle time is most of the cost, so keep it short.
HOLD = 70  # but once woken, stay up this long for that visitor to finish the form


def prepare():
    """Once, while building: download the model and keep it in half precision (it runs that way)."""
    import sys
    sys.path.insert(0, "/triposg")
    import torch
    from huggingface_hub import snapshot_download
    from triposg.pipelines.pipeline_triposg_scribble import TripoSGScribblePipeline

    at = snapshot_download("VAST-AI/TripoSG-scribble", revision=WEIGHTS)
    TripoSGScribblePipeline.from_pretrained(at).to(dtype=torch.float16).save_pretrained("/model")


image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("git", "libgl1", "libglib2.0-0")
    .pip_install(
        "torch==2.5.1", "torchvision==0.20.1", "diffusers==0.32.2", "transformers==4.49.0", "accelerate==1.3.0",
        "huggingface_hub==0.28.1", "numpy==1.26.4", "scipy==1.14.1", "scikit-image==0.25.0", "trimesh==4.5.3",
        "einops==0.8.0", "omegaconf==2.3.0", "peft==0.14.0", "jaxtyping==0.2.36", "typeguard==4.4.1",
        "opencv-python-headless==4.10.0.84", "fastapi[standard]==0.115.8",
    )
    .run_commands(
        f"git clone -b scribble https://github.com/VAST-AI-Research/TripoSG.git /triposg && cd /triposg && git checkout {CODE}",
        # Only used by a faster method we don't use; building the real one is slow.
        "mkdir -p /triposg/diso && echo 'DiffDMC = None' > /triposg/diso/__init__.py",
    )
    .run_function(prepare)
)
# The names can be changed from outside, for trying other cards: GPU=L40S APP=test modal deploy ...
app = modal.App(os.environ.get("APP", "muni-crochet-ai"), image=image)

with image.imports():
    import asyncio
    import io
    import sys
    import threading
    import time

    sys.path.insert(0, "/triposg")
    import numpy as np
    import torch
    from fastapi import FastAPI, Request, Response
    from PIL import Image
    from triposg.pipelines.pipeline_triposg_scribble import TripoSGScribblePipeline


@app.cls(
    gpu=os.environ.get("GPU", "A10"), memory=8192, timeout=300, enable_memory_snapshot=True,
    scaledown_window=SLEEP_AFTER,
    max_containers=2,  # never more than two GPUs at once, whatever happens
)
@modal.concurrent(max_inputs=8)  # a few people wait for one GPU rather than each waking another
class Maker:
    @modal.enter(snap=True)
    def load(self):
        """Into ordinary memory. Modal saves a copy of this moment and wakes up from it."""
        self.pipe = TripoSGScribblePipeline.from_pretrained("/model", torch_dtype=torch.float16)

    @modal.enter(snap=False)
    def to_gpu(self):
        t = time.time()
        self.pipe.to("cuda")
        self.turn = threading.Lock()  # one drawing at a time
        self.warm = False
        self.forms = 0  # visitors still filling in the form
        self.sent = threading.Semaphore(0)
        print(f"onto the GPU in {time.time() - t:.1f} s")

    def practise(self):
        """The first drawing on a fresh GPU takes twice as long. Let that one be a blank page."""
        with self.turn:
            if not self.warm:
                t = time.time()
                self.make(Image.new("RGB", (512, 512)), "a ball", 0, steps=2)
                print(f"practised in {time.time() - t:.1f} s")

    def shape(self, picture: bytes, what: str, seed: int) -> bytes:
        with Image.open(io.BytesIO(picture)) as im:
            if im.width * im.height > 4_000_000:
                raise ValueError("too big")
            drawing = np.array(im.convert("RGB").resize((512, 512)))
        with self.turn:
            t = time.time()
            out = self.make(Image.fromarray(255 - drawing), what, seed)  # it wants white lines on black
        glb = out.meshes[0].export(file_type="glb")
        print(f"made a shape in {time.time() - t:.1f} s, {len(glb) // 1000} kB")
        return glb

    def make(self, drawing, what: str, seed: int, steps: int = 16):
        out = self.pipe(
            drawing, prompt=what, num_tokens=512, guidance_scale=0, num_inference_steps=steps,
            attention_kwargs={"cross_attention_scale": 1.0, "cross_attention_2_scale": 0.4},
            generator=torch.Generator(device="cuda").manual_seed(seed),
            use_flash_decoder=False, dense_octree_depth=8, hierarchical_octree_depth=8,
        )
        self.warm = True
        return out

    @modal.asgi_app(requires_proxy_auth=True)
    def web(self):
        site = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

        @site.get("/wake")
        def wake():
            self.forms += 1
            try:
                self.practise()
                self.sent.acquire(timeout=HOLD)  # an open request keeps the GPU from sleeping
            finally:
                self.forms -= 1
            return {"awake": True}

        @site.post("/shape")
        async def shape(request: Request):
            if self.forms:
                self.sent.release()  # one form is finished
            form = await request.form()
            picture = await form["picture"].read()
            what = str(form.get("what") or "a plush toy")[:120]
            glb = await asyncio.to_thread(self.shape, picture, what, int(form.get("seed") or 0))
            return Response(glb, media_type="model/gltf-binary")

        return site
