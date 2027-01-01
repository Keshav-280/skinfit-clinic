"""The face analysis service with one more address, /area_features: for each close view of a face area
it returns the numbers the grade layers read (see scripts/area/train.py, which learned from the same
numbers). It adds to api_server and changes nothing in it."""

import base64
import gc
import io
import os
from pathlib import Path

import numpy as np
from api_server import app
from fastapi import Body, Header, HTTPException

_model = None


def model():
    """The copy api_server already loaded; a second one is loaded only if that cannot be found."""
    global _model
    if _model is None:
        from models.face_analyzer import FaceAnalyzer

        _model = next((o for o in gc.get_objects() if isinstance(o, FaceAnalyzer)), None)
    if _model is None:
        import torch
        from utils.load_checkpoint import load_face_analyzer

        _model = load_face_analyzer(Path(os.environ.get("FACE_ANALYSIS_CHECKPOINT", "/models/checkpoints/face_analyzer_v13.pt")), torch.device("cpu"))
    return _model


def numbers_for(net, jpeg):
    """For one crop: the average patch, then what each head's attention picks out."""
    import torch
    from PIL import Image

    img = np.asarray(Image.open(io.BytesIO(jpeg)).convert("RGB"), dtype=np.float32) / 255
    x = (img - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    with torch.no_grad():
        device = next(net.parameters()).device
        patches = net.extract(torch.from_numpy(x.astype(np.float32)).permute(2, 0, 1)[None].to(device))
        heads = {"acne": net.acne_head.sev_pool, "pigmentation": net.pigmentation_head.pool,
                 "cls": net.cls_head.pool, "scars": net.acne_scars_head.pool}
        out = {"mean": patches.mean(1)[0]}
        for name, pool in heads.items():
            out[name] = pool(patches)[0]
    return {k: [round(float(v), 6) for v in t.cpu().numpy()] for k, t in out.items()}


@app.post("/area_features")
def area_features(crops: dict = Body(..., embed=True), x_api_key: str | None = Header(default=None)):
    key = os.environ.get("FACE_ANALYSIS_API_KEY", "").strip()
    if key and x_api_key != key:
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key")
    if not crops or len(crops) > 10:
        raise HTTPException(status_code=400, detail="Send the area crops")
    net = model()
    return {"features": {name: numbers_for(net, base64.b64decode(jpeg)) for name, jpeg in crops.items()}}
