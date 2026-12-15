// lithophanie.js – Kundenversion der Lithophanie: Foto, Form, Größe, Halterung (mit Anzahl der LED-Teelichter)
// und Wunsch. Alles andere (Dicken, Rahmen, Helligkeit …) bleibt auf den Standardwerten und kann im internen
// Generator nach dem Öffnen des Auftrags geändert werden. Rechenkern, Vorschau und Projektdatei kommen
// aus der internen Fassung (lithophanie/src).
import Module from 'manifold-3d';
import { DEFAULTS, normalize, buildModel, HOLDERS, lightOptions, SLOWDOWN } from '../lithophanie/src/core/model.js';
import { CONTOURS } from '../lithophanie/src/core/shapes.js';
import { rgbaToGray, adjustImage, downscale } from '../lithophanie/src/core/image.js';
import { Viewer, NoViewer } from '../lithophanie/src/ui/viewer.js';
import { drawDemo } from '../lithophanie/src/ui/demo.js';
import {
  COLORS, readPhoto, notImageMessage, formatLabel, fittedSize, makeGrayCanvas, drawCrop, bindCropDrag, makeProject, settingsData, tick,
} from '../lithophanie/src/ui/werkzeug.js';
import {
  $, $$, esc, fmtNum, busy, bindBusy, toast, orderNumber, orderInfo, packOrder, download, showDone, bindWishCounter,
  renderSummary, zoomCamera, isMemoryError, runStart, runEnd, runCrashed, watchRuns,
} from './auftrag.js';
import { produkt } from '../gemeinsam/produkte.js';

const STORE = 'kunde.lithophanie.v1';
const RUN = 'kunde.lithophanie.laeuft';   // Vermerk „Berechnung läuft“ (auftrag.js, runStart)
const MEM_TIPP = 'Bitte wählen Sie eine kleinere Größe oder öffnen Sie die Seite an einem PC.';
const SIZES = {
  flach: [['S', 'Klein', 100], ['M', 'Mittel', 130], ['L', 'Groß', 170]],      // Breite
  bogen: [['S', 'Klein', 120], ['M', 'Mittel', 160], ['L', 'Groß', 200]],      // Breite abgewickelt
  zylinder: [['S', 'Klein', 80], ['M', 'Mittel', 100], ['L', 'Groß', 120]],    // Durchmesser
};
const HALTER = {
  standfuss: ['Standfuß', 'zum Hinstellen'],
  leuchtsockel: ['Leuchtsockel', 'mit LED-Teelichtern bis Ø 40 mm'],
  bogenfuss_licht: ['Bogenfuß mit Licht', 'mit LED-Teelichtern bis Ø 40 mm'],
  bogenfuss: ['Bogenfuß', 'zum Hinstellen'],
  lampensockel: ['Lampensockel', 'mit LED-Teelichtern bis Ø 40 mm'],
  keine: ['Ohne Halterung', 'nur das Leuchtbild'],
};
const FORMS = { flach: 'Flach', bogen: 'Gebogen', zylinder: 'Lampe' };
const WITH_LIGHT = ['leuchtsockel', 'bogenfuss_licht', 'lampensockel'];

const S = {
  p: null, size: 'M', gray0: null, gray: null, grayCanvas: null, cropGeom: null,
  srcName: 'Beispielmotiv', srcDataURL: null, srcPhoto: false, srcW: 0, srcH: 0,
  MF: null, viewer: null, model: null, holderCache: new Map(),
  light: { on: true, source: 'tealight', color: 'warm', exposure: 1 },
  busy: false,
  phase: 'gestalten', // 'gestalten' (Foto, Form, Größe, Halterung) oder 'ansehen' (3D-Modell, Wunsch, Auftrag abschicken)
};

const cm = (mm) => fmtNum(mm / 10, Math.abs(mm / 10 - Math.round(mm / 10)) < 0.05 ? 0 : 1);

// ------------------------------------------------------------------ Größe und Form
function sizeValue(shape, key) {
  return (SIZES[shape].find((x) => x[0] === key) || SIZES[shape][1])[2];
}

/** Parameter für Form und Größe; Höhe passend zum Foto. */
function sized(p, key) {
  const q = normalize({ ...p, ...(p.shape === 'zylinder' ? { diameter: sizeValue('zylinder', key) } : { width: sizeValue(p.shape, key) }) });
  return S.gray0 ? normalize({ ...q, ...fittedSize(q, S.gray0) }) : q;
}

function dimsText(p) {
  if (p.shape === 'zylinder') return `Ø ${cm(p.diameter)} cm, ${cm(p.height)} cm hoch`;
  if (p.shape === 'bogen') return `${cm(p.width)} × ${cm(p.height)} cm (abgewickelt)`;
  return `${cm(p.width)} × ${cm(p.height)} cm`;
}

function applySize() {
  S.p = sized(S.p, S.size);
  fixLights();
}

// ------------------------------------------------------------------ Foto
function setGraySource(gray, name, dataURL, photo = null) {
  S.gray0 = downscale(gray);
  S.srcName = name;
  S.srcDataURL = dataURL || null;
  S.srcPhoto = !!photo;
  S.srcW = photo ? photo.w : gray.w;
  S.srcH = photo ? photo.h : gray.h;
  $('#bsp').hidden = S.srcPhoto;
  $('#foto-titel').textContent = S.srcPhoto ? 'Anderes Foto wählen' : 'Foto auswählen';
  $('#foto-info').textContent = S.srcPhoto
    ? `${name} – ${photo.w} × ${photo.h} Pixel, ${formatLabel(photo.w, photo.h)}. Den Ausschnitt im Bild verschieben.`
    : 'Den Ausschnitt im Bild verschieben. Hell wird dünn, dunkel wird dick.';
}

function useDemo() {
  const c = drawDemo();
  const g = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  setGraySource(rgbaToGray(g.data, c.width, c.height), 'Beispielmotiv (Leuchtturm)', null);
}

async function loadPhoto(file) {
  if (!file) return;
  const name = file.name || 'Foto';
  busy('Foto wird gelesen', name, 0.4, null);
  try {
    const ph = await readPhoto(file);
    setGraySource(ph.gray, name, ph.dataURL, { w: ph.w, h: ph.h });
    S.p.image = { ...S.p.image, zoom: 1, panX: 0, panY: 0, rotate: 0, mirror: false };
    $('#zoom').value = 1;
    applySize();
    schedule({ image: true, model: true, frame: true });
    if (S.p.shape !== 'zylinder' && S.p.width < sizeValue(S.p.shape, S.size) - 1) {
      toast(`Das Foto ist sehr hoch – die Lithophanie wird ${cm(S.p.width)} cm breit, damit es ganz zu sehen ist.`, 7000);
    }
  } catch (e) {
    console.warn(e);
    toast(e.message && !/^(The source image|Failed|Load failed|EncodingError)/i.test(e.message) ? e.message : notImageMessage(name), 9000, true);
  } finally {
    busy(null);
  }
}

// ------------------------------------------------------------------ Aufbau und Vorschau
let pending = null, running = false;
function schedule(kind) {
  pending = { ...(pending || {}), ...kind };
  if (!running) requestAnimationFrame(run);
}

function effectiveLight() {
  const tea = S.model && S.model.info.hasTealight;
  return { ...S.light, source: tea ? S.light.source : 'uniform' };
}

async function run() {
  if (!pending) return;
  const k = pending; pending = null; running = true;
  runStart(RUN, { size: S.size });
  try {
    if (k.image) {
      S.gray = adjustImage(S.gray0, S.p.image);
      makeGrayCanvas(S);
    }
    if (k.image || k.model) {
      S.model = buildModel(S.p, S.gray, S.MF, { res: 0.3, maxCells: 140000, render: true, holderCache: S.holderCache });
      S.viewer.light = effectiveLight();
      S.viewer.setModel(S.model, { frame: !!k.frame });
      S.viewer.setLight(S.viewer.light, { skipTexture: true });
      drawCrop($('#crop'), S, { bg: '#1d2230' });
      render();
      // Steht die 3D-Ansicht schon offen (Modell war beim Umschalten noch nicht fertig), Zusammenfassung nachziehen
      if (S.phase === 'ansehen') renderSummary($('#zusammenfassung'), summary(S.p, S.model));
      store();
    }
  } catch (e) {
    console.error(e);
    if (isMemoryError(e)) toast(`Für diese Größe reicht der Arbeitsspeicher dieses Geräts nicht. ${MEM_TIPP}`, 15000, true);
    else toast('Die Vorschau ließ sich nicht berechnen: ' + e.message, 8000, true);
  }
  runEnd(RUN);
  running = false;
  if (pending) requestAnimationFrame(run);
}

function setLight(on) {
  S.light.on = on;
  $('#licht').setAttribute('aria-pressed', String(on));
  $('#licht-text').textContent = on ? 'Licht an' : 'Licht aus';
  $('#buehne').classList.toggle('dunkel', on);
  const h = $('#hinweis');
  h.innerHTML = `<span class="lang">${on ? 'Ziehen zum Drehen. So leuchtet Ihre Lithophanie mit Licht von hinten.' : 'Ziehen zum Drehen. Ohne Licht sehen Sie das Relief.'}</span><span class="kurz">${on ? 'Mit Licht von hinten' : 'Ohne Licht: das Relief'}</span>`;
  h.classList.remove('weg');
  clearTimeout(setLight.t);
  setLight.t = setTimeout(() => h.classList.add('weg'), 5000);
  S.viewer.setLight(effectiveLight());
}

// ------------------------------------------------------------------ Anzeige
function render() {
  const p = S.p;
  for (const b of $$('#formen .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === p.shape));
  $('#umrisse').hidden = p.shape !== 'flach';
  for (const b of $$('#umrisse .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === p.contour));
  $('#groessen').innerHTML = SIZES[p.shape].map(([k, name]) => {
    const q = k === S.size ? p : sized(p, k);
    return `<button type="button" class="opt" data-v="${k}" aria-pressed="${k === S.size}">${name}<small>${esc(dimsText(q))}</small></button>`;
  }).join('');
  $('#groesse-info').textContent = p.shape === 'zylinder' ? 'Die Höhe richtet sich nach Ihrem Foto (höchstens 16 cm).' : 'Die Höhe richtet sich nach dem Seitenverhältnis Ihres Fotos.';
  const hs = Object.keys(HOLDERS[p.shape]);
  $('#halter').innerHTML = hs.map((k) => {
    const [name, sub] = HALTER[k] || [HOLDERS[p.shape][k], ''];
    return `<button type="button" class="opt" data-v="${k}" aria-pressed="${k === p.holder}"><span>${esc(name)}<small>${esc(sub)}</small></span></button>`;
  }).join('');
  renderLights();
  $('#halter-farbe').hidden = p.holder === 'keine';
  const col = COLORS.find((c) => c.hex.toUpperCase() === p.holderColor.toUpperCase()) || COLORS[0];
  $('#farbe-name').textContent = col.label;
  for (const b of $$('#farben .swatch')) b.setAttribute('aria-pressed', String(b.dataset.hex.toUpperCase() === p.holderColor.toUpperCase()));
  $('#zoom').value = p.image.zoom;
  $('#fuss-was').textContent = `${p.shape === 'flach' ? (CONTOURS[p.contour] || '').replace(' (Fenster)', '') : FORMS[p.shape]}, ${dimsText(p)}`;
  $('#fuss-wo').textContent = p.holder === 'keine' ? 'ohne Halterung' : `${HALTER[p.holder][0]} in ${col.label}`;
}

/** Auswahl der Teelicht-Anzahl (nur Halterungen mit Licht): 1–4, Empfehlung markiert, was nicht passt, gesperrt. */
function renderLights() {
  const p = S.p;
  const opt = WITH_LIGHT.includes(p.holder) ? lightOptions(p) : null;
  $('#teelichter').hidden = !opt;
  if (!opt) return;
  const eff = p.lights || opt.auto;
  $('#tl-opts').innerHTML = [1, 2, 3, 4].map((n) => {
    const ok = !!opt.ok[n];
    const note = n === opt.auto ? 'empfohlen' : ok ? '' : 'passt nicht';
    return `<button type="button" class="opt" data-v="${n}" aria-pressed="${n === eff}"${ok ? '' : ` disabled title="${esc(opt.why[n] || '')}"`}>${n}<small>${note || '&nbsp;'}</small></button>`;
  }).join('');
  let h;
  if (!eff) h = 'Bitte wählen Sie, wie viele Teelichter in den Sockel sollen.';
  else if (p.shape === 'flach' && opt.len && opt.len[eff] > opt.len0 + 0.5) h = `Mit ${eff} Teelichtern wird der Sockel ${cm(opt.len[eff])} cm lang – breiter als das Bild.`;
  else if (eff < opt.auto) h = 'Weniger als empfohlen: Das Bild leuchtet schwächer.';
  else if (eff > opt.auto) h = 'Mehr als empfohlen: Das Bild leuchtet heller.';
  else h = 'Unsere Empfehlung für diese Größe.' + ([2, 3, 4].some((n) => n > eff && opt.ok[n]) ? ' Mehr Teelichter leuchten heller.' : '');
  const zu = [1, 2, 3, 4].find((n) => !opt.ok[n]);
  if (zu && opt.why[zu]) h += ' ' + opt.why[zu];
  $('#tl-hint').textContent = h;
}

/** Nach Änderungen an Form, Größe oder Halterung: passt die gewählte Anzahl nicht mehr, gilt wieder die Empfehlung. */
function fixLights() {
  const p = S.p;
  if (!p.lights || !WITH_LIGHT.includes(p.holder)) return;
  const opt = lightOptions(p);
  if (opt && !opt.ok[p.lights]) {
    toast(`${opt.why[p.lights] || 'So viele Teelichter passen hier nicht.'} Wir nehmen die Empfehlung (${opt.auto || 'keines'}).`, 6000);
    S.p.lights = 0;
  }
}

function store() {
  clearTimeout(store.t);
  store.t = setTimeout(() => {
    try { localStorage.setItem(STORE, JSON.stringify({ shape: S.p.shape, contour: S.p.contour, holder: S.p.holder, holderColor: S.p.holderColor, lights: S.p.lights, size: S.size })); } catch (e) { /* ohne Speicher */ }
  }, 300);
}

function restore() {
  let p = { ...DEFAULTS };
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s) {
      p = { ...p, shape: s.shape, contour: s.contour, holder: s.holder, lights: s.lights || 0 };
      const c = COLORS.find((x) => x.hex === s.holderColor);
      if (c) { p.holderColor = c.hex; p.holderColorName = c.file; }
      if (['S', 'M', 'L'].includes(s.size)) S.size = s.size;
    }
  } catch (e) { /* Standardwerte */ }
  S.p = normalize(p);
}

// ------------------------------------------------------------------ Auftrag abschicken
function summary(p, model) {
  const col = COLORS.find((c) => c.hex.toUpperCase() === p.holderColor.toUpperCase()) || COLORS[0];
  const n = model.lights.length;
  const form = p.shape === 'flach' ? `Flach, ${(CONTOURS[p.contour] || p.contour).replace(' (Fenster)', '')}` : p.shape === 'bogen' ? `Gebogen (${p.angle}°)` : 'Lampe (Zylinder)';
  let halter = p.holder === 'keine' ? 'ohne Halterung' : `${HALTER[p.holder][0]} in ${col.label}`;
  if (n) halter += `, ${n === 1 ? 'Mulde für ein LED-Teelicht' : `Mulden für ${n} LED-Teelichter`}`;
  return [
    ['Produkt', 'Lithophanie'],
    ['Foto', `${S.srcName} (${S.srcW} × ${S.srcH} Pixel)`],
    ['Form', form],
    ['Größe', dimsText(p)],
    ['Halterung', halter],
  ];
}

// ------------------------------------------------------------------ Gestalten → 3D-Ansicht → Auftrag abschicken
// Abschicken geht nur in der 3D-Ansicht. Dort lassen sich die Einstellungen nicht ändern, das Modell
// ist also immer das der aktuellen Wahl. Herunterladen lässt es sich nicht – erst „Auftrag abschicken“
// erzeugt die Druckdatei.
function showPhase() {
  const ansehen = S.phase === 'ansehen';
  document.body.classList.toggle('phase-pruefen', ansehen);
  $('#gestalten').hidden = ansehen;
  $('#pruefen').hidden = !ansehen;
  $('#btn-zurueck').hidden = !ansehen;
  $('#btn-weiter').textContent = ansehen ? 'Auftrag abschicken' : 'Weiter zur 3D-Ansicht';
  if (ansehen) {
    renderSummary($('#zusammenfassung'), summary(S.p, S.model));
    $('#pruefen').scrollTop = 0;
    if (window.matchMedia('(max-width: 980px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

/** „Weiter zur 3D-Ansicht“: nur mit eigenem Foto; Licht an, Modell in die Mitte. */
async function toView() {
  if (S.busy) return;
  if (!S.srcPhoto) {
    toast('Bitte laden Sie zuerst Ihr Foto.', 5000);
    $('#s-foto').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  // Modell der aktuellen Einstellungen abwarten (es wird nach jeder Änderung neu aufgebaut)
  for (let i = 0; i < 100 && (pending || running); i++) await new Promise((r) => setTimeout(r, 50));
  S.phase = 'ansehen';
  showPhase();
  setLight(true);
  S.viewer.frame();
}

function toDesign() {
  S.phase = 'gestalten';
  showPhase();
  setTimeout(() => drawCrop($('#crop'), S, { bg: '#1d2230' }), 30);
}

/** Zeilen „Drucken“ für LIESMICH.txt: wie man die Projektdatei öffnet und was darin eingestellt ist. */
function druckZeilen(model) {
  const pr = model.info.print;
  const out = [
    'Projektdatei in Bambu Studio mit Datei > Projekt öffnen laden (nicht importieren) -',
    'alle Druckeinstellungen sind hinterlegt, nichts anpassen.',
    `Platte 1: Lithophanie stehend in weißem PLA, Prozess „0.12mm High Quality“, nur Wände (${pr.walls} je Seite), ${pr.brim} mm Rand` + (pr.slowdown ? `, ab ${SLOWDOWN.startH / 10} cm Höhe langsamer.` : '.'),
  ];
  if (model.parts.length > 1) out.push('Halterung auf eigener Platte in der gewählten Farbe, 0,20 mm im Standard-Tempo.');
  out.push('Bei langen Drucken den oberen Glasdeckel abnehmen (Wärmestau im Gehäuse).');
  return out;
}

async function submit() {
  if (S.busy) return;
  if (S.phase !== 'ansehen' || !S.srcPhoto) { await toView(); return; }
  S.busy = true;
  const title = 'Auftrag wird abgeschickt';
  runStart(RUN, { size: S.size });
  try {
    busy(title, 'Lithophanie in Druckauflösung berechnen …', 0.15, null);
    await tick();
    const nummer = orderNumber(produkt('lithophanie').kuerzel);
    const p = normalize({ ...S.p, name: nummer });
    const model = buildModel(p, S.gray, S.MF, { res: p.res, maxCells: 500000, holderCache: S.holderCache });
    const mf = await makeProject(model, S.viewer, (t) => busy(title, t, 0.6));
    busy(title, 'Vorschaubild …', 0.85);
    await tick();
    const was = S.light.on;
    if (!was) setLight(true);
    const png = await S.viewer.snapshot(1200, 900);
    if (!was) setLight(false);
    const info = orderInfo(nummer, 'Lithophanie', $('#wunsch').value, summary(p, model));
    const json = JSON.stringify(settingsData(p, S.srcName, S.srcDataURL, info), null, 1);
    const pkg = packOrder(info, {
      mf, mfName: `${nummer}_Lithophanie.3mf`, json, png,
      mfWhat: 'druckfertiges Projekt für Bambu Studio (P1S, Filamente, Platten und alle Druckeinstellungen vorbelegt)',
      drucken: druckZeilen(model),
    });
    download(pkg.bytes, pkg.name);
    busy(null);
    showDone(info, png, pkg.name, toDesign);
  } catch (e) {
    console.error(e);
    if (isMemoryError(e)) toast(`Für diese Größe reicht der Arbeitsspeicher dieses Geräts nicht. ${MEM_TIPP}`, 15000, true);
    else toast(`Der Auftrag ließ sich nicht abschicken (${e.message || e}).`, 9000, true);
  } finally {
    runEnd(RUN);
    S.busy = false;
    busy(null);
  }
}

// ------------------------------------------------------------------ Start
function bind() {
  $('#btn-foto').addEventListener('click', () => $('#datei').click());
  $('#datei').addEventListener('change', (e) => { loadPhoto(e.target.files[0]); e.target.value = ''; });
  let depth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; $('#drop').hidden = false; });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('#drop').hidden = true; } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault(); depth = 0; $('#drop').hidden = true;
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadPhoto(f);
  });
  bindCropDrag($('#crop'), S, () => schedule({ model: true }), (z) => { $('#zoom').value = z; });
  $('#zoom').addEventListener('input', (e) => { S.p.image.zoom = Number(e.target.value); schedule({ model: true }); });
  $('#btn-drehen').addEventListener('click', () => {
    S.p.image.rotate = ((S.p.image.rotate || 0) + 1) % 4;
    S.p.image.panX = S.p.image.panY = 0;
    applySize();
    schedule({ image: true, model: true, frame: true });
  });
  $('#formen').addEventListener('click', (e) => {
    const b = e.target.closest('.opt');
    if (!b || b.dataset.v === S.p.shape) return;
    S.p.shape = b.dataset.v;
    S.p.holder = Object.keys(HOLDERS[S.p.shape])[0];
    S.p.lights = 0;   // neue Form: wieder die Empfehlung
    applySize();
    schedule({ model: true, frame: true });
  });
  $('#umrisse').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.p.contour = b.dataset.v;
    applySize();
    schedule({ model: true, frame: true });
  });
  $('#groessen').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.size = b.dataset.v;
    applySize();
    schedule({ model: true, frame: true });
  });
  $('#halter').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    S.p.holder = b.dataset.v;
    S.p = normalize(S.p);
    fixLights();
    schedule({ model: true, frame: true });
  });
  $('#tl-opts').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b || b.disabled) return;
    S.p.lights = Number(b.dataset.v);
    S.p = normalize(S.p);
    renderLights();
    schedule({ model: true });
  });
  $('#farben').innerHTML = COLORS.map((c) => `<button type="button" class="swatch" data-hex="${c.hex}" title="${c.label}" aria-label="${c.label}" style="--c:${c.hex}"></button>`).join('');
  $('#farben').addEventListener('click', (e) => {
    const b = e.target.closest('.swatch'); if (!b) return;
    const c = COLORS.find((x) => x.hex === b.dataset.hex);
    S.p.holderColor = c.hex; S.p.holderColorName = c.file;
    if (S.model) { S.model.p.holderColor = c.hex; S.viewer.holderMat.color.set(c.hex); S.viewer.request(); }
    render(); store();
  });
  $('#licht').addEventListener('click', () => setLight(!S.light.on));
  $('#view3d').addEventListener('pointerdown', () => $('#hinweis').classList.add('weg'), { once: true });
  $('#vorn').addEventListener('click', () => S.viewer.front());
  $('#btn-weiter').addEventListener('click', () => (S.phase === 'ansehen' ? submit() : toView()));
  $('#btn-zurueck').addEventListener('click', toDesign);
  $('#zurueck-oben').addEventListener('click', toDesign);
  const zoom = (f) => { if (S.viewer.camera) { zoomCamera(S.viewer.camera, S.viewer.controls, f); S.viewer.request(); } };
  $('#zoom-rein').addEventListener('click', () => zoom(0.8));
  $('#zoom-raus').addEventListener('click', () => zoom(1.25));
  bindWishCounter($('#wunsch'), $('#wunsch-n'));
  bindBusy();
  window.addEventListener('resize', () => drawCrop($('#crop'), S, { bg: '#1d2230' }));
}

async function main() {
  restore();
  try {
    S.viewer = new Viewer($('#view3d'));
  } catch (e) {
    S.viewer = new NoViewer();
    $('#hinweis').textContent = 'Ihr Browser zeigt keine 3D-Vorschau (WebGL ist aus). Gestalten und Abschicken funktioniert trotzdem.';
  }
  busy('Einen Moment', 'Der Rechenkern wird geladen …', 0.3, null);
  try {
    const b64 = $('#manifold-wasm').textContent.trim();
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    S.MF = await Module({ wasmBinary: bin, locateFile: () => 'manifold.wasm' });
    S.MF.setup();
  } catch (e) {
    console.error(e);
    busy(null);
    toast('Der Rechenkern ließ sich nicht laden: ' + e.message, 15000, true);
    return;
  }
  bind();
  useDemo();
  applySize();
  S.viewer.setLight(S.light);
  schedule({ image: true, model: true, frame: true });
  busy(null);
  showPhase();
  // Wurde die Seite beim letzten Mal mitten in der Berechnung beendet (meist: Arbeitsspeicher voll)?
  watchRuns(RUN, () => (running || S.busy ? { size: S.size } : null));
  if (runCrashed(RUN)) toast(`Die letzte Berechnung ist nicht fertig geworden – vermutlich hat der Arbeitsspeicher dieses Geräts nicht gereicht. ${MEM_TIPP}`, 20000, true);
  window.__kunde = { S, submit, toView, toDesign, loadPhoto, setLight };
}

window.addEventListener('DOMContentLoaded', main);
