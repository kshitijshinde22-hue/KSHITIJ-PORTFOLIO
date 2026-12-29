// Dense, razor-thin vertical matrix columns moving UPWARD with delicate pinpoint flares.
// Styled directly after Lusion's background streams, adapted to crimson x obsidian.

const GLYPHS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ+-:./';
const rand = (min, max) => min + Math.random() * (max - min);

export class MatrixBackdrop {
  constructor(canvas, isMobile = false) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.isMobile = isMobile;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.columns = [];
    this.mouseX = 0;
    this.mouseY = 0;
    this.targetMouseX = 0;
    this.targetMouseY = 0;
  }

  resize(width, height) {
    this.dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1 : 1.5);
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const spacing = this.isMobile ? 30 : 20;
    const count = Math.floor(this.width / spacing);
    this.columns = [];

    for (let i = 0; i < count; i++) {
      const nx = (i / Math.max(1, count - 1)) * 2 - 1;
      // Keep direct center slightly calmer so the portrait face reads crisply
      const isCenter = Math.abs(nx) < 0.22;
      if (Math.random() < (isCenter ? 0.42 : 0.08)) continue;

      const depth = Math.random(); // 0 = distant faint, 1 = crisp foreground
      const len = Math.floor(rand(16, 34));
      this.columns.push({
        x: i * spacing + rand(-4, 4),
        y: rand(-this.height * 0.2, this.height * 1.4),
        speed: 0.25 + depth * 0.72,
        depth,
        fontSize: depth > 0.72 ? 8.5 : depth > 0.4 ? 7.5 : 6.5,
        stepY: depth > 0.72 ? 10 : depth > 0.4 ? 9 : 8,
        alpha: (isCenter ? 0.45 : 1) * (0.14 + depth * 0.36),
        streakAlpha: (isCenter ? 0.03 : 0.075) * (0.4 + depth),
        flareIdx: Math.random() > 0.45 && depth > 0.62 ? Math.floor(rand(0, 6)) : -1,
        tick: 0,
        mutateEvery: Math.floor(rand(7, 20)),
        chars: Array.from({ length: len }, () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]),
      });
    }
  }

  setMouse(nx, ny) {
    this.targetMouseX = nx;
    this.targetMouseY = ny;
  }

  drawPinpointGlint(ctx, x, y, size, alpha) {
    const grad = ctx.createRadialGradient(x, y, 0, x, y, size);
    grad.addColorStop(0, `rgba(255, 245, 246, ${(alpha * 0.92).toFixed(3)})`);
    grad.addColorStop(0.22, `rgba(248, 113, 113, ${(alpha * 0.38).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();

    // Thin surgical cross streak
    ctx.strokeStyle = `rgba(255, 236, 238, ${(alpha * 0.42).toFixed(3)})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(x - size * 1.1, y);
    ctx.lineTo(x + size * 1.1, y);
    ctx.moveTo(x, y - size * 1.35);
    ctx.lineTo(x, y + size * 1.35);
    ctx.stroke();
  }

  render(dtScale = 1, burst = 0) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Gentle unified background drift (subtle, no jarring shifts)
    this.mouseX += (this.targetMouseX - this.mouseX) * 0.05;
    this.mouseY += (this.targetMouseY - this.mouseY) * 0.05;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < this.columns.length; i++) {
      const col = this.columns[i];
      // Move UPWARD (subtract y)
      col.y -= col.speed * (1 + burst * 1.3) * dtScale;

      if (++col.tick >= col.mutateEvery) {
        col.tick = 0;
        const r = Math.floor(Math.random() * col.chars.length);
        col.chars[r] = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      }

      const totalH = col.chars.length * col.stepY;
      // When tail exits above the top, respawn smoothly below bottom
      if (col.y + totalH < -30) {
        col.y = this.height + rand(15, totalH * 0.6);
      }

      const px = col.x - this.mouseX * (3 + col.depth * 8);
      const pyOffset = this.mouseY * (2 + col.depth * 4);

      // Subtle vertical laser filament behind foreground streams
      if (col.depth > 0.35) {
        const lineGrad = ctx.createLinearGradient(px, col.y + pyOffset, px, col.y + totalH + pyOffset);
        lineGrad.addColorStop(0, `rgba(255, 228, 230, ${(col.streakAlpha * 1.4).toFixed(3)})`);
        lineGrad.addColorStop(0.2, `rgba(220, 38, 38, ${col.streakAlpha.toFixed(3)})`);
        lineGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = lineGrad;
        ctx.fillRect(px - 0.5, col.y + pyOffset, 1, totalH);
      }

      ctx.font = `${col.fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;

      const len = col.chars.length;
      for (let j = 0; j < len; j++) {
        // Head is at top (col.y), trailing downward behind it as column rises upward
        const y = col.y + j * col.stepY + pyOffset;
        if (y < -15 || y > this.height + 15) continue;

        const fade = Math.pow(1 - j / len, 1.4);
        const a = fade * col.alpha * (1 + burst * 0.35);

        if (j === 0) {
          ctx.fillStyle = `rgba(255, 244, 245, ${Math.min(0.95, a * 2.0).toFixed(3)})`;
        } else if (j < 4 && col.depth > 0.5) {
          ctx.fillStyle = `rgba(254, 202, 202, ${Math.min(0.7, a * 1.35).toFixed(3)})`;
        } else {
          ctx.fillStyle = `rgba(220, 38, 38, ${Math.min(0.55, a).toFixed(3)})`;
        }

        ctx.fillText(col.chars[j], px, y);

        if (j === col.flareIdx && col.depth > 0.62) {
          this.drawPinpointGlint(ctx, px, y, 6 + col.depth * 8, Math.min(0.85, fade * 0.65 + burst * 0.15));
        }
      }
    }
  }
}
