"""Trace a reference board diagram into a private test fixture (gameplan 7.3). Dev only.

Reads  reference/LevelN/images/*.webp, content.json, hints.json   (private, gitignored)
Writes fixtures/reference/levelN.json                              (private, gitignored)

How it works:
  1. Pixels with strong colour are grouped into connected regions; each big region is a ring
     (matched to its number through the label positions in hints.json).
  2. A circle is fitted to each ring's pixels (centre, radius, tube thickness). The largest
     empty arc around the circle is the gap (no empty arc = closed ring).
  3. Pins come from the guide text ("Ring A is connected ... with ring B": A owns, B is held).
     The owner-coloured stub between the two rings gives the attach angle; the stub length is
     where that ray meets the held ring's centre-line.
  4. Walkthrough steps are parsed into {ring, dir, faces, expect}.
Engine space: x right, y up, origin at the image centre, 1 unit = 1 pixel.

Usage (PowerShell):  python tools/trace_reference.py [N ...]   (default: every level with hints.json)
Needs Python 3 with Pillow, numpy and scipy (dev machine only; nothing here ships).
"""
import json
import math
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
PIN_HALF_WIDTH = 0.12  # keep in sync with src/engine/config.ts
TAU = 2 * math.pi

WORDS = {"to the right": 0, "upward": 90, "to the left": 180, "downward": 270,
         "toward the upper right": 45, "toward the upper left": 135,
         "toward the lower left": 225, "toward the lower right": 315}
SLIGHT = {"to the right": 0, "upward": 90, "to the left": 180, "downward": 270}


def faces_angle(text):
    """'downward and slightly to the right' -> 290 degrees (main direction nudged 20 toward the other)."""
    main, _, slight = text.partition(" and slightly ")
    a = WORDS[main.strip()]
    if slight:
        b = SLIGHT[slight.strip()]
        d = (b - a + 540) % 360 - 180
        a += 20 * (1 if d > 0 else -1)
    return math.radians(a % 360)


def fit_circle(x, y):
    """Least-squares circle through points (Kasa fit)."""
    A = np.column_stack([x, y, np.ones_like(x)])
    b = x * x + y * y
    c = np.linalg.lstsq(A, b, rcond=None)[0]
    cx, cy = c[0] / 2, c[1] / 2
    return cx, cy, math.sqrt(c[2] + cx * cx + cy * cy)


def trace(n):
    src = ROOT / "reference" / f"Level{n}"
    img = np.asarray(Image.open(next((src / "images").glob("*.webp"))).convert("RGB")).astype(int)
    h, w, _ = img.shape
    content = json.loads((src / "content.json").read_text(encoding="utf8"))
    labels = json.loads((src / "hints.json").read_text(encoding="utf8"))["labels"]

    sat = img.max(axis=2) - img.min(axis=2)
    colored = sat > 70  # ring fills; excludes white, grey text and dark outlines
    regions, count = ndimage.label(colored)
    sizes = ndimage.sum(colored, regions, range(1, count + 1))

    # Each ring = the big region whose pixels are closest to its label (labels sit at ring centres).
    big = [i + 1 for i, s in enumerate(sizes) if s > 3000]
    rings, colors = {}, {}
    for rid, (lx, ly) in labels.items():
        # The label sits at the ring's centre: pick the region whose fitted circle centre is nearest.
        k = min(big, key=lambda k: math.hypot(*(np.subtract(fit_circle(*[v.astype(float) for v in np.nonzero(regions == k)[::-1]])[:2], [lx, ly]))))
        py, px = np.nonzero(regions == k)
        cx, cy, r = fit_circle(px.astype(float), py.astype(float))
        d = np.hypot(px - cx, py - cy)
        keep = np.abs(d - r) < 0.6 * (np.percentile(d, 95) - np.percentile(d, 5)) + 2  # drop attached stubs
        px, py = px[keep], py[keep]
        cx, cy, r = fit_circle(px.astype(float), py.astype(float))
        d = np.hypot(px - cx, py - cy)
        tube = (np.percentile(d, 90) - np.percentile(d, 10)) / 2 / 0.8  # middle 80% of the thickness; ignores stubs

        # Gap: largest run of empty 1-degree bins around the centre (image y is down, so flip).
        ang = np.degrees(np.arctan2(cy - py, px - cx)) % 360
        filled = np.zeros(360, bool)
        filled[ang.astype(int) % 360] = True
        best_len, best_start = 0, 0
        for s in range(360):
            if filled[s] or not filled[s - 1]:
                continue
            L = 0
            while not filled[(s + L) % 360] and L < 360:
                L += 1
            if L > best_len:
                best_len, best_start = L, s
        if best_len < 10:
            gap_half, gap_angle = None, 0.0
        else:
            gap_angle = math.radians(best_start + best_len / 2)
            gap_half = math.radians(best_len / 2) + tube / r  # centre-line half-width (caps are round)
        rings[rid] = {"id": rid, "cx": round(cx - w / 2, 1), "cy": round(h / 2 - cy, 1), "r": round(r, 1),
                      "tube": round(tube, 1), "gapHalf": None if gap_half is None else round(gap_half, 4),
                      "gapAngle": round(gap_angle % TAU, 4), "color": f"c{(int(rid) - 1) % 5 + 1}"}
        colors[rid] = img[py, px].mean(axis=0)

    text = " ".join(content["paragraphs"]) + " " + " ".join(s["text"] for s in content["steps"])
    pins = []
    for owner, held in dict.fromkeys(re.findall(r"Ring (\d+) is connected to a blocking relationship with ring (\d+)", text)):
        o, hr = rings[owner], rings[held]
        ox, oy = o["cx"] + w / 2, h / 2 - o["cy"]
        hx, hy = hr["cx"] + w / 2, h / 2 - hr["cy"]
        # Owner-coloured pixels just outside the owner's tube, in the space towards the held ring.
        near = np.linalg.norm(img - colors[owner], axis=2) < 45
        yy, xx = np.nonzero(near)
        do = np.hypot(xx - ox, yy - oy)
        dh = np.hypot(xx - hx, yy - hy)
        on_tube = np.zeros(len(xx), bool)  # pixels on any ring's tube (same-coloured neighbours!)
        for q in rings.values():
            on_tube |= np.abs(np.hypot(xx - (q["cx"] + w / 2), yy - (h / 2 - q["cy"])) - q["r"]) <= q["tube"] + 2
        sel = (do > o["r"] + o["tube"] + 2) & (do < o["r"] + o["tube"] + 80) & (dh < hr["r"] + hr["tube"] + 60) & ~on_tube
        if sel.sum() < 20:
            raise SystemExit(f"Level{n}: no stub found for pin {owner}->{held}")
        # Several same-coloured stubs can qualify; keep the blob that touches this owner's tube.
        mask = np.zeros((h, w), bool)
        mask[yy[sel], xx[sel]] = True
        blobs, nb = ndimage.label(mask)
        gap_to_owner = [(do[sel][blobs[yy[sel], xx[sel]] == k] - o["r"] - o["tube"]).min() for k in range(1, nb + 1)]
        keep = blobs[yy[sel], xx[sel]] == 1 + int(np.argmin(gap_to_owner))
        a = math.atan2(-(yy[sel][keep] - oy).mean(), (xx[sel][keep] - ox).mean())
        # Where the ray from the owner's centre at angle a meets the held centre-line (near root).
        ux, uy = math.cos(a), math.sin(a)
        qx, qy = hr["cx"] - o["cx"], hr["cy"] - o["cy"]
        b = ux * qx + uy * qy
        disc = b * b - (qx * qx + qy * qy - hr["r"] ** 2)
        t = b - math.sqrt(max(disc, 0))
        pins.append({"id": f"p{owner}{held}", "owner": owner, "held": held,
                     "attach": round((a - o["gapAngle"] + math.pi) % TAU - math.pi, 4),
                     "len": round(t - o["r"], 1), "halfWidth": PIN_HALF_WIDTH})

    steps = []
    for s in content["steps"]:
        m = re.match(r"Rotate Ring (\d+) (clockwise|counterclockwise) until its opening faces roughly (.+?)\. "
                     r"Release and wait\. (?:Expected departure: ([^.]+)|No departure is expected yet)\.", s["text"])
        if m:
            steps.append({"ring": m[1], "dir": -1 if m[2] == "clockwise" else 1, "facesText": m[3],
                          "faces": round(faces_angle(m[3]), 4),
                          "expect": sorted(re.findall(r"Ring (\d+)", m[4] or ""))})

    out = ROOT / "fixtures" / "reference" / f"level{n}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    level = {"schema": 1, "id": f"ref-{n}", "fixtureOnly": True, "rings": list(rings.values()), "pins": pins,
             "walkthrough": steps}
    out.write_text(json.dumps(level, indent=2))
    print(f"Level{n}: {len(rings)} rings, {len(pins)} pins, {len(steps)} steps -> {out.relative_to(ROOT)}")


if __name__ == "__main__":
    # Default: every reference level that has a hints.json (levels with slide bars have none).
    found = sorted(int(p.parent.name[5:]) for p in (ROOT / "reference").glob("Level*/hints.json"))
    for n in map(int, sys.argv[1:]) if len(sys.argv) > 1 else found:
        trace(n)
