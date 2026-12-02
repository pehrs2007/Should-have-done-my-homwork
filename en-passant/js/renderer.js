// Pure Pixel-Art 2.5D Isometric Renderer:
// Consistent camera pixel scale across Chess -> Collapse/Fall -> Open World,
// spinning hero pawn follow, pixel shadow, and adaptive pixel-art dialogue box.
(function (Skak) {
  const { PixelFont } = Skak;

  const TILE_W = 16;
  const TILE_H = 16;
  const STEP_X = 7;
  const STEP_Y = 4;

  // Reference dimensions for computing the locked integer pixel scale
  const REF_CHESS_W = 130;
  const REF_CHESS_H = 98;

  // Exact top-face diamond mask from assets/Dimensions.txt (16x16)
  const TILE_HITMASK = [
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,1,1,1,1,0,0,0,0,0,0],
    [0,0,0,0,1,1,1,1,1,1,1,1,0,0,0,0],
    [0,0,1,1,1,1,1,1,1,1,1,1,1,1,0,0],
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [0,0,1,1,1,1,1,1,1,1,1,1,1,1,0,0],
    [0,0,0,0,1,1,1,1,1,1,1,1,0,0,0,0],
    [0,0,0,0,0,0,1,1,1,1,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
  ];

  // Exact pixel bounding boxes in Pieces_white.png and Pieces_black.png (60x30)
  const PIECE_SPRITES = {
    r: { sx: 2,  sy: 11, sw: 8,  sh: 13, cx: 4 },
    n: { sx: 11, sy: 10, sw: 9,  sh: 14, cx: 4 },
    b: { sx: 20, sy: 9,  sw: 8,  sh: 15, cx: 4 },
    k: { sx: 29, sy: 4,  sw: 10, sh: 20, cx: 5 },
    q: { sx: 40, sy: 6,  sw: 10, sh: 18, cx: 5 },
    p: { sx: 51, sy: 13, sw: 8,  sh: 11, cx: 4 },
  };

  const ASSET_PATHS = {
    white: 'assets/white.png',
    black: 'assets/black.png',
    grass: 'assets/grass.png',
    sand: 'assets/sand.png',
    water: 'assets/water.png',
    tree: 'assets/tree32x32.png',
    stone: 'assets/stone.png',
    gate: 'assets/Gates of Hell.png',
    dungeonFloor: 'assets/dungeon Floor.png',
    refCube: 'assets/REFCUBE.png',
    refSlope: 'assets/REFSLOPE.png',
    pillar: 'assets/pilar.png',
    rain: 'assets/Particles/Rain.png',
    piecesWhite: 'assets/Pieces/Pieces_white.png',
    piecesBlack: 'assets/Pieces/Pieces_black.png',
  };

  class IsometricRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');

      this.bufW = REF_CHESS_W;
      this.bufH = REF_CHESS_H;
      this.buf = document.createElement('canvas');
      this.buf.width = this.bufW;
      this.buf.height = this.bufH;
      this.bctx = this.buf.getContext('2d');
      this.bctx.imageSmoothingEnabled = false;

      // Cache of pre-baked 16x16 tinted tile canvases (key: "tileName|tintColor")
      this.tintedTileCache = new Map();

      // Scratch canvas for pixel-exact piece tinting
      this.pieceBuf = document.createElement('canvas');
      this.pieceBuf.width = 16;
      this.pieceBuf.height = 24;
      this.pctx = this.pieceBuf.getContext('2d');
      this.pctx.imageSmoothingEnabled = false;

      this.images = {};
      this.loaded = false;

      this.rotation = 0;
      this.scale = 5;
      this.offsetX = 0;
      this.offsetY = 0;

      // Chess interaction state
      this.hoverSquare = null;
      this.selectedSquare = null;
      this.legalMoves = [];
      this.lastMove = null;
      this.checkSquare = null;
      this.activeAnim = null;

      // Open-world hover state
      this.hoverWorldTile = null;
    }

    async loadAssets() {
      const entries = Object.entries(ASSET_PATHS);
      await Promise.all(
        entries.map(
          ([key, src]) =>
            new Promise((resolve, reject) => {
              const img = new Image();
              img.onload = () => {
                this.images[key] = img;
                resolve();
              };
              img.onerror = () => reject(new Error(`Failed to load ${src}`));
              img.src = src;
            })
        )
      );
      this._buildDerivedAssets();
      this.loaded = true;
      this.resize();
    }

    // Build Limbo tinted terrain tiles + 3D textured wall block from REFCUBE.png & dungeon Floor.png
    _buildDerivedAssets() {
      const makeTintedTexture = (srcImg, targetR, targetG, targetB, mix, desat = 0.65) => {
        const c = document.createElement('canvas');
        c.width = srcImg.width;
        c.height = srcImg.height;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(srcImg, 0, 0);
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const r = d[i] * (1 - desat) + lum * desat;
          const g = d[i + 1] * (1 - desat) + lum * desat;
          const b = d[i + 2] * (1 - desat) + lum * desat;
          d[i] = Math.round(r * (1 - mix) + targetR * mix);
          d[i + 1] = Math.round(g * (1 - mix) + targetG * mix);
          d[i + 2] = Math.round(b * (1 - mix) + targetB * mix);
        }
        ctx.putImageData(imgData, 0, 0);
        return c;
      };

      // Tinted Limbo terrain variants from existing textures (clear canyon contrast: river, dirt path, mossy grass)
      this.images.limboWater = makeTintedTexture(this.images.water, 46, 112, 154, 0.45, 0.22);
      this.images.limboBank = makeTintedTexture(this.images.sand, 108, 86, 68, 0.46, 0.34);
      this.images.limboGrass = makeTintedTexture(this.images.grass, 64, 114, 86, 0.36, 0.30);
      this.images.limboTree = makeTintedTexture(this.images.tree, 52, 86, 72, 0.40, 0.36);
      // Very much darkened sand texture used for the vertical side faces of every Limbo tile
      this.images.limboSide = makeTintedTexture(this.images.sand, 22, 19, 18, 0.80, 0.72);

      // Helper: bake a 16x16 textured 3D block from a 32x32 reference mask (REFCUBE or REFSLOPE)
      // Uses topTexImg for top/ramp (Blue) and sideTexImg for vertical side faces (Red/Yellow)
      const bakeFromRef = (refImg, topTexImg, sideTexImg, mirrorX = false) => {
        if (!refImg || !topTexImg) return null;
        const sideSrc = sideTexImg || topTexImg;

        const refC = document.createElement('canvas');
        refC.width = refImg.width;
        refC.height = refImg.height;
        const rctx = refC.getContext('2d');
        rctx.drawImage(refImg, 0, 0);
        const refData = rctx.getImageData(0, 0, refImg.width, refImg.height).data;

        const readPixels = img => {
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          return ctx.getImageData(0, 0, img.width, img.height).data;
        };
        const topData = readPixels(topTexImg);
        const sideData = readPixels(sideSrc);

        const sampleFrom = (data, u, v) => {
          const sx = ((u % 16) + 16) % 16;
          const sy = 5 + (((v % 7) + 7) % 7);
          let idx = (sy * 16 + sx) * 4;
          if (data[idx + 3] === 0) {
            const cx = 4 + (sx % 8);
            const cy = 6 + (sy % 5);
            idx = (cy * 16 + cx) * 4;
          }
          return [data[idx], data[idx + 1], data[idx + 2], data[idx + 3]];
        };

        const outC = document.createElement('canvas');
        outC.width = TILE_W;
        outC.height = TILE_H;
        const wctx = outC.getContext('2d');
        const out = wctx.createImageData(TILE_W, TILE_H);
        const od = out.data;

        const stepX = Math.max(1, Math.floor(refImg.width / TILE_W));
        const stepY = Math.max(1, Math.floor(refImg.height / TILE_H));

        for (let y = 0; y < TILE_H; y++) {
          for (let x = 0; x < TILE_W; x++) {
            const srcX = mirrorX ? TILE_W - 1 - x : x;
            const rx = Math.min(refImg.width - 1, srcX * stepX);
            const ry = Math.min(refImg.height - 1, y * stepY);
            const ri = (ry * refImg.width + rx) * 4;
            const r = refData[ri];
            const g = refData[ri + 1];
            const b = refData[ri + 2];
            const a = refData[ri + 3];
            if (a === 0) continue;

            const oi = (y * TILE_W + x) * 4;
            let sr = 80, sg = 80, sb = 80, shade = 1.0;

            if (b > 150 && r < 100) {
              // Top / ramp surface (Blue)
              const ty = Math.min(15, y + 4);
              const ti = (ty * 16 + x) * 4;
              if (topData[ti + 3] > 0) {
                sr = topData[ti];
                sg = topData[ti + 1];
                sb = topData[ti + 2];
              } else {
                [sr, sg, sb] = sampleFrom(topData, x, y);
              }
              shade = 1.04;
            } else if (r > 150 && g < 100) {
              // Left vertical face (Red) -> darkened sand side texture
              [sr, sg, sb] = sampleFrom(sideData, x + 2, y - Math.floor(x / 2));
              shade = 0.92;
            } else if (r > 150 && g > 150 && b < 100) {
              // Right vertical face (Yellow) -> darkened sand side texture (deeper shadow)
              [sr, sg, sb] = sampleFrom(sideData, x + 6, y - Math.floor((15 - x) / 2));
              shade = mirrorX ? 0.92 : 0.66;
            } else {
              [sr, sg, sb] = sampleFrom(sideData, x, y);
              shade = 0.78;
            }

            od[oi] = Math.min(255, Math.round(sr * shade));
            od[oi + 1] = Math.min(255, Math.round(sg * shade));
            od[oi + 2] = Math.min(255, Math.round(sb * shade));
            od[oi + 3] = 255;
          }
        }

        wctx.putImageData(out, 0, 0);
        return outC;
      };

      // Pre-bake 3D textured cubes and both slope orientations ('S' & 'E') for all Limbo biomes
      // using the very darkened sand texture for every vertical side face
      const refCube = this.images.refCube;
      const refSlope = this.images.refSlope;
      const sideTex = this.images.limboSide;
      for (const biome of ['limboGrass', 'limboBank', 'dungeonFloor']) {
        const tex = this.images[biome];
        this.images[`cube_${biome}`] = bakeFromRef(refCube, tex, sideTex, false);
        this.images[`slopeS_${biome}`] = bakeFromRef(refSlope, tex, sideTex, false);
        this.images[`slopeE_${biome}`] = bakeFromRef(refSlope, tex, sideTex, true);
      }
      this.images.wallBlock = this.images.cube_dungeonFloor;
    }

    boardToVisual(r, c) {
      switch (this.rotation) {
        case 1: return { vr: c, vc: 7 - r };
        case 2: return { vr: 7 - r, vc: 7 - c };
        case 3: return { vr: 7 - c, vc: r };
        default: return { vr: r, vc: c };
      }
    }

    visualToBoard(vr, vc) {
      switch (this.rotation) {
        case 1: return { r: 7 - vc, c: vr };
        case 2: return { r: 7 - vr, c: 7 - vc };
        case 3: return { r: vc, c: 7 - vr };
        default: return { r: vr, c: vc };
      }
    }

    setCameraDirection(dir) {
      this.rotation = ((dir % 4) + 4) % 4;
      return this.rotation;
    }

    rotateCamera(delta = 1) {
      return this.setCameraDirection(this.rotation + delta);
    }

    // Rotate relative world vector (dr, dc) into camera-space (vr, vc)
    _rotWorldDelta(dr, dc) {
      switch (this.rotation) {
        case 1: return { vr: dc, vc: -dr };
        case 2: return { vr: -dr, vc: -dc };
        case 3: return { vr: -dc, vc: dr };
        default: return { vr: dr, vc: dc };
      }
    }

    // Rotate screen-relative step (sdr, sdc) back to world grid (dr, dc)
    screenDirToWorld(sdr, sdc) {
      switch (this.rotation) {
        case 1: return { dr: -sdc, dc: sdr };
        case 2: return { dr: -sdr, dc: -sdc };
        case 3: return { dr: sdc, dc: -sdr };
        default: return { dr: sdr, dc: sdc };
      }
    }

    // Painter's-order depth for any world coordinate under current camera rotation
    worldDepth(wr, wc, camR = 0, camC = 0) {
      const { vr, vc } = this._rotWorldDelta(wr - camR, wc - camC);
      return vr + vc;
    }

    // Center the 8x8 chessboard in the current full-viewport native buffer
    visualToNative(vr, vc) {
      const originX = Math.floor((this.bufW - TILE_W) / 2);
      const originY = Math.floor(this.bufH / 2) - 7 * STEP_Y - Math.floor(TILE_H / 2) + 4;
      return {
        x: originX + (vc - vr) * STEP_X,
        y: originY + (vc + vr) * STEP_Y,
      };
    }

    worldToNative(wr, wc, camR, camC, zOff = 0) {
      const { vr, vc } = this._rotWorldDelta(wr - camR, wc - camC);
      const centerX = Math.floor(this.bufW / 2) - Math.floor(TILE_W / 2);
      const centerY = Math.floor(this.bufH / 2) - Math.floor(TILE_H / 2);
      return {
        x: Math.round(centerX + (vc - vr) * STEP_X),
        y: Math.round(centerY + (vc + vr) * STEP_Y + zOff),
      };
    }

    // Locked integer pixel scale across ALL phases so camera never zooms out!
    resize() {
      const dpr = window.devicePixelRatio || 1;
      const cssW = window.innerWidth;
      const cssH = window.innerHeight;

      this.canvas.width = Math.floor(cssW * dpr);
      this.canvas.height = Math.floor(cssH * dpr);
      this.canvas.style.width = `${cssW}px`;
      this.canvas.style.height = `${cssH}px`;

      const rawScale = Math.min((cssW * 0.94) / REF_CHESS_W, (cssH * 0.94) / REF_CHESS_H);
      this.scale = Math.max(1, Math.floor(rawScale));

      // Native buffer fills the entire viewport at this exact locked pixel scale
      const newW = Math.ceil(cssW / this.scale);
      const newH = Math.ceil(cssH / this.scale);
      if (this.bufW !== newW || this.bufH !== newH) {
        this.bufW = newW;
        this.bufH = newH;
        this.buf.width = newW;
        this.buf.height = newH;
        this.bctx.imageSmoothingEnabled = false;
      }

      this.offsetX = Math.floor((cssW - this.bufW * this.scale) / 2);
      this.offsetY = Math.floor((cssH - this.bufH * this.scale) / 2);
    }

    hitTestChess(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const nx = Math.floor((clientX - rect.left - this.offsetX) / this.scale);
      const ny = Math.floor((clientY - rect.top - this.offsetY) / this.scale);

      for (let sum = 14; sum >= 0; sum--) {
        for (let vr = 0; vr < 8; vr++) {
          const vc = sum - vr;
          if (vc < 0 || vc > 7) continue;
          const pos = this.visualToNative(vr, vc);
          const lx = nx - pos.x;
          const ly = ny - pos.y;
          if (lx >= 0 && lx < TILE_W && ly >= 0 && ly < TILE_H) {
            if (TILE_HITMASK[ly][lx] === 1) {
              return this.visualToBoard(vr, vc);
            }
          }
        }
      }
      return null;
    }

    hitTestWorld(clientX, clientY, world) {
      const rect = this.canvas.getBoundingClientRect();
      const nx = Math.floor((clientX - rect.left - this.offsetX) / this.scale);
      const ny = Math.floor((clientY - rect.top - this.offsetY) / this.scale);

      const baseR = Math.round(world.camR);
      const baseC = Math.round(world.camC);
      const radius = Math.ceil(Math.max(this.bufW / (2 * STEP_X), this.bufH / (2 * STEP_Y))) + 3;

      let best = null;
      let bestDepth = -Infinity;
      for (let wr = baseR - radius; wr <= baseR + radius; wr++) {
        for (let wc = baseC - radius; wc <= baseC + radius; wc++) {
          const type = world.getTile(wr, wc);
          const zOff = type === 'water' ? 2 : type === 'sand' ? 1 : 0;
          const pos = this.worldToNative(wr, wc, world.camR, world.camC, zOff);
          const lx = nx - pos.x;
          const ly = ny - pos.y;
          if (lx >= 0 && lx < TILE_W && ly >= 0 && ly < TILE_H && TILE_HITMASK[ly][lx] === 1) {
            const d = this.worldDepth(wr, wc, world.camR, world.camC);
            if (d >= bestDepth) {
              bestDepth = d;
              best = { r: wr, c: wc };
            }
          }
        }
      }
      return best;
    }

    startMoveAnimation(piece, from, to, duration = 160) {
      this.activeAnim = {
        piece: { ...piece },
        from: { ...from },
        to: { ...to },
        startTime: performance.now(),
        duration,
      };
    }

    _getTintedTileCanvas(tileKey, tintColor, fullBlock = false) {
      const cacheKey = `${tileKey}|${tintColor}|${fullBlock ? 1 : 0}`;
      let cached = this.tintedTileCache.get(cacheKey);
      if (cached) return cached;

      const c = document.createElement('canvas');
      c.width = TILE_W;
      c.height = TILE_H;
      const tctx = c.getContext('2d');
      tctx.imageSmoothingEnabled = false;
      tctx.drawImage(this.images[tileKey], 0, 0);

      tctx.globalCompositeOperation = 'source-atop';
      tctx.fillStyle = tintColor;
      if (fullBlock) {
        tctx.fillRect(0, 0, TILE_W, TILE_H);
      } else {
        for (let y = 0; y < TILE_H; y++) {
          for (let x = 0; x < TILE_W; x++) {
            if (TILE_HITMASK[y][x] === 1) {
              tctx.fillRect(x, y, 1, 1);
            }
          }
        }
      }
      tctx.globalCompositeOperation = 'source-over';

      this.tintedTileCache.set(cacheKey, c);
      return c;
    }

    _drawTintedTile(tileKey, natX, natY, tintColor, fullBlock = false) {
      if (!tintColor) {
        this.bctx.drawImage(this.images[tileKey], natX, natY);
        return;
      }
      const cached = this._getTintedTileCanvas(tileKey, tintColor, fullBlock);
      this.bctx.drawImage(cached, natX, natY);
    }

    // Pure pixel-art ground shadow (strictly 1x1 native pixels)
    _drawPixelShadow(natX, natY, heightPx = 0) {
      const bctx = this.bctx;
      const cx = Math.round(natX + 8);
      const cy = Math.round(natY + 8);
      bctx.fillStyle = 'rgba(0, 0, 0, 0.42)';

      if (heightPx > 32) {
        // High in the sky: tiny 2x1 shadow
        bctx.fillRect(cx - 1, cy, 2, 1);
      } else if (heightPx > 14) {
        // Mid-air: 4x2 pixel shadow
        bctx.fillRect(cx - 1, cy - 1, 2, 1);
        bctx.fillRect(cx - 2, cy, 4, 1);
      } else if (heightPx > 2) {
        // Hopping: 4x3 pixel shadow
        bctx.fillRect(cx - 1, cy - 1, 2, 1);
        bctx.fillRect(cx - 2, cy, 4, 1);
        bctx.fillRect(cx - 1, cy + 1, 2, 1);
      } else {
        // Grounded: full 6x3 crisp pixel-art diamond shadow
        bctx.fillRect(cx - 2, cy - 1, 4, 1);
        bctx.fillRect(cx - 3, cy, 6, 1);
        bctx.fillRect(cx - 2, cy + 1, 4, 1);
      }
    }

    _drawPieceSprite(piece, natX, natY, liftPx = 0, tintColor = null, spinAngle = 0) {
      const sheet = piece.color === 'w' ? this.images.piecesWhite : this.images.piecesBlack;
      const sp = PIECE_SPRITES[piece.type];
      if (!sheet || !sp) return;

      const drawX = Math.round(natX + 8 - sp.cx);
      const drawY = Math.round(natY + 9 - sp.sh - liftPx);

      if (spinAngle !== 0) {
        const bctx = this.bctx;
        bctx.save();
        bctx.imageSmoothingEnabled = false;
        const pivotX = Math.round(drawX + sp.sw / 2);
        const pivotY = Math.round(drawY + sp.sh / 2);
        bctx.translate(pivotX, pivotY);
        bctx.rotate(spinAngle);
        bctx.drawImage(
          sheet,
          sp.sx,
          sp.sy,
          sp.sw,
          sp.sh,
          -Math.floor(sp.sw / 2),
          -Math.floor(sp.sh / 2),
          sp.sw,
          sp.sh
        );
        bctx.restore();
        return;
      }

      if (!tintColor) {
        this.bctx.drawImage(sheet, sp.sx, sp.sy, sp.sw, sp.sh, drawX, drawY, sp.sw, sp.sh);
        return;
      }

      const pctx = this.pctx;
      pctx.globalCompositeOperation = 'source-over';
      pctx.clearRect(0, 0, 16, 24);
      pctx.drawImage(sheet, sp.sx, sp.sy, sp.sw, sp.sh, 0, 0, sp.sw, sp.sh);
      pctx.globalCompositeOperation = 'source-atop';
      pctx.fillStyle = tintColor;
      pctx.fillRect(0, 0, sp.sw, sp.sh);
      pctx.globalCompositeOperation = 'source-over';

      this.bctx.drawImage(this.pieceBuf, 0, 0, sp.sw, sp.sh, drawX, drawY, sp.sw, sp.sh);
    }

    _blitToDisplay(shakeX = 0, shakeY = 0, flashAlpha = 0, blackAlpha = 0) {
      const ctx = this.ctx;
      const dpr = window.devicePixelRatio || 1;
      const cssW = this.canvas.width / dpr;
      const cssH = this.canvas.height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        this.buf,
        0,
        0,
        this.bufW,
        this.bufH,
        this.offsetX + shakeX * this.scale,
        this.offsetY + shakeY * this.scale,
        this.bufW * this.scale,
        this.bufH * this.scale
      );

      if (flashAlpha > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, flashAlpha)})`;
        ctx.fillRect(0, 0, cssW, cssH);
      }
      if (blackAlpha > 0) {
        ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, blackAlpha)})`;
        ctx.fillRect(0, 0, cssW, cssH);
      }
      ctx.restore();
    }

    renderChess(engine, now = performance.now()) {
      if (!this.loaded) return;

      const bctx = this.bctx;
      bctx.clearRect(0, 0, this.bufW, this.bufH);
      bctx.imageSmoothingEnabled = false;

      const legalMap = new Map();
      for (const m of this.legalMoves) {
        const key = `${m.to.r},${m.to.c}`;
        if (!legalMap.has(key)) legalMap.set(key, m);
      }

      let anim = this.activeAnim;
      let animT = 0;
      if (anim) {
        animT = Math.min(1, (now - anim.startTime) / anim.duration);
        if (animT >= 1) {
          this.activeAnim = null;
          anim = null;
        }
      }

      for (let sum = 0; sum <= 14; sum++) {
        for (let vr = 0; vr < 8; vr++) {
          const vc = sum - vr;
          if (vc < 0 || vc > 7) continue;

          const { r, c } = this.visualToBoard(vr, vc);
          const tileKey = (r + c) % 2 === 0 ? 'white' : 'black';
          const pos = this.visualToNative(vr, vc);

          const isSelected =
            this.selectedSquare && this.selectedSquare.r === r && this.selectedSquare.c === c;
          const isHover =
            this.hoverSquare && this.hoverSquare.r === r && this.hoverSquare.c === c;
          const isLast =
            this.lastMove &&
            ((this.lastMove.from.r === r && this.lastMove.from.c === c) ||
              (this.lastMove.to.r === r && this.lastMove.to.c === c));
          const isCheck =
            this.checkSquare && this.checkSquare.r === r && this.checkSquare.c === c;
          const legalMove = legalMap.get(`${r},${c}`);

          let tint = null;
          if (isSelected) {
            tint = 'rgba(56, 189, 248, 0.55)';
          } else if (isCheck) {
            tint = 'rgba(239, 68, 68, 0.62)';
          } else if (legalMove) {
            if (legalMove.captured) {
              tint = isHover ? 'rgba(252, 165, 165, 0.7)' : 'rgba(239, 68, 68, 0.48)';
            } else {
              tint = isHover ? 'rgba(125, 211, 252, 0.58)' : 'rgba(56, 189, 248, 0.34)';
            }
          } else if (isHover) {
            tint = 'rgba(148, 197, 255, 0.32)';
          } else if (isLast) {
            tint = 'rgba(250, 204, 21, 0.28)';
          }

          this._drawTintedTile(tileKey, pos.x, pos.y, tint);
        }
      }

      for (let sum = 0; sum <= 14; sum++) {
        for (let vr = 0; vr < 8; vr++) {
          const vc = sum - vr;
          if (vc < 0 || vc > 7) continue;

          const { r, c } = this.visualToBoard(vr, vc);
          if (anim && anim.to.r === r && anim.to.c === c) continue;

          const piece = engine.board[r][c];
          if (!piece) continue;

          const pos = this.visualToNative(vr, vc);
          const isSelected =
            this.selectedSquare && this.selectedSquare.r === r && this.selectedSquare.c === c;
          const isHover =
            this.hoverSquare && this.hoverSquare.r === r && this.hoverSquare.c === c;

          let pieceTint = null;
          if (isSelected) {
            pieceTint = 'rgba(125, 211, 252, 0.35)';
          } else if (isHover && piece.color === engine.turn) {
            pieceTint = 'rgba(255, 255, 255, 0.18)';
          }

          this._drawPieceSprite(piece, pos.x, pos.y, 0, pieceTint);
        }
      }

      if (anim) {
        const ease = 1 - Math.pow(1 - animT, 3);
        const vFrom = this.boardToVisual(anim.from.r, anim.from.c);
        const vTo = this.boardToVisual(anim.to.r, anim.to.c);
        const pFrom = this.visualToNative(vFrom.vr, vFrom.vc);
        const pTo = this.visualToNative(vTo.vr, vTo.vc);

        const curX = Math.round(pFrom.x + (pTo.x - pFrom.x) * ease);
        const curY = Math.round(pFrom.y + (pTo.y - pFrom.y) * ease);
        const arcLift = Math.round(Math.sin(animT * Math.PI) * 4);

        this._drawPieceSprite(anim.piece, curX, curY, arcLift, null);
      }

      this._blitToDisplay(0, 0, 0);
    }

    // Collapse sequence: camera smoothly follows the hero pawn as it falls and spins!
    renderCollapse(collapse, now) {
      if (!this.loaded) return;

      const bctx = this.bctx;
      bctx.clearRect(0, 0, this.bufW, this.bufH);
      bctx.imageSmoothingEnabled = false;

      const elapsed = (now - collapse.startTime) / 1000;
      const hero = collapse.hero;

      // Compute hero pawn's world position as it falls
      const heroFallT = Math.max(0, elapsed - hero.delay);
      const heroBasePos = this.visualToNative(hero.vr, hero.vc);
      const heroYDrop = heroFallT > 0 ? 0.5 * 115 * heroFallT * heroFallT : 0;

      // Smoothly pan camera to center on the falling hero pawn (same pixel scale, zero zoom!)
      const targetCenterX = Math.floor(this.bufW / 2) - 8;
      const targetCenterY = Math.floor(this.bufH / 2) - 8;
      const followBlend = Math.min(1, heroFallT / 0.45);
      const camOffsetX = Math.round((targetCenterX - heroBasePos.x) * followBlend);
      const camOffsetY = Math.round(
        (targetCenterY - (heroBasePos.y + heroYDrop)) * followBlend - heroYDrop * (1 - followBlend)
      );

      // Draw falling tiles in Painter's Order (shifted by camera following hero pawn)
      for (const item of collapse.tiles) {
        const fallT = Math.max(0, elapsed - item.delay);
        const yDrop = fallT > 0 ? Math.round(0.5 * item.gravity * fallT * fallT) : 0;
        const xDrift = fallT > 0 ? Math.round(item.vx * fallT) : 0;
        const pos = this.visualToNative(item.vr, item.vc);
        const tx = pos.x + xDrift + camOffsetX;
        const ty = pos.y + yDrop + camOffsetY;
        if (ty > this.bufH + 24 || ty < -24) continue;

        const tileImg = (item.r + item.c) % 2 === 0 ? this.images.white : this.images.black;
        bctx.drawImage(tileImg, tx, ty);
      }

      // Draw other falling pieces in Painter's Order
      for (const item of collapse.tiles) {
        if (!item.piece || item.isHero) continue;
        const fallT = Math.max(0, elapsed - item.delay);
        const yDrop = fallT > 0 ? Math.round(0.5 * item.gravity * fallT * fallT) : 0;
        const xDrift = fallT > 0 ? Math.round(item.vx * fallT) : 0;
        const pos = this.visualToNative(item.vr, item.vc);
        const tx = pos.x + xDrift + camOffsetX;
        const ty = pos.y + yDrop + camOffsetY;
        if (ty > this.bufH + 28 || ty < -28) continue;

        this._drawPieceSprite(item.piece, tx, ty, 0, null, 0);
      }

      // Draw hero white pawn on top, spinning once it starts falling!
      const heroX = heroBasePos.x + camOffsetX;
      const heroY = Math.round(heroBasePos.y + heroYDrop + camOffsetY);
      const spinAngle =
        heroFallT > 0 ? Math.floor(heroFallT * 14) * (Math.PI / 4) : 0;
      this._drawPieceSprite({ type: 'p', color: 'w' }, heroX, heroY, 0, null, spinAngle);

      // Screen shake during quake & crumble
      let shakeX = 0;
      let shakeY = 0;
      if (elapsed < 2.6) {
        const mag = elapsed < 0.85 ? 1 + (elapsed / 0.85) * 2.2 : Math.max(0.5, 3.2 - (elapsed - 0.85) * 1.4);
        shakeX = Math.round((Math.random() * 2 - 1) * mag);
        shakeY = Math.round((Math.random() * 2 - 1) * mag);
      }

      // Flash white ramp between 2.65s and 3.3s
      let flashAlpha = 0;
      if (elapsed >= 2.65) {
        flashAlpha = Math.min(1, (elapsed - 2.65) / 0.65);
      }

      this._blitToDisplay(shakeX, shakeY, flashAlpha);
    }

    getDialoguePageInfo(text, centered = false) {
      const marginX = 6;
      const boxW = Math.min(this.bufW - marginX * 2, 224);
      const maxChars = Math.max(18, Math.floor((boxW - 14) / 5));
      const allLines = PixelFont.wrapText(text, maxChars);
      const maxLines = centered
        ? Math.max(3, Math.floor((this.bufH - 26) / 8))
        : Math.max(3, Math.min(6, Math.floor((this.bufH - 24) / 8)));
      const pages = [];
      for (let i = 0; i < allLines.length; i += maxLines) {
        pages.push(allLines.slice(i, i + maxLines).join(' '));
      }
      if (pages.length === 0) pages.push('');
      return { pages, boxW, maxChars, maxLines };
    }

    _drawPixelDialogueBox(dialogue, now, centered = false) {
      const bctx = this.bctx;
      const info = this.getDialoguePageInfo(dialogue.text, centered);
      const pageIdx = Math.min(dialogue.page || 0, info.pages.length - 1);
      const pageText = info.pages[pageIdx];
      const lines = PixelFont.wrapText(pageText, info.maxChars);

      const boxW = info.boxW;
      const boxX = Math.floor((this.bufW - boxW) / 2);
      const boxH = lines.length * 8 + 14;
      const boxY = centered
        ? Math.floor((this.bufH - boxH) / 2)
        : this.bufH - boxH - 6;

      // Pure pixel-art RPG box
      bctx.fillStyle = '#0a0e18';
      bctx.fillRect(boxX, boxY, boxW, boxH);

      bctx.fillStyle = '#e2e8f0';
      bctx.fillRect(boxX, boxY, boxW, 1);
      bctx.fillRect(boxX, boxY + boxH - 1, boxW, 1);
      bctx.fillRect(boxX, boxY, 1, boxH);
      bctx.fillRect(boxX + boxW - 1, boxY, 1, boxH);

      bctx.fillStyle = '#475569';
      bctx.fillRect(boxX + 2, boxY + 2, boxW - 4, 1);
      bctx.fillRect(boxX + 2, boxY + boxH - 3, boxW - 4, 1);
      bctx.fillRect(boxX + 2, boxY + 2, 1, boxH - 4);
      bctx.fillRect(boxX + boxW - 3, boxY + 2, 1, boxH - 4);

      // Optional pure pixel-art speaker nameplate tab (e.g., "VIRGIL")
      if (dialogue.speaker) {
        const tagW = dialogue.speaker.length * 5 + 8;
        const tagH = 11;
        const tagX = boxX + 4;
        const tagY = boxY - tagH + 1;
        bctx.fillStyle = '#0a0e18';
        bctx.fillRect(tagX, tagY, tagW, tagH);
        bctx.fillStyle = '#e2e8f0';
        bctx.fillRect(tagX, tagY, tagW, 1);
        bctx.fillRect(tagX, tagY, 1, tagH);
        bctx.fillRect(tagX + tagW - 1, tagY, 1, tagH);
        PixelFont.drawPixelText(bctx, dialogue.speaker, tagX + 4, tagY + 3, '#facc15', 24, Infinity);
      }

      PixelFont.drawPixelText(
        bctx,
        pageText,
        boxX + 7,
        boxY + 6,
        '#f1f5f9',
        info.maxChars,
        dialogue.visibleChars
      );

      if (dialogue.visibleChars >= pageText.length && Math.floor(now / 420) % 2 === 0) {
        const ax = boxX + boxW - 10;
        const ay = boxY + boxH - 8;
        bctx.fillStyle = '#facc15';
        bctx.fillRect(ax, ay, 5, 1);
        bctx.fillRect(ax + 1, ay + 1, 3, 1);
        bctx.fillRect(ax + 2, ay + 2, 1, 1);
      }
    }

    renderBlackDialogue(dialogue, now) {
      if (!this.loaded) return;
      const bctx = this.bctx;
      bctx.fillStyle = '#000000';
      bctx.fillRect(0, 0, this.bufW, this.bufH);
      bctx.imageSmoothingEnabled = false;

      if (dialogue.active) {
        this._drawPixelDialogueBox(dialogue, now, true);
      }

      this._blitToDisplay(0, 0, 0);
    }

    hitTestDungeon(clientX, clientY, dungeonWorld) {
      const rect = this.canvas.getBoundingClientRect();
      const nx = Math.floor((clientX - rect.left - this.offsetX) / this.scale);
      const ny = Math.floor((clientY - rect.top - this.offsetY) / this.scale);

      const baseR = Math.round(dungeonWorld.camR);
      const baseC = Math.round(dungeonWorld.camC);
      const radius = Math.ceil(Math.max(this.bufW / (2 * STEP_X), this.bufH / (2 * STEP_Y))) + 3;

      for (let sum = (baseR + baseC + radius * 2); sum >= (baseR + baseC - radius * 2); sum--) {
        for (let wr = baseR - radius; wr <= baseR + radius; wr++) {
          const wc = sum - wr;
          if (wc < baseC - radius || wc > baseC + radius) continue;
          if (!dungeonWorld.isFloor(wr, wc)) continue;
          const pos = this.worldToNative(wr, wc, dungeonWorld.camR, dungeonWorld.camC, 0);
          const lx = nx - pos.x;
          const ly = ny - pos.y;
          if (lx >= 0 && lx < TILE_W && ly >= 0 && ly < TILE_H) {
            if (TILE_HITMASK[ly][lx] === 1) {
              return { r: wr, c: wc };
            }
          }
        }
      }
      return null;
    }

    renderDungeon(dungeonWorld, dungeonLanding, dialogue, now) {
      if (!this.loaded) return;

      const { curR, curC, hop } = dungeonWorld.update(now);

      const bctx = this.bctx;
      bctx.fillStyle = '#000000';
      bctx.fillRect(0, 0, this.bufW, this.bufH);
      bctx.imageSmoothingEnabled = false;

      const landed = dungeonLanding.landed;
      const totalHeight = landed ? hop : dungeonLanding.fallHeight;
      const spinAngle = landed ? 0 : dungeonLanding.spinAngle;

      // Camera follows the pawn downward during the 5-second drop, then settles onto the floor
      const camDropShift = landed ? 0 : Math.max(0, totalHeight - 10);

      const baseR = Math.round(dungeonWorld.camR);
      const baseC = Math.round(dungeonWorld.camC);
      const visionRadius = 5;

      // Precompute chess combat highlights when in combat with the Black Rook
      const inCombat =
        landed &&
        dungeonWorld.rook &&
        dungeonWorld.rook.alive &&
        dungeonWorld.rook.inCombat;
      const moveMap = new Map();
      const rookThreatSet = new Set();
      let selectedPos = null;
      if (inCombat) {
        const useVirgil =
          dungeonWorld.selectedUnit === 'virgil' &&
          dungeonWorld.virgil &&
          dungeonWorld.virgil.alive;
        selectedPos = useVirgil
          ? { r: dungeonWorld.virgil.r, c: dungeonWorld.virgil.c }
          : { r: dungeonWorld.pawn.r, c: dungeonWorld.pawn.c };
        for (const m of dungeonWorld.getSelectedCombatMoves()) {
          moveMap.set(`${m.r},${m.c}`, m);
        }
        for (const rm of dungeonWorld.getRookMoves()) {
          rookThreatSet.add(`${rm.r},${rm.c}`);
        }
      }

      // 1. Draw only dungeon floor tiles within 5 tiles of the player (walls removed)
      const dungeonActors = [{ kind: 'pawn', depth: this.worldDepth(curR, curC, dungeonWorld.camR, dungeonWorld.camC) }];

      const floorTiles = [];
      for (let wr = baseR - visionRadius; wr <= baseR + visionRadius; wr++) {
        for (let wc = baseC - visionRadius; wc <= baseC + visionRadius; wc++) {
          if (!dungeonWorld.isFloor(wr, wc)) continue;
          const dist = Math.hypot(wr - curR, wc - curC);
          if (dist > visionRadius) continue;
          floorTiles.push({
            wr,
            wc,
            dist,
            depth: this.worldDepth(wr, wc, dungeonWorld.camR, dungeonWorld.camC),
          });
        }
      }
      floorTiles.sort((a, b) => a.depth - b.depth);

      for (const ft of floorTiles) {
        const { wr, wc, dist } = ft;
        const pos = this.worldToNative(wr, wc, dungeonWorld.camR, dungeonWorld.camC, camDropShift);
        if (pos.x < -TILE_W || pos.x > this.bufW || pos.y < -TILE_H || pos.y > this.bufH) {
          continue;
        }

        const key = `${wr},${wc}`;
        const isHover =
          landed &&
          !dialogue.active &&
          this.hoverWorldTile &&
          this.hoverWorldTile.r === wr &&
          this.hoverWorldTile.c === wc;
        const isSelectedTile =
          inCombat && selectedPos && selectedPos.r === wr && selectedPos.c === wc;
        const combatMove = inCombat ? moveMap.get(key) : null;
        const isThreat = inCombat && rookThreatSet.has(key);
        const isLimboPortal =
          dungeonWorld.rook &&
          !dungeonWorld.rook.alive &&
          wr === dungeonWorld.rook.homeR &&
          wc === dungeonWorld.rook.homeC;

        let tint = null;
        if (isSelectedTile) {
          tint = 'rgba(56, 189, 248, 0.55)';
        } else if (isLimboPortal) {
          const glow = 0.42 + 0.18 * Math.sin(now * 0.005);
          tint = `rgba(210, 235, 255, ${glow.toFixed(2)})`;
        } else if (combatMove) {
          if (combatMove.isCapture) {
            tint = isHover ? 'rgba(252, 165, 165, 0.78)' : 'rgba(239, 68, 68, 0.58)';
          } else if (isThreat) {
            tint = isHover ? 'rgba(251, 146, 60, 0.62)' : 'rgba(180, 83, 9, 0.42)';
          } else {
            tint = isHover ? 'rgba(125, 211, 252, 0.62)' : 'rgba(56, 189, 248, 0.34)';
          }
        } else if (isThreat) {
          tint = 'rgba(220, 38, 38, 0.26)';
        } else if (
          isHover &&
          !inCombat &&
          dungeonWorld.isAdjacentOrthogonal(wr, wc) &&
          dungeonWorld.isWalkable(wr, wc)
        ) {
          tint = 'rgba(255, 255, 255, 0.35)';
        } else if (dist > 4.35) {
          tint = 'rgba(0, 0, 0, 0.82)';
        } else if (dist > 3.55) {
          tint = 'rgba(0, 0, 0, 0.62)';
        } else if (dist > 2.65) {
          tint = 'rgba(0, 0, 0, 0.36)';
        } else if (((wr + wc) & 1) !== 0) {
          tint = 'rgba(0, 0, 0, 0.12)';
        }

        this._drawTintedTile('dungeonFloor', pos.x, pos.y, tint);
      }

      // 2. Draw depth-sorted pixel shadows, white pawn, Virgil, and Black Rook
      const pawnPos = this.worldToNative(curR, curC, dungeonWorld.camR, dungeonWorld.camC, camDropShift);
      const virgilPos = dungeonWorld.updateVirgil(now);
      const rookPos = dungeonWorld.updateRook(now);
      if (virgilPos && landed) {
        const vDist = Math.hypot(virgilPos.r - curR, virgilPos.c - curC);
        if (vDist <= visionRadius) {
          dungeonActors.push({ kind: 'virgil', depth: this.worldDepth(virgilPos.r, virgilPos.c, dungeonWorld.camR, dungeonWorld.camC) });
        }
      }
      if (rookPos && landed) {
        const rDist = Math.hypot(rookPos.r - curR, rookPos.c - curC);
        if (rDist <= visionRadius) {
          dungeonActors.push({ kind: 'rook', depth: this.worldDepth(rookPos.r, rookPos.c, dungeonWorld.camR, dungeonWorld.camC) });
        }
      }
      dungeonActors.sort((a, b) => a.depth - b.depth);

      for (const actor of dungeonActors) {
        if (actor.kind === 'pawn') {
          if (pawnPos.y >= -TILE_H && pawnPos.y <= this.bufH + TILE_H) {
            this._drawPixelShadow(pawnPos.x, pawnPos.y, totalHeight);
          }
          this._drawPieceSprite({ type: 'p', color: 'w' }, pawnPos.x, pawnPos.y, totalHeight, null, spinAngle);
        } else if (actor.kind === 'rook') {
          const rp = this.worldToNative(rookPos.r, rookPos.c, dungeonWorld.camR, dungeonWorld.camC, camDropShift);
          this._drawPixelShadow(rp.x, rp.y, rookPos.lift);
          const canCaptureRook =
            inCombat &&
            moveMap.has(`${dungeonWorld.rook.r},${dungeonWorld.rook.c}`) &&
            moveMap.get(`${dungeonWorld.rook.r},${dungeonWorld.rook.c}`).isCapture;
          const rookTint = canCaptureRook ? 'rgba(248, 113, 113, 0.32)' : null;
          this._drawPieceSprite({ type: 'r', color: 'b' }, rp.x, rp.y, rookPos.lift, rookTint, 0);
        } else {
          const vp = this.worldToNative(virgilPos.r, virgilPos.c, dungeonWorld.camR, dungeonWorld.camC, camDropShift);
          const vFade = virgilPos.fade !== undefined ? virgilPos.fade : 1;
          if (vFade > 0.01) {
            bctx.save();
            bctx.globalAlpha = vFade;
            this._drawPixelShadow(vp.x, vp.y, virgilPos.lift);
            bctx.globalAlpha = 0.86 * vFade;
            this._drawPieceSprite(
              { type: 'b', color: 'w' },
              vp.x,
              vp.y,
              virgilPos.lift,
              'rgba(170, 220, 255, 0.34)',
              0
            );
            bctx.restore();
          }
        }
      }

      // 3. Dialogue box if active
      if (dialogue.active) {
        this._drawPixelDialogueBox(dialogue, now, false);
      }

      // Brief impact shake on landing
      let shakeX = 0;
      let shakeY = 0;
      if (dungeonLanding.impactShake > 0) {
        shakeX = Math.round((Math.random() * 2 - 1) * dungeonLanding.impactShake);
        shakeY = Math.round((Math.random() * 2 - 1) * dungeonLanding.impactShake);
      }

      this._blitToDisplay(shakeX, shakeY, 0, 0);
    }

    hitTestLimbo(clientX, clientY, limboWorld) {
      const rect = this.canvas.getBoundingClientRect();
      const nx = Math.floor((clientX - rect.left - this.offsetX) / this.scale);
      const ny = Math.floor((clientY - rect.top - this.offsetY) / this.scale);

      const baseR = Math.round(limboWorld.camR);
      const baseC = Math.round(limboWorld.camC);
      const camElevPx = Math.round(limboWorld.getVisualElev(limboWorld.camR, limboWorld.camC) * 7);
      const radius = Math.ceil(Math.max(this.bufW / (2 * STEP_X), this.bufH / (2 * STEP_Y))) + 4;

      let best = null;
      let bestDepth = -Infinity;
      for (let wr = baseR - radius; wr <= baseR + radius; wr++) {
        for (let wc = baseC - radius; wc <= baseC + radius; wc++) {
          const cell = limboWorld.getCell(wr, wc);
          if (!cell || cell.type === 'limboWater') continue;
          const topYOffset = camElevPx - cell.elev * 7 - (cell.slope ? 3 : 4);
          const pos = this.worldToNative(wr, wc, limboWorld.camR, limboWorld.camC, topYOffset);
          const lx = nx - pos.x;
          const ly = ny - pos.y;
          // Top diamond of cube sits at y = 0..8 -> check TILE_HITMASK[ly + 4]
          if (lx >= 0 && lx < TILE_W && ly >= 0 && ly < 12) {
            const my = Math.min(15, ly + 4);
            if (TILE_HITMASK[my][lx] === 1) {
              const d = this.worldDepth(wr, wc, limboWorld.camR, limboWorld.camC) + cell.elev * 0.25;
              if (d >= bestDepth) {
                bestDepth = d;
                best = { r: wr, c: wc };
              }
            }
          }
        }
      }
      return best;
    }

    renderLimbo(limboWorld, limboLanding, dialogue, now) {
      if (!this.loaded) return;

      const { curR, curC, hop } = limboWorld.update(now);

      const bctx = this.bctx;
      bctx.fillStyle = '#07090f';
      bctx.fillRect(0, 0, this.bufW, this.bufH);
      bctx.imageSmoothingEnabled = false;

      const landed = limboLanding.landed;
      const totalHeight = landed ? hop : limboLanding.fallHeight;
      const spinAngle = landed ? 0 : limboLanding.spinAngle;
      const camDropShift = landed ? 0 : Math.max(0, totalHeight - 10);

      const ELEV_STEP = 7;
      const camElevPx = Math.round(limboWorld.getVisualElev(limboWorld.camR, limboWorld.camC) * ELEV_STEP);

      const baseR = Math.round(limboWorld.camR);
      const baseC = Math.round(limboWorld.camC);
      const visionRadius = limboWorld.visionRadius || 6;
      const drawRadius = Math.ceil(Math.max(this.bufW / (2 * STEP_X), this.bufH / (2 * STEP_Y))) + 4;

      // Precompute roguelike chess combat highlights when any enemy is alerted
      const activeEnemies = landed ? limboWorld.getActiveEnemies() : [];
      const inCombat = activeEnemies.length > 0;
      const moveMap = new Map();
      const threatSet = new Set();
      let selectedPos = null;
      if (inCombat) {
        const useVirgil =
          limboWorld.selectedUnit === 'virgil' &&
          limboWorld.virgil &&
          limboWorld.virgil.alive;
        selectedPos = useVirgil
          ? { r: limboWorld.virgil.r, c: limboWorld.virgil.c }
          : { r: limboWorld.pawn.r, c: limboWorld.pawn.c };
        for (const m of limboWorld.getSelectedCombatMoves()) {
          moveMap.set(`${m.r},${m.c}`, m);
        }
        for (const enemy of activeEnemies) {
          for (const em of limboWorld.getEnemyMoves(enemy)) {
            threatSet.add(`${em.r},${em.c}`);
          }
        }
      }

      // Collect visible/explored cells
      const cellsToDraw = [];
      let maxElev = 0;
      for (let wr = baseR - drawRadius; wr <= baseR + drawRadius; wr++) {
        for (let wc = baseC - drawRadius; wc <= baseC + drawRadius; wc++) {
          const cell = limboWorld.getCell(wr, wc);
          if (!cell) continue;
          const key = `${wr},${wc}`;
          const dist = Math.hypot(wr - curR, wc - curC);
          const inVision = dist <= visionRadius;
          const isExplored = limboWorld.explored.has(key);
          if (!inVision && !isExplored) continue;

          if (cell.elev > maxElev) maxElev = cell.elev;
          cellsToDraw.push({
            wr,
            wc,
            key,
            cell,
            dist,
            inVision,
            depth: this.worldDepth(wr, wc, limboWorld.camR, limboWorld.camC),
          });
        }
      }
      cellsToDraw.sort((a, b) => a.depth - b.depth);

      // Unified true 3D isometric Painter's Order (sortKey = depth + z):
      // - Water at z=0: sortKey = depth - 0.5
      // - Terrain cube/slope at elevation layer: sortKey = depth + layer, subOrder = 0
      // - Actors & props standing on elevation elev: sortKey = depth + elev + 1, subOrder = 1
      // This guarantees elevated blocks BEHIND a piece always draw BEFORE the piece,
      // while taller blocks IN FRONT of a piece properly occlude it!
      const drawList = [];
      const pillarImg = this.images.pillar;
      const stoneImg = this.images.stone;
      const limboTreeImg = this.images.limboTree || this.images.tree;

      // 1. Add all terrain cubes, slopes, river water tiles, and static props
      for (const ct of cellsToDraw) {
        const { wr, wc, key, cell, dist, inVision, depth } = ct;
        const basePos = this.worldToNative(
          wr,
          wc,
          limboWorld.camR,
          limboWorld.camC,
          camElevPx + camDropShift
        );
        if (basePos.x < -TILE_W || basePos.x > this.bufW || basePos.y < -TILE_H - 36 || basePos.y > this.bufH + 36) {
          continue;
        }

        if (cell.type === 'limboWater' || cell.isBridge) {
          drawList.push({
            kind: 'water',
            sortKey: depth - 0.5,
            subOrder: 0,
            depth,
            wr,
            wc,
            cell,
            dist,
            inVision,
            x: basePos.x,
            y: basePos.y,
          });
          if (cell.type === 'limboWater') continue;
        }

        for (let layer = 0; layer <= cell.elev; layer++) {
          if (layer < cell.elev && cell.isBridge) continue;
          const blockY = basePos.y - layer * ELEV_STEP - 4;
          drawList.push({
            kind: layer < cell.elev ? 'foundation' : 'topBlock',
            sortKey: depth + layer,
            subOrder: 0,
            depth,
            wr,
            wc,
            key,
            cell,
            dist,
            inVision,
            x: basePos.x,
            y: blockY,
          });
        }

        const topBlockY = basePos.y - cell.elev * ELEV_STEP - 4;
        if (limboWorld.hasPillar(wr, wc) && pillarImg) {
          drawList.push({
            kind: 'pillar',
            sortKey: depth + cell.elev + 1,
            subOrder: 1,
            depth,
            x: basePos.x,
            y: topBlockY - 24,
            inVision,
          });
        } else if (limboWorld.hasStone && limboWorld.hasStone(wr, wc) && stoneImg) {
          drawList.push({
            kind: 'stone',
            sortKey: depth + cell.elev + 1,
            subOrder: 1,
            depth,
            x: basePos.x,
            y: topBlockY - 6,
            inVision,
          });
        } else if (limboWorld.hasTree && limboWorld.hasTree(wr, wc) && limboTreeImg) {
          drawList.push({
            kind: 'tree',
            sortKey: depth + cell.elev + 1,
            subOrder: 1,
            depth,
            x: basePos.x - 8,
            y: topBlockY - 23,
            inVision,
          });
        }
      }

      // 2. Add Pawn, Virgil, NPCs, and Enemies into the unified 3D draw list
      const pawnElev = limboWorld.getVisualElev(curR, curC);
      const pawnSortElev = limboWorld.getSortElev(curR, curC);
      const pawnDepth = this.worldDepth(curR, curC, limboWorld.camR, limboWorld.camC);
      const pawnPos = this.worldToNative(
        curR,
        curC,
        limboWorld.camR,
        limboWorld.camC,
        camElevPx - Math.round(pawnElev * ELEV_STEP) - 8 + camDropShift
      );
      drawList.push({
        kind: 'pawn',
        sortKey: pawnDepth + pawnSortElev + 1,
        subOrder: 1,
        depth: pawnDepth,
      });

      const virgilState = limboWorld.updateVirgil(now);
      let virgilScreen = null;
      if (virgilState && landed) {
        const vDist = Math.hypot(virgilState.r - curR, virgilState.c - curC);
        if (vDist <= visionRadius + 1) {
          const vElev = limboWorld.getVisualElev(virgilState.r, virgilState.c);
          const vDepth = this.worldDepth(virgilState.r, virgilState.c, limboWorld.camR, limboWorld.camC);
          virgilScreen = this.worldToNative(
            virgilState.r,
            virgilState.c,
            limboWorld.camR,
            limboWorld.camC,
            camElevPx - Math.round(vElev * ELEV_STEP) - 8 + camDropShift
          );
          drawList.push({
            kind: 'virgil',
            sortKey: vDepth + limboWorld.getSortElev(virgilState.r, virgilState.c) + 1,
            subOrder: 1,
            depth: vDepth,
          });
        }
      }

      if (landed) {
        for (const npc of limboWorld.npcs) {
          if (Math.hypot(npc.r - curR, npc.c - curC) > visionRadius) continue;
          const nElev = limboWorld.getVisualElev(npc.r, npc.c);
          const nDepth = this.worldDepth(npc.r, npc.c, limboWorld.camR, limboWorld.camC);
          const nPos = this.worldToNative(
            npc.r,
            npc.c,
            limboWorld.camR,
            limboWorld.camC,
            camElevPx - Math.round(nElev * ELEV_STEP) - 8 + camDropShift
          );
          drawList.push({
            kind: 'npc',
            sortKey: nDepth + limboWorld.getSortElev(npc.r, npc.c) + 1,
            subOrder: 1,
            depth: nDepth,
            npc,
            x: nPos.x,
            y: nPos.y,
          });
        }

        for (const enemy of limboWorld.enemies) {
          if (!enemy.alive) continue;
          const eState = limboWorld.updateEnemy(enemy, now);
          if (Math.hypot(eState.r - curR, eState.c - curC) > visionRadius) continue;
          const eElev = limboWorld.getVisualElev(eState.r, eState.c);
          const eDepth = this.worldDepth(eState.r, eState.c, limboWorld.camR, limboWorld.camC);
          const ePos = this.worldToNative(
            eState.r,
            eState.c,
            limboWorld.camR,
            limboWorld.camC,
            camElevPx - Math.round(eElev * ELEV_STEP) - 8 + camDropShift
          );
          drawList.push({
            kind: 'enemy',
            sortKey: eDepth + limboWorld.getSortElev(eState.r, eState.c) + 1,
            subOrder: 1,
            depth: eDepth,
            enemy,
            x: ePos.x,
            y: ePos.y,
            lift: eState.lift,
          });
        }
      }

      // 3. Sort back-to-front in true 3D isometric order and draw
      drawList.sort((a, b) => {
        if (a.sortKey !== b.sortKey) return a.sortKey - b.sortKey;
        if (a.subOrder !== b.subOrder) return a.subOrder - b.subOrder;
        return a.depth - b.depth;
      });

      for (const item of drawList) {
        if (item.kind === 'water') {
          const { wr, wc, cell, dist, inVision, x, y } = item;
          const wave = Math.round(Math.sin(now * 0.0028 + wr * 0.65 + wc * 0.55) * 0.85);
          const waterTint = !inVision
            ? 'rgba(0, 0, 0, 0.74)'
            : dist > visionRadius - 0.9
            ? 'rgba(0, 0, 0, 0.58)'
            : dist > visionRadius - 2.2
            ? 'rgba(0, 0, 0, 0.28)'
            : null;
          const wy = y + 2 + wave;
          this._drawTintedTile('limboWater', x, wy, waterTint, false);

          if (inVision && !cell.isBridge) {
            const flowPhase = ((now * 0.004 + wr * 0.8 + wc * 0.45) % 1 + 1) % 1;
            if (flowPhase < 0.45) {
              const sx = x + 5 + Math.floor(flowPhase * 6);
              const sy = wy + 7 + ((wr + wc) & 1);
              bctx.fillStyle =
                dist > visionRadius - 2.2 ? 'rgba(147, 197, 253, 0.28)' : 'rgba(186, 230, 253, 0.55)';
              bctx.fillRect(sx, sy, 3, 1);
            }
          }
        } else if (item.kind === 'foundation') {
          const { dist, inVision, x, y } = item;
          const fogTint = !inVision
            ? 'rgba(0, 0, 0, 0.74)'
            : dist > visionRadius - 0.9
            ? 'rgba(0, 0, 0, 0.58)'
            : dist > visionRadius - 2.2
            ? 'rgba(0, 0, 0, 0.30)'
            : 'rgba(0, 0, 0, 0.14)';
          this._drawTintedTile('cube_dungeonFloor', x, y, fogTint, true);
        } else if (item.kind === 'topBlock') {
          const { wr, wc, key, cell, dist, inVision, x, y } = item;
          const isHover =
            landed &&
            inVision &&
            !dialogue.active &&
            this.hoverWorldTile &&
            this.hoverWorldTile.r === wr &&
            this.hoverWorldTile.c === wc;
          const isSelectedTile =
            inCombat && selectedPos && selectedPos.r === wr && selectedPos.c === wc;
          const combatMove = inCombat ? moveMap.get(key) : null;
          const isThreat = inCombat && inVision && threatSet.has(key);
          const isStairs =
            limboWorld.stairs && wr === limboWorld.stairs.r && wc === limboWorld.stairs.c;
          const npcHere = inVision ? limboWorld.getNpcAt(wr, wc) : null;

          let tint = null;
          if (!inVision) {
            tint = isStairs ? 'rgba(180, 210, 255, 0.25)' : 'rgba(0, 0, 0, 0.74)';
          } else if (isSelectedTile) {
            tint = 'rgba(56, 189, 248, 0.52)';
          } else if (isStairs) {
            const glow = 0.42 + 0.18 * Math.sin(now * 0.005);
            tint = `rgba(210, 235, 255, ${glow.toFixed(2)})`;
          } else if (combatMove) {
            if (combatMove.isCapture) {
              tint = isHover ? 'rgba(252, 165, 165, 0.72)' : 'rgba(239, 68, 68, 0.52)';
            } else if (isThreat) {
              tint = isHover ? 'rgba(251, 146, 60, 0.56)' : 'rgba(180, 83, 9, 0.38)';
            } else {
              tint = isHover ? 'rgba(125, 211, 252, 0.58)' : 'rgba(56, 189, 248, 0.30)';
            }
          } else if (isThreat) {
            tint = 'rgba(220, 38, 38, 0.24)';
          } else if (isHover && npcHere) {
            tint = 'rgba(250, 204, 21, 0.32)';
          } else if (
            isHover &&
            !inCombat &&
            limboWorld.isAdjacentOrthogonal(wr, wc) &&
            limboWorld.isWalkable(wr, wc)
          ) {
            tint = 'rgba(255, 255, 255, 0.30)';
          } else if (dist > visionRadius - 0.9) {
            tint = 'rgba(0, 0, 0, 0.58)';
          } else if (dist > visionRadius - 2.2) {
            tint = 'rgba(0, 0, 0, 0.30)';
          } else if (((wr + wc) & 1) !== 0) {
            tint = 'rgba(0, 0, 0, 0.07)';
          }

          if (cell.slope) {
            const slopeKey =
              cell.slope === 'S'
                ? this.rotation % 2 === 0
                  ? `slopeS_${cell.type}`
                  : `slopeE_${cell.type}`
                : this.rotation % 2 === 0
                ? `slopeE_${cell.type}`
                : `slopeS_${cell.type}`;
            this._drawTintedTile(slopeKey, x, y, tint, true);
          } else {
            this._drawTintedTile(`cube_${cell.type}`, x, y, tint, true);
          }
        } else if (item.kind === 'pillar' && pillarImg) {
          bctx.save();
          bctx.globalAlpha = item.inVision ? 1.0 : 0.28;
          bctx.drawImage(pillarImg, 0, 0, pillarImg.width, pillarImg.height, item.x, item.y, 16, 32);
          bctx.restore();
        } else if (item.kind === 'stone' && stoneImg) {
          bctx.save();
          bctx.globalAlpha = item.inVision ? 0.96 : 0.28;
          bctx.drawImage(stoneImg, item.x, item.y);
          bctx.restore();
        } else if (item.kind === 'tree' && limboTreeImg) {
          bctx.save();
          bctx.globalAlpha = item.inVision ? 0.94 : 0.28;
          bctx.drawImage(limboTreeImg, item.x, item.y);
          bctx.restore();
        } else if (item.kind === 'pawn') {
          if (pawnPos.y >= -TILE_H && pawnPos.y <= this.bufH + TILE_H) {
            this._drawPixelShadow(pawnPos.x, pawnPos.y, totalHeight);
          }
          this._drawPieceSprite({ type: 'p', color: 'w' }, pawnPos.x, pawnPos.y, totalHeight, null, spinAngle);
        } else if (item.kind === 'virgil' && virgilScreen) {
          const vFade = virgilState.fade !== undefined ? virgilState.fade : 1;
          if (vFade > 0.01) {
            bctx.save();
            bctx.globalAlpha = vFade;
            this._drawPixelShadow(virgilScreen.x, virgilScreen.y, virgilState.lift);
            bctx.globalAlpha = 0.86 * vFade;
            this._drawPieceSprite(
              { type: 'b', color: 'w' },
              virgilScreen.x,
              virgilScreen.y,
              virgilState.lift,
              'rgba(170, 220, 255, 0.34)',
              0
            );
            bctx.restore();
          }
        } else if (item.kind === 'npc') {
          const nHover = Math.round((Math.sin(now * 0.0028 + item.npc.r) + 1) * 0.5);
          this._drawPixelShadow(item.x, item.y, nHover);
          bctx.save();
          bctx.globalAlpha = 0.88;
          this._drawPieceSprite(item.npc.piece, item.x, item.y, nHover, item.npc.tint, 0);
          bctx.restore();
        } else if (item.kind === 'enemy') {
          this._drawPixelShadow(item.x, item.y, item.lift);
          const capMove = inCombat ? moveMap.get(`${item.enemy.r},${item.enemy.c}`) : null;
          const enemyTint = capMove && capMove.isCapture ? 'rgba(248, 113, 113, 0.34)' : null;
          this._drawPieceSprite(
            { type: item.enemy.type, color: 'b' },
            item.x,
            item.y,
            item.lift,
            enemyTint,
            0
          );
        }
      }

      if (dialogue.active) {
        this._drawPixelDialogueBox(dialogue, now, false);
      }

      let shakeX = 0;
      let shakeY = 0;
      if (limboLanding.impactShake > 0) {
        shakeX = Math.round((Math.random() * 2 - 1) * limboLanding.impactShake);
        shakeY = Math.round((Math.random() * 2 - 1) * limboLanding.impactShake);
      }

      this._blitToDisplay(shakeX, shakeY, 0, 0);
    }

    renderWorld(world, landingState, dialogue, flashAlpha, storm, now, blackAlpha = 0, extraShake = 0) {
      if (!this.loaded) return;

      const { curR, curC, hop } = world.update(now);

      const bctx = this.bctx;
      bctx.fillStyle = '#0d1526';
      bctx.fillRect(0, 0, this.bufW, this.bufH);
      bctx.imageSmoothingEnabled = false;

      const baseR = Math.round(world.camR);
      const baseC = Math.round(world.camC);
      const radius = Math.ceil(Math.max(this.bufW / (2 * STEP_X), this.bufH / (2 * STEP_Y))) + 3;

      // 1. Gather & sort open-world terrain tiles by rotated camera depth
      const objects = [];
      const worldTiles = [];

      for (let wr = baseR - radius; wr <= baseR + radius; wr++) {
        for (let wc = baseC - radius; wc <= baseC + radius; wc++) {
          worldTiles.push({
            wr,
            wc,
            depth: this.worldDepth(wr, wc, world.camR, world.camC),
          });
        }
      }
      worldTiles.sort((a, b) => a.depth - b.depth);

      for (const wt of worldTiles) {
        const { wr, wc, depth } = wt;
        const type = world.getTile(wr, wc);
        const wave = type === 'water' ? Math.round(Math.sin(now * 0.0028 + wr * 0.75 + wc * 0.55) * 0.85) : 0;
        const zOff = type === 'water' ? 2 + wave : type === 'sand' ? 1 : 0;
        const pos = this.worldToNative(wr, wc, world.camR, world.camC, zOff);

        // Render terrain tile if inside viewport
        if (pos.x >= -TILE_W && pos.x <= this.bufW && pos.y >= -TILE_H && pos.y <= this.bufH) {
          const trailType = world.gate ? world.trailTiles.get(`${wr},${wc}`) : null;
          if (trailType === 'white' || trailType === 'black') {
            world.gateTrailSeen = true;
          }

          let tint = null;
          if (
            landingState.landed &&
            !dialogue.active &&
            this.hoverWorldTile &&
            this.hoverWorldTile.r === wr &&
            this.hoverWorldTile.c === wc &&
            world.isAdjacentOrthogonal(wr, wc) &&
            world.isWalkable(wr, wc)
          ) {
            tint = 'rgba(255, 255, 255, 0.35)';
          } else if (((wr + wc) & 1) !== 0 && type !== 'white' && type !== 'black') {
            tint = 'rgba(0, 0, 0, 0.09)';
          }

          this._drawTintedTile(type, pos.x, pos.y, tint);
        }

        // Collect gate, trees, and stones
        if (world.gate && wr === world.gate.r && wc === world.gate.c) {
          const gateX = pos.x - 8;
          const gateY = pos.y - 19;
          if (gateX >= -32 && gateX <= this.bufW && gateY >= -32 && gateY <= this.bufH + 20) {
            if (gateX >= -4 && gateX <= this.bufW - 28 && gateY >= -4 && gateY <= this.bufH - 28) {
              world.gateSeen = true;
            }
            objects.push({ kind: 'gate', depth, x: gateX, y: gateY });
          }
        } else if (world.hasTree(wr, wc)) {
          const treeX = pos.x - 8;
          const treeY = pos.y - 19;
          if (treeX >= -32 && treeX <= this.bufW && treeY >= -32 && treeY <= this.bufH + 20) {
            objects.push({ kind: 'tree', depth, x: treeX, y: treeY });
          }
        } else if (world.hasStone(wr, wc)) {
          const stoneX = pos.x;
          const stoneY = pos.y - 3;
          if (stoneX >= -16 && stoneX <= this.bufW && stoneY >= -16 && stoneY <= this.bufH + 16) {
            objects.push({ kind: 'stone', depth, x: stoneX, y: stoneY });
          }
        }
      }

      // 2. Compute pawn screen position and bounding box for tree-occlusion checks
      const pawnTileType = world.getTile(Math.round(curR), Math.round(curC));
      const pawnZ = pawnTileType === 'sand' ? 1 : 0;
      const pawnPos = this.worldToNative(curR, curC, world.camR, world.camC, pawnZ);
      const totalHeight = landingState.landed ? hop : landingState.fallHeight;
      const spinAngle = landingState.landed ? 0 : landingState.spinAngle;
      const pawnDepth = this.worldDepth(curR, curC, world.camR, world.camC);

      const pawnSp = PIECE_SPRITES.p;
      const pawnLeft = Math.round(pawnPos.x + 8 - pawnSp.cx);
      const pawnTop = Math.round(pawnPos.y + 9 - pawnSp.sh - totalHeight);
      const pawnRight = pawnLeft + pawnSp.sw;
      const pawnBottom = pawnTop + pawnSp.sh;

      objects.push({
        kind: 'pawn',
        depth: pawnDepth,
      });

      const virgilState = world.updateVirgil(now);
      let virgilScreen = null;
      if (virgilState) {
        const vTileType = world.getTile(Math.round(virgilState.r), Math.round(virgilState.c));
        const vZ = vTileType === 'sand' ? 1 : 0;
        virgilScreen = this.worldToNative(virgilState.r, virgilState.c, world.camR, world.camC, vZ);
        if (
          virgilScreen.x >= -24 &&
          virgilScreen.x <= this.bufW + 24 &&
          virgilScreen.y >= -24 &&
          virgilScreen.y <= this.bufH + 24
        ) {
          objects.push({
            kind: 'virgil',
            depth: this.worldDepth(virgilState.r, virgilState.c, world.camR, world.camC),
          });
        }
      }

      // Sort all objects back-to-front in Painter's Order
      objects.sort((a, b) => a.depth - b.depth);

      // 3. Draw depth-sorted gates, trees, stones, Virgil, and pawn
      const treeImg = this.images.tree;
      const stoneImg = this.images.stone;
      const gateImg = this.images.gate;
      const gateFrame = Math.floor(now / 220) % 6;
      const gateSx = (gateFrame % 2) * 32;
      const gateSy = Math.floor(gateFrame / 2) * 32;

      for (const obj of objects) {
        if (obj.kind === 'pawn') {
          this._drawPixelShadow(pawnPos.x, pawnPos.y, totalHeight);
          this._drawPieceSprite({ type: 'p', color: 'w' }, pawnPos.x, pawnPos.y, totalHeight, null, spinAngle);
        } else if (obj.kind === 'virgil') {
          const vFade = virgilState.fade !== undefined ? virgilState.fade : 1;
          if (vFade > 0.01) {
            bctx.save();
            bctx.globalAlpha = vFade;
            this._drawPixelShadow(virgilScreen.x, virgilScreen.y, virgilState.lift);
            bctx.globalAlpha = 0.86 * vFade;
            this._drawPieceSprite(
              { type: 'b', color: 'w' },
              virgilScreen.x,
              virgilScreen.y,
              virgilState.lift,
              'rgba(170, 220, 255, 0.34)',
              0
            );
            bctx.restore();
          }
        } else if (obj.kind === 'stone') {
          bctx.drawImage(stoneImg, obj.x, obj.y);
        } else if (obj.kind === 'gate') {
          if (gateImg) {
            bctx.drawImage(gateImg, gateSx, gateSy, 32, 32, obj.x, obj.y, 32, 32);
          }
        } else {
          // Check if player is behind this tree (tree has greater isometric depth & overlaps pawn)
          const treeLeft = obj.x + 3;
          const treeTop = obj.y + 3;
          const treeRight = obj.x + 29;
          const treeBottom = obj.y + 28;
          const overlapsPawn =
            obj.depth > pawnDepth &&
            pawnRight > treeLeft &&
            pawnLeft < treeRight &&
            pawnBottom > treeTop &&
            pawnTop < treeBottom;

          if (overlapsPawn) {
            bctx.save();
            bctx.globalAlpha = 0.25;
            bctx.drawImage(treeImg, obj.x, obj.y);
            bctx.restore();
          } else {
            bctx.drawImage(treeImg, obj.x, obj.y);
          }
        }
      }

      // 4. Forest darkness (dark already when the pawn falls) + storm rain + lightning lift
      const stormIntensity = storm ? storm.intensity : 0;
      const lightningAlpha = storm ? storm.lightningAlpha : 0;
      const baseForestDark = 0.36;
      const darkAlpha = Math.max(
        0,
        baseForestDark + 0.24 * stormIntensity - lightningAlpha * 0.45
      );
      if (darkAlpha > 0) {
        bctx.fillStyle = `rgba(6, 10, 24, ${darkAlpha})`;
        bctx.fillRect(0, 0, this.bufW, this.bufH);
      }

      if (storm && storm.intensity > 0) {
        // Pixel-art rain droplets using assets/Particles/Rain.png
        const rainImg = this.images.rain;
        if (rainImg && storm.drops.length > 0) {
          const activeCount = Math.floor(storm.drops.length * storm.intensity);
          for (let i = 0; i < activeCount; i++) {
            const d = storm.drops[i];
            const rx = Math.round(((d.x % (this.bufW + 24)) + (this.bufW + 24)) % (this.bufW + 24)) - 12;
            const ry = Math.round(((d.y % (this.bufH + 24)) + (this.bufH + 24)) % (this.bufH + 24)) - 12;
            bctx.drawImage(rainImg, rx, ry);
          }
        }
      }

      // 5. Pixel-art dialogue box (appears after the pawn lands)
      if (dialogue.active) {
        this._drawPixelDialogueBox(dialogue, now);
      }

      // Combine landing impact shake, thunder rumble shake, and gate fade shake
      let shakeX = 0;
      let shakeY = 0;
      const totalShake = Math.max(
        landingState.impactShake || 0,
        storm ? storm.thunderShake || 0 : 0,
        extraShake || 0
      );
      if (totalShake > 0) {
        shakeX = Math.round((Math.random() * 2 - 1) * totalShake);
        shakeY = Math.round((Math.random() * 2 - 1) * totalShake);
      }

      const combinedFlash = Math.min(
        1,
        flashAlpha + (storm ? storm.lightningAlpha * 0.72 : 0)
      );

      this._blitToDisplay(shakeX, shakeY, combinedFlash, blackAlpha);
    }
  }

  Skak.PIECE_SPRITES = PIECE_SPRITES;
  Skak.IsometricRenderer = IsometricRenderer;
})(window.Skak = window.Skak || {});
