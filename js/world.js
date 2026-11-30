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
      this.anim = null;
      this.camR = 0;
      this.camC = 0;
    }

    spawnGate(gr, gc) {
      if (this.gate) return;
      this.gate = { r: gr, c: gc };
      // Invalidate nearby caches so the grove & clear paths generate around the gate
      for (let r = gr - 8; r <= gr + 8; r++) {
        for (let c = gc - 8; c <= gc + 8; c++) {
          const key = `${r},${c}`;
          this.cache.delete(key);
          this.treeCache.delete(key);
          this.stoneCache.delete(key);
        }
      }
    }

    getTile(r, c) {
      const key = `${r},${c}`;
      if (this.cache.has(key)) return this.cache.get(key);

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
      if (elev < 0.35) type = 'water';
      else if (elev < 0.44) type = 'sand';
      else type = 'grass';

      this.cache.set(key, type);
      return type;
    }

    hasTree(r, c) {
      const key = `${r},${c}`;
      if (this.treeCache.has(key)) return this.treeCache.get(key);

      // Keep spawn tile and immediate orthogonal neighbors clear
      if (Math.abs(r) + Math.abs(c) <= 1) {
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

      if (Math.abs(r) + Math.abs(c) <= 1) {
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
      const threshold = tile === 'sand' ? 0.09 : 0.045;
      const present = roll < threshold;

      this.stoneCache.set(key, present);
      return present;
    }

    isWalkable(r, c) {
      if (this.gate && r === this.gate.r && c === this.gate.c) return false;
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

      this.anim = {
        fromR: this.pawn.r,
        fromC: this.pawn.c,
        toR: nr,
        toC: nc,
        startTime: performance.now(),
        duration: 135,
      };
      this.pawn.r = nr;
      this.pawn.c = nc;
      this.lastDir = { dr, dc };
      this.stepsWalked++;
      return true;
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
