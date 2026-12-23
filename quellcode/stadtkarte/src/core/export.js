// export.js – Prüfbericht, STL-Einzelteile und Bambu-Projekt aus dem Bauergebnis.
import { zipSync, strToU8 } from 'fflate';
import * as G from './geo.js';
import { meshCheck, flushMatrix, fixDegenerates, plateDensity, SWAP_SECONDS, START_SECONDS, TOWER } from './checks.js';
import { writeSTL } from './stl.js';
import { writeProject } from './b3mf.js';
import { PRINT_SETTINGS } from './druck.js';

export function safeName(s) {
  const gross = s.toUpperCase() === s;
  s = s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, gross ? 'SS' : 'ss')
    .replace(/Ä/g, gross ? 'AE' : 'Ae').replace(/Ö/g, gross ? 'OE' : 'Oe').replace(/Ü/g, gross ? 'UE' : 'Ue');
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
}

export function cleanArrays(m) {
  const a = G.meshArrays(m);
  a.flipped = fixDegenerates(a.positions, a.indices);
  return a;
}

/** Netze aller Teile berechnen (einmal je Bauergebnis). */
export function meshesOf(result) {
  if (result._meshes) return result._meshes;
  const cache = new Map();
  for (const pl of result.plates) {
    for (const o of pl.objects) {
      for (const p of o.parts) {
        if (!cache.has(p.mesh)) cache.set(p.mesh, cleanArrays(p.mesh));
        p.arrays = cache.get(p.mesh);
      }
    }
  }
  for (const a of result.assembled || []) {
    if (!cache.has(a.mesh)) cache.set(a.mesh, cleanArrays(a.mesh));
    a.arrays = cache.get(a.mesh);
  }
  result._meshes = cache;
  return cache;
}

/**
 * Prüfbericht: Netze, Überschneidungen, Filamente, Platten, Richtwerte.
 * opt.generator: Name im Bericht (Standard Stadtkarten-Generator; die Topografie nutzt denselben Bericht).
 */
export function makeReport(result, opt = {}) {
  meshesOf(result);
  const p = result.params;
  const fils = p.filaments;
  const issues = [];
  const plates = [];
  for (const [pi, pl] of result.plates.entries()) {
    const pr = { index: pi + 1, name: pl.name, objects: [], primeTower: pl.primeTower, towerBlocked: !!pl.towerBlocked, tower: pl.tower, towerPos: pl.towerPos, towerFoot: pl.towerFoot, towerGap: pl.towerGap, swaps: pl.swaps.swaps, maxColorsInLayer: pl.swaps.maxColorsInLayer };
    const volByFil = {};
    let height = 0;
    for (const o of pl.objects) {
      const orep = { name: o.name, size: [o.bbox[3] - o.bbox[0], o.bbox[4] - o.bbox[1], o.bbox[5] - o.bbox[2]].map((v) => Math.round(v * 10) / 10), pos: [Math.round(o.x * 10) / 10, Math.round(o.y * 10) / 10], parts: [] };
      height = Math.max(height, o.bbox[5]);
      let sum = 0;
      for (const part of o.parts) {
        const c = meshCheck(part.arrays.positions, part.arrays.indices);
        const vol = G.vol3(part.mesh);
        sum += vol;
        volByFil[part.slot] = (volByFil[part.slot] || 0) + vol;
        const r = { name: part.name, filament: part.slot, volume_cm3: Math.round(vol / 10) / 100, triangles: c.triangles, bodies: c.bodies, openEdges: c.openEdges, dupEdges: c.dupEdges, invertedBodies: c.invertedBodies, slivers: c.slivers, degenerate: c.degenerate };
        orep.parts.push(r);
        if (c.openEdges || c.dupEdges) issues.push(`${o.name}/${part.name}: Netz nicht geschlossen`);
        if (c.invertedBodies) issues.push(`${o.name}/${part.name}: Körper mit nach innen zeigenden Flächen`);
        if (c.slivers) issues.push(`${o.name}/${part.name}: ${c.slivers} Splitterkörper`);
        if (vol <= 0) issues.push(`${o.name}/${part.name}: Volumen <= 0`);
        if (part.slot < 1 || part.slot > fils.length) issues.push(`${o.name}/${part.name}: Filament ${part.slot} existiert nicht`);
      }
      if (o.parts.length > 1) {
        // Teile nacheinander vereinigen (kleinste zuerst), nicht in einem Zug: Die Sammelvereinigung
        // fasst Teile, deren Hüllquader sich nur berühren (Sockel, Land, Rahmen …), ungeprüft zusammen
        // und verlor dabei in einer echten Karte (Rostock, 15.12.2026) 0,8 mm³ – das meldete der
        // Prüfbericht fälschlich als Überschneidung. Nacheinander stimmt das Volumen (und ist schneller).
        // Seit 3.2 wird jeder Schritt sofort ausgerechnet (numTri): Sonst macht Manifold am Ende doch wieder
        // eine Sammelvereinigung daraus (Innsbruck, 22.12.2026: ein Hausteil von 0,75 mm³ fehlte).
        const list = o.parts.map((q) => q.mesh).filter((m) => !m.isEmpty()).sort((a, b) => a.numTri() - b.numTri());
        let u = list[0] || G.empty3();
        for (const m of list.slice(1)) {
          const next = G.track(u.add(m));
          next.numTri();
          if (u !== list[0]) G.free(u);
          u = next;
        }
        const uv = G.vol3(u);
        o.union = u;
        orep.volume_cm3 = Math.round(uv / 10) / 100;
        orep.overlap_mm3 = Math.round((sum - uv) * 1000) / 1000;
        if (Math.abs(uv - sum) > 0.5) { // DIAG nur Teststand
          const L = o.parts.filter((q) => !q.mesh.isEmpty()), out = [];
          for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
            const I = L[i].mesh.intersect(L[j].mesh), U = L[i].mesh.add(L[j].mesh);
            U.numTri(); const a = I.volume(), b = L[i].mesh.volume() + L[j].mesh.volume() - U.volume();
            const bb = I.isEmpty() ? null : I.boundingBox();
            out.push(`${L[i].name} × ${L[j].name}: Schnitt ${a.toFixed(3)}, Summe − Vereinigung ${b.toFixed(3)}, Körper ${U.decompose().length}${bb ? ` bei ${[...bb.min, ...bb.max].map((v) => v.toFixed(1)).join(' ')}` : ''}`);
            I.delete(); U.delete();
          }
          orep.diag = { sum, uv, teile: L.map((q) => [q.name, +q.mesh.volume().toFixed(3), q.mesh.tolerance ? q.mesh.tolerance() : null, q.mesh.numTri(), q.mesh.decompose().length]), paare: out };
        }
        if (Math.abs(uv - sum) > 0.5) issues.push(`${o.name}: Teile überschneiden sich (${((sum - uv) / 1000).toFixed(3)} cm³)`);
      } else {
        orep.volume_cm3 = Math.round(sum / 10) / 100;
      }
      pr.objects.push(orep);
    }
    pr.height = Math.round(height * 10) / 10;
    pr.layers = Math.ceil(height / 0.2 - 1e-6);
    pr.volumeByFilament_cm3 = Object.fromEntries(Object.entries(volByFil).map(([k, v]) => [k, Math.round(v / 10) / 100]));
    const flush = flushMatrix(fils.map((f) => f.color));
    // Dichte der Filamente auf dieser Platte (PLA Matte 1,32, PLA Basic 1,26 …), nach Volumen gewichtet
    const dens = plateDensity(fils, volByFil);
    pr.density = Math.round(dens * 1000) / 1000;
    pr.purge_g = Math.round(pl.swaps.purgeMM3 * dens * 1e-3 * 10) / 10;
    // Richtwerte, kalibriert am PrusaSlicer-Testschnitt (p1s_pruefprofil.ini, 15 % Füllung):
    // Material = Dichte × (0,236 × Volumen + 0,554 mm × Oberfläche), Zeit aus Volumen, Oberfläche, Schichten
    let V = 0, SA = 0;
    for (const o of pl.objects) {
      const arr = o.union ? (o.unionArrays || (o.unionArrays = cleanArrays(o.union))) : o.parts[0].arrays;
      V += o.parts.reduce((s2, q) => s2 + G.vol3(q.mesh), 0);
      // Säulenfugen (Gebäude, Geländestufen) schließt der Slicer – ihre Wände zählen nicht
      const sa = surfaceArea(arr);
      SA += Math.max(sa * 0.5, sa + o.parts.reduce((s2, q) => s2 + (q.saCorr || 0), 0));
    }
    pr.surface_mm2 = Math.round(SA);
    pr.model_g = Math.round(dens * 1e-3 * (0.2362 * V + 0.5535 * SA));
    pr.tower_g = pl.primeTower && pl.tower ? pl.tower.g : 0;
    pr.material_g = Math.round(pr.model_g + pr.purge_g + pr.tower_g);
    const printS = Math.max(0, -0.01443 * V + 0.1434 * SA + 5.27 * pr.layers);
    pr.time_s = Math.round(START_SECONDS + printS + pl.swaps.swaps * SWAP_SECONDS + (pl.primeTower && pl.tower ? pl.tower.s : 0));
    pr.flushMatrix = flush;
    plates.push(pr);
  }
  return {
    generator: opt.generator || 'Stadtkarten-Generator', version: result.meta.version, created: new Date().toISOString(),
    title: p.name, scale: `1:${result.meta.ratio}`, meta: result.meta,
    filaments: fils.map((f, i) => ({ slot: i + 1, color: f.color, label: f.label, kind: f.kind || 'PLA' })),
    plates, warnings: result.warnings, issues,
  };
}

function surfaceArea(a) {
  const P = a.positions, I = a.indices;
  let s = 0;
  for (let t = 0; t < I.length; t += 3) {
    const i0 = I[t] * 3, i1 = I[t + 1] * 3, i2 = I[t + 2] * 3;
    const ux = P[i1] - P[i0], uy = P[i1 + 1] - P[i0 + 1], uz = P[i1 + 2] - P[i0 + 2];
    const vx = P[i2] - P[i0], vy = P[i2 + 1] - P[i0 + 1], vz = P[i2 + 2] - P[i0 + 2];
    s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return s;
}

/** STL-Einzelteile (Objektkoordinaten, Unterkante z = 0) und einfarbige Komplettdateien. */
export function makeStlFiles(result) {
  meshesOf(result);
  const out = {};
  const fils = result.params.filaments;
  for (const pl of result.plates) {
    for (const o of pl.objects) {
      const z0 = o.bbox[2];
      for (const part of o.parts) {
        const lab = fils[part.slot - 1] ? fils[part.slot - 1].label : 'F' + part.slot;
        const name = `${safeName(o.name)}__${safeName(part.name)}__F${part.slot}-${safeName(lab)}.stl`;
        out[name] = writeSTL([{ ...part.arrays, offset: [0, 0, -z0] }]);
      }
      if (o.parts.length > 1) {
        const u = o.union || (o.union = G.union3(o.parts.map((q) => q.mesh)));
        const a = o.unionArrays || (o.unionArrays = cleanArrays(u));
        out[`${safeName(o.name)}__komplett_einfarbig.stl`] = writeSTL([{ ...a, offset: [0, 0, -z0] }]);
      }
    }
  }
  return out;
}

export function zipFiles(files, level = 6) {
  const z = {};
  for (const [k, v] of Object.entries(files)) z[k] = typeof v === 'string' ? strToU8(v) : v;
  return zipSync(z, { level });
}

/**
 * Bambu-Studio-Projekt. thumbs: [[png512, png128]] je Platte oder null.
 * opt.title, opt.description: Titel und Beschreibung im Projekt (Standard: Stadtkarte …).
 */
export function make3mf(result, thumbs = null, opt = {}) {
  meshesOf(result);
  const p = result.params;
  // Zusammenbau-Ansicht von Bambu Studio: Teile der weiteren Platten an die Karte setzen – den Rahmen um die
  // Kartenplatte, Standfüße bzw. Ständer an ihre Unterkante. Lägen sie dort auf ihrer eigenen Platte (weit
  // weg), meldet Bambu Studio „Isolierte Objekte erkannt … näher an den Hauptkörper bewegen“.
  const main = result.plates[0].objects[0];
  const mainH = main.bbox[4] - main.bbox[1];
  const plates = result.plates.map((pl, pi) => {
    const xs = pl.objects.map((o) => o.x), ys = pl.objects.map((o) => o.y);
    const pcx = (Math.min(...xs) + Math.max(...xs)) / 2, pcy = (Math.min(...ys) + Math.max(...ys)) / 2;
    return {
      name: pl.name,
      tower: pl.towerPos ? [pl.towerPos[0], pl.towerPos[1]] : null,
      objects: pl.objects.map((o) => {
        let assemble = null;
        if (pi > 0) {
          const foot = o.parts.every((q) => q.key === 'foot');
          const oh = o.bbox[4] - o.bbox[1];
          assemble = foot ? [main.x + (o.x - pcx), main.y - mainH / 2 + oh / 2 + (o.y - pcy)] : [main.x, main.y];
        }
        return {
          name: o.name, x: o.x, y: o.y, assemble, settings: PRINT_SETTINGS,
          parts: o.parts.map((q) => ({ name: q.name, slot: q.slot, positions: q.arrays.positions, indices: q.arrays.indices })),
        };
      }),
    };
  });
  const anyTower = result.plates.some((pl) => pl.primeTower);
  // schmaler Turm ohne Rippen (model.js, layoutPlate): Rippenwand aus und Breite gelten für das ganze Projekt
  const narrow = result.plates.some((pl) => pl.primeTower && pl.tower && pl.tower.narrow);
  const process = { enable_prime_tower: anyTower ? '1' : '0' };
  if (narrow) Object.assign(process, { prime_tower_rib_wall: '0', prime_tower_width: String(TOWER.narrow) });
  const title = opt.title || `Stadtkarte ${p.name || ''}`.trim();
  const desc = opt.description || `3D-Stadtkarte ${p.name || ''} – Maßstab 1:${result.meta.ratio}, Kartendaten © OpenStreetMap-Mitwirkende (ODbL)${result.meta.credit ? `, ${result.meta.credit}` : ''}`;
  return writeProject({
    title, plates, thumbs, description: desc,
    filaments: p.filaments.map((f) => ({ color: f.color, label: f.label, kind: f.kind || 'PLA' })),
    process,
  });
}
