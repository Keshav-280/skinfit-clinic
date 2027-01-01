"""Step 2 of 3, in the acne-detector container (its MediaPipe has Face Mesh).
Reads one JSON line per photo and replaces the photo with close crops of the face areas."""

import base64
import json
import sys

import cv2
import numpy as np

SIZE = 224
REGIONS = ("face", "cheek_r", "cheek_l", "forehead", "chin", "eye_r", "eye_l")


def boxes(pts):
    """Face Mesh points in pixels -> one (x0, y0, x1, y1) box per area. r/l are the person's sides."""

    def span(ids):
        p = pts[list(ids)]
        return p[:, 0].min(), p[:, 1].min(), p[:, 0].max(), p[:, 1].max()

    fx0, fy0, fx1, fy1 = span(range(len(pts)))
    out = {"face": (fx0, fy0 - 0.1 * (fy1 - fy0), fx1, fy1)}
    mouth_y = pts[[61, 291], 1].mean()
    for side, corners, edge, ala in (("r", (33, 133), 234, 129), ("l", (362, 263), 454, 358)):
        x0, _, x1, _ = span(corners)
        w = x1 - x0
        eye_y = pts[list(corners), 1].mean()
        out["eye_" + side] = (x0 - 0.2 * w, eye_y, x1 + 0.2 * w, eye_y + w)
        xs = sorted((pts[edge, 0], pts[ala, 0]))
        out["cheek_" + side] = (xs[0], eye_y + 0.4 * w, xs[1], mouth_y + 0.2 * w)
    brow_y = pts[[70, 105, 107, 336, 334, 300], 1].min()
    bx0, _, bx1, _ = span((70, 300))
    out["forehead"] = (bx0, pts[10, 1], bx1, brow_y)
    cx0, _, cx1, _ = span((172, 397))
    out["chin"] = (cx0, pts[17, 1], cx1, pts[152, 1])
    return out


def square_crop(img, box):
    """The box widened to a square (edge pixels repeated outside the photo), resized to SIZE."""
    x0, y0, x1, y1 = box
    side = int(round(max(x1 - x0, y1 - y0, 8)))
    left = int(round((x0 + x1 - side) / 2))
    top = int(round((y0 + y1 - side) / 2))
    h, w = img.shape[:2]
    xs = np.clip(np.arange(left, left + side), 0, w - 1)
    ys = np.clip(np.arange(top, top + side), 0, h - 1)
    crop = img[np.ix_(ys, xs)]
    return cv2.resize(crop, (SIZE, SIZE), interpolation=cv2.INTER_AREA if side > SIZE else cv2.INTER_CUBIC)


def middle_square(img):
    h, w = img.shape[:2]
    return square_crop(img, ((w - min(w, h)) / 2, (h - min(w, h)) / 2, (w + min(w, h)) / 2, (h + min(w, h)) / 2))


def crops_for(img, mesh):
    found = mesh.process(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)).multi_face_landmarks
    if not found:
        whole = middle_square(img)
        return {name: whole for name in REGIONS}, False
    h, w = img.shape[:2]
    pts = np.array([(p.x * w, p.y * h) for p in found[0].landmark], dtype=np.float64)
    return {name: square_crop(img, box) for name, box in boxes(pts).items()}, True


def main():
    import mediapipe as mp

    mesh = mp.solutions.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=1, refine_landmarks=True, min_detection_confidence=0.3)
    for line in sys.stdin:
        row = json.loads(line)
        img = cv2.imdecode(np.frombuffer(base64.b64decode(row.pop("photo")), np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            print(f"Photo {row['id']} could not be opened, left out.", file=sys.stderr)
            continue
        crops, row["face_found"] = crops_for(img, mesh)
        row["crops"] = {k: base64.b64encode(cv2.imencode(".jpg", v, [cv2.IMWRITE_JPEG_QUALITY, 95])[1]).decode() for k, v in crops.items()}
        print(json.dumps(row), flush=True)


if __name__ == "__main__":
    main()
