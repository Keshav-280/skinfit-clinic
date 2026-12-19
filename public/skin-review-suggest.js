/**
 * Suggested scores for the marking screen (/skin-review), worked out from the staff's own marks:
 * how many there are and how much of the face they cover. Fixed rules, not a model.
 * It only suggests; the score sent to the patient is the one staff confirm.
 * The numbers below are a first draft for Dr. Ruby to correct. Change RULES when you change them.
 */
(function (root) {
  const RULES = "v1";

  /* Each list is [measure, score], 100 is best. Values in between are read off a straight line. */
  const CURVES = {
    active_acne: { count: [[0, 95], [1, 75], [2, 60], [10, 42], [11, 40], [25, 22], [40, 5]] },
    acne_scar: {
      count: [[0, 95], [3, 70], [10, 50], [25, 30], [50, 10]],
      area: [[0, 95], [2, 70], [8, 50], [18, 30], [30, 12]],
    },
    pigmentation: {
      count: [[0, 95], [3, 70], [10, 50], [25, 35], [50, 20]],
      area: [[0, 95], [3, 70], [10, 50], [30, 30], [50, 10]],
    },
    under_eye: { area: [[0, 95], [1, 70], [2.5, 50], [5, 30], [8, 15]] },
    wrinkles: {
      count: [[0, 95], [2, 70], [6, 50], [12, 30], [20, 12]],
      length: [[0, 95], [0.5, 70], [2, 50], [4, 30], [7, 12]],
    },
    sagging_volume: { count: [[0, 95], [1, 70], [3, 50], [6, 30], [10, 15]] },
  };

  /* Marks alone say little about darkness or depth, so these are shown as rough. */
  const ROUGH = ["under_eye", "wrinkles", "sagging_volume"];

  /* Used until staff draw the face size: an oval 64% of the photo wide, 1.35 times as tall. */
  const defaultFace = (size) => ({ cx: 0.5, cy: 0.5, rx: 0.32, ry: (0.32 * 1.35 * size.w) / size.h });

  function read(curve, x) {
    if (x <= curve[0][0]) return curve[0][1];
    for (let i = 1; i < curve.length; i++) {
      const [x0, y0] = curve[i - 1], [x1, y1] = curve[i];
      if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
    return curve[curve.length - 1][1];
  }

  /* Pixel tests for the two shapes that enclose space: a circle, and a closed-off free curve. */
  function inside(shape, x, y, size) {
    if (shape.type === "circle") return Math.hypot(x - shape.cx * size.w, y - shape.cy * size.h) <= shape.r * size.w;
    let hit = false;
    const p = shape.points;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const ax = p[i].x * size.w, ay = p[i].y * size.h, bx = p[j].x * size.w, by = p[j].y * size.h;
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
    }
    return hit;
  }

  /* Share of the face oval under any mark, in percent. Overlapping marks count once. */
  function areaPercent(shapes, face, size) {
    const closed = shapes.filter((s) => s.type === "circle" || (s.type === "curve" && s.points.length >= 3));
    if (!closed.length) return 0;
    const STEPS = 220, cx = face.cx * size.w, cy = face.cy * size.h, rx = face.rx * size.w, ry = face.ry * size.h;
    let total = 0, covered = 0;
    for (let i = 0; i < STEPS; i++) {
      for (let j = 0; j < STEPS; j++) {
        const u = ((i + 0.5) / STEPS) * 2 - 1, v = ((j + 0.5) / STEPS) * 2 - 1;
        if (u * u + v * v > 1) continue;
        total++;
        const x = cx + u * rx, y = cy + v * ry;
        if (closed.some((s) => inside(s, x, y, size))) covered++;
      }
    }
    return total ? (covered / total) * 100 : 0;
  }

  /* Total length of lines and curves, in face widths. */
  function lineLength(shapes, face, size) {
    const dist = (a, b) => Math.hypot((b.x - a.x) * size.w, (b.y - a.y) * size.h);
    let px = 0;
    for (const s of shapes) {
      if (s.type === "line") px += dist({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
      if (s.type === "curve") for (let i = 1; i < s.points.length; i++) px += dist(s.points[i - 1], s.points[i]);
    }
    return px / (2 * face.rx * size.w);
  }

  /* The front photo overlaps both sides, so take whichever saw more: the front, or the two sides together. */
  const across = (by) => Math.max(by.front || 0, (by.left || 0) + (by.right || 0));

  /**
   * area: one of the six keys. shapes: that area's marks on all photos.
   * sizes: { front: {w, h}, ... } in pixels. faces: the face ovals staff drew, if any.
   * Returns null when there are no marks, so an unmarked area is never guessed.
   */
  function suggest(area, shapes, sizes, faces) {
    const curves = CURVES[area];
    const usable = shapes.filter((s) => sizes[s.view || "front"]);
    if (!curves || !usable.length) return null;
    const count = {}, cover = {}, length = {};
    let faceSet = true;
    for (const view of Object.keys(sizes)) {
      const mine = usable.filter((s) => (s.view || "front") === view);
      if (!mine.length) continue;
      const face = (faces && faces[view]) || defaultFace(sizes[view]);
      if (!(faces && faces[view])) faceSet = false;
      count[view] = mine.length;
      cover[view] = areaPercent(mine, face, sizes[view]);
      length[view] = lineLength(mine, face, sizes[view]);
    }
    const measures = {
      count: across(count),
      area: Math.max(0, ...Object.values(cover)),
      length: across(length),
    };
    // Where both count and size apply, the worse of the two wins.
    const score = Math.min(...Object.entries(curves).map(([name, curve]) => read(curve, measures[name])));
    return {
      score: Math.max(1, Math.min(100, Math.round(score))),
      count: measures.count,
      area: Math.round(measures.area * 10) / 10,
      usesArea: "area" in curves,
      faceSet,
      rough: ROUGH.includes(area),
    };
  }

  root.SkinSuggest = { RULES, suggest, defaultFace };
})(typeof window !== "undefined" ? window : globalThis);
