#!/usr/bin/env python3
"""
Bake a raw STL (binary or ASCII) or OBJ 3D bust mesh into a compact,
voxel-downsampled JS point cloud file (`js/machiavelli-points.js`).

Standard library only — zero external dependencies.

Usage:
  python3 scripts/bake_bust.py                              # auto-detect ./assets_raw/machiavelli.{stl,obj}
  python3 scripts/bake_bust.py assets_raw/machiavelli.stl   # explicit input mesh
  python3 scripts/bake_bust.py --placeholder                # generate sculptural bust placeholder
  python3 scripts/bake_bust.py assets_raw/machiavelli.obj --up y --yaw-deg 180
"""

import argparse
import math
import os
import struct
import sys
from pathlib import Path


def load_binary_stl(data: bytes):
    """Parse binary STL triangle vertices (3 vertices per 50-byte facet)."""
    tri_count = struct.unpack_from("<I", data, 80)[0]
    verts = []
    offset = 84
    unpack = struct.Struct("<3f3f3f3fH").unpack_from
    for _ in range(tri_count):
        vals = unpack(data, offset)
        # vals[0:3] is facet normal; vals[3:12] are v1, v2, v3
        verts.append((vals[3], vals[4], vals[5]))
        verts.append((vals[6], vals[7], vals[8]))
        verts.append((vals[9], vals[10], vals[11]))
        offset += 50
    return verts


def load_ascii_stl(text: str):
    """Parse ASCII STL `vertex x y z` lines."""
    verts = []
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("vertex "):
            parts = s.split()
            if len(parts) >= 4:
                verts.append((float(parts[1]), float(parts[2]), float(parts[3])))
    return verts


def load_stl(path: Path):
    data = path.read_bytes()
    if len(data) >= 84:
        tri_count = struct.unpack_from("<I", data, 80)[0]
        if 84 + tri_count * 50 == len(data):
            return load_binary_stl(data), "binary STL"
    text = data.decode("utf-8", errors="ignore")
    return load_ascii_stl(text), "ASCII STL"


def load_obj(path: Path):
    """Parse Wavefront OBJ `v x y z` vertex lines."""
    verts = []
    with path.open("r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            if line.startswith("v "):
                parts = line.split()
                if len(parts) >= 4:
                    verts.append((float(parts[1]), float(parts[2]), float(parts[3])))
    return verts, "OBJ"


def detect_mesh_file(explicit_path: str | None) -> Path | None:
    if explicit_path:
        p = Path(explicit_path)
        return p if p.is_file() else None
    for ext in ("stl", "STL", "obj", "OBJ"):
        candidate = Path("assets_raw") / f"machiavelli.{ext}"
        if candidate.is_file():
            return candidate
    return None


def orient_vertices(verts, up_axis: str, yaw_deg: float, flip_z: bool):
    """
    Convert mesh into right-handed Y-up coordinates facing -Z at theta = 0.
    - up_axis == 'z': (x, y, z) -> (x, z, -y)  (standard Z-up STL to Y-up)
    - up_axis == 'y': (x, y, z) -> (x, y, z)
    - up_axis == 'x': (x, y, z) -> (-y, x, z)
    Then apply optional yaw rotation around +Y and optional Z mirror.
    """
    if up_axis == "z":
        out = [(x, z, -y) for (x, y, z) in verts]
        desc = "Z-up -> Y-up: (x, y, z) -> (x, z, -y)"
    elif up_axis == "x":
        out = [(-y, x, z) for (x, y, z) in verts]
        desc = "X-up -> Y-up: (x, y, z) -> (-y, x, z)"
    else:
        out = list(verts)
        desc = "Y-up preserved: (x, y, z) -> (x, y, z)"

    if abs(yaw_deg) > 1e-6:
        rad = math.radians(yaw_deg)
        c, s = math.cos(rad), math.sin(rad)
        out = [(x * c + z * s, y, -x * s + z * c) for (x, y, z) in out]
        desc += f"; yaw {yaw_deg:+.1f} deg"

    if flip_z:
        out = [(x, y, -z) for (x, y, z) in out]
        desc += "; Z flipped"

    return out, desc


def center_and_normalize(verts):
    """Center around bounding-box midpoint and uniformly scale height to [-1.0, 1.0]."""
    xs = [v[0] for v in verts]
    ys = [v[1] for v in verts]
    zs = [v[2] for v in verts]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)

    cx = 0.5 * (min_x + max_x)
    cy = 0.5 * (min_y + max_y)
    cz = 0.5 * (min_z + max_z)

    height = max_y - min_y
    if height <= 1e-9:
        raise ValueError("Degenerate mesh with zero height.")
    scale = 2.0 / height

    return [((x - cx) * scale, (y - cy) * scale, (z - cz) * scale) for (x, y, z) in verts]


def voxel_downsample(verts, cell_size: float):
    """Bucket vertices into cubic cells of width `cell_size` and average per cell."""
    inv = 1.0 / cell_size
    buckets: dict[tuple[int, int, int], list[float]] = {}
    for x, y, z in verts:
        key = (math.floor(x * inv), math.floor(y * inv), math.floor(z * inv))
        acc = buckets.get(key)
        if acc is None:
            buckets[key] = [x, y, z, 1]
        else:
            acc[0] += x
            acc[1] += y
            acc[2] += z
            acc[3] += 1
    return [(a[0] / a[3], a[1] / a[3], a[2] / a[3]) for a in buckets.values()]


def auto_voxel_downsample(verts, target_min: int, target_max: int):
    """Binary search `cell_size` to land cleanly within [target_min, target_max]."""
    target_mid = 0.5 * (target_min + target_max)
    lo, hi = 0.002, 0.35
    best_pts = None
    best_cell = lo
    best_err = float("inf")

    for _ in range(28):
        mid = 0.5 * (lo + hi)
        pts = voxel_downsample(verts, mid)
        n = len(pts)
        err = abs(n - target_mid)
        if err < best_err:
            best_err = err
            best_pts = pts
            best_cell = mid
        if target_min <= n <= target_max:
            return pts, mid
        if n > target_max:
            lo = mid
        else:
            hi = mid

    return best_pts, best_cell


def generate_placeholder_bust():
    """
    Generate a clean sculptural Renaissance head-and-shoulders bust point cloud
    standing upright along +Y and facing -Z, used when assets_raw/machiavelli.*
    is not yet present.
    """
    pts = []

    def add_ring(y, rx, rz, steps, z_shift=0.0, sculpt_fn=None):
        for i in range(steps):
            a = (2.0 * math.pi * i) / steps
            ca, sa = math.cos(a), math.sin(a)
            x = rx * ca
            z = rz * sa + z_shift
            if sculpt_fn:
                x, y2, z = sculpt_fn(x, y, z, a)
                pts.append((x, y2, z))
            else:
                pts.append((x, y, z))

    # 1. Head & face (cranium + sculpted cheekbones, brow, nose, jaw facing -Z where sin(a) < 0)
    for k in range(88):
        u = k / 87.0  # 0 (chin) .. 1 (crown)
        phi = -0.5 * math.pi + u * math.pi
        y = 0.42 + 0.54 * math.sin(phi)
        r_lat = math.cos(phi)
        if r_lat < 0.04:
            continue

        # Taper toward jaw/chin, fuller at cranium
        jaw_taper = 0.72 + 0.28 * (1.0 / (1.0 + math.exp(-5.0 * (u - 0.32))))
        rx = 0.37 * r_lat * jaw_taper
        rz = 0.44 * r_lat * (0.86 + 0.14 * u)

        def sculpt_face(x, yy, z, a):
            # Front of face is around a = -pi/2 (sin(a) = -1, cos(a) = 0)
            front = max(0.0, -math.sin(a))
            center = math.exp(-((x / 0.13) ** 2))

            # Brow ridge
            brow = math.exp(-(((yy - 0.56) / 0.045) ** 2)) * (front ** 2)
            z -= 0.032 * brow

            # Eye sockets
            eye_y = math.exp(-(((yy - 0.49) / 0.042) ** 2))
            eye_x = math.exp(-(((abs(x) - 0.125) / 0.055) ** 2))
            z += 0.038 * eye_y * eye_x * (front ** 2)

            # Prominent Renaissance nose bridge & tip
            nose_band = math.exp(-(((yy - 0.43) / 0.09) ** 2))
            nose_tip = math.exp(-(((yy - 0.35) / 0.038) ** 2))
            z -= (0.065 * nose_band + 0.055 * nose_tip) * center * (front ** 3)

            # Cheekbones
            cheek_y = math.exp(-(((yy - 0.36) / 0.07) ** 2))
            cheek_x = math.exp(-(((abs(x) - 0.19) / 0.075) ** 2))
            z -= 0.028 * cheek_y * cheek_x * (front ** 1.5)

            # Lips & slight Machiavelli smirk crease
            mouth = math.exp(-(((yy - 0.22) / 0.03) ** 2)) * math.exp(-((x / 0.10) ** 2))
            z -= 0.022 * mouth * (front ** 3)

            # Defined chin
            chin = math.exp(-(((yy - 0.06) / 0.055) ** 2)) * math.exp(-((x / 0.095) ** 2))
            z -= 0.045 * chin * (front ** 2)

            # Hair cap volume on sides and back
            if yy > 0.36 and math.sin(a) > -0.35:
                hair = 0.032 * math.exp(-(((yy - 0.62) / 0.28) ** 2))
                x *= 1.0 + hair * 1.4
                z += hair * max(0.0, math.sin(a) + 0.35)

            return x, yy, z

        steps = max(14, int(110 * r_lat))
        add_ring(y, rx, rz, steps, z_shift=0.02, sculpt_fn=sculpt_face)

    # 2. Neck column
    for k in range(28):
        t = k / 27.0
        y = -0.18 + t * 0.26
        rx = 0.195 - 0.015 * math.sin(t * math.pi)
        rz = 0.205
        add_ring(y, rx, rz, 56, z_shift=0.06)

    # 3. Florentine robe collar & draped shoulders
    for k in range(58):
        t = k / 57.0  # 0 (lower chest) .. 1 (collar)
        y = -0.78 + t * 0.62
        # Broad shoulders around t = 0.55..0.75, tapering cleanly toward base
        shoulder_profile = math.sin(min(1.0, t * 1.12) * math.pi * 0.85)
        rx = 0.34 + 0.44 * (shoulder_profile ** 0.72)
        rz = 0.23 + 0.17 * (shoulder_profile ** 0.8)

        def sculpt_drape(x, yy, z, a):
            # Subtle vertical drapery folds & lapel V-line on chest
            front = max(0.0, -math.sin(a))
            fold = 0.016 * math.sin(a * 7.0 + yy * 5.0)
            lapel = 0.028 * math.exp(-(((abs(x) - (0.14 + 0.18 * (yy + 0.78))) / 0.05) ** 2)) * front
            return x * (1.0 + fold), yy, z * (1.0 + fold) - lapel

        add_ring(y, rx, rz, 108, z_shift=0.05, sculpt_fn=sculpt_drape)

    # 4. Classical plinth / socle base
    for k in range(18):
        t = k / 17.0
        y = -0.98 + t * 0.20
        flute = 0.03 * math.cos(t * math.pi * 2.0)
        rx = 0.34 - 0.04 * t + flute
        rz = 0.28 - 0.03 * t + flute
        add_ring(y, rx, rz, 64, z_shift=0.05)

    return pts


def write_points_js(pts, out_path: Path, source_label: str, axis_desc: str, cell_size: float):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    # Sort spatially by Y then angle for slightly cleaner gzip compression & predictable order
    pts_sorted = sorted(pts, key=lambda p: (round(p[1], 2), math.atan2(p[2], p[0])))

    flat = []
    for x, y, z in pts_sorted:
        flat.append(f"{x:.3f}")
        flat.append(f"{y:.3f}")
        flat.append(f"{z:.3f}")

    # Wrap into neat lines of 18 numbers (6 points per line)
    lines = []
    for i in range(0, len(flat), 18):
        lines.append("  " + ",".join(flat[i : i + 18]))
    body = ",\n".join(lines)

    content = (
        f"// Auto-generated by scripts/bake_bust.py\n"
        f"// Source: {source_label}\n"
        f"// Orientation: {axis_desc}\n"
        f"// Points: {len(pts_sorted)} (voxel cellSize={cell_size:.4f})\n"
        f"const BUST_POINTS = [\n"
        f"{body}\n"
        f"];\n"
    )
    out_path.write_text(content, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Voxel-downsample an STL/OBJ bust to js/machiavelli-points.js")
    parser.add_argument("input", nargs="?", default=None, help="Path to STL or OBJ mesh (default: ./assets_raw/machiavelli.{stl,obj})")
    parser.add_argument("-o", "--output", default="js/machiavelli-points.js", help="Output JS file path")
    parser.add_argument("--up", choices=["auto", "z", "y", "x"], default="auto", help="Source up axis (auto: Z for STL, Y for OBJ)")
    parser.add_argument("--yaw-deg", type=float, default=0.0, help="Extra rotation around +Y in degrees so bust faces -Z at theta=0")
    parser.add_argument("--flip-z", action="store_true", help="Mirror Z axis after orientation")
    parser.add_argument("--cell-size", type=float, default=None, help="Explicit voxel cell size (default: auto-tune for 1800..2600 points)")
    parser.add_argument("--min-points", type=int, default=1800, help="Minimum target point count")
    parser.add_argument("--max-points", type=int, default=2600, help="Maximum target point count")
    parser.add_argument("--placeholder", action="store_true", help="Force generating the temporary geometric bust placeholder")
    args = parser.parse_args()

    mesh_path = None if args.placeholder else detect_mesh_file(args.input)

    if mesh_path is None:
        if args.input and not args.placeholder:
            print(f"Error: input file not found: {args.input}", file=sys.stderr)
            sys.exit(1)
        print("No ./assets_raw/machiavelli.[stl|obj] found — baking sculptural placeholder bust.")
        raw_verts = generate_placeholder_bust()
        source_label = "sculptural placeholder (drop ./assets_raw/machiavelli.stl or .obj and re-run)"
        up_axis = "y"
    else:
        ext = mesh_path.suffix.lower()
        if ext == ".stl":
            raw_verts, fmt = load_stl(mesh_path)
            up_axis = "z" if args.up == "auto" else args.up
        elif ext == ".obj":
            raw_verts, fmt = load_obj(mesh_path)
            up_axis = "y" if args.up == "auto" else args.up
        else:
            print(f"Unsupported format: {ext} (expected .stl or .obj)", file=sys.stderr)
            sys.exit(1)
        source_label = f"{mesh_path.as_posix()} ({fmt}, {len(raw_verts):,} raw vertices)"

    oriented, axis_desc = orient_vertices(raw_verts, up_axis, args.yaw_deg, args.flip_z)
    normalized = center_and_normalize(oriented)

    if args.cell_size is not None:
        baked = voxel_downsample(normalized, args.cell_size)
        cell_size = args.cell_size
    else:
        baked, cell_size = auto_voxel_downsample(normalized, args.min_points, args.max_points)

    # Final recenter after voxel averaging so bounding box stays exact
    baked = center_and_normalize(baked)

    out_path = Path(args.output)
    write_points_js(baked, out_path, source_label, axis_desc, cell_size)

    xs = [p[0] for p in baked]
    ys = [p[1] for p in baked]
    zs = [p[2] for p in baked]
    size_kb = out_path.stat().st_size / 1024.0

    print(f"Source       : {source_label}")
    print(f"Orientation  : {axis_desc}")
    print(f"Voxel cell   : {cell_size:.4f}")
    print(f"Final points : {len(baked):,}")
    print(f"Bounding box : X[{min(xs):+.3f}, {max(xs):+.3f}]  Y[{min(ys):+.3f}, {max(ys):+.3f}]  Z[{min(zs):+.3f}, {max(zs):+.3f}]")
    print(f"Output file  : {out_path} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
