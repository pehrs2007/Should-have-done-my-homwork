// Procedural isometric open world with grass, sand, and water tiles + single pawn movement
(function (Skak) {
  // Deterministic 2D hash -> [0, 1)
  function hash2D(ix, iy, seed) {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function smoothNoise(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);

    const a = hash2D(ix, iy, seed);
    const b = hash2D(ix + 1, iy, seed);
    const c = hash2D(ix, iy + 1, seed);
    const d = hash2D(ix + 1, iy + 1, seed);

    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  function fbm(x, y, seed) {
    let val = 0;
    let amp = 0.55;
    let freq = 0.14;
    for (let o = 0; o < 3; o++) {
      val += smoothNoise(x * freq, y * freq, seed + o * 97) * amp;
      freq *= 2.1;
      amp *= 0.45;
    }
    return val;
  }
//Shout out to Dante
  class OpenWorld {
    constructor(seed = 1321) {
      this.seed = seed;
      this.cache = new Map();
      this.treeCache = new Map();
      this.stoneCache = new Map();
      // Pawn grid coordinates in infinite world
      this.pawn = { r: 0, c: 0 };
      this.stepsWalked = 0;
      this.lastDir = { dr: -1, dc: 0 };
      // Single Gate of Hell location: { r, c } or null
      this.gate = null;
      this.gateSeen = false;
      this.gateTrailSeen = false;
      // Virgil the Bishop NPC: { r, c, met, following, anim } or null
      this.virgil = null;
      // Broken chess-tile trail leading to the gate (Map of "r,c" -> 'white'|'black'|'clear')
      this.trailTiles = new Map();
      // Smoothly interpolated visual pawn position
      this.anim = null;
      // Camera tracks pawn smoothly in grid space
      this.camR = 0;
      this.camC = 0;
    }

    reset(seed = Math.floor(Math.random() * 100000)) {
      this.seed = seed;
      this.cache.clear();
      this.treeCache.clear();
      this.stoneCache.clear();
      this.pawn = { r: 0, c: 0 };
      this.stepsWalked = 0;
      this.lastDir = { dr: -1, dc: 0 };
      this.gate = null;
      this.gateSeen = false;
      this.gateTrailSeen = false;
      this.virgil = null;
      this.trailTiles.clear();
      this.anim = null;
      this.camR = 0;
      this.camC = 0;
    }

    spawnVirgil(vr, vc, forceRelocate = false) {
      if (this.virgil && !forceRelocate) return;
      // Ensure Virgil's tile and immediate neighbors are dry and clear
      for (let r = vr - 1; r <= vr + 1; r++) {
        for (let c = vc - 1; c <= vc + 1; c++) {
          const key = `${r},${c}`;
          this.cache.set(key, 'grass');
          this.treeCache.set(key, false);
          this.stoneCache.set(key, false);
        }
      }
      this.virgil = {
        r: vr,
        c: vc,
        met: false,
        following: false,
        anim: null,
        spawnTime: performance.now(),
      };
    }

    _invalidateArea(cr, cc, rad = 8) {
      for (let r = cr - rad; r <= cr + rad; r++) {
        for (let c = cc - rad; c <= cc + rad; c++) {
          const key = `${r},${c}`;
          this.cache.delete(key);
          this.treeCache.delete(key);
          this.stoneCache.delete(key);
        }
      }
    }

    spawnGate(gr, gc, fromR = this.pawn.r, fromC = this.pawn.c, forceRelocate = false) {
      if (this.gate && !forceRelocate) return;

      // Clean up old gate & trail caches if relocating silently
      if (this.gate) {
        this._invalidateArea(this.gate.r, this.gate.c, 8);
        for (const key of this.trailTiles.keys()) {
          this.cache.delete(key);
          this.treeCache.delete(key);
          this.stoneCache.delete(key);
        }
        this.trailTiles.clear();
      }

      this.gate = { r: gr, c: gc };
      this.gateSeen = false;
      this.gateTrailSeen = false;

      // Build a broken chess-tile trail starting 2 steps from the player toward the gate
      let cr = fromR;
      let cc = fromC;
      let stepIdx = 0;
      while (cr !== gr || cc !== gc) {
        const dr = gr - cr;
        const dc = gc - cc;
        // Step orthogonally, slightly weaving when both axes differ
        if (dr !== 0 && (dc === 0 || (stepIdx % 2 === 0))) {
          cr += Math.sign(dr);
        } else if (dc !== 0) {
          cc += Math.sign(dc);
        }
        stepIdx++;
        if (cr === gr && cc === gc) break;
        if (stepIdx < 2) continue;

        const key = `${cr},${cc}`;
        const brokenRoll = hash2D(cr, cc, this.seed + 3137);
        // ~72% weathered chess tiles, ~28% grass gaps so it feels broken & organic
        if (brokenRoll < 0.72) {
          this.trailTiles.set(key, ((cr + cc) & 1) === 0 ? 'white' : 'black');
        } else {
          this.trailTiles.set(key, 'clear');
        }
        this.cache.delete(key);
        this.treeCache.delete(key);
        this.stoneCache.delete(key);
      }

      this._invalidateArea(gr, gc, 8);
    }

    getTile(r, c) {
      const key = `${r},${c}`;
      if (this.cache.has(key)) return this.cache.get(key);

      // Broken chess-tile trail leading toward the Gate of Hell
      if (this.trailTiles.has(key)) {
        const t = this.trailTiles.get(key);
        const res = t === 'clear' ? 'grass' : t;
        this.cache.set(key, res);
        return res;
      }

      // Ensure dry grass around the Gate of Hell
      if (this.gate) {
        const gd = Math.hypot(r - this.gate.r, c - this.gate.c);
        if (gd <= 6.5) {
          this.cache.set(key, 'grass');
          return 'grass';
        }
      }

      let elev = fbm(r, c, this.seed);
      // Gentle dry-land bias near spawn (0, 0) so the pawn always starts on solid grass
      const dist = Math.hypot(r, c);
      if (dist < 5) {
        elev += (1 - dist / 5) * 0.35;
      }

      let type = 'grass';
      if (elev < 0.25) type = 'water';
      else if (elev < 0.35) type = 'sand';
      else type = 'grass';

      this.cache.set(key, type);
      return type;
    }

    hasTree(r, c) {
      const key = `${r},${c}`;
      if (this.treeCache.has(key)) return this.treeCache.get(key);

      // Keep spawn tile, immediate neighbors, and the chess-tile trail clear of trees
      if (Math.abs(r) + Math.abs(c) <= 1 || this.trailTiles.has(key)) {
        this.treeCache.set(key, false);
        return false;
      }

      // Around the Gate of Hell: dense forest with clear cardinal paths leading in
      if (this.gate) {
        const dr = r - this.gate.r;
        const dc = c - this.gate.c;
        const gd = Math.hypot(dr, dc);
        if (gd <= 6) {
          // Never place a tree on the gate itself, on the player, or on the 4 clear paths in
          const onGateOrClearing = Math.abs(dr) <= 1 && Math.abs(dc) <= 1;
          const onClearPath = dr === 0 || dc === 0;
          const onPawn = r === this.pawn.r && c === this.pawn.c;
          if (onGateOrClearing || onClearPath || onPawn) {
            this.treeCache.set(key, false);
            return false;
          }
          // Dense surrounding trees
          const denseRoll = hash2D(r, c, this.seed + 2411);
          const present = denseRoll < 0.78;
          this.treeCache.set(key, present);
          return present;
        }
      }

      if (this.getTile(r, c) !== 'grass') {
        this.treeCache.set(key, false);
        return false;
      }

      // Forest density noise + per-tile hash for organic groves with walkable paths
      const forestDensity = smoothNoise(r * 0.22, c * 0.22, this.seed + 503);
      const roll = hash2D(r, c, this.seed + 911);
      const threshold = forestDensity > 0.45 ? 0.24 : 0.08;
      const present = roll < threshold;

      this.treeCache.set(key, present);
      return present;
    }

    hasStone(r, c) {
      const key = `${r},${c}`;
      if (this.stoneCache.has(key)) return this.stoneCache.get(key);

      if (Math.abs(r) + Math.abs(c) <= 1 || this.trailTiles.has(key)) {
        this.stoneCache.set(key, false);
        return false;
      }

      if (this.gate && Math.hypot(r - this.gate.r, c - this.gate.c) <= 5.5) {
        this.stoneCache.set(key, false);
        return false;
      }

      const tile = this.getTile(r, c);
      if ((tile !== 'grass' && tile !== 'sand') || this.hasTree(r, c)) {
        this.stoneCache.set(key, false);
        return false;
      }

      const roll = hash2D(r, c, this.seed + 1777);
      const threshold = tile === 'sand' ? 0.02 : 0.001;
      const present = roll < threshold;

      this.stoneCache.set(key, present);
      return present;
    }

    isWalkable(r, c) {
      // The Gate of Hell tile can be stepped into to enter the dungeon
      if (this.gate && r === this.gate.r && c === this.gate.c) return true;
      // Don't walk on top of Virgil while he is waiting to speak
      if (this.virgil && !this.virgil.following && r === this.virgil.r && c === this.virgil.c) {
        return false;
      }
      return this.getTile(r, c) !== 'water' && !this.hasTree(r, c) && !this.hasStone(r, c);
    }

    // Orthogonal (non-diagonal) neighbors only: N, S, E, W
    isAdjacentOrthogonal(r, c) {
      const dr = Math.abs(r - this.pawn.r);
      const dc = Math.abs(c - this.pawn.c);
      return dr + dc === 1;
    }

    tryStep(dr, dc) {
      // Strictly forbid diagonals
      if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
      if (this.anim) return false;

      const nr = this.pawn.r + dr;
      const nc = this.pawn.c + dc;
      if (!this.isWalkable(nr, nc)) return false;

      const prevR = this.pawn.r;
      const prevC = this.pawn.c;

      this.anim = {
        fromR: prevR,
        fromC: prevC,
        toR: nr,
        toC: nc,
        startTime: performance.now(),
        duration: 135,
      };
      this.pawn.r = nr;
      this.pawn.c = nc;
      this.lastDir = { dr, dc };
      this.stepsWalked++;

      // If Virgil is accompanying the player, he glides smoothly behind the pawn
      if (this.virgil && this.virgil.following) {
        const dist = Math.abs(this.virgil.r - nr) + Math.abs(this.virgil.c - nc);
        if (dist > 1) {
          this.virgil.anim = {
            fromR: this.virgil.r,
            fromC: this.virgil.c,
            toR: prevR,
            toC: prevC,
            startTime: performance.now(),
            duration: 170,
          };
          this.virgil.r = prevR;
          this.virgil.c = prevC;
        }
      }
      return true;
    }

    updateVirgil(now) {
      if (!this.virgil) return null;
      let vr = this.virgil.r;
      let vc = this.virgil.c;
      let hop = 0;

      if (this.virgil.anim) {
        const t = Math.min(1, (now - this.virgil.anim.startTime) / this.virgil.anim.duration);
        const ease = 1 - Math.pow(1 - t, 2);
        vr = this.virgil.anim.fromR + (this.virgil.anim.toR - this.virgil.anim.fromR) * ease;
        vc = this.virgil.anim.fromC + (this.virgil.anim.toC - this.virgil.anim.fromC) * ease;
        hop = Math.round(Math.sin(t * Math.PI) * 2);
        if (t >= 1) this.virgil.anim = null;
      }

      // Gentle ghostly hover (0..1 native pixel) + spectral fade-in alpha
      const hover = Math.round((Math.sin(now * 0.0035) + 1) * 0.5);
      const fade = Math.min(1, Math.max(0, (now - (this.virgil.spawnTime || 0)) / 1100));
      return { r: vr, c: vc, lift: hop + hover, fade };
    }

    update(now) {
      let curR = this.pawn.r;
      let curC = this.pawn.c;
      let hop = 0;

      if (this.anim) {
        const t = Math.min(1, (now - this.anim.startTime) / this.anim.duration);
        const ease = 1 - Math.pow(1 - t, 2);
        curR = this.anim.fromR + (this.anim.toR - this.anim.fromR) * ease;
        curC = this.anim.fromC + (this.anim.toC - this.anim.fromC) * ease;
        hop = Math.round(Math.sin(t * Math.PI) * 3);
        if (t >= 1) this.anim = null;
      }

      // Smooth camera follow
      this.camR += (curR - this.camR) * 0.18;
      this.camC += (curC - this.camC) * 0.18;

      return { curR, curC, hop };
    }
  }

  Skak.OpenWorld = OpenWorld;
})(window.Skak = window.Skak || {});
