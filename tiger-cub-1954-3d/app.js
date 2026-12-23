/* ==========================================================================
   1954 Triumph Tiger Cub (T20) — True 3D Hidden-Line Technical CAD Engine
   Pure Vanilla JS · Zero external dependencies · Real-world inch scale
   +X = Forward, +Y = Up (y=0 ground), +Z = Right-Hand (Timing / Exhaust)
   ========================================================================== */

(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  /* ---------- Exact 1954 T20 Physical Constants (inches & mm) ---------- */
  const WHEELBASE = 49.0;       // Rear axle x=-24.5, Front axle x=+24.5
  const REAR_X = -24.5;
  const FRONT_X = 24.5;
  const AXLE_Y = 12.6;          // 3.00 x 19 tyre -> 25.2 in OD -> R=12.6 in

  const CRANK_X = 0.5;
  const CRANK_Y = 12.8;
  const CRANK_R_IN = 1.26;      // 64 mm stroke / 2 = 32 mm = 1.26 in
  const CONROD_L_IN = 4.84;     // ~123 mm center-to-center
  const CRANK_R_MM = 32.0;
  const CONROD_L_MM = 123.0;
  const CAM_X = 3.1;
  const CAM_Y = 14.3;

  const PHASE_X0 = 20;
  const PHASE_W = 840;

  /* ---------- 1954 Technical Callout Data (with 3D World Anchors) ---------- */
  const CALLOUTS = [
    {
      id: "01", asm: "engineTop", short: "Cylinder Head & OHV", zone: "ENGINE TOP END",
      title: "Cylinder Head & Overhead Valve Gear",
      desc: "Alloy cylinder head with hemispherical combustion chamber, angled valves, and twin rocker boxes. The 1954 standard camshaft delivers 260° duration and 55° overlap. Rear pushrod actuates the inlet valve; front pushrod actuates the exhaust.",
      specs: [
        ["Valve Layout", "OHV pushrod, 2 valves"],
        ["Inlet Timing", "IO 30° BTDC / IC 50° ABDC"],
        ["Exhaust Timing", "EO 55° BBDC / EC 25° ATDC"],
        ["Cold Clearance", "0.010 in (0.25 mm) In & Ex"],
        ["Spark Plug", "Champion L7 (0.025 in gap)"]
      ],
      anchor: [0.6, 27.6, 1.4]
    },
    {
      id: "02", asm: "engineCore", short: "Piston & Conrod", zone: "RECIPROCATING",
      title: "Piston & Connecting Rod (63 × 64 mm)",
      desc: "Nearly square 199 cc single-cylinder layout using a cast aluminium alloy piston with three rings (two compression, one oil control) and forged steel connecting rod running on a replaceable shell big-end bearing.",
      specs: [
        ["Displacement", "199 cc (12.1 cu in)"],
        ["Bore × Stroke", "63 × 64 mm (2.480 × 2.520 in)"],
        ["Compression", "7.0 : 1 (std. 1954 crown)"],
        ["Output", "10 bhp @ 6,000 RPM"],
        ["Ring Pack", "2 comp. + 1 scraper"]
      ],
      anchor: [0.5, 21.0, 1.2]
    },
    {
      id: "03", asm: "engineCore", short: "Crankshaft & Trap", zone: "BOTTOM END",
      title: "One-Piece Crankcase & Crankshaft",
      desc: "Early 1954 T20s use a one-piece unit-construction aluminium crankcase (two-piece arrived in 1960). The built-up steel crankshaft houses an internal centrifugal sludge trap (plug E3420) and runs on a plain bronze timing-side bush.",
      specs: [
        ["Crankcase", "One-piece unit construction"],
        ["Timing Main", "Plain bronze bush E3655A"],
        ["Drive Main", "320 ball bearing"],
        ["Clearance", "0.0010–0.0015 in (timing)"],
        ["Gearbox", "4-speed constant-mesh (45T)"]
      ],
      anchor: [0.5, 11.4, 2.2]
    },
    {
      id: "04", asm: "timingCover", short: "Timing Gears & Cam", zone: "TIMING CHEST",
      title: "2:1 Timing Gears & Camshaft",
      desc: "Right-hand crank pinion meshes directly with the camshaft gear at a 2:1 speed reduction (one cam revolution per two crankshaft revolutions). Align the factory 'M' timing dots when indexing the standard cam wheel.",
      specs: [
        ["Drive Ratio", "2 : 1 spur gear reduction"],
        ["Cam Duration", "260° (Inlet & Exhaust)"],
        ["Valve Overlap", "55° at TDC exhaust/intake"],
        ["Primary Drive", "3/8\" single-row 19T / 48T"],
        ["Final Drive", "1/2\"×5/16\" 17T / 46T (112L)"]
      ],
      anchor: [3.2, 14.3, 3.6]
    },
    {
      id: "05", asm: "distributor", short: "Top Distributor", zone: "1954 IGNITION",
      title: "Top-Mounted Distributor & Points",
      desc: "Signature early-1954 detail (pre-Engine #17388): the contact breaker distributor sits vertically atop the right-hand timing chest, driven off the oil-pump skew-gear shaft. A centrifugal ATU advances spark from 8° to 32° BTDC.",
      specs: [
        ["Electrical", "6V Positive Earth, battery/coil"],
        ["Static Timing", "8° BTDC (0.39 mm / 0.015 in)"],
        ["Full Advance", "32° BTDC (6.04 mm / 0.238 in)"],
        ["Points Gap", "0.014–0.016 in (0.35–0.40 mm)"],
        ["Cam Dwell", "~200° closed / ~160° open"]
      ],
      anchor: [4.6, 22.8, 3.3]
    },
    {
      id: "06", asm: "engineCore", short: "Twin-Plunger Pump", zone: "DRY-SUMP LUBE",
      title: "Twin-Plunger Reciprocating Oil Pump",
      desc: "Dry-sump lubrication uses a vertical twin-plunger pump eccentric-driven at the lower front of the timing chest. The larger scavenge plunger returns crankcase oil to the external tank faster than the smaller feed plunger supplies it.",
      specs: [
        ["System", "Dry sump, twin plunger"],
        ["Feed Plunger", "3/16\" (→ 1/4\" at Eng. #3905)"],
        ["Oil Tank Cap.", "2¼ pt (early 1954)"],
        ["Gearbox Oil", "⅓ pt SAE 30"],
        ["Primary Oil", "½ pt SAE 20W"]
      ],
      anchor: [4.8, 11.2, 3.3]
    },
    {
      id: "07", asm: "carb", short: "Amal 332 Carb", zone: "FUEL METERING",
      title: "Amal 332 Carburettor (Remote Float)",
      desc: "Unlike later Monobloc units, the 1954 T20 fits an Amal 332 3/4\" choke carburettor with a separate detachable side-mounted float chamber feeding the mixing body via a short cross-passage.",
      specs: [
        ["Model", "Amal 332 (3/4 in choke)"],
        ["Float Bowl", "Separate side chamber"],
        ["Main / Pilot", "100 Main / 20 Pilot"],
        ["Needle Jet", "0.086 in (clip groove 3)"],
        ["Air Screw", "2.5 turns out (baseline)"]
      ],
      anchor: [-5.6, 25.0, 1.8]
    },
    {
      id: "08", asm: "exhaust", short: "High-Level Exhaust", zone: "EXHAUST",
      title: "High-Level Exhaust & Silencer",
      desc: "Standard equipment on the 1954 Tiger Cub was a swept high-level header pipe curving tight past the right-hand timing chest into a compact cylindrical silencer tucked beneath the dual seat (low-level pipe was optional).",
      specs: [
        ["Routing", "High-level RH sweep (std.)"],
        ["Silencer", "Compact cylindrical, ribbed"],
        ["Header Exit", "Front port push-fit stub"],
        ["Optional", "Low-level touring pipe"],
        ["Heat Shield", "Perforated RH leg guard"]
      ],
      anchor: [-18.5, 20.6, 5.2]
    },
    {
      id: "09", asm: "oilTank", short: "Oil Tank & 6V Box", zone: "CHASSIS MID",
      title: "External Oil Tank & 6V Battery Box",
      desc: "Mounted directly beneath the dual seat ahead of the rear mudguard. The dry-sump tank holds 2¼ pints in early 1954 (enlarged to 2¾ pints in 1955), paired with the 6-volt positive-earth battery/tool enclosure behind it.",
      specs: [
        ["Oil Capacity", "2¼ pt (1.28 L) early 1954"],
        ["Rocker Feed", "Scavenge bypass pipe"],
        ["Battery", "6V Positive Earth (+GND)"],
        ["Switch", "Lucas PRS8 on nacelle"],
        ["Charging", "Alternator + rectifier"]
      ],
      anchor: [-12.5, 23.0, 2.6]
    },
    {
      id: "10", asm: "tank", short: "Teardrop Tank & Seat", zone: "BODYWORK",
      title: "Teardrop Petrol Tank & Dual Seat",
      desc: "Distinctive 1954 styling combines the rounded 2⅝-gallon Meriden teardrop petrol tank (carrying the classic wire-form Triumph wing motif) with a full-length ribbed dual seat positioned 29 inches above ground.",
      specs: [
        ["Tank Capacity", "2⅝ imp. gal (11.9 L)"],
        ["Profile", "1954 rounded teardrop"],
        ["Seat Type", "Full dual seat (standard)"],
        ["Seat Height", "29.0 in (737 mm)"],
        ["Fuel Feed", "Gravity tap to Amal 332"]
      ],
      anchor: [2.5, 34.4, 2.8]
    },
    {
      id: "11", asm: "forks", short: "Nacelle & Forks", zone: "FRONT END",
      title: "Headlamp Nacelle & Telescopic Forks",
      desc: "Shrouded grease-lubricated telescopic front forks blend cleanly into Edward Turner's pressed-steel headlamp nacelle, integrating the Smiths 80 mph speedometer, Lucas PRS8 lighting switch, and gear position indicator.",
      specs: [
        ["Front Forks", "Telescopic, grease-lubricated"],
        ["Nacelle", "Pressed-steel Turner shroud"],
        ["Speedometer", "Smiths 80 mph top-mounted"],
        ["Headlamp", "6V Lucas unit, bezel rim"],
        ["Rake Angle", "~27° steering head"]
      ],
      anchor: [16.5, 35.6, 2.2]
    },
    {
      id: "12", asm: "frame", short: "Plunger & 19\" Wheels", zone: "SUSPENSION & CHASSIS",
      title: "Plunger Rear Suspension & 19\" Wheels",
      desc: "True 1954 frame geometry features grease-lubricated plunger rear suspension (replaced by a swinging arm in 1957), WM1 19-inch wheels front and rear with 3.00 × 19 tyres, and 5.5-inch single-leading-shoe drum brakes.",
      specs: [
        ["Rear Suspension", "Plunger, grease-lubricated"],
        ["Wheelbase", "49.0 in (1,255 mm)"],
        ["Overall Length", "77.0 in (1,955 mm)"],
        ["Wheels / Tyres", "WM1 19 in · 3.00 × 19"],
        ["Brakes / Weight", "5.5 in SLS drums · ~210 lb"]
      ],
      anchor: [-24.5, 17.5, 4.4]
    }
  ];

  /* ---------- Camera Presets ---------- */
  const CAM_PRESETS = {
    "iso-rh": { yaw: 0.50, pitch: 0.28, zoom: 1.02, tx: 0, ty: 19.5, tz: 0, label: "ISOMETRIC 3/4 RH" },
    "iso-lh": { yaw: 2.64, pitch: 0.28, zoom: 1.02, tx: 0, ty: 19.5, tz: 0, label: "ISOMETRIC 3/4 LH" },
    "side":   { yaw: 0.00, pitch: 0.00, zoom: 1.05, tx: 0, ty: 19.5, tz: 0, label: "ORTHOGRAPHIC RH ELEVATION" },
    "engine": { yaw: 0.42, pitch: 0.20, zoom: 2.35, tx: 1.2, ty: 18.8, tz: 0.8, label: "ENGINE CUTAWAY CLOSE-UP" },
    "top":    { yaw: 0.00, pitch: 1.48, zoom: 0.98, tx: 0, ty: 18.0, tz: 0, label: "TOP PLAN PROJECTION" }
  };

  /* ---------- Runtime State ---------- */
  const state = {
    crankDeg: 35,
    rpm: 1200,
    timeScale: 0.14,
    playing: true,
    exploded: false,
    explodeT: 0,            // smoothly animated 0..1
    mode: "cutaway",        // "cutaway" | "exterior" | "xray"
    perspective: false,
    showPointers: true,
    activeId: "01",
    wheelDeg: 0,
    lastTs: 0,
    // Camera
    yaw: CAM_PRESETS["iso-rh"].yaw,
    pitch: CAM_PRESETS["iso-rh"].pitch,
    zoom: CAM_PRESETS["iso-rh"].zoom,
    tx: CAM_PRESETS["iso-rh"].tx,
    ty: CAM_PRESETS["iso-rh"].ty,
    tz: CAM_PRESETS["iso-rh"].tz,
    targetCam: { ...CAM_PRESETS["iso-rh"] },
    animatingCam: false
  };

  /* ---------- 3D Vector & Matrix Helpers ---------- */
  function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vCross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }
  function vLen(a) { return Math.hypot(a[0], a[1], a[2]); }
  function vNorm(a) {
    const l = vLen(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }

  function orthoBasis(axis) {
    const w = vNorm(axis);
    const ref = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = vNorm(vCross(ref, w));
    const v = vCross(w, u);
    return [u, v, w];
  }

  /* ---------- 3D Solid Mesh Builder (Faces + Crease/Silhouette Edges) ---------- */
  function createSolid(opts = {}) {
    return {
      verts: [],
      faces: [],        // { idx: [...], fill, doubleSided }
      edges: [],        // { a, b, f1, f2, crease, color, width, dash }
      lines: [],        // standalone 3D lines { a, b, color, width, dash }
      fill: opts.fill || "#ffffff",
      stroke: opts.stroke || "#111111",
      lineWidth: opts.lineWidth || 1.15,
      xrayAlpha: opts.xrayAlpha !== undefined ? opts.xrayAlpha : 0.22,
      doubleSided: !!opts.doubleSided,
      partId: opts.partId || null,
      onlyIn: opts.onlyIn || null, // "exterior" | "cutaway" | null
      hideInExterior: !!opts.hideInExterior
    };
  }

  function addVert(solid, p) {
    solid.verts.push([p[0], p[1], p[2]]);
    return solid.verts.length - 1;
  }

  function addFace(solid, idx, fill, doubleSided) {
    solid.faces.push({
      idx,
      fill: fill || solid.fill,
      doubleSided: doubleSided !== undefined ? doubleSided : solid.doubleSided
    });
    return solid.faces.length - 1;
  }

  function addEdge(solid, a, b, f1, f2, crease, width, color, dash) {
    solid.edges.push({
      a, b, f1, f2,
      crease: !!crease,
      width: width || solid.lineWidth,
      color: color || solid.stroke,
      dash: dash || null
    });
  }

  function addLine3D(solid, p0, p1, opts = {}) {
    const a = addVert(solid, p0);
    const b = addVert(solid, p1);
    solid.lines.push({
      a, b,
      color: opts.color || solid.stroke,
      width: opts.width || 0.85,
      dash: opts.dash || null
    });
  }

  /* Box primitive (CCW outward faces, all 12 edges are hard creases) */
  function addBox(solid, cx, cy, cz, sx, sy, sz, rotZ = 0, fill = null) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const c = Math.cos(rotZ), s = Math.sin(rotZ);
    const local = [
      [-hx, -hy,  hz], [ hx, -hy,  hz], [ hx,  hy,  hz], [-hx,  hy,  hz], // +Z front
      [-hx, -hy, -hz], [ hx, -hy, -hz], [ hx,  hy, -hz], [-hx,  hy, -hz]  // -Z back
    ];
    const base = solid.verts.length;
    for (const [lx, ly, lz] of local) {
      addVert(solid, [cx + lx * c - ly * s, cy + lx * s + ly * c, cz + lz]);
    }
    const f0 = addFace(solid, [base+0, base+1, base+2, base+3], fill); // +Z
    const f1 = addFace(solid, [base+5, base+4, base+7, base+6], fill); // -Z
    const f2 = addFace(solid, [base+1, base+5, base+6, base+2], fill); // +X
    const f3 = addFace(solid, [base+4, base+0, base+3, base+7], fill); // -X
    const f4 = addFace(solid, [base+3, base+2, base+6, base+7], fill); // +Y
    const f5 = addFace(solid, [base+4, base+5, base+1, base+0], fill); // -Y

    const pairs = [
      [0,1,f0,f5],[1,2,f0,f2],[2,3,f0,f4],[3,0,f0,f3],
      [4,5,f1,f5],[5,6,f1,f2],[6,7,f1,f4],[7,4,f1,f3],
      [0,4,f3,f5],[1,5,f2,f5],[2,6,f2,f4],[3,7,f3,f4]
    ];
    for (const [a, b, fa, fb] of pairs) {
      addEdge(solid, base + a, base + b, fa, fb, true);
    }
  }

  /* Cylinder / Frustum with smooth silhouette detection & crisp end-cap rims */
  function addCylinder(solid, p0, p1, r0, r1, segs = 16, opts = {}) {
    const axis = vSub(p1, p0);
    const [u, v] = orthoBasis(axis);
    const startAngle = opts.startAngle || 0;
    const arcSpan = opts.arcSpan !== undefined ? opts.arcSpan : Math.PI * 2;
    const closed = Math.abs(arcSpan - Math.PI * 2) < 1e-4;
    const steps = closed ? segs : segs + 1;
    const cap0 = opts.cap0 !== undefined ? opts.cap0 : closed;
    const cap1 = opts.cap1 !== undefined ? opts.cap1 : closed;
    const fill = opts.fill || solid.fill;

    const ring0 = [];
    const ring1 = [];
    for (let i = 0; i < steps; i++) {
      const a = startAngle + (i / segs) * arcSpan;
      const ca = Math.cos(a), sa = Math.sin(a);
      const dir = [u[0]*ca + v[0]*sa, u[1]*ca + v[1]*sa, u[2]*ca + v[2]*sa];
      ring0.push(addVert(solid, vAdd(p0, vScale(dir, r0))));
      ring1.push(addVert(solid, vAdd(p1, vScale(dir, r1))));
    }

    const sideFaces = [];
    for (let i = 0; i < segs; i++) {
      const j = closed ? (i + 1) % segs : i + 1;
      const fi = addFace(solid, [ring0[i], ring0[j], ring1[j], ring1[i]], fill, !closed || opts.doubleSided);
      sideFaces.push(fi);
    }

    let fCap0 = -1, fCap1 = -1;
    if (cap0 && r0 > 0.01) {
      fCap0 = addFace(solid, [...ring0].reverse(), fill);
    }
    if (cap1 && r1 > 0.01) {
      fCap1 = addFace(solid, [...ring1], fill);
    }

    // End rim crease edges
    for (let i = 0; i < segs; i++) {
      const j = closed ? (i + 1) % segs : i + 1;
      addEdge(solid, ring0[i], ring0[j], sideFaces[i], fCap0, true);
      addEdge(solid, ring1[i], ring1[j], sideFaces[i], fCap1, true);
      // Longitudinal edges: silhouette-only when smooth, crease at cutaway boundaries
      if (closed) {
        const prev = (i - 1 + segs) % segs;
        addEdge(solid, ring0[i], ring1[i], sideFaces[prev], sideFaces[i], false);
      } else {
        if (i === 0) addEdge(solid, ring0[0], ring1[0], sideFaces[0], -1, true);
        if (i === segs - 1) addEdge(solid, ring0[j], ring1[j], sideFaces[i], -1, true);
        if (i > 0) addEdge(solid, ring0[i], ring1[i], sideFaces[i - 1], sideFaces[i], false);
      }
    }
  }

  /* Torus (3D tyres & rims) with automatic smooth silhouette contours */
  function addTorus(solid, center, axis, R, r, segsMajor = 28, segsMinor = 10, opts = {}) {
    const [u, v, w] = orthoBasis(axis);
    const fill = opts.fill || solid.fill;
    const rings = [];
    for (let i = 0; i < segsMajor; i++) {
      const a = (i / segsMajor) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const radial = [u[0]*ca + v[0]*sa, u[1]*ca + v[1]*sa, u[2]*ca + v[2]*sa];
      const ringCenter = vAdd(center, vScale(radial, R));
      const ring = [];
      for (let j = 0; j < segsMinor; j++) {
        const b = (j / segsMinor) * Math.PI * 2;
        const cb = Math.cos(b), sb = Math.sin(b);
        const pt = [
          ringCenter[0] + r * (radial[0]*cb + w[0]*sb),
          ringCenter[1] + r * (radial[1]*cb + w[1]*sb),
          ringCenter[2] + r * (radial[2]*cb + w[2]*sb)
        ];
        ring.push(addVert(solid, pt));
      }
      rings.push(ring);
    }

    const fGrid = [];
    for (let i = 0; i < segsMajor; i++) {
      const inx = (i + 1) % segsMajor;
      const row = [];
      for (let j = 0; j < segsMinor; j++) {
        const jnx = (j + 1) % segsMinor;
        // Outward CCW winding
        row.push(addFace(solid, [rings[i][j], rings[inx][j], rings[inx][jnx], rings[i][jnx]], fill));
      }
      fGrid.push(row);
    }

    for (let i = 0; i < segsMajor; i++) {
      const inx = (i + 1) % segsMajor;
      const ipr = (i - 1 + segsMajor) % segsMajor;
      for (let j = 0; j < segsMinor; j++) {
        const jnx = (j + 1) % segsMinor;
        const jpr = (j - 1 + segsMinor) % segsMinor;
        // Circumferential seam -> silhouette only (unless bead/tread accent requested)
        addEdge(solid, rings[i][j], rings[inx][j], fGrid[i][j], fGrid[i][jpr], false);
        // Cross-section seam -> silhouette only
        addEdge(solid, rings[i][j], rings[i][jnx], fGrid[i][j], fGrid[ipr][j], false);
      }
    }
  }

  /* Swept 3D Tube along polyline (frame tubes, exhaust header, handlebars) */
  function addTube(solid, pts, radius, segs = 10, opts = {}) {
    if (pts.length < 2) return;
    const rings = [];
    let prevU = null;

    for (let k = 0; k < pts.length; k++) {
      let tang;
      if (k === 0) tang = vNorm(vSub(pts[1], pts[0]));
      else if (k === pts.length - 1) tang = vNorm(vSub(pts[k], pts[k - 1]));
      else tang = vNorm(vAdd(vNorm(vSub(pts[k], pts[k - 1])), vNorm(vSub(pts[k + 1], pts[k]))));

      let u, v;
      if (!prevU) {
        [u, v] = orthoBasis(tang);
      } else {
        // Parallel transport frame so tube never twists
        const proj = vSub(prevU, vScale(tang, vDot(prevU, tang)));
        u = vLen(proj) > 1e-4 ? vNorm(proj) : orthoBasis(tang)[0];
        v = vCross(tang, u);
      }
      prevU = u;

      const r = Array.isArray(radius) ? radius[k] : radius;
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        ring.push(addVert(solid, [
          pts[k][0] + r * (u[0]*ca + v[0]*sa),
          pts[k][1] + r * (u[1]*ca + v[1]*sa),
          pts[k][2] + r * (u[2]*ca + v[2]*sa)
        ]));
      }
      rings.push(ring);
    }

    const fGrid = [];
    for (let k = 0; k < rings.length - 1; k++) {
      const row = [];
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        row.push(addFace(solid, [rings[k][i], rings[k][j], rings[k+1][j], rings[k+1][i]], opts.fill));
      }
      fGrid.push(row);
    }

    const fStart = opts.capStart !== false ? addFace(solid, [...rings[0]].reverse(), opts.fill) : -1;
    const fEnd = opts.capEnd !== false ? addFace(solid, [...rings[rings.length - 1]], opts.fill) : -1;

    for (let k = 0; k < rings.length - 1; k++) {
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        const ipr = (i - 1 + segs) % segs;
        addEdge(solid, rings[k][i], rings[k+1][i], fGrid[k][ipr], fGrid[k][i], false);
        if (k === 0) addEdge(solid, rings[0][i], rings[0][j], fGrid[0][i], fStart, true);
        if (k === rings.length - 2) addEdge(solid, rings[k+1][i], rings[k+1][j], fGrid[k][i], fEnd, true);
      }
    }
  }

  /* Extruded 3D Gear along Z axis */
  function addGearZ(solid, cx, cy, z0, z1, rRoot, rTip, teeth, fill = "#ffffff") {
    const steps = teeth * 4;
    const r0 = [], r1 = [];
    for (let i = 0; i < steps; i++) {
      const toothPhase = i % 4;
      const a = (i / steps) * Math.PI * 2;
      const r = (toothPhase === 1 || toothPhase === 2) ? rTip : rRoot;
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      r0.push(addVert(solid, [x, y, z0]));
      r1.push(addVert(solid, [x, y, z1]));
    }
    const side = [];
    for (let i = 0; i < steps; i++) {
      const j = (i + 1) % steps;
      side.push(addFace(solid, [r0[i], r0[j], r1[j], r1[i]], fill));
    }
    const fBack = addFace(solid, [...r0].reverse(), fill);
    const fFront = addFace(solid, [...r1], fill);
    for (let i = 0; i < steps; i++) {
      const j = (i + 1) % steps;
      addEdge(solid, r0[i], r0[j], side[i], fBack, true, 0.9);
      addEdge(solid, r1[i], r1[j], side[i], fFront, true, 0.9);
    }
  }

  /* Sculpted Lofted Profile (1954 Teardrop Petrol Tank, Dual Seat, Headlamp Nacelle) */
  function addLoft(solid, sections, segs = 12, opts = {}) {
    // sections: array of { x, y, rx, ry, rz } where each slice is an ellipse in YZ plane at X
    const rings = [];
    for (const sec of sections) {
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const yOff = sa >= 0 ? sa * (sec.ryTop || sec.ry) : sa * (sec.ryBot || sec.ry);
        ring.push(addVert(solid, [sec.x, sec.y + yOff, ca * sec.rz]));
      }
      rings.push(ring);
    }
    const fGrid = [];
    for (let k = 0; k < rings.length - 1; k++) {
      const row = [];
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        row.push(addFace(solid, [rings[k][i], rings[k+1][i], rings[k+1][j], rings[k][j]], opts.fill));
      }
      fGrid.push(row);
    }
    const f0 = addFace(solid, [...rings[0]], opts.fill);
    const f1 = addFace(solid, [...rings[rings.length - 1]].reverse(), opts.fill);

    for (let k = 0; k < rings.length - 1; k++) {
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        const ipr = (i - 1 + segs) % segs;
        addEdge(solid, rings[k][i], rings[k+1][i], fGrid[k][ipr], fGrid[k][i], false);
        const isRingCrease = k === 0 || (opts.creaseRings && opts.creaseRings.includes(k));
        addEdge(solid, rings[k][i], rings[k][j], fGrid[k][i], k > 0 ? fGrid[k-1][i] : f0, isRingCrease);
        if (k === rings.length - 2) {
          addEdge(solid, rings[k+1][i], rings[k+1][j], fGrid[k][i], f1, true);
        }
      }
    }
  }

  /* ---------- Build Static 1954 Triumph Tiger Cub 3D Assemblies ---------- */
  // Each assembly has a 3D explode vector [dx, dy, dz] in inches!
  const ASSEMBLIES = {
    frame:       { explode: [  0,   0,   0], solids: [] },
    rearWheel:   { explode: [-12,   0,   0], solids: [] },
    frontWheel:  { explode: [ 12,   0,   0], solids: [] },
    mudguards:   { explode: [  0,   4,   0], solids: [] },
    forks:       { explode: [ 10,   5,   0], solids: [] },
    tank:        { explode: [  1,  12,   0], solids: [] },
    seat:        { explode: [ -4,  10,   0], solids: [] },
    oilTank:     { explode: [ -6,   4,  -6], solids: [] },
    carb:        { explode: [ -8,   2,   4], solids: [] },
    engineCore:  { explode: [  0,   0,   0], solids: [] },
    engineTop:   { explode: [  0,   6,   0], solids: [] },
    timingCover: { explode: [  0,   0,  11], solids: [] },
    primaryCase: { explode: [  0,   0, -10], solids: [] },
    distributor: { explode: [  3,   6,   8], solids: [] },
    exhaust:     { explode: [ -3,  -3,  11], solids: [] }
  };

  function buildWheelSolid(cx, cy, isRear) {
    const s = createSolid({ lineWidth: 1.05 });
    // 3.00 x 19 tyre (R_center = 11.1 in, tube r = 1.5 in -> OD = 25.2 in)
    addTorus(s, [cx, cy, 0], [0, 0, 1], 11.1, 1.5, 28, 10);
    // WM1 19" rim
    addTorus(s, [cx, cy, 0], [0, 0, 1], 9.45, 0.42, 24, 6);
    // 5.5 in SLS drum brake hub
    addCylinder(s, [cx, cy, -2.2], [cx, cy, 2.2], 2.75, 2.75, 16);
    addCylinder(s, [cx, cy, -3.2], [cx, cy, 3.2], 0.7, 0.7, 10);
    if (isRear) {
      // Rear 46T final drive sprocket on LH (-Z) side
      addCylinder(s, [cx, cy, -3.5], [cx, cy, -3.1], 4.4, 4.4, 20);
    }
    return s;
  }

  function buildStaticBike() {
    /* 1. REAR & FRONT WHEELS (dynamic spokes drawn separately so they spin!) */
    ASSEMBLIES.rearWheel.solids.push(buildWheelSolid(REAR_X, AXLE_Y, true));
    ASSEMBLIES.frontWheel.solids.push(buildWheelSolid(FRONT_X, AXLE_Y, false));

    /* 2. FRAME & 1954 PLUNGER REAR SUSPENSION */
    const frame = createSolid({ lineWidth: 1.25 });
    // Steering head tube (~27° rake)
    addCylinder(frame, [13.5, 34.8, 0], [16.5, 29.0, 0], 1.05, 1.05, 12);
    // Top backbone tube
    addTube(frame, [[14.5, 32.8, 0], [2.0, 30.2, 0], [-8.8, 27.6, 0]], 0.62, 8);
    // Single front downtube -> engine cradle -> seat post base
    addTube(frame, [
      [15.8, 30.0, 0], [12.0, 20.0, 0], [8.6, 9.8, 0],
      [2.0, 7.6, 0], [-8.8, 7.8, 0]
    ], 0.62, 8);
    // Vertical seat post tube
    addTube(frame, [[-8.8, 27.6, 0], [-9.2, 17.5, 0], [-9.5, 7.8, 0]], 0.60, 8);

    // Twin rear stays widening to 1954 Plunger castings (z = ±4.0)
    for (const side of [-1, 1]) {
      const zP = side * 4.0;
      addTube(frame, [[-8.8, 26.2, side * 1.1], [-16.8, 22.8, side * 2.8], [REAR_X, 19.2, zP]], 0.45, 7);
      addTube(frame, [[-9.4, 9.4, side * 1.3], [-17.0, 9.2, side * 2.9], [REAR_X, 8.8, zP]], 0.45, 7);
      // Rear seat subframe loop
      addTube(frame, [[-8.8, 26.8, side * 2.2], [-22.5, 26.8, side * 2.5], [-29.0, 25.0, side * 2.2]], 0.40, 6);

      // Iconic 1954 Grease-Lubricated Plunger Pillar (left & right!)
      addCylinder(frame, [REAR_X, 16.0, zP], [REAR_X, 19.8, zP], 1.15, 1.15, 12); // upper shroud
      addCylinder(frame, [REAR_X, 8.2, zP], [REAR_X, 10.6, zP], 1.10, 1.10, 12);  // lower cap
      addBox(frame, REAR_X, AXLE_Y, zP, 2.6, 2.5, 2.2);                            // sliding axle block
      // Internal plunger coil spring wireframe
      for (let c = 0; c < 6; c++) {
        const yA = 10.7 + c * 0.85;
        const yB = yA + 0.42;
        addLine3D(frame, [REAR_X - 0.7, yA, zP + 0.7], [REAR_X + 0.7, yB, zP + 0.7], { width: 0.9 });
        addLine3D(frame, [REAR_X + 0.7, yB, zP - 0.7], [REAR_X - 0.7, yB + 0.42, zP - 0.7], { width: 0.9 });
      }
    }
    ASSEMBLIES.frame.solids.push(frame);

    /* 3. MUDGUARDS (with 1954 central rib) */
    const guards = createSolid({ lineWidth: 1.1, doubleSided: true });
    function buildGuard(cx, cy, rad, aStart, aEnd, halfW) {
      const segs = 16;
      const ptsL = [], ptsC = [], ptsR = [];
      for (let i = 0; i <= segs; i++) {
        const a = aStart + (i / segs) * (aEnd - aStart);
        const x = cx + Math.cos(a) * rad;
        const y = cy + Math.sin(a) * rad;
        ptsL.push(addVert(guards, [x, y - 0.35, -halfW]));
        ptsC.push(addVert(guards, [x, y + 0.35, 0]));
        ptsR.push(addVert(guards, [x, y - 0.35, halfW]));
      }
      for (let i = 0; i < segs; i++) {
        const f1 = addFace(guards, [ptsL[i], ptsL[i+1], ptsC[i+1], ptsC[i]], "#ffffff", true);
        const f2 = addFace(guards, [ptsC[i], ptsC[i+1], ptsR[i+1], ptsR[i]], "#ffffff", true);
        addEdge(guards, ptsL[i], ptsL[i+1], f1, -1, true, 1.2);
        addEdge(guards, ptsC[i], ptsC[i+1], f1, f2, true, 0.85); // 1954 central raised rib!
        addEdge(guards, ptsR[i], ptsR[i+1], f2, -1, true, 1.2);
      }
    }
    buildGuard(REAR_X, AXLE_Y, 13.7, 0.70, 2.95, 2.2);
    buildGuard(FRONT_X, AXLE_Y, 13.7, 0.55, 2.38, 2.0);
    // Mudguard stays
    for (const side of [-1, 1]) {
      addLine3D(guards, [REAR_X, AXLE_Y, side * 3.4], [REAR_X - 11.8, AXLE_Y + 6.5, side * 2.2], { width: 0.9 });
      addLine3D(guards, [FRONT_X, AXLE_Y, side * 3.2], [FRONT_X - 9.8, AXLE_Y + 9.2, side * 2.0], { width: 0.9 });
      addLine3D(guards, [FRONT_X, AXLE_Y, side * 3.2], [FRONT_X + 10.8, AXLE_Y + 8.0, side * 2.0], { width: 0.9 });
    }
    ASSEMBLIES.mudguards.solids.push(guards);

    /* 4. FRONT TELESCOPIC FORKS, EDWARD TURNER NACELLE & HANDLEBARS */
    const forks = createSolid({ lineWidth: 1.2 });
    for (const side of [-1, 1]) {
      const zF = side * 3.3;
      // Shrouded upper fork legs (1954 grease-lubricated)
      addCylinder(forks, [15.0, 34.4, zF], [20.4, 21.8, zF], 1.15, 1.05, 12);
      // Lower telescopic sliders
      addCylinder(forks, [20.4, 21.8, zF], [FRONT_X, AXLE_Y, zF], 0.85, 0.80, 10);
    }
    // Lower yoke bridge
    addBox(forks, 17.5, 28.4, 0, 2.2, 1.2, 7.6, -0.45);
    // Edward Turner Pressed-Steel Headlamp Nacelle
    addLoft(forks, [
      { x: 12.2, y: 36.2, ryTop: 2.2, ryBot: 1.6, rz: 3.4 },
      { x: 15.6, y: 37.0, ryTop: 3.1, ryBot: 2.6, rz: 4.1 },
      { x: 19.6, y: 36.2, ryTop: 3.4, ryBot: 3.2, rz: 3.8 },
      { x: 21.2, y: 35.8, ryTop: 3.0, ryBot: 3.0, rz: 3.0 }
    ], 14, { creaseRings: [3] });
    // Headlamp chrome bezel & glass ring
    addTorus(forks, [21.4, 35.7, 0], [0.95, -0.31, 0], 2.95, 0.35, 18, 6);
    // Top-mounted Smiths 80 mph speedometer bezel
    addCylinder(forks, [15.5, 39.8, 0], [15.9, 40.5, 0], 1.45, 1.45, 12);
    // Swept 1954 Handlebars (width ~26 in)
    for (const side of [-1, 1]) {
      addTube(forks, [
        [14.0, 38.2, side * 1.6],
        [12.0, 41.2, side * 6.5],
        [7.5, 42.4, side * 11.2],
        [3.2, 41.8, side * 13.4]
      ], 0.42, 8);
      // Rubber handgrips
      addCylinder(forks, [6.2, 42.2, side * 11.8], [2.4, 41.6, side * 13.7], 0.62, 0.62, 10);
    }
    ASSEMBLIES.forks.solids.push(forks);

    /* 5. 1954 TEARDROP PETROL TANK (2 5/8 gal) */
    const tank = createSolid({ lineWidth: 1.25 });
    addLoft(tank, [
      { x: -7.8, y: 30.4, ryTop: 1.1, ryBot: 0.4, rz: 2.3 },
      { x: -3.5, y: 32.0, ryTop: 2.8, ryBot: 1.4, rz: 3.9 },
      { x:  2.2, y: 33.4, ryTop: 3.8, ryBot: 2.2, rz: 4.8 },
      { x:  7.8, y: 33.8, ryTop: 3.6, ryBot: 2.5, rz: 4.6 },
      { x: 11.6, y: 33.2, ryTop: 2.2, ryBot: 1.8, rz: 3.2 },
      { x: 12.8, y: 32.6, ryTop: 0.7, ryBot: 0.6, rz: 1.3 }
    ], 16);
    // Filler cap on top right-center
    addCylinder(tank, [7.2, 37.3, 0], [7.2, 38.1, 0], 1.15, 1.15, 12);
    ASSEMBLIES.tank.solids.push(tank);

    /* 6. DUAL SEAT (29.0 in height) */
    const seat = createSolid({ lineWidth: 1.2 });
    addLoft(seat, [
      { x: -31.0, y: 27.2, ryTop: 1.5, ryBot: 0.7, rz: 3.6 },
      { x: -24.0, y: 27.6, ryTop: 1.7, ryBot: 0.8, rz: 4.5 },
      { x: -15.5, y: 28.0, ryTop: 1.8, ryBot: 0.9, rz: 4.6 },
      { x:  -9.2, y: 28.5, ryTop: 1.4, ryBot: 0.8, rz: 3.4 },
      { x:  -7.8, y: 28.6, ryTop: 0.6, ryBot: 0.4, rz: 2.0 }
    ], 12, { creaseRings: [1, 2, 3] });
    ASSEMBLIES.seat.solids.push(seat);

    /* 7. EXTERNAL OIL TANK (2 1/4 pt) & 6V BATTERY BOX */
    const oilTank = createSolid({ lineWidth: 1.15 });
    addBox(oilTank, -12.6, 22.0, 0.2, 5.2, 6.8, 5.2);
    addCylinder(oilTank, [-12.2, 25.4, 1.2], [-12.2, 26.3, 1.2], 0.8, 0.8, 10); // oil filler cap
    // 6V Positive Earth Battery/Tool Box behind oil tank
    addBox(oilTank, -17.6, 21.8, 0.0, 3.8, 5.6, 4.6);
    // Oil feed & scavenge lines
    addLine3D(oilTank, [-12.0, 18.6, 1.8], [-12.0, 9.6, 2.2], { width: 1.0 });
    addLine3D(oilTank, [-12.0, 9.6, 2.2], [4.0, 9.6, 3.1], { width: 1.0 });
    ASSEMBLIES.oilTank.solids.push(oilTank);

    /* 8. AMAL 332 CARBURETTOR (1954 Remote Side Float Chamber) */
    const carb = createSolid({ lineWidth: 1.1 });
    // Inlet stub manifold
    addCylinder(carb, [-1.8, 25.4, 0], [-4.4, 25.4, 0], 0.75, 0.75, 10);
    // Vertical mixing body & throttle slide tower
    addCylinder(carb, [-5.4, 23.6, 0], [-5.4, 27.6, 0], 0.95, 0.95, 12);
    addCylinder(carb, [-5.4, 27.6, 0], [-5.4, 28.4, 0], 0.65, 0.65, 10);
    // Separate side-mounted float chamber (hallmark of Amal 332!)
    addCylinder(carb, [-5.4, 23.0, 1.9], [-5.4, 25.8, 1.9], 0.82, 0.82, 12);
    addCylinder(carb, [-5.4, 24.4, 0.8], [-5.4, 24.4, 1.9], 0.35, 0.35, 8);
    // Air bellmouth stub
    addCylinder(carb, [-6.3, 25.4, 0], [-7.5, 25.4, 0], 0.72, 0.92, 10);
    ASSEMBLIES.carb.solids.push(carb);

    /* 9. ONE-PIECE CRANKCASE, INTEGRAL 4-SPEED GEARBOX & CUTAWAY CYLINDER */
    const core = createSolid({ lineWidth: 1.2 });
    // Crankcase main drum (left half + rear gearbox housing always visible)
    addCylinder(core, [CRANK_X, CRANK_Y, -3.0], [CRANK_X, CRANK_Y, 1.5], 4.2, 4.2, 18);
    // Integral 4-speed gearbox housing (behind crank)
    addBox(core, -4.4, 12.2, -0.6, 6.2, 6.8, 5.2);
    // 4-speed mainshaft & layshaft ghost bosses
    addCylinder(core, [-4.4, 13.0, -3.4], [-4.4, 13.0, 2.2], 1.5, 1.5, 14);
    addCylinder(core, [-4.4, 10.4, -3.4], [-4.4, 10.4, 2.2], 1.1, 1.1, 12);
    // RH Footrest & kickstart boss
    addCylinder(core, [0.0, 9.2, -6.5], [0.0, 9.2, 6.5], 0.42, 0.42, 8);
    // Twin-plunger oil pump block (lower front RH timing chest)
    addBox(core, 4.8, 11.2, 3.2, 2.0, 2.4, 1.6);
    ASSEMBLIES.engineCore.solids.push(core);

    // Cutaway Cylinder Barrel & 8 Cooling Fins (225° wrap leaving front-right +Z/+X cutaway wide open!)
    const cylCut = createSolid({ lineWidth: 1.05, onlyIn: "cutaway" });
    // Inner bore sleeve cutaway (open toward +Z/+X)
    addCylinder(cylCut, [CRANK_X, 17.0, 0], [CRANK_X, 25.6, 0], 1.32, 1.32, 14, {
      startAngle: Math.PI * 0.75, arcSpan: Math.PI * 1.25, cap0: false, cap1: false
    });
    // Outer barrel & 8 radial cooling fins (cut away on RH front quadrant)
    for (let f = 0; f < 8; f++) {
      const fy = 17.8 + f * 1.02;
      const fr = 2.6 + (f / 8) * 0.55;
      addCylinder(cylCut, [CRANK_X, fy, 0], [CRANK_X, fy + 0.22, 0], fr, fr, 14, {
        startAngle: Math.PI * 0.75, arcSpan: Math.PI * 1.25, cap0: false, cap1: false
      });
    }
    ASSEMBLIES.engineTop.solids.push(cylCut);

    // Full 360° Cylinder Barrel & Fins (visible in Solid / X-Ray modes)
    const cylFull = createSolid({ lineWidth: 1.05, onlyIn: "exterior" });
    addCylinder(cylFull, [CRANK_X, 17.0, 0], [CRANK_X, 25.6, 0], 2.1, 2.1, 16);
    for (let f = 0; f < 8; f++) {
      const fy = 17.8 + f * 1.02;
      const fr = 2.6 + (f / 8) * 0.55;
      addCylinder(cylFull, [CRANK_X, fy, 0], [CRANK_X, fy + 0.22, 0], fr, fr, 16);
    }
    ASSEMBLIES.engineTop.solids.push(cylFull);

    // Cylinder Head, Head Fins, Twin Rocker Boxes & Angled Champion L7 Spark Plug
    const head = createSolid({ lineWidth: 1.15 });
    addBox(head, CRANK_X, 26.8, -0.3, 6.2, 2.2, 5.2);
    // Twin Rocker Boxes (Rear = Inlet, Front = Exhaust)
    addBox(head, CRANK_X - 1.5, 28.6, 0, 2.6, 1.4, 3.8);
    addBox(head, CRANK_X + 1.5, 28.6, 0, 2.6, 1.4, 3.8);
    // Angled Spark Plug (Champion L7)
    addCylinder(head, [CRANK_X + 1.4, 26.8, 1.2], [CRANK_X + 2.8, 28.6, 2.5], 0.32, 0.32, 8);
    addCylinder(head, [CRANK_X + 2.6, 28.3, 2.3], [CRANK_X + 3.4, 29.4, 3.0], 0.24, 0.24, 8);
    ASSEMBLIES.engineTop.solids.push(head);

    /* 10. RH TIMING COVER (hidden in Cutaway so gears/pump show; visible in Solid/X-Ray/Exploded!) */
    const tCover = createSolid({ lineWidth: 1.15, onlyIn: "exterior" });
    addCylinder(tCover, [CRANK_X + 1.2, 13.4, 3.8], [CRANK_X + 1.2, 13.4, 4.7], 4.5, 4.0, 16);
    ASSEMBLIES.timingCover.solids.push(tCover);

    /* 11. LH PRIMARY CHAINCASE (single-row 3/8" 19T/48T inside) */
    const pCase = createSolid({ lineWidth: 1.15 });
    addCylinder(pCase, [CRANK_X, CRANK_Y, -5.0], [CRANK_X, CRANK_Y, -3.2], 3.4, 3.6, 14);
    addCylinder(pCase, [-4.4, 12.8, -5.0], [-4.4, 12.8, -3.2], 4.1, 4.3, 14);
    addBox(pCase, -2.0, 12.8, -4.1, 5.2, 6.6, 1.8);
    ASSEMBLIES.primaryCase.solids.push(pCase);

    /* 12. 1954 TOP-MOUNTED DISTRIBUTOR (vertical skew-gear drive atop RH timing chest!) */
    const dist = createSolid({ lineWidth: 1.15 });
    // Vertical skew-gear drive column
    addCylinder(dist, [4.6, 12.4, 3.2], [4.6, 20.8, 3.2], 0.45, 0.45, 10);
    // Cylindrical distributor body + contact-breaker housing + HT cap
    addCylinder(dist, [4.6, 20.8, 3.2], [4.6, 23.4, 3.2], 1.25, 1.25, 14);
    addCylinder(dist, [4.6, 23.4, 3.2], [4.6, 24.4, 3.2], 0.85, 0.72, 12);
    // HT lead curve to Champion L7 spark plug
    addTube(dist, [
      [4.6, 24.4, 3.2],
      [4.8, 27.0, 3.4],
      [4.2, 29.2, 3.2],
      [CRANK_X + 3.4, 29.4, 3.0]
    ], 0.16, 6);
    ASSEMBLIES.distributor.solids.push(dist);

    /* 13. 1954 HIGH-LEVEL EXHAUST PIPE & COMPACT SILENCER (RH side) */
    const exhaust = createSolid({ lineWidth: 1.2 });
    addTube(exhaust, [
      [CRANK_X + 2.6, 26.8, 0.5],
      [7.4, 26.6, 3.2],
      [9.4, 24.2, 5.0],
      [8.2, 20.8, 5.4],
      [3.5, 19.6, 5.4],
      [-5.5, 20.0, 5.3],
      [-13.5, 20.5, 5.2]
    ], 0.72, 10);
    // Compact 1954 cylindrical silencer
    addCylinder(exhaust, [-13.5, 20.5, 5.2], [-25.5, 20.9, 5.2], 1.35, 1.35, 12);
    addCylinder(exhaust, [-25.5, 20.9, 5.2], [-28.8, 21.0, 5.2], 1.35, 0.65, 12);
    ASSEMBLIES.exhaust.solids.push(exhaust);
  }

  /* ---------- Exact 1954 Kinematic & Ignition Calculations ---------- */
  function getAdvanceDeg(rpm) {
    if (rpm <= 800) return 8;
    if (rpm >= 3800) return 32;
    return 8 + ((rpm - 800) / 3000) * 24;
  }

  function raisedCosineLift(deg, startDeg, endDeg) {
    const span = (endDeg - startDeg + 720) % 720;
    const elapsed = (deg - startDeg + 720) % 720;
    if (elapsed < 0 || elapsed > span) return 0;
    const s = Math.sin(Math.PI * (elapsed / span));
    return s * s;
  }

  function getStrokeLabel(deg) {
    if (deg >= 690 || deg < 25) return "OVERLAP (IO + EC)";
    if (deg < 180) return "INTAKE";
    if (deg < 360) return "COMPRESSION";
    if (deg < 540) return "POWER";
    return "EXHAUST";
  }

  /* ---------- Build Dynamic Frame Solids (Animated 3D Internals + Spokes) ---------- */
  function buildDynamicSolids(deg, advDeg) {
    const rad = (deg * Math.PI) / 180;
    const sinT = Math.sin(rad);
    const cosT = Math.cos(rad);

    // Exact 3D slider-crank (r = 1.26 in, L = 4.84 in)
    const pinX = CRANK_X + CRANK_R_IN * sinT;
    const pinY = CRANK_Y + CRANK_R_IN * cosT;
    const wristY = CRANK_Y + CRANK_R_IN * cosT + Math.sqrt(CONROD_L_IN * CONROD_L_IN - (CRANK_R_IN * sinT) ** 2);

    const inLift = raisedCosineLift(deg, 690, 230); // IO 30° BTDC -> IC 50° ABDC
    const exLift = raisedCosineLift(deg, 485, 25);  // EO 55° BBDC -> EC 25° ATDC

    const sparkDeg = 360 - advDeg;
    const distSinceSpark = (deg - sparkDeg + 720) % 720;
    const sparkActive = distSinceSpark >= 0 && distSinceSpark <= 22;
    const beforeSpark = (sparkDeg - deg + 720) % 720;
    const pointsClosed = beforeSpark > 0 && beforeSpark <= 400;

    const dynList = [];

    /* A. Spinning 36-spoke tangent wheels */
    function addSpinningSpokes(asmName, cx, cy) {
      const sp = createSolid({ lineWidth: 0.65 });
      const wRad = (state.wheelDeg * Math.PI) / 180;
      const count = 36;
      for (let i = 0; i < count; i++) {
        const a0 = wRad + (i / count) * Math.PI * 2;
        const dir = i % 2 === 0 ? 1 : -1;
        const a1 = a0 + dir * 0.55;
        const zHub = (i % 2 === 0 ? 1 : -1) * 1.65;
        addLine3D(sp,
          [cx + 2.3 * Math.cos(a0), cy + 2.3 * Math.sin(a0), zHub],
          [cx + 9.1 * Math.cos(a1), cy + 9.1 * Math.sin(a1), 0],
          { color: i % 2 === 0 ? "#444440" : "#888882", width: 0.65 }
        );
      }
      dynList.push({ asm: asmName, solid: sp });
    }
    addSpinningSpokes("rearWheel", REAR_X, AXLE_Y);
    addSpinningSpokes("frontWheel", FRONT_X, AXLE_Y);

    /* B. Final Drive Chain (LH side z = -3.3) */
    const chain = createSolid({ lineWidth: 1.2 });
    addLine3D(chain, [REAR_X, AXLE_Y + 4.4, -3.3], [-4.4, 14.3, -3.3], { color: "#444440", width: 1.25, dash: [5, 3] });
    addLine3D(chain, [REAR_X, AXLE_Y - 4.4, -3.3], [-4.4, 11.3, -3.3], { color: "#444440", width: 1.25, dash: [5, 3] });
    dynList.push({ asm: "frame", solid: chain });

    /* C. Internal Engine Mechanism (hidden in Solid/Exterior mode!) */
    if (state.mode !== "exterior") {
      const eng = createSolid({ lineWidth: 1.15, hideInExterior: true });

      // 1. Built-up Crankshaft Flywheels (left & right webs + crankpin + sludge trap plug)
      addCylinder(eng, [CRANK_X, CRANK_Y, -1.65], [CRANK_X, CRANK_Y, -0.75], 2.8, 2.8, 16);
      addCylinder(eng, [CRANK_X, CRANK_Y,  0.75], [CRANK_X, CRANK_Y,  1.65], 2.8, 2.8, 16);
      // Crankpin connecting webs
      addCylinder(eng, [pinX, pinY, -1.7], [pinX, pinY, 1.7], 0.42, 0.42, 10);
      // Flywheel rotation index line (shows spin clearly!)
      addLine3D(eng,
        [CRANK_X, CRANK_Y, 1.7],
        [CRANK_X + 2.6 * sinT, CRANK_Y + 2.6 * cosT, 1.7],
        { color: "#111111", width: 1.4 }
      );
      addLine3D(eng,
        [CRANK_X, CRANK_Y, 1.7],
        [CRANK_X - 2.4 * sinT, CRANK_Y - 2.4 * cosT, 1.7],
        { color: "#888882", width: 0.9, dash: [3, 2] }
      );

      // 2. Forged Steel Connecting Rod
      addCylinder(eng, [pinX, pinY, 0], [CRANK_X, wristY, 0], 0.48, 0.34, 8);
      addCylinder(eng, [pinX, pinY, -0.6], [pinX, pinY, 0.6], 0.68, 0.68, 10);

      // 3. 3D Aluminium Piston (63 mm bore = 2.48 in -> r = 1.22 in) + 3 Rings + Gudgeon Pin
      const pBot = wristY - 0.9;
      const pTop = wristY + 1.55;
      addCylinder(eng, [CRANK_X, pBot, 0], [CRANK_X, pTop, 0], 1.22, 1.22, 16);
      // 3 Piston Ring grooves
      for (const rOff of [1.22, 0.94, 0.66]) {
        addCylinder(eng, [CRANK_X, wristY + rOff, 0], [CRANK_X, wristY + rOff + 0.06, 0], 1.25, 1.25, 16, { cap0: false, cap1: false });
      }
      // Gudgeon pin
      addCylinder(eng, [CRANK_X, wristY, -1.26], [CRANK_X, wristY, 1.26], 0.34, 0.34, 8);

      // 4. Combustion Gas Glow / Spark Flash (Signal Red on Power Stroke!)
      if (deg >= sparkDeg && deg < 540) {
        const fade = Math.max(0.08, 1 - (deg - sparkDeg) / (540 - sparkDeg));
        const gasSolid = createSolid({
          fill: `rgba(217, 43, 43, ${(0.08 + fade * 0.28).toFixed(2)})`,
          stroke: "rgba(217, 43, 43, 0.45)",
          lineWidth: 0.7
        });
        const cTop = 25.5;
        if (cTop > pTop + 0.1) {
          addCylinder(gasSolid, [CRANK_X, pTop + 0.05, 0], [CRANK_X, cTop, 0], 1.15, 1.15, 12);
        }
        dynList.push({ asm: "engineCore", solid: gasSolid });
      }

      if (sparkActive) {
        const spk = createSolid({ stroke: "#d92b2b", lineWidth: 2.0 });
        const sx = CRANK_X + 1.0, sy = 25.3, sz = 0.7;
        addLine3D(spk, [sx - 0.7, sy, sz], [sx + 0.7, sy, sz], { color: "#d92b2b", width: 2.0 });
        addLine3D(spk, [sx, sy - 0.7, sz], [sx, sy + 0.7, sz], { color: "#d92b2b", width: 2.0 });
        addLine3D(spk, [sx, sy, sz - 0.7], [sx, sy, sz + 0.7], { color: "#d92b2b", width: 2.0 });
        dynList.push({ asm: "engineTop", solid: spk });
      }

      // 5. 2:1 Meshing Timing Gears (Crank pinion 12T + Cam wheel 24T, counter-rotating!)
      const gears = createSolid({ lineWidth: 0.95 });
      // Crank pinion (rotated by +rad)
      addRotatedGear(gears, CRANK_X, CRANK_Y, 2.75, 3.35, 0.85, 1.08, 12, rad);
      // Cam gear (2:1 counter-rotation -rad/2)
      addRotatedGear(gears, CAM_X, CAM_Y, 2.75, 3.35, 1.72, 1.98, 24, -rad * 0.5);
      // Red 'M' timing index dot on cam gear
      const mAng = -rad * 0.5 + Math.PI * 0.85;
      addLine3D(gears,
        [CAM_X + 1.1 * Math.cos(mAng), CAM_Y + 1.1 * Math.sin(mAng), 3.45],
        [CAM_X + 1.6 * Math.cos(mAng), CAM_Y + 1.6 * Math.sin(mAng), 3.45],
        { color: "#d92b2b", width: 2.4 }
      );
      dynList.push({ asm: "engineCore", solid: gears });

      // 6. Pushrods, Rockers & Concentric-Spring OHV Valves
      const vt = createSolid({ lineWidth: 1.1 });
      const inRise = inLift * 0.55;
      const exRise = exLift * 0.55;
      // Rear Pushrod (Inlet) & Front Pushrod (Exhaust)
      addLine3D(vt, [CAM_X - 0.5, 16.4 + inRise, 2.5], [CRANK_X - 0.6, 28.4 + inRise, 1.4], { width: 1.5 });
      addLine3D(vt, [CAM_X + 0.5, 16.4 + exRise, 2.5], [CRANK_X + 2.4, 28.4 + exRise, 1.4], { width: 1.5 });
      // Rocker arms pivoting
      addLine3D(vt, [CRANK_X - 0.6, 28.4 + inRise, 1.4], [CRANK_X - 1.4, 28.2 - inRise, 0], { width: 2.2 });
      addLine3D(vt, [CRANK_X + 2.4, 28.4 + exRise, 1.4], [CRANK_X + 1.4, 28.2 - exRise, 0], { width: 2.2 });
      // Inlet Valve (rear) & Exhaust Valve (front)
      addLine3D(vt, [CRANK_X - 1.4, 28.2 - inRise, 0], [CRANK_X - 1.1, 25.4 - inRise, 0], { width: 1.6 });
      addCylinder(vt, [CRANK_X - 1.1, 25.4 - inRise, 0], [CRANK_X - 1.1, 25.25 - inRise, 0], 0.58, 0.58, 10);
      addLine3D(vt, [CRANK_X + 1.4, 28.2 - exRise, 0], [CRANK_X + 1.1, 25.4 - exRise, 0], { width: 1.6 });
      addCylinder(vt, [CRANK_X + 1.1, 25.4 - exRise, 0], [CRANK_X + 1.1, 25.25 - exRise, 0], 0.48, 0.48, 10);

      // 7. Twin-Plunger Oil Pump Plungers (180° out of phase)
      const pStroke = Math.sin(rad * 0.5) * 0.35;
      addCylinder(vt, [4.4, 10.3 + pStroke, 3.3], [4.4, 12.1 + pStroke, 3.3], 0.24, 0.24, 8); // Feed
      addCylinder(vt, [5.2, 10.3 - pStroke, 3.3], [5.2, 12.1 - pStroke, 3.3], 0.32, 0.32, 8); // Scavenge

      dynList.push({ asm: "engineTop", solid: vt });
      dynList.push({ asm: "engineCore", solid: eng });
    }

    /* D. Distributor Points Live Indicator Dot */
    const dDot = createSolid({ lineWidth: 1.2 });
    const ptCol = pointsClosed ? "#111111" : "#d92b2b";
    addLine3D(dDot, [4.6, 22.1, 4.55], [4.6, 22.5, 4.55], { color: ptCol, width: 5.0 });
    dynList.push({ asm: "distributor", solid: dDot });

    return { dynList, sparkActive, pointsClosed, inLift, exLift };
  }

  function addRotatedGear(solid, cx, cy, z0, z1, rRoot, rTip, teeth, angleOffset) {
    const steps = teeth * 4;
    const r0 = [], r1 = [];
    for (let i = 0; i < steps; i++) {
      const tp = i % 4;
      const a = angleOffset + (i / steps) * Math.PI * 2;
      const r = (tp === 1 || tp === 2) ? rTip : rRoot;
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      r0.push(addVert(solid, [x, y, z0]));
      r1.push(addVert(solid, [x, y, z1]));
    }
    const side = [];
    for (let i = 0; i < steps; i++) {
      const j = (i + 1) % steps;
      side.push(addFace(solid, [r0[i], r0[j], r1[j], r1[i]], "#ffffff"));
    }
    const fBack = addFace(solid, [...r0].reverse(), "#ffffff");
    const fFront = addFace(solid, [...r1], "#ffffff");
    for (let i = 0; i < steps; i++) {
      const j = (i + 1) % steps;
      addEdge(solid, r0[i], r0[j], side[i], fBack, true, 0.85);
      addEdge(solid, r1[i], r1[j], side[i], fFront, true, 0.85);
    }
  }

  /* ---------- 3D Projection & Hidden-Line Painter Renderer ---------- */
  const canvas = document.getElementById("canvas-3d");
  const ctx = canvas.getContext("2d");
  const viewportFrame = document.getElementById("viewport-frame");
  const calloutOverlay = document.getElementById("callout-overlay");

  let viewW = 900, viewH = 600, dpr = 1;

  function resizeCanvas() {
    const rect = viewportFrame.getBoundingClientRect();
    viewW = Math.max(320, Math.round(rect.width));
    viewH = Math.max(320, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    calloutOverlay.setAttribute("viewBox", `0 0 ${viewW} ${viewH}`);
  }

  function makeProjector() {
    const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    const explodeFit = 1 / (1 + 0.16 * state.explodeT);
    const baseScale = Math.min(viewW / 92, viewH / 56) * state.zoom * explodeFit;
    const cxScreen = viewW * 0.5;
    const cyScreen = viewH * 0.53;
    const fov = 185;

    return function project(p) {
      const dx = p[0] - state.tx;
      const dy = p[1] - state.ty;
      const dz = p[2] - state.tz;

      // Rotate Y (yaw), then X (pitch)
      const x1 = dx * cy - dz * sy;
      const z1 = dx * sy + dz * cy;
      const y2 = dy * cp - z1 * sp;
      const z2 = dy * sp + z1 * cp;

      const persp = state.perspective ? (fov / Math.max(35, fov - z2)) : 1;
      return {
        sx: cxScreen + x1 * baseScale * persp,
        sy: cyScreen - y2 * baseScale * persp,
        vx: x1,
        vy: y2,
        vz: z2
      };
    };
  }

  function drawGroundGrid(project) {
    // Subtle Swiss architectural datum grid at y = 0
    ctx.save();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = "#ecece6";
    for (let x = -36; x <= 36; x += 6) {
      const a = project([x, 0, -18]);
      const b = project([x, 0, 18]);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }
    for (let z = -18; z <= 18; z += 6) {
      const a = project([-36, 0, z]);
      const b = project([36, 0, z]);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }
    // Wheelbase axis & 49.0 in datum ticks on ground plane
    const rw = project([REAR_X, 0, 8.5]);
    const fw = project([FRONT_X, 0, 8.5]);
    const rw0 = project([REAR_X, 0, 0]);
    const fw0 = project([FRONT_X, 0, 0]);
    ctx.strokeStyle = "#b8b8b0";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(rw0.sx, rw0.sy); ctx.lineTo(rw.sx, rw.sy);
    ctx.moveTo(fw0.sx, fw0.sy); ctx.lineTo(fw.sx, fw.sy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#777772";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(rw.sx, rw.sy);
    ctx.lineTo(fw.sx, fw.sy);
    ctx.stroke();

    const mid = project([0, 0, 10.6]);
    ctx.fillStyle = "#666662";
    ctx.font = '600 9px ui-monospace, "SFMono-Regular", Menlo, monospace';
    ctx.textAlign = "center";
    ctx.fillText("WB 49.0 IN / 1,255 MM · GROUND DATUM Y = 0", mid.sx, mid.sy);
    ctx.restore();
  }

  function drawExplodeGuides(project, t) {
    if (t < 0.02) return;
    ctx.save();
    ctx.strokeStyle = "#b4b4ac";
    ctx.lineWidth = 0.85;
    ctx.setLineDash([4, 3]);
    const pairs = [
      [[REAR_X, AXLE_Y, 0], ASSEMBLIES.rearWheel.explode],
      [[FRONT_X, AXLE_Y, 0], ASSEMBLIES.frontWheel.explode],
      [[2.5, 33.0, 0], ASSEMBLIES.tank.explode],
      [[-18.0, 28.0, 0], ASSEMBLIES.seat.explode],
      [[-12.6, 22.0, 0], ASSEMBLIES.oilTank.explode],
      [[-5.4, 25.4, 0], ASSEMBLIES.carb.explode],
      [[17.5, 29.0, 0], ASSEMBLIES.forks.explode],
      [[CRANK_X, 22.0, 0], ASSEMBLIES.engineTop.explode],
      [[CRANK_X + 1.2, 13.4, 4.0], ASSEMBLIES.timingCover.explode],
      [[-2.0, 12.8, -4.2], ASSEMBLIES.primaryCase.explode],
      [[4.6, 22.0, 3.2], ASSEMBLIES.distributor.explode],
      [[-15.0, 20.6, 5.2], ASSEMBLIES.exhaust.explode]
    ];
    for (const [orig, off] of pairs) {
      const p0 = project(orig);
      const p1 = project([orig[0] + off[0]*t, orig[1] + off[1]*t, orig[2] + off[2]*t]);
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  function render3DScene(deg, advDeg) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle Swiss border register frame inside canvas
    ctx.strokeStyle = "#ecece7";
    ctx.lineWidth = 1;
    ctx.strokeRect(14, 14, viewW - 28, viewH - 28);

    const project = makeProjector();
    drawGroundGrid(project);
    drawExplodeGuides(project, state.explodeT);

    const { dynList, sparkActive, pointsClosed } = buildDynamicSolids(deg, advDeg);
    const activeCallout = CALLOUTS.find((c) => c.id === state.activeId);
    const activeAsm = activeCallout ? activeCallout.asm : null;

    // Collect all renderables (faces + standalone 3D lines) for global depth sort
    const renderItems = [];
    const isXray = state.mode === "xray";
    const isExterior = state.mode === "exterior";

    function pushSolid(solid, offset, isHighlighted) {
      if (solid.onlyIn === "cutaway" && state.mode !== "cutaway") return;
      if (solid.onlyIn === "exterior" && state.mode === "cutaway" && state.explodeT < 0.15) return;
      if (solid.hideInExterior && isExterior) return;

      const projV = new Array(solid.verts.length);
      for (let i = 0; i < solid.verts.length; i++) {
        const v = solid.verts[i];
        projV[i] = project([v[0] + offset[0], v[1] + offset[1], v[2] + offset[2]]);
      }

      // Determine front-facing status of each face
      const nFaces = solid.faces.length;
      const front = new Array(nFaces);
      for (let f = 0; f < nFaces; f++) {
        const idx = solid.faces[f].idx;
        const p0 = projV[idx[0]], p1 = projV[idx[1]], p2 = projV[idx[2]];
        const cross = (p1.vx - p0.vx) * (p2.vy - p0.vy) - (p1.vy - p0.vy) * (p2.vx - p0.vx);
        front[f] = cross > 1e-6;
      }

      // Attach visible crease & silhouette edges to their front-most adjacent face
      const faceEdges = Array.from({ length: nFaces }, () => []);
      for (let e = 0; e < solid.edges.length; e++) {
        const ed = solid.edges[e];
        const f1Front = ed.f1 >= 0 && (front[ed.f1] || solid.faces[ed.f1].doubleSided);
        const f2Front = ed.f2 >= 0 && (front[ed.f2] || solid.faces[ed.f2].doubleSided);
        const isSilhouette = (ed.f1 >= 0 && ed.f2 >= 0) && (front[ed.f1] !== front[ed.f2]);
        if (!ed.crease && !isSilhouette) continue;
        if (!f1Front && !f2Front) continue;

        const targetF = f1Front ? ed.f1 : ed.f2;
        faceEdges[targetF].push(ed);
      }

      for (let f = 0; f < nFaces; f++) {
        const face = solid.faces[f];
        if (!front[f] && !face.doubleSided) continue;
        let zSum = 0;
        for (let k = 0; k < face.idx.length; k++) zSum += projV[face.idx[k]].vz;
        const depth = zSum / face.idx.length;

        renderItems.push({
          type: "face",
          depth,
          idx: face.idx,
          projV,
          fill: isXray
            ? (face.fill.startsWith("rgba") ? face.fill : `rgba(255,255,255,${solid.xrayAlpha})`)
            : face.fill,
          edges: faceEdges[f],
          highlight: isHighlighted
        });
      }

      for (let l = 0; l < solid.lines.length; l++) {
        const ln = solid.lines[l];
        const pA = projV[ln.a], pB = projV[ln.b];
        renderItems.push({
          type: "line",
          depth: (pA.vz + pB.vz) * 0.5 + 0.08,
          pA, pB,
          color: ln.color,
          width: ln.width,
          dash: ln.dash
        });
      }
    }

    // Add all static assemblies
    for (const [name, asm] of Object.entries(ASSEMBLIES)) {
      const off = [
        asm.explode[0] * state.explodeT,
        asm.explode[1] * state.explodeT,
        asm.explode[2] * state.explodeT
      ];
      const hl = activeAsm === name;
      for (const s of asm.solids) {
        pushSolid(s, off, hl);
      }
    }

    // Add dynamic solids
    for (const entry of dynList) {
      const asm = ASSEMBLIES[entry.asm];
      const off = [
        asm.explode[0] * state.explodeT,
        asm.explode[1] * state.explodeT,
        asm.explode[2] * state.explodeT
      ];
      pushSolid(entry.solid, off, false);
    }

    // Painter's algorithm sort: farthest (smallest vz) to nearest (largest vz)
    renderItems.sort((a, b) => a.depth - b.depth);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let i = 0; i < renderItems.length; i++) {
      const it = renderItems[i];
      if (it.type === "face") {
        const idx = it.idx;
        ctx.beginPath();
        ctx.moveTo(it.projV[idx[0]].sx, it.projV[idx[0]].sy);
        for (let k = 1; k < idx.length; k++) {
          ctx.lineTo(it.projV[idx[k]].sx, it.projV[idx[k]].sy);
        }
        ctx.closePath();
        ctx.fillStyle = it.fill;
        ctx.fill();

        if (it.edges.length > 0) {
          for (let e = 0; e < it.edges.length; e++) {
            const ed = it.edges[e];
            const pA = it.projV[ed.a], pB = it.projV[ed.b];
            ctx.beginPath();
            ctx.moveTo(pA.sx, pA.sy);
            ctx.lineTo(pB.sx, pB.sy);
            ctx.strokeStyle = ed.color;
            ctx.lineWidth = ed.width;
            if (ed.dash) ctx.setLineDash(ed.dash);
            else ctx.setLineDash([]);
            ctx.stroke();
          }
        }
      } else {
        ctx.beginPath();
        ctx.moveTo(it.pA.sx, it.pA.sy);
        ctx.lineTo(it.pB.sx, it.pB.sy);
        ctx.strokeStyle = it.color;
        ctx.lineWidth = it.width;
        if (it.dash) ctx.setLineDash(it.dash);
        else ctx.setLineDash([]);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);

    // Update 3D-projected interactive SVG callout overlay
    updateCalloutOverlay(project);

    return { sparkActive, pointsClosed };
  }

  /* ---------- 3D-Projected Non-Overlapping Swiss Callout Pointers ---------- */
  const calloutEls = new Map();

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    }
    return el;
  }

  function buildCalloutsAndIndex() {
    calloutOverlay.innerHTML = "";
    const indexList = document.getElementById("component-index");
    indexList.innerHTML = "";

    for (const item of CALLOUTS) {
      const g = svgEl("g", {
        class: "callout",
        "data-id": item.id,
        tabindex: "0",
        role: "button",
        "aria-label": `${item.id} ${item.title}`
      });
      const leader = svgEl("path", { class: "leader-line" });
      const dot = svgEl("circle", { r: 3.1, class: "anchor-dot" });
      const box = svgEl("rect", { width: 21, height: 16, class: "tag-box" });
      const num = svgEl("text", { "text-anchor": "middle", class: "tag-num" });
      num.textContent = item.id;
      const lbl = svgEl("text", { class: "tag-lbl" });
      lbl.textContent = item.short;

      g.appendChild(leader);
      g.appendChild(dot);
      g.appendChild(box);
      g.appendChild(num);
      g.appendChild(lbl);
      g.addEventListener("click", () => selectCallout(item.id));
      calloutOverlay.appendChild(g);
      calloutEls.set(item.id, { g, leader, dot, box, num, lbl });

      // Right-hand Component Index row
      const li = document.createElement("li");
      li.className = "index-item";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.id = item.id;
      btn.innerHTML = `<span class="idx-n">${item.id}</span><span class="idx-t">${item.short}</span><span class="idx-z">${item.zone}</span>`;
      btn.addEventListener("click", () => selectCallout(item.id));
      li.appendChild(btn);
      indexList.appendChild(li);
    }
  }

  function updateCalloutOverlay(project) {
    if (!state.showPointers) return;
    const midX = viewW * 0.5;
    const leftList = [];
    const rightList = [];

    for (const item of CALLOUTS) {
      const asm = ASSEMBLIES[item.asm];
      const p3 = [
        item.anchor[0] + asm.explode[0] * state.explodeT,
        item.anchor[1] + asm.explode[1] * state.explodeT,
        item.anchor[2] + asm.explode[2] * state.explodeT
      ];
      const p2 = project(p3);
      const entry = { item, sx: p2.sx, sy: p2.sy };
      if (p2.sx < midX) leftList.push(entry);
      else rightList.push(entry);
    }

    // Balance columns so neither side gets overcrowded
    leftList.sort((a, b) => a.sx - b.sx);
    rightList.sort((a, b) => a.sx - b.sx);
    while (leftList.length > 7) rightList.unshift(leftList.pop());
    while (rightList.length > 7) leftList.push(rightList.shift());

    function layoutColumn(list, side) {
      list.sort((a, b) => a.sy - b.sy);
      const marginTop = 44;
      const marginBot = viewH - 48;
      const minGap = 28;
      const n = list.length;
      if (n === 0) return;

      // Distribute tag Y cleanly without overlap
      const ys = list.map((e) => Math.max(marginTop, Math.min(marginBot, e.sy)));
      for (let i = 1; i < n; i++) {
        if (ys[i] - ys[i - 1] < minGap) ys[i] = ys[i - 1] + minGap;
      }
      if (ys[n - 1] > marginBot) {
        const shift = ys[n - 1] - marginBot;
        for (let i = 0; i < n; i++) ys[i] -= shift;
        for (let i = n - 2; i >= 0; i--) {
          if (ys[i + 1] - ys[i] < minGap) ys[i] = ys[i + 1] - minGap;
        }
      }

      const tagEdgeX = side === "left" ? 168 : viewW - 168;
      const elbowX = side === "left" ? tagEdgeX + 20 : tagEdgeX - 20;

      for (let i = 0; i < n; i++) {
        const { item, sx, sy } = list[i];
        const ty = Math.max(26, Math.min(viewH - 26, ys[i]));
        const refs = calloutEls.get(item.id);
        if (!refs) continue;

        refs.dot.setAttribute("cx", sx.toFixed(1));
        refs.dot.setAttribute("cy", sy.toFixed(1));
        refs.leader.setAttribute("d", `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${elbowX.toFixed(1)} ${ty.toFixed(1)} L ${tagEdgeX.toFixed(1)} ${ty.toFixed(1)}`);

        const boxX = side === "right" ? tagEdgeX : tagEdgeX - 21;
        const boxY = ty - 8;
        refs.box.setAttribute("x", boxX.toFixed(1));
        refs.box.setAttribute("y", boxY.toFixed(1));
        refs.num.setAttribute("x", (boxX + 10.5).toFixed(1));
        refs.num.setAttribute("y", (ty + 3.4).toFixed(1));

        const lblX = side === "right" ? boxX + 27 : boxX - 6;
        refs.lbl.setAttribute("x", lblX.toFixed(1));
        refs.lbl.setAttribute("y", (ty + 3).toFixed(1));
        refs.lbl.setAttribute("text-anchor", side === "right" ? "start" : "end");
      }
    }

    layoutColumn(leftList, "left");
    layoutColumn(rightList, "right");
  }

  function selectCallout(id) {
    const item = CALLOUTS.find((c) => c.id === id);
    if (!item) return;
    state.activeId = id;

    calloutOverlay.querySelectorAll(".callout").forEach((el) => {
      el.classList.toggle("active", el.getAttribute("data-id") === id);
    });
    document.querySelectorAll("#component-index button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.id === id);
    });

    document.getElementById("info-num").textContent = item.id;
    document.getElementById("info-zone").textContent = item.zone;
    document.getElementById("info-title").textContent = item.title;
    document.getElementById("info-desc").textContent = item.desc;

    const specsEl = document.getElementById("info-specs");
    specsEl.innerHTML = "";
    for (const [k, v] of item.specs) {
      const row = document.createElement("div");
      row.className = "spec-row";
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = v;
      row.appendChild(dt);
      row.appendChild(dd);
      specsEl.appendChild(row);
    }
  }

  /* ---------- HUD, Telemetry & Phase Strip Update ---------- */
  const phaseCursor = document.getElementById("phase-cursor");
  const phaseSparkLine = document.getElementById("phase-spark-line");
  const phaseSparkLbl = document.getElementById("phase-spark-lbl");
  const phaseReadout = document.getElementById("phase-readout");
  const valCrank = document.getElementById("val-crank");
  const valIgn = document.getElementById("val-ign");
  const valDrop = document.getElementById("val-drop");
  const valPoints = document.getElementById("val-points");
  const hudAngles = document.getElementById("hud-angles");

  function updateTelemetry(deg, advDeg, sparkActive, pointsClosed) {
    const rad = (deg * Math.PI) / 180;
    const realS = CRANK_R_MM * Math.cos(rad) + Math.sqrt(CONROD_L_MM * CONROD_L_MM - (CRANK_R_MM * Math.sin(rad)) ** 2);
    const dropMM = (CRANK_R_MM + CONROD_L_MM) - realS;

    const sparkDeg = 360 - advDeg;
    const cursorX = PHASE_X0 + (deg / 720) * PHASE_W;
    const sparkX = PHASE_X0 + (sparkDeg / 720) * PHASE_W;

    phaseCursor.setAttribute("x1", cursorX.toFixed(1));
    phaseCursor.setAttribute("x2", cursorX.toFixed(1));
    phaseSparkLine.setAttribute("x1", sparkX.toFixed(1));
    phaseSparkLine.setAttribute("x2", sparkX.toFixed(1));
    phaseSparkLbl.setAttribute("x", sparkX.toFixed(1));
    phaseSparkLbl.textContent = `IGN ${Math.round(advDeg)}° BTDC`;
    phaseReadout.textContent = getStrokeLabel(deg);

    valCrank.textContent = `${deg.toFixed(1)}°`;
    valIgn.textContent = `${Math.round(advDeg)}° BTDC`;
    valDrop.textContent = `${dropMM.toFixed(1)} mm`;
    valPoints.textContent = sparkActive ? "SPARK" : (pointsClosed ? "CLOSED" : "OPEN");
    valPoints.classList.toggle("accent", sparkActive || !pointsClosed);

    const yawDeg = Math.round((state.yaw * 180) / Math.PI);
    const pitchDeg = Math.round((state.pitch * 180) / Math.PI);
    hudAngles.textContent = `YAW ${yawDeg}° · PITCH ${pitchDeg}° · ZOOM ${state.zoom.toFixed(2)}×`;
  }

  /* ---------- Main Animation Loop ---------- */
  function tick(ts) {
    if (!state.lastTs) state.lastTs = ts;
    const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
    state.lastTs = ts;

    if (state.playing && state.rpm > 0) {
      const dCrank = state.rpm * 6 * state.timeScale * dt;
      state.crankDeg = (state.crankDeg + dCrank) % 720;
      state.wheelDeg = (state.wheelDeg + dCrank * 0.14) % 360;
    }

    // Smoothly interpolate explode factor
    const targetExp = state.exploded ? 1 : 0;
    state.explodeT += (targetExp - state.explodeT) * Math.min(1, dt * 9);
    if (Math.abs(targetExp - state.explodeT) < 0.002) state.explodeT = targetExp;

    // Smoothly animate camera transitions
    if (state.animatingCam) {
      const k = Math.min(1, dt * 8);
      state.yaw += (state.targetCam.yaw - state.yaw) * k;
      state.pitch += (state.targetCam.pitch - state.pitch) * k;
      state.zoom += (state.targetCam.zoom - state.zoom) * k;
      state.tx += (state.targetCam.tx - state.tx) * k;
      state.ty += (state.targetCam.ty - state.ty) * k;
      state.tz += (state.targetCam.tz - state.tz) * k;
      if (Math.hypot(state.targetCam.yaw - state.yaw, state.targetCam.pitch - state.pitch, state.targetCam.zoom - state.zoom) < 0.002) {
        state.animatingCam = false;
      }
    }

    const deg = ((state.crankDeg % 720) + 720) % 720;
    const advDeg = getAdvanceDeg(state.rpm);
    const { sparkActive, pointsClosed } = render3DScene(deg, advDeg);
    updateTelemetry(deg, advDeg, sparkActive, pointsClosed);

    window.requestAnimationFrame(tick);
  }

  /* ---------- Orbit / Pan / Zoom Pointer Controls ---------- */
  function bindViewportInteractions() {
    let dragging = false;
    let panMode = false;
    let lastX = 0, lastY = 0;

    canvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      panMode = e.button === 2 || e.shiftKey;
      lastX = e.clientX;
      lastY = e.clientY;
      state.animatingCam = false;
      canvas.classList.add("dragging");
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (panMode) {
        const panScale = 0.08 / state.zoom;
        state.tx -= dx * panScale * Math.cos(state.yaw);
        state.tz += dx * panScale * Math.sin(state.yaw);
        state.ty += dy * panScale;
      } else {
        state.yaw += dx * 0.0075;
        state.pitch = Math.max(-1.2, Math.min(1.5, state.pitch + dy * 0.0065));
        document.getElementById("proj-label").textContent = "PROJECTION: FREE 3D ORBIT";
        clearActiveCamBtns();
      }
    });

    const endDrag = () => {
      dragging = false;
      canvas.classList.remove("dragging");
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      state.animatingCam = false;
      const factor = e.deltaY > 0 ? 0.92 : 1.09;
      state.zoom = Math.max(0.55, Math.min(3.4, state.zoom * factor));
    }, { passive: false });
  }

  /* ---------- Toolbar & Keyboard Bindings ---------- */
  const camBtns = {
    "iso-rh": document.getElementById("cam-iso-rh"),
    "iso-lh": document.getElementById("cam-iso-lh"),
    "side": document.getElementById("cam-side"),
    "engine": document.getElementById("cam-engine"),
    "top": document.getElementById("cam-top")
  };

  function clearActiveCamBtns() {
    Object.values(camBtns).forEach((b) => b.classList.remove("active"));
  }

  function goCamera(key, instant = false) {
    const p = CAM_PRESETS[key];
    if (!p) return;
    clearActiveCamBtns();
    if (camBtns[key]) camBtns[key].classList.add("active");
    document.getElementById("proj-label").textContent = `PROJECTION: ${p.label}`;
    state.targetCam = { ...p };
    if (instant) {
      state.yaw = p.yaw; state.pitch = p.pitch; state.zoom = p.zoom;
      state.tx = p.tx; state.ty = p.ty; state.tz = p.tz;
      state.animatingCam = false;
    } else {
      state.animatingCam = true;
    }
  }

  function bindControls() {
    const btnAssembled = document.getElementById("btn-assembled");
    const btnExploded = document.getElementById("btn-exploded");
    const btnCutaway = document.getElementById("btn-cutaway");
    const btnExterior = document.getElementById("btn-exterior");
    const btnXray = document.getElementById("btn-xray");
    const btnPlay = document.getElementById("btn-play");
    const btnStep = document.getElementById("btn-step");
    const btnPointers = document.getElementById("btn-pointers");
    const btnProj = document.getElementById("btn-proj");
    const btnResetCam = document.getElementById("btn-reset-cam");
    const rpmSlider = document.getElementById("rpm-slider");
    const rpmOut = document.getElementById("rpm-out");
    const slowmoSlider = document.getElementById("slowmo-slider");
    const slowmoOut = document.getElementById("slowmo-out");
    const stageStatus = document.getElementById("stage-status");

    function setExploded(flag, instant = false) {
      state.exploded = flag;
      if (instant) state.explodeT = flag ? 1 : 0;
      btnAssembled.classList.toggle("active", !flag);
      btnExploded.classList.toggle("active", flag);
      stageStatus.textContent = flag
        ? "3D EXPLODED PARTS-MANUAL VIEW · DRAG TO ORBIT"
        : "4-STROKE LIVE · CLICK POINTERS OR DRAG 360°";
    }

    function setMode(m) {
      state.mode = m;
      btnCutaway.classList.toggle("active", m === "cutaway");
      btnExterior.classList.toggle("active", m === "exterior");
      btnXray.classList.toggle("active", m === "xray");
    }

    function setPlaying(flag) {
      state.playing = flag;
      btnPlay.classList.toggle("active", flag);
      btnPlay.setAttribute("aria-pressed", String(flag));
      btnPlay.textContent = flag ? "Pause" : "Play";
    }

    btnAssembled.addEventListener("click", () => setExploded(false));
    btnExploded.addEventListener("click", () => setExploded(true));
    btnCutaway.addEventListener("click", () => setMode("cutaway"));
    btnExterior.addEventListener("click", () => setMode("exterior"));
    btnXray.addEventListener("click", () => setMode("xray"));

    Object.keys(camBtns).forEach((k) => {
      camBtns[k].addEventListener("click", () => goCamera(k));
    });

    btnPlay.addEventListener("click", () => setPlaying(!state.playing));
    btnStep.addEventListener("click", () => {
      setPlaying(false);
      state.crankDeg = (state.crankDeg + 15) % 720;
    });

    btnPointers.addEventListener("click", () => {
      state.showPointers = !state.showPointers;
      btnPointers.classList.toggle("active", state.showPointers);
      btnPointers.setAttribute("aria-pressed", String(state.showPointers));
      calloutOverlay.classList.toggle("hidden", !state.showPointers);
    });

    btnProj.addEventListener("click", () => {
      state.perspective = !state.perspective;
      btnProj.textContent = state.perspective ? "PERSP" : "ORTHO";
      btnProj.classList.toggle("active", state.perspective);
    });

    btnResetCam.addEventListener("click", () => goCamera("iso-rh"));

    rpmSlider.addEventListener("input", () => {
      state.rpm = Number(rpmSlider.value);
      rpmOut.textContent = state.rpm.toLocaleString("en-US");
    });

    slowmoSlider.addEventListener("input", () => {
      state.timeScale = Number(slowmoSlider.value) / 100;
      slowmoOut.textContent = `${state.timeScale.toFixed(2)}×`;
    });

    window.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (e.code === "Space") { e.preventDefault(); setPlaying(!state.playing); }
      else if (e.key === "e" || e.key === "E") setExploded(!state.exploded);
      else if (e.key === "1") goCamera("iso-rh");
      else if (e.key === "2") goCamera("iso-lh");
      else if (e.key === "3") goCamera("side");
      else if (e.key === "4") goCamera("engine");
      else if (e.key === "5") goCamera("top");
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const idx = CALLOUTS.findIndex((c) => c.id === state.activeId);
        const next = e.key === "ArrowRight"
          ? (idx + 1) % CALLOUTS.length
          : (idx - 1 + CALLOUTS.length) % CALLOUTS.length;
        selectCallout(CALLOUTS[next].id);
      } else if (e.key === "Escape") {
        setExploded(false);
        goCamera("iso-rh");
      }
    });

    // Expose tiny debug hook for deterministic screenshot verification
    window.__T20_3D = { goCamera, setExploded, setMode, selectCallout, state };
  }

  /* ---------- Initialise ---------- */
  function init() {
    buildStaticBike();
    buildCalloutsAndIndex();
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    selectCallout("01");
    bindViewportInteractions();
    bindControls();
    window.requestAnimationFrame(tick);
  }

  init();
})();
