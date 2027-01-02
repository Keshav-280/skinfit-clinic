"""Step 3 of 3, in the ml-inference container. Runs each area crop through the current model
(unchanged), fits a new last layer on the hand grades and compares it with the current scores.
The live model and its files are not touched. Numbers per crop are kept in /tmp so a second run resumes."""

import base64
import contextlib
import io
import json
import os
import sys
import time
from pathlib import Path

import numpy as np

CACHE = Path(os.environ.get("AREA_CACHE", "/tmp/area_features.npz"))
# concern -> (which of the model's heads to read, which areas to look at; r/l pairs are averaged)
PLAN = {
    "acne": ("acne", ["cheek", "chin", "forehead"]),
    "pigmentation": ("pigmentation", ["face", "cheek", "forehead"]),
    "under_eye": ("cls", ["eye"]),
    "ageing": ("cls", ["face", "eye", "chin"]),
    "scars": ("scars", ["cheek", "forehead"]),
}
LAMBDAS = (1.0, 3.0, 10.0, 30.0, 100.0, 300.0)


def mean(*values):
    ok = [v for v in values if isinstance(v, (int, float))]
    return sum(ok) / len(ok) if ok else None


def current_score(scores, concern):
    s = scores or {}
    return {
        "acne": lambda: mean(s.get("active_acne")),
        "pigmentation": lambda: mean(s.get("pigmentation_model", s.get("pigmentation"))),
        "under_eye": lambda: mean(s.get("under_eye")),
        "ageing": lambda: mean(s.get("wrinkle_severity", s.get("wrinkles")), s.get("sagging_volume")),
        "scars": lambda: mean(s.get("acne_scars")),
    }[concern]()


def fit_cuts(scores, grades):
    """Same rule as grade-current-model.mjs: three ordered cut-offs with the fewest grade steps of error."""
    groups = []
    for score, grade in sorted(zip(scores, grades)):
        if groups and groups[-1][0] == score:
            groups[-1][1].append(grade)
        else:
            groups.append((score, [grade]))
    cost, back = [0, 0, 0, 0], []
    for i, (_, members) in enumerate(groups):
        best, new, came = 0, [0] * 4, [0] * 4
        for g in range(4):
            if i and cost[g] < cost[best]:
                best = g
            came[g] = best if i else g
            new[g] = (cost[best] if i else 0) + sum(abs(g - t) for t in members)
        cost = new
        back.append(came)
    given, g = [0] * len(groups), cost.index(min(cost))
    for i in range(len(groups) - 1, -1, -1):
        given[i] = g
        g = back[i][g]
    cuts = [float("inf")] * 3
    for level in (1, 2, 3):
        i = next((k for k, x in enumerate(given) if x >= level), None)
        if i is not None:
            cuts[level - 1] = (groups[i - 1][0] + groups[i][0]) / 2 if i else float("-inf")
    return cuts


def spread_cuts(scores, grades):
    """Cut-offs that hand out A to D about as often as the hand grades do. Fewest-error cut-offs
    put nearly every face in the middle grade (founder, 2 January 2027: use all four)."""
    ordered, cuts, below = sorted(scores), [], 0
    for level in (0, 1, 2):
        below += sum(1 for g in grades if g == level)
        if below <= 0:
            cuts.append(float("-inf"))
        elif below >= len(ordered):
            cuts.append(float("inf"))
        else:
            cuts.append((ordered[below - 1] + ordered[below]) / 2)
    return cuts


def grade_for(score, cuts):
    return sum(score > c for c in cuts)


def folds_for(people):
    order = {p: i % 5 for i, p in enumerate(sorted(set(people)))}
    return np.array([order[p] for p in people])


def ridge(x, y, x_new, lam):
    """Ridge regression in its dual form: quick when there are far fewer photos than numbers."""
    mu, sd = x.mean(0), x.std(0) + 1e-6
    a, b = (x - mu) / sd / np.sqrt(x.shape[1]), (x_new - mu) / sd / np.sqrt(x.shape[1])
    alpha = np.linalg.solve(a @ a.T + np.eye(len(a)) * lam / 100, y - y.mean())
    return b @ (a.T @ alpha) + y.mean()


def new_grades(x, y, people):
    """Every photo is graded by a layer that never saw that person. The strength of the
    smoothing and the cut-offs are chosen inside the training people only."""
    outer = folds_for(people)
    said = np.zeros(len(y), dtype=int)
    for k in range(5):
        train, test = outer != k, outer == k
        if not test.any():
            continue
        xt, yt = x[train], y[train]
        inner = folds_for([p for p, keep in zip(people, train) if keep])
        best = None
        for lam in LAMBDAS:
            guess = np.zeros(len(yt))
            for j in range(5):
                if (inner == j).any():
                    guess[inner == j] = ridge(xt[inner != j], yt[inner != j], xt[inner == j], lam)
            cuts = spread_cuts(guess.tolist(), yt.astype(int).tolist())
            error = sum(abs(grade_for(s, cuts) - t) for s, t in zip(guess, yt))
            if best is None or error < best[0]:
                best = (error, lam, cuts)
        said[test] = [grade_for(s, best[2]) for s in ridge(xt, yt, x[test], best[1])]
    return said


def current_grades(scores, y, people):
    outer = folds_for(people)
    said = np.zeros(len(y), dtype=int)
    for k in range(5):
        train, test = outer != k, outer == k
        cuts = fit_cuts(scores[train].tolist(), y[train].astype(int).tolist())
        said[test] = [grade_for(s, cuts) for s in scores[test]]
    return said


def final_layer(x, y, people):
    """The layer to use from now on, learned from every photo. Smoothing and cut-offs are chosen on
    guesses for people left out, as in the comparison."""
    fold, best = folds_for(people), None
    for lam in LAMBDAS:
        guess = np.zeros(len(y))
        for j in range(5):
            if (fold == j).any():
                guess[fold == j] = ridge(x[fold != j], y[fold != j], x[fold == j], lam)
        cuts = spread_cuts(guess.tolist(), y.astype(int).tolist())
        error = sum(abs(grade_for(s, cuts) - t) for s, t in zip(guess, y))
        if best is None or error < best[0]:
            best = (error, lam, cuts)
    mu, sd = x.mean(0), x.std(0) + 1e-6
    a = (x - mu) / sd / np.sqrt(x.shape[1])
    w = a.T @ np.linalg.solve(a @ a.T + np.eye(len(a)) * best[1] / 100, y - y.mean())
    short = lambda v: [float(f"{n:.7g}") for n in v]
    return {"mu": short(mu), "sd": short(sd), "w": short(w), "bias": float(y.mean()), "cuts": [max(-1e9, min(1e9, c)) for c in best[2]]}


def layers(rows, cache):
    """What the web app needs: one layer per concern, and for each graded photo the grade it got from
    a layer that had not seen that person, so comparisons are not flattering."""
    out = {"concerns": {}, "unseen": {}}
    for concern, (head, areas) in PLAN.items():
        if concern == "acne":  # the current model does this as well as the crops
            continue
        use = [r for r in rows if r["marks"].get(concern) in ("A", "B", "C", "D")]
        if len(use) < 50:
            continue
        y = np.array(["ABCD".index(r["marks"][concern]) for r in use], dtype=float)
        people = [r["person"] for r in use]
        x = np.stack([features(cache, r["id"], head, areas) for r in use]).astype(np.float64)
        out["concerns"][concern] = {"head": head, "areas": areas, **final_layer(x, y, people)}
        for r, g in zip(use, new_grades(x, y, people)):
            out["unseen"].setdefault(r["id"], {})[concern] = int(g)
    return out


def load_model():
    sys.path.insert(0, os.environ.get("AREA_MODEL_DIR", "/tmp/face_analysis"))
    import torch
    from utils.load_checkpoint import load_face_analyzer

    torch.set_num_threads(1)  # leave the other processor for app scans
    return load_face_analyzer(Path(os.environ.get("FACE_ANALYSIS_CHECKPOINT", "/models/checkpoints/face_analyzer_v13.pt")), torch.device("cpu"))


def numbers_for(model, jpeg):
    """For one crop: the average patch, then what each head's attention picks out."""
    import torch
    from PIL import Image

    img = np.asarray(Image.open(io.BytesIO(jpeg)).convert("RGB"), dtype=np.float32) / 255
    x = (img - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    with torch.no_grad():
        patches = model.extract(torch.from_numpy(x.astype(np.float32)).permute(2, 0, 1)[None])
        heads = {"acne": model.acne_head.sev_pool, "pigmentation": model.pigmentation_head.pool,
                 "cls": model.cls_head.pool, "scars": model.acne_scars_head.pool}
        out = {"mean": patches.mean(1)[0].numpy().astype(np.float32)}
        for name, pool in heads.items():
            out[name] = pool(patches)[0].numpy().astype(np.float32)
    return out


def features(cache, row_id, head, areas):
    parts = []
    for area in areas:
        names = [area + "_r", area + "_l"] if area in ("cheek", "eye") else [area]
        for key in ("mean", head):
            parts.append(np.mean([cache[f"{row_id}|{n}|{key}"] for n in names], axis=0))
    return np.concatenate(parts)


def report(rows, cache):
    print("\nEach photo is graded by a layer that did not learn from that person.")
    print("                     ----- current model -----  ------ area crops -------")
    print("concern       photos  exact  within1  D as A/B  exact  within1  D as A/B  (guess)")
    for concern, (head, areas) in PLAN.items():
        use = [r for r in rows if r["marks"].get(concern) in ("A", "B", "C", "D") and current_score(r["scores"], concern) is not None]
        if len(use) < 20:
            print(f"{concern:<14}{len(use):<8}too few to compare")
            continue
        y = np.array(["ABCD".index(r["marks"][concern]) for r in use], dtype=float)
        people = [r["person"] for r in use]
        x = np.stack([features(cache, r["id"], head, areas) for r in use]).astype(np.float64)
        old = current_grades(np.array([current_score(r["scores"], concern) for r in use], dtype=float), y, people)
        new = new_grades(x, y, people)
        outer = folds_for(people)
        common = np.array([np.bincount(y[outer != k].astype(int), minlength=4).argmax() for k in outer])
        line = f"{concern:<14}{len(use):<8}"
        for said in (old, new):
            severe = int((y == 3).sum())
            missed = f"{int(((y == 3) & (said <= 1)).sum())} of {severe}" if severe else "-"
            line += f"{(said == y).mean():<7.0%}{(np.abs(said - y) <= 1).mean():<9.0%}{missed:<10}"
        print(line + f"{(common == y).mean():.0%}")


def main():
    rows = [json.loads(line) for line in sys.stdin if line.strip()]
    if not rows:
        raise SystemExit("No photos arrived. See the messages above.")
    print(f"{len(rows)} photos, face found in {sum(r['face_found'] for r in rows)}.", file=sys.stderr)
    cache = dict(np.load(CACHE)) if CACHE.exists() else {}
    todo = [r for r in rows if f"{r['id']}|face|mean" not in cache]
    model = load_model() if todo else None
    for i, row in enumerate(todo, 1):
        started = time.time()
        for name, jpeg in row["crops"].items():
            for key, value in numbers_for(model, base64.b64decode(jpeg)).items():
                cache[f"{row['id']}|{name}|{key}"] = value
        print(f"{i}/{len(todo)}  {time.time() - started:.0f} s", file=sys.stderr, flush=True)
        if i % 10 == 0 or i == len(todo):
            np.savez(CACHE, **cache)
    if os.environ.get("AREA_SAVE"):
        with contextlib.redirect_stdout(sys.stderr):
            report(rows, cache)
        print(json.dumps(layers(rows, cache)))
    else:
        report(rows, cache)


if __name__ == "__main__":
    main()
