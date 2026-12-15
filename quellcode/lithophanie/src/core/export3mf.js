// -*- coding: utf-8 -*-
// export3mf.js – Bambu-Studio-Projektdatei (.3mf) für den Bambu Lab P1S
//
// Übertragung von Modelle/_generator/lib/b3mf.py nach JavaScript – gleicher Aufbau, gleiche
// Regeln, damit die Dateien mit lib/verify3mf.py geprüft werden können:
//   [Content_Types].xml, _rels/.rels, 3D/3dmodel.model (Objekte als <components> + <build>),
//   3D/_rels/3dmodel.model.rels, 3D/Objects/object_N.model (Netze), Metadata/model_settings.config
//   (Teil -> Filament, Platten, Objekt-Einstellungen), Metadata/project_settings.config
//   (nur System-Presets), Metadata/slice_info.config, Metadata/plate_N.png.
//
// So lädt Bambu Studio die Einstellungen (geprüft im Quellcode, src/libslic3r und src/slic3r/GUI):
// - Nur wenn „Application“ mit „BambuStudio-“ beginnt, liest es mehr als die Geometrie (bbs_3mf.cpp).
// - project_settings.config nennt die System-Presets (Drucker, Prozess, Filamente). Jeder Wert, der
//   nicht in different_settings_to_system steht, wird beim Öffnen auf den Wert des System-Presets
//   gesetzt (Preset.cpp, update_non_diff_values_to_base_config) – deshalb genügt eine kurze Datei.
//   Reihenfolge der Liste: Prozess, je Filament, Drucker.
// - Objekt-Einstellungen in model_settings.config gelten nur für ihr Objekt; erlaubt sind die Schlüssel
//   aus PrintObjectConfig und PrintRegionConfig (PrintObject.cpp, apply_to_print_region_config).
// - APP_VERSION: 2.2.0.85 ist die erste öffentliche Fassung mit allen genutzten Einstellungen
//   („Slow down by height“). Neuere Bambu Studio öffnen die Datei ohne Rückfrage; ältere zeigen einen
//   Hinweis, dass die Datei aus einer neueren Fassung stammt.

import { ZipWriter } from './zip.js';

export const APP_VERSION = '02.02.00.85';
export const PRINTER = 'Bambu Lab P1S 0.4 nozzle';
export const PRINTER_MODEL = 'Bambu Lab P1S';
// Bambus Qualitätsprofil für P1S und X1C mit 0,4-mm-Düse: 0,12 mm, Außenwand 60 mm/s, Innenwand 150 mm/s,
// Füllung 180 mm/s, Beschleunigung 4.000 mm/s² (Außenwand 2.000). Die Halterung setzt per Objekt
// 0,20 mm und das Standard-Tempo (model.js, HOLDER_SETTINGS).
export const PROCESS = '0.12mm High Quality @BBL X1C';
export const BED = 256.0;
const PLATE_STRIDE = BED * 1.2;
const TOWER_POS = [200.0, 215.0];

export const FILAMENTS = {
  'PLA': ['Bambu PLA Basic @BBL X1C', 'GFA00', 'PLA'],
  'PLA-Matte': ['Bambu PLA Matte @BBL X1C', 'GFA01', 'PLA'],
  'PLA-Translucent': ['Bambu PLA Translucent @BBL X1C', 'GFA17', 'PLA'],
  'PETG-HF': ['Bambu PETG HF @BBL X1C', 'GFG02', 'PETG'],
  'PETG': ['Bambu PETG Basic @BBL X1C', 'GFG00', 'PETG'],
};

// ---------------------------------------------------------------- Spülvolumen
function hexRgb(c) { c = c.replace('#', ''); return [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); }

function rgbToHsv(r, g, b) {                          // wie Pythons colorsys
  const maxc = Math.max(r, g, b), minc = Math.min(r, g, b);
  const v = maxc;
  if (minc === maxc) return [0, 0, v];
  const rng = maxc - minc;
  const s = rng / maxc;
  const rc = (maxc - r) / rng, gc = (maxc - g) / rng, bc = (maxc - b) / rng;
  let h;
  if (r === maxc) h = bc - gc; else if (g === maxc) h = 2 + rc - bc; else h = 4 + gc - rc;
  h = (((h / 6) % 1) + 1) % 1;
  return [h, s, v];
}

export function flushVolume(src, dst, extra = 107, vmax = 900) {
  const [sr, sg, sb] = hexRgb(src).map(v => v / 255);
  const [dr, dg, db] = hexRgb(dst).map(v => v / 255);
  const [h1, s1, v1] = rgbToHsv(sr, sg, sb);
  const [h2, s2, v2] = rgbToHsv(dr, dg, db);
  const a1 = 2 * Math.PI * h1, a2 = 2 * Math.PI * h2;
  const dx = Math.cos(a1) * s1 * v1 - Math.cos(a2) * s2 * v2;
  const dy = Math.sin(a1) * s1 * v1 - Math.sin(a2) * s2 * v2;
  let hs = Math.min(1.2, Math.hypot(dx, dy));
  const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
  const l1 = lum(sr, sg, sb), l2 = lum(dr, dg, db);
  let lumi;
  if (l2 >= l1) lumi = Math.pow(l2 - l1, 0.7) * 560;
  else { lumi = (l1 - l2) * 80; hs = Math.min(0.67 * v2 + 0.33 * v1, hs); }
  const hsf = 230 * hs;
  let vol = Math.sqrt(hsf * hsf + lumi * lumi - 2 * hsf * lumi * Math.cos(120 * Math.PI / 180));
  vol = Math.max(vol, 60) + extra;
  return Math.trunc(Math.min(vol, vmax));
}

export function flushMatrix(colors) {
  const n = colors.length, out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push(i === j ? 0 : flushVolume(colors[i], colors[j]));
  return out;
}

// ---------------------------------------------------------------- XML-Bausteine
function fmt(v) {
  let s = v.toFixed(5);
  if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return (s === '-0' || s === '') ? '0' : s;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = (s) => esc(s).replace(/"/g, '&quot;');
const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');

const MODEL_NS = 'unit="millimeter" xml:lang="en-US" ' +
  'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" ' +
  'xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" ' +
  'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" ' +
  'requiredextensions="p"';

/** Netz-XML in Stücken (spart Speicher bei großen Lithophanien). V: Float32Array (xyz), F: Uint32Array */
function* meshXml(objId, uuid, V, F, c) {
  yield `  <object id="${objId}" p:UUID="${uuid}" type="model">\n   <mesh>\n    <vertices>\n`;
  const STEP = 20000;
  for (let s = 0; s < V.length; s += 3 * STEP) {
    let out = '';
    const e = Math.min(V.length, s + 3 * STEP);
    for (let i = s; i < e; i += 3) {
      out += `     <vertex x="${fmt(V[i] - c[0])}" y="${fmt(V[i + 1] - c[1])}" z="${fmt(V[i + 2] - c[2])}"/>\n`;
    }
    yield out;
  }
  yield '    </vertices>\n    <triangles>\n';
  for (let s = 0; s < F.length; s += 3 * STEP) {
    let out = '';
    const e = Math.min(F.length, s + 3 * STEP);
    for (let i = s; i < e; i += 3) out += `     <triangle v1="${F[i]}" v2="${F[i + 1]}" v3="${F[i + 2]}"/>\n`;
    yield out;
  }
  yield '    </triangles>\n   </mesh>\n  </object>\n';
}

export function plateOrigin(index, count) {
  const v = Math.sqrt(count);
  const r = Math.round(v);
  const cols = v > r ? r + 1 : r;
  const row = Math.floor(index / cols), col = index % cols;
  return [col * PLATE_STRIDE, -row * PLATE_STRIDE];
}

function meshBox(meshes) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const m of meshes) {
    const p = m.pos;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
  }
  return [x0, y0, z0, x1, y1, z1];
}

/** Objekte einer Platte nebeneinander anordnen (Mitte der Platte), wie proj.row(). */
export function arrangeRow(objects, gap = 8, center = BED / 2) {
  const boxes = objects.map(o => meshBox(o.parts.map(p => p.mesh)));
  const widths = boxes.map(b => b[3] - b[0]);
  const total = widths.reduce((s, w) => s + w, 0) + gap * (objects.length - 1);
  let x = center - total / 2;
  objects.forEach((o, i) => {
    if (o.x === undefined) o.x = x + widths[i] / 2;
    if (o.y === undefined) o.y = center;
    x += widths[i] + gap;
  });
  return objects;
}

/**
 * Schreibt das Projekt und liefert die 3MF als Uint8Array.
 * plates: [{name, objects: [{name, parts: [{name, mesh: {pos, idx}, filament}], settings, x, y}]}]
 * filaments: [{color: '#RRGGBB', label, kind: 'PLA'}]
 * thumbs: je Platte [png512 (Uint8Array), png128] oder null
 */
export async function write3mf({ title, plates, filaments, thumbs = null, description = '', process = {},
  bedType = 'Textured PEI Plate', designer = '3D-Druckservice Rostock' }) {
  const nFil = filaments.length;
  const today = new Date().toISOString().slice(0, 10);
  const zip = new ZipWriter();
  const files = [];                 // [name, source]
  for (const pl of plates) arrangeRow(pl.objects);

  let nextId = 1;
  const objects = [];
  plates.forEach((pl, pi) => {
    for (const o of pl.objects) {
      const pids = o.parts.map((_, k) => nextId + k);
      const oid = nextId + o.parts.length;
      nextId = oid + 1;
      const b = meshBox(o.parts.map(p => p.mesh));
      const c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
      objects.push({ pi, o, oid, pids, c, size: [b[3] - b[0], b[4] - b[1], b[5] - b[2]], zmin: b[2] });
    }
  });

  const stats = { objects: [], triangles: 0 };
  const rels = [], compXml = [], buildXml = [], cfgObjXml = [], assembleXml = [];
  const plateInst = plates.map(() => []);
  for (let k = 1; k <= objects.length; k++) {
    const { pi, o, oid, pids, c, size, zmin } = objects[k - 1];
    const sub = `3D/Objects/object_${k}.model`;
    rels.push(sub);
    const comps = [], partsCfg = [];
    let facesTotal = 0;
    const self = function* () {
      yield '<?xml version="1.0" encoding="UTF-8"?>\n';
      yield `<model ${MODEL_NS}>\n`;
      yield ' <metadata name="BambuStudio:3mfVersion">1</metadata>\n <resources>\n';
      for (let j = 0; j < o.parts.length; j++) {
        const p = o.parts[j], pid = pids[j];
        const uid = hex8(j + (k << 16));
        yield* meshXml(pid, uid + '-81cb-4c03-9d28-80fed5dfa1dc', p.mesh.pos, p.mesh.idx, c);
      }
      yield ' </resources>\n <build/>\n</model>\n';
    };
    for (let j = 0; j < o.parts.length; j++) {
      const p = o.parts[j], pid = pids[j];
      const nf = p.mesh.idx.length / 3;
      facesTotal += nf;
      const uid = hex8(j + (k << 16));
      comps.push(`    <component p:path="/${sub}" objectid="${pid}" p:UUID="${uid}-b206-40ff-9872-83e8017abed1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>\n`);
      partsCfg.push(
        `    <part id="${pid}" subtype="normal_part">\n` +
        `      <metadata key="name" value="${escA(p.name)}"/>\n` +
        '      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n' +
        `      <metadata key="source_file" value="${escA(title)}.3mf"/>\n` +
        `      <metadata key="source_object_id" value="${k - 1}"/>\n` +
        `      <metadata key="source_volume_id" value="${j}"/>\n` +
        '      <metadata key="source_offset_x" value="0"/>\n' +
        '      <metadata key="source_offset_y" value="0"/>\n' +
        '      <metadata key="source_offset_z" value="0"/>\n' +
        `      <metadata key="extruder" value="${p.filament | 0}"/>\n` +
        `      <mesh_stat face_count="${nf}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>\n` +
        '    </part>\n');
    }
    files.push([sub, self()]);
    stats.triangles += facesTotal;
    compXml.push(`  <object id="${oid}" p:UUID="${hex8(k)}-61cb-4c03-9d28-80fed5dfa1dc" type="model">\n   <components>\n` + comps.join('') + '   </components>\n  </object>\n');
    const [ox, oy] = plateOrigin(pi, plates.length);
    const tx = ox + o.x, ty = oy + o.y, tz = c[2] - zmin;
    const tr = `1 0 0 0 1 0 0 0 1 ${fmt(tx)} ${fmt(ty)} ${fmt(tz)}`;
    buildXml.push(`  <item objectid="${oid}" p:UUID="${hex8(oid)}-b1ec-4553-aec9-835e5b724bb4" transform="${tr}" printable="1"/>\n`);
    assembleXml.push(`   <assemble_item object_id="${oid}" instance_id="0" transform="${tr}" offset="0 0 0" />\n`);
    const extra = Object.entries(o.settings || {}).map(([kk, vv]) => `    <metadata key="${esc(kk)}" value="${esc(vv)}"/>\n`).join('');
    cfgObjXml.push(
      `  <object id="${oid}">\n` +
      `    <metadata key="name" value="${escA(o.name)}"/>\n` +
      `    <metadata key="extruder" value="${o.parts[0].filament | 0}"/>\n` + extra +
      `    <metadata face_count="${facesTotal}"/>\n` + partsCfg.join('') + '  </object>\n');
    plateInst[pi].push(oid);
    stats.objects.push({ plate: pi + 1, name: o.name, id: oid, parts: pids, size: size.map(s => Math.round(s * 100) / 100), pos: [tx, ty] });
  }

  // ---- 3D/3dmodel.model ----
  const meta = {
    'Application': `BambuStudio-${APP_VERSION}`,
    'BambuStudio:3mfVersion': '1',
    'Copyright': '', 'CreationDate': today, 'Description': description,
    'Designer': designer, 'DesignerCover': '', 'DesignerUserId': '',
    'License': '', 'ModificationDate': today, 'Origin': '',
    'ProfileCover': '', 'ProfileDescription': '', 'ProfileTitle': '', 'Title': title,
  };
  let root = '<?xml version="1.0" encoding="UTF-8"?>\n' + `<model ${MODEL_NS}>\n`;
  for (const [kk, vv] of Object.entries(meta)) root += ` <metadata name="${kk}">${esc(vv)}</metadata>\n`;
  root += ' <resources>\n' + compXml.join('') + ' </resources>\n';
  root += ' <build p:UUID="2c7c17d8-22b5-4d84-8835-1976022ea369">\n' + buildXml.join('') + ' </build>\n</model>\n';
  files.push(['3D/3dmodel.model', root]);

  files.push(['3D/_rels/3dmodel.model.rels',
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
    rels.map((r, i) => ` <Relationship Target="/${r}" Id="rel-${i + 1}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n`).join('') +
    '</Relationships>']);

  // ---- Metadata/model_settings.config ----
  let cfg = '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n' + cfgObjXml.join('');
  let ident = 100;
  plates.forEach((pl, pi) => {
    cfg += '  <plate>\n' +
      `    <metadata key="plater_id" value="${pi + 1}"/>\n` +
      `    <metadata key="plater_name" value="${escA(pl.name)}"/>\n` +
      '    <metadata key="locked" value="false"/>\n';
    if (thumbs && thumbs[pi]) cfg += `    <metadata key="thumbnail_file" value="Metadata/plate_${pi + 1}.png"/>\n`;
    for (const oid of plateInst[pi]) {
      ident++;
      cfg += '    <model_instance>\n' +
        `      <metadata key="object_id" value="${oid}"/>\n` +
        '      <metadata key="instance_id" value="0"/>\n' +
        `      <metadata key="identify_id" value="${ident}"/>\n` +
        '    </model_instance>\n';
    }
    cfg += '  </plate>\n';
  });
  cfg += '  <assemble>\n' + assembleXml.join('') + '  </assemble>\n</config>\n';
  files.push(['Metadata/model_settings.config', cfg]);

  // ---- Metadata/project_settings.config ----
  const colors = filaments.map(f => f.color.toUpperCase());
  const cat = filaments.map(f => FILAMENTS[f.kind || 'PLA']);
  const procKeys = Object.keys(process).filter(k => k !== 'enable_prime_tower');
  const diffKeys = ['enable_prime_tower', ...procKeys];
  const proj = {
    'from': 'project',
    'name': 'project_settings',
    'version': APP_VERSION,
    'printer_technology': 'FFF',
    'printer_settings_id': PRINTER,
    'printer_model': PRINTER_MODEL,
    'printer_variant': '0.4',
    'nozzle_diameter': ['0.4'],
    'print_settings_id': PROCESS,
    'filament_settings_id': cat.map(c => c[0]),
    'filament_ids': cat.map(c => c[1]),
    'filament_type': cat.map(c => c[2]),
    'filament_colour': colors,
    'filament_diameter': colors.map(() => '1.75'),
    'filament_extruder_variant': colors.map(() => 'Direct Drive Standard'),
    'filament_self_index': colors.map((_, i) => String(i + 1)),
    'filament_map': colors.map(() => '1'),
    'curr_bed_type': bedType,
    'enable_prime_tower': '1',
    'different_settings_to_system': [diffKeys.join(';'), ...new Array(nFil + 1).fill('')],
    'flush_multiplier': ['1'],
    'flush_volumes_vector': new Array(2 * nFil).fill('140'),
    'flush_volumes_matrix': flushMatrix(colors).map(String),
    'wipe_tower_x': plates.map(() => fmt(TOWER_POS[0])),
    'wipe_tower_y': plates.map(() => fmt(TOWER_POS[1])),
  };
  for (const [kk, vv] of Object.entries(process)) proj[kk] = Array.isArray(vv) ? vv.map(String) : String(vv);
  const sorted = {};
  for (const k of Object.keys(proj).sort()) sorted[k] = proj[k];
  files.push(['Metadata/project_settings.config', JSON.stringify(sorted, null, 4)]);

  files.push(['Metadata/slice_info.config',
    '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <header>\n' +
    '    <header_item key="X-BBL-Client-Type" value="slicer"/>\n' +
    `    <header_item key="X-BBL-Client-Version" value="${APP_VERSION}"/>\n` +
    '  </header>\n</config>\n']);

  // ---- Paket ----
  const hasThumb = !!(thumbs && thumbs[0]);
  let relRoot = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
    ' <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n';
  if (hasThumb) {
    relRoot += ' <Relationship Target="/Metadata/plate_1.png" Id="rel-2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/>\n' +
      ' <Relationship Target="/Metadata/plate_1.png" Id="rel-4" Type="http://schemas.bambulab.com/package/2021/cover-thumbnail-middle"/>\n' +
      ' <Relationship Target="/Metadata/plate_1_small.png" Id="rel-5" Type="http://schemas.bambulab.com/package/2021/cover-thumbnail-small"/>\n';
  }
  relRoot += '</Relationships>';
  const contentTypes = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n' +
    ' <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
    ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n' +
    ' <Default Extension="png" ContentType="image/png"/>\n' +
    ' <Default Extension="gcode" ContentType="text/x.gcode"/>\n' +
    '</Types>';

  await zip.add('[Content_Types].xml', contentTypes);
  await zip.add('_rels/.rels', relRoot);
  files.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  for (const [name, src] of files) await zip.add(name, src);
  if (thumbs) {
    for (let pi = 0; pi < thumbs.length; pi++) {
      const t = thumbs[pi];
      if (!t) continue;
      await zip.add(`Metadata/plate_${pi + 1}.png`, t[0], false);
      await zip.add(`Metadata/plate_${pi + 1}_small.png`, t[1], false);
    }
  }
  stats.filaments = filaments.map((f, i) => ({ slot: i + 1, color: f.color, label: f.label, preset: cat[i][0] }));
  stats.flushMatrix = flushMatrix(colors);
  return { bytes: zip.finish(), stats };
}

/** Wie proj.safe(): Umlaute ausschreiben, sonst nur A–Z, 0–9, . _ - */
export function safeName(s) {
  const gross = s.toUpperCase() === s;
  s = s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, gross ? 'SS' : 'ss')
    .replace(/Ä/g, gross ? 'AE' : 'Ae').replace(/Ö/g, gross ? 'OE' : 'Oe').replace(/Ü/g, gross ? 'UE' : 'Ue');
  return s.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'Lithophanie';
}
