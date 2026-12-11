// -*- coding: utf-8 -*-
// stl.js – binäre STL-Datei aus {pos, idx}

export function stlBinary(mesh, header = 'Lithophanie-Generator 3D-Druckservice Rostock') {
  const { pos, idx } = mesh;
  const nt = idx.length / 3;
  const buf = new ArrayBuffer(84 + nt * 50);
  const u8 = new Uint8Array(buf);
  for (let i = 0; i < Math.min(80, header.length); i++) u8[i] = header.charCodeAt(i) & 0x7f;
  const dv = new DataView(buf);
  dv.setUint32(80, nt, true);
  let o = 84;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
    dv.setFloat32(o + 12, pos[a], true); dv.setFloat32(o + 16, pos[a + 1], true); dv.setFloat32(o + 20, pos[a + 2], true);
    dv.setFloat32(o + 24, pos[b], true); dv.setFloat32(o + 28, pos[b + 1], true); dv.setFloat32(o + 32, pos[b + 2], true);
    dv.setFloat32(o + 36, pos[c], true); dv.setFloat32(o + 40, pos[c + 1], true); dv.setFloat32(o + 44, pos[c + 2], true);
    dv.setUint16(o + 48, 0, true);
    o += 50;
  }
  return u8;
}
