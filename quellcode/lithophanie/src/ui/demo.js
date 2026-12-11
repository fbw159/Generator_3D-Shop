// Beispielmotiv: Leuchtturm an der Küste in der Abenddämmerung (eigene Zeichnung, frei verwendbar).
// Starke Helligkeitsunterschiede – zeigt gut, was eine Lithophanie kann.

export function drawDemo(w = 1200, h = 900) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const hy = h * 0.63;                       // Horizont

  // Himmel
  const sky = g.createLinearGradient(0, 0, 0, hy);
  sky.addColorStop(0, '#16213a');
  sky.addColorStop(0.45, '#56698f');
  sky.addColorStop(0.8, '#c9b8a6');
  sky.addColorStop(1, '#f5dfb8');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, hy + 2);

  // Sonne mit Schein
  const sx = w * 0.71, sy = hy - h * 0.035, sr = w * 0.052;
  let rg = g.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * 6);
  rg.addColorStop(0, 'rgba(255,246,224,0.9)');
  rg.addColorStop(0.35, 'rgba(255,236,200,0.35)');
  rg.addColorStop(1, 'rgba(255,236,200,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, w, hy);
  g.fillStyle = '#fffaf0';
  g.beginPath(); g.arc(sx, sy, sr, 0, Math.PI * 2); g.fill();

  // Wolkenbänder
  const cloud = (x, y, rx, ry, a) => {
    const cg = g.createRadialGradient(x, y, 1, x, y, rx);
    cg.addColorStop(0, `rgba(40,52,80,${a})`);
    cg.addColorStop(1, 'rgba(40,52,80,0)');
    g.save(); g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y);
    g.fillStyle = cg; g.beginPath(); g.arc(x, y, rx, 0, Math.PI * 2); g.fill(); g.restore();
  };
  cloud(w * 0.18, h * 0.16, w * 0.22, h * 0.035, 0.55);
  cloud(w * 0.55, h * 0.22, w * 0.28, h * 0.03, 0.45);
  cloud(w * 0.86, h * 0.12, w * 0.2, h * 0.03, 0.5);
  cloud(w * 0.42, h * 0.40, w * 0.25, h * 0.02, 0.3);

  // Meer
  const seaBottom = h * 0.86;
  const sea = g.createLinearGradient(0, hy, 0, seaBottom);
  sea.addColorStop(0, '#9aa6b8');
  sea.addColorStop(0.25, '#5c6c86');
  sea.addColorStop(1, '#25324a');
  g.fillStyle = sea;
  g.fillRect(0, hy, w, seaBottom - hy);
  // Glitzern unter der Sonne
  g.strokeStyle = 'rgba(255,244,220,0.85)';
  for (let k = 0; k < 46; k++) {
    const y = hy + 4 + k * k * 0.11 + k * 2.2;
    if (y > seaBottom) break;
    const spread = 18 + k * 4.2;
    const len = Math.max(6, 70 - k * 1.2);
    g.lineWidth = 1.2 + k * 0.08;
    g.globalAlpha = Math.max(0.08, 0.95 - k * 0.022);
    const x = sx + Math.sin(k * 7.3) * spread;
    g.beginPath(); g.moveTo(x - len / 2, y); g.lineTo(x + len / 2, y); g.stroke();
  }
  g.globalAlpha = 1;
  // Wellenlinien
  g.strokeStyle = 'rgba(210,222,238,0.35)';
  g.lineWidth = 1.5;
  for (let k = 0; k < 14; k++) {
    const y = hy + 18 + k * 14 + k * k * 0.6;
    g.beginPath();
    for (let x = 0; x <= w; x += 12) {
      const yy = y + Math.sin(x * 0.035 + k * 1.7) * (1.5 + k * 0.25);
      if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
    }
    g.stroke();
  }

  // Segelboot am Horizont
  g.fillStyle = '#1d2638';
  const bx = w * 0.88, by = hy + 6;
  g.beginPath(); g.moveTo(bx - 26, by); g.lineTo(bx + 26, by); g.lineTo(bx + 18, by + 8); g.lineTo(bx - 18, by + 8); g.fill();
  g.beginPath(); g.moveTo(bx - 2, by - 2); g.lineTo(bx - 2, by - 62); g.lineTo(bx - 30, by - 4); g.fill();
  g.beginPath(); g.moveTo(bx + 2, by - 2); g.lineTo(bx + 2, by - 54); g.lineTo(bx + 24, by - 4); g.fill();

  // Düne
  const dune = g.createLinearGradient(0, h * 0.74, 0, h);
  dune.addColorStop(0, '#e2cf9f');
  dune.addColorStop(1, '#7c6641');
  g.fillStyle = dune;
  g.beginPath();
  g.moveTo(0, h * 0.78);
  g.bezierCurveTo(w * 0.15, h * 0.73, w * 0.32, h * 0.74, w * 0.46, h * 0.81);
  g.bezierCurveTo(w * 0.62, h * 0.88, w * 0.82, h * 0.84, w, h * 0.87);
  g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill();
  // Strandhafer
  g.strokeStyle = 'rgba(52,44,30,0.85)';
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 140; k++) {
    const x = rnd() * w * 0.55;
    const base = h * 0.78 - Math.sin((x / w) * 6) * 8 + rnd() * 30;
    const len = 26 + rnd() * 46;
    const bend = (rnd() - 0.3) * 26;
    g.lineWidth = 1 + rnd() * 1.6;
    g.beginPath(); g.moveTo(x, base);
    g.quadraticCurveTo(x + bend * 0.4, base - len * 0.6, x + bend, base - len); g.stroke();
  }

  // Leuchtturm
  const lx = w * 0.25, base = h * 0.775, top = h * 0.215;
  const bw = w * 0.085, tw = w * 0.056;
  const at = (t) => [lx - (bw + (tw - bw) * t) / 2, lx + (bw + (tw - bw) * t) / 2];
  const bands = 5;
  for (let k = 0; k < bands; k++) {
    const t0 = k / bands, t1 = (k + 1) / bands;
    const y0 = base + (top - base) * t0, y1 = base + (top - base) * t1;
    const [a0, b0] = at(t0), [a1, b1] = at(t1);
    const lg = g.createLinearGradient(a0, 0, b0, 0);
    if (k % 2 === 0) { lg.addColorStop(0, '#4a1c1a'); lg.addColorStop(0.55, '#8c3a33'); lg.addColorStop(1, '#3b1514'); }
    else { lg.addColorStop(0, '#b9b4ab'); lg.addColorStop(0.5, '#fbf8f1'); lg.addColorStop(1, '#9d978c'); }
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(a0, y0); g.lineTo(b0, y0); g.lineTo(b1, y1); g.lineTo(a1, y1); g.closePath(); g.fill();
  }
  // Fenster
  g.fillStyle = '#1b1e26';
  for (let k = 1; k < 4; k++) {
    const y = base + (top - base) * (k / 4.3);
    g.fillRect(lx - 5, y - 11, 10, 18);
  }
  // Galerie und Laterne
  const gy = top;
  g.fillStyle = '#1d2230';
  g.fillRect(lx - tw * 0.85, gy - 10, tw * 1.7, 12);
  for (let k = -3; k <= 3; k++) g.fillRect(lx + k * tw * 0.26 - 1.5, gy - 30, 3, 22);
  g.fillRect(lx - tw * 0.85, gy - 32, tw * 1.7, 4);
  const lanternTop = gy - 82;
  g.fillStyle = '#20263a';
  g.fillRect(lx - tw * 0.42, lanternTop, tw * 0.84, 50);
  // Licht
  const lgx = lx, lgy = lanternTop + 25;
  rg = g.createRadialGradient(lgx, lgy, 2, lgx, lgy, 120);
  rg.addColorStop(0, 'rgba(255,250,230,1)');
  rg.addColorStop(0.15, 'rgba(255,240,200,0.75)');
  rg.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = rg;
  g.beginPath(); g.arc(lgx, lgy, 120, 0, Math.PI * 2); g.fill();
  // Lichtkegel
  const beam = g.createLinearGradient(lgx, lgy, w * 0.95, lgy);
  beam.addColorStop(0, 'rgba(255,246,220,0.55)');
  beam.addColorStop(1, 'rgba(255,246,220,0)');
  g.fillStyle = beam;
  g.beginPath(); g.moveTo(lgx, lgy - 6); g.lineTo(w * 0.98, lgy - 90); g.lineTo(w * 0.98, lgy + 50); g.lineTo(lgx, lgy + 6); g.closePath(); g.fill();
  g.fillStyle = '#fffaf0';
  g.fillRect(lx - tw * 0.28, lanternTop + 8, tw * 0.56, 34);
  // Dach
  g.fillStyle = '#141824';
  g.beginPath();
  g.moveTo(lx - tw * 0.55, lanternTop + 2);
  g.quadraticCurveTo(lx, lanternTop - 46, lx + tw * 0.55, lanternTop + 2);
  g.closePath(); g.fill();
  g.fillRect(lx - 2, lanternTop - 56, 4, 18);

  // Möwen
  g.strokeStyle = '#141a28';
  g.lineWidth = 3;
  const gull = (x, y, s) => {
    g.beginPath();
    g.moveTo(x - s, y - s * 0.2);
    g.quadraticCurveTo(x - s * 0.5, y - s * 0.6, x, y);
    g.quadraticCurveTo(x + s * 0.5, y - s * 0.6, x + s, y - s * 0.2);
    g.stroke();
  };
  gull(w * 0.47, h * 0.27, 20); gull(w * 0.53, h * 0.31, 14); gull(w * 0.58, h * 0.25, 11); gull(w * 0.40, h * 0.34, 9);
  return c;
}
