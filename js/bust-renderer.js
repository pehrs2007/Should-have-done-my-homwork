// Bare-bones 2D Canvas Pinhole Projection Renderer for Niccolò Machiavelli Bust
// Zero external dependencies, zero WebGL, explicit rotation matrix + (f*x/z, f*y/z) projection.
(function () {
  'use strict';

  const canvas = document.getElementById('bust-canvas');
  if (!canvas || typeof BUST_POINTS === 'undefined' || !BUST_POINTS.length) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const readoutEl = document.getElementById('bust-readout');
  const stageEl = canvas.parentElement;

  // --- Camera & Projection Parameters (easy to tweak) ---
  const tiltX = 0.08;                  // Slight downward X tilt (~4.6°)
  const cosX = Math.cos(tiltX);
  const sinX = Math.sin(tiltX);
  const z0 = 3.6;                      // Camera distance along +Z after rotation
  const zMin = z0 - 1.15;              // Closest depth bound (t = 1)
  const zMax = z0 + 1.15;              // Farthest depth bound (t = 0)
  const zSpan = zMax - zMin;
  const spinSpeed = 0.24;              // rad/s (~26.2s per full rotation)
  const reducedMotionTheta = 0.55;     // Crisp static three-quarter angle
  const focalScale = 1.45;             // Telephoto-leaning focal length multiplier
  const TWO_PI = Math.PI * 2;
  const RAD_TO_DEG = 180 / Math.PI;

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = reducedMotionQuery.matches;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let inkColor = '#0a0a0a';
  let ruleColor = 'rgba(10, 10, 10, 0.28)';

  let theta = reduceMotion ? reducedMotionTheta : 0.42;
  let lastTime = 0;
  let rafId = 0;
  let isVisible = true;
  let isDocVisible = !document.hidden;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartTheta = 0;

  function readThemeColors() {
    const styles = getComputedStyle(document.documentElement);
    const ink = styles.getPropertyValue('--ink').trim();
    if (ink) inkColor = ink;
  }

  function resize() {
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 3);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    readThemeColors();
    render();
  }

  function drawRegistrationMarks() {
    const m = 10;
    const len = 6;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = ruleColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(m, m + len); ctx.lineTo(m, m); ctx.lineTo(m + len, m);
    // Top-right
    ctx.moveTo(width - m - len, m); ctx.lineTo(width - m, m); ctx.lineTo(width - m, m + len);
    // Bottom-left
    ctx.moveTo(m, height - m - len); ctx.lineTo(m, height - m); ctx.lineTo(m + len, height - m);
    // Bottom-right
    ctx.moveTo(width - m - len, height - m); ctx.lineTo(width - m, height - m); ctx.lineTo(width - m, height - m - len);
    ctx.stroke();
    ctx.restore();
  }

  function render() {
    if (width <= 0 || height <= 0) return;

    ctx.clearRect(0, 0, width, height);
    drawRegistrationMarks();

    const cx = width * 0.5;
    const cy = height * 0.52;
    const f = Math.min(width, height) * focalScale;
    const cosY = Math.cos(theta);
    const sinY = Math.sin(theta);

    ctx.fillStyle = inkColor;

    const pts = BUST_POINTS;
    for (let i = 0, n = pts.length; i < n; i += 3) {
      const x = pts[i];
      const y = pts[i + 1];
      const z = pts[i + 2];

      // 1. Y rotation
      const x1 = x * cosY + z * sinY;
      const z1 = -x * sinY + z * cosY;

      // 2. Fixed X tilt
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;

      // 3. Camera translation along +Z
      const zc = z2 + z0;
      if (zc <= 0.1) continue;

      // 4. Raw pinhole perspective projection
      const invZ = f / zc;
      const px = cx + x1 * invZ;
      const py = cy - y2 * invZ;

      // Monochrome halftone-print depth cueing
      let t = (zMax - zc) / zSpan;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;

      const size = 0.8 + 1.7 * t;
      ctx.globalAlpha = 0.14 + 0.86 * t;
      ctx.fillRect(px - size * 0.5, py - size * 0.5, size, size);
    }

    ctx.globalAlpha = 1;

    if (readoutEl) {
      const deg = (((theta * RAD_TO_DEG) % 360) + 360) % 360;
      const degStr = deg.toFixed(1).padStart(5, '0');
      readoutEl.textContent = `θ = ${degStr}° · f = ${Math.round(f)}`;
    }
  }

  function shouldAnimate() {
    return !reduceMotion && isVisible && isDocVisible;
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function tick(now) {
    rafId = 0;
    if (!shouldAnimate()) return;

    if (lastTime > 0 && !isDragging) {
      const dt = Math.min(0.05, (now - lastTime) * 0.001);
      theta = (theta + spinSpeed * dt) % TWO_PI;
      if (theta < 0) theta += TWO_PI;
    }
    lastTime = now;

    render();
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (!shouldAnimate() || rafId) return;
    lastTime = 0;
    rafId = requestAnimationFrame(tick);
  }

  // --- Gentle horizontal click/touch scrubbing (preserves vertical page scroll) ---
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    isDragging = true;
    dragStartX = e.clientX;
    dragStartTheta = theta;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('is-dragging');
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    theta = (((dragStartTheta + dx * 0.01) % TWO_PI) + TWO_PI) % TWO_PI;
    render();
  });

  function endDrag(e) {
    if (!isDragging) return;
    isDragging = false;
    canvas.classList.remove('is-dragging');
    if (e && typeof e.pointerId === 'number' && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    lastTime = performance.now();
  }

  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // --- Observers & Lifecycle ---
  if (typeof ResizeObserver !== 'undefined' && stageEl) {
    const ro = new ResizeObserver(() => resize());
    ro.observe(stageEl);
  } else {
    window.addEventListener('resize', resize);
  }

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
        if (isVisible) startLoop();
        else stopLoop();
      },
      { threshold: 0.01 }
    );
    io.observe(canvas);
  }

  document.addEventListener('visibilitychange', () => {
    isDocVisible = !document.hidden;
    if (isDocVisible) startLoop();
    else stopLoop();
  });

  const onMotionChange = (e) => {
    reduceMotion = e.matches;
    if (reduceMotion) {
      stopLoop();
      theta = reducedMotionTheta;
      render();
    } else {
      startLoop();
    }
  };
  if (typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', onMotionChange);
  }

  // Initial sizing & paint
  resize();
  startLoop();
})();
