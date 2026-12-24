// lithophanie.js – Kundenversion der Lithophanie: Foto, Form, Größe, Halterung (mit Anzahl der LED-Teelichter)
// und Wunsch. Alles andere (Dicken, Rahmen, Helligkeit …) bleibt auf den Standardwerten und kann im internen
// Generator nach dem Öffnen des Auftrags geändert werden. Rechenkern, Vorschau und Projektdatei kommen
// aus der internen Fassung (lithophanie/src).
import Module from 'manifold-3d';
import { DEFAULTS, normalize, buildModel, HOLDERS, lightOptions, SLOWDOWN, forNewPhoto, TALL_LIGHT, tooTallForTealight } from '../lithophanie/src/core/model.js';
import { FRAMES, LED } from '../lithophanie/src/core/rahmen.js';
import { CONTOURS } from '../lithophanie/src/core/shapes.js';
import { rgbaToGray, downscale, LIFT } from '../lithophanie/src/core/image.js';
import { Viewer, NoViewer } from '../lithophanie/src/ui/viewer.js';
import { drawDemo } from '../lithophanie/src/ui/demo.js';
import {
  COLORS, readPhoto, notImageMessage, formatLabel, fittedSize, sizeForRatio, updatePhoto, finalPhoto, holdPhoto, drawCrop, bindCropDrag, makeProject, settingsData, tick,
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
// Neues ist immer in beiden Fassungen zu sehen, auch vor dem Testdruck (Finn, 24.12.2026). Soll der Bilderrahmen für
// LED-Leuchtplatten oder die Lampe zum Start doch fehlen, hier false setzen (bei der Lampe auch den Text der Kachel in
// gemeinsam/produkte.js kürzen).
const RAHMEN_ZEIGEN = true, LAMPE_ZEIGEN = true;
const HALTER = {
  standfuss: ['Standfuß', 'zum Hinstellen'],
  leuchtsockel: ['Leuchtsockel', 'mit LED-Teelichtern bis Ø 40 mm'],
  bilderrahmen: ['Bilderrahmen', 'für LED-Leuchtplatten von Bambu (nicht enthalten)'],
  bogenfuss_licht: ['Bogenfuß mit Licht', 'mit LED-Teelichtern bis Ø 40 mm'],
  bogenfuss: ['Bogenfuß', 'zum Hinstellen'],
  lampensockel: ['Lampensockel und Deckel', 'mit LED-Teelichtern bis Ø 40 mm, Deckel in Weiß'],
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
  rahmen: RAHMEN_ZEIGEN, lampe: LAMPE_ZEIGEN,
  ratio: null,        // Seitenverhältnis eines aufgezogenen Ausschnitts (null = ganzes Foto)
  phase: 'gestalten', // 'gestalten' (Foto, Form, Größe, Halterung) oder 'ansehen' (3D-Modell, Wunsch, Auftrag abschicken)
};

const cm = (mm) => fmtNum(mm / 10, Math.abs(mm / 10 - Math.round(mm / 10)) < 0.05 ? 0 : 1);

// ------------------------------------------------------------------ Größe und Form
const imRahmen = (p) => p.holder === 'bilderrahmen';
/** Größen zur Auswahl: [Kürzel, Name] – im Bilderrahmen die drei Rahmengrößen. */
const sizesOf = (p) => (imRahmen(p) ? Object.entries(FRAMES).map(([k, f]) => [k, f.name]) : SIZES[p.shape]);
/** Ist das (gedrehte) Foto oder der aufgezogene Ausschnitt breiter als hoch? Dann hängt der Bilderrahmen quer. */
const photoIsWide = (p) => { const g = S.gray0; return S.ratio ? S.ratio > 1 : !!g && ((p.image.rotate || 0) % 2 === 1 ? g.h > g.w : g.w > g.h); };

function sizeValue(shape, key) {
  return (SIZES[shape].find((x) => x[0] === key) || SIZES[shape][1])[2];
}

/** Parameter für Form und Größe; Höhe passend zum Foto oder zum aufgezogenen Ausschnitt. */
function sized(p, key) {
  if (imRahmen(p)) return normalize({ ...p, rahmen: key, quer: photoIsWide(p) });
  const q = normalize({ ...p, ...(p.shape === 'zylinder' ? { diameter: sizeValue('zylinder', key) } : { width: sizeValue(p.shape, key) }) });
  return S.gray0 ? normalize({ ...q, ...fittedSize(q, S.gray0, S.ratio) }) : q;
}

function dimsText(p) {
  if (imRahmen(p)) return `${cm(p.width)} × ${cm(p.height)} cm`;
  if (p.shape === 'zylinder') return `Ø ${cm(p.diameter)} cm, ${cm(p.height)} cm hoch`;
  if (p.shape === 'bogen') return `${cm(p.width)} × ${cm(p.height)} cm (abgewickelt)`;
  return `${cm(p.width)} × ${cm(p.height)} cm`;
}

function applySize() {
  S.p = sized(S.p, S.size);
  fixLights();
}

/** Halterung wechseln. Der Bilderrahmen gibt Umriss, Maße und Rand vor, danach gelten wieder die Standardwerte. */
function setHolder(h) {
  const was = imRahmen(S.p);
  S.p.holder = h;
  if (was && h !== 'bilderrahmen') Object.assign(S.p, { frameW: DEFAULTS.frameW, frameT: DEFAULTS.frameT });
  S.p = normalize(S.p);
  if (was || imRahmen(S.p)) applySize(); else fixLights();
}

// ------------------------------------------------------------------ Foto
function setGraySource(gray, name, dataURL, photo = null) {
  S.gray0 = downscale(gray);
  S.srcName = name;
  S.srcDataURL = dataURL || null;
  S.srcPhoto = !!photo;
  S.srcW = photo ? photo.w : gray.w;
  S.srcH = photo ? photo.h : gray.h;
  S.ratio = null;
  $('#rechte').checked = false;       // die Bestätigung gilt nur für dieses Foto
  $('#bsp').hidden = S.srcPhoto;
  $('#foto-titel').textContent = S.srcPhoto ? 'Anderes Foto wählen' : 'Foto auswählen';
  $('#foto-info').textContent = S.srcPhoto
    ? `${name} – ${photo.w} × ${photo.h} Pixel, ${formatLabel(photo.w, photo.h)}. Ziehen Sie einen Rahmen über das Foto, um nur einen Teil zu zeigen. An den Ecken und Kanten lässt er sich anpassen.`
    : 'Ziehen Sie einen Rahmen über das Bild, um nur einen Teil zu zeigen. Hell wird dünn, dunkel wird dick.';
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
    S.p = forNewPhoto(S.p);
    S.p.image = { ...S.p.image, zoom: 1, panX: 0, panY: 0, rotate: 0, mirror: false };
    $('#zoom').value = 1;
    applySize();
    schedule({ image: true, model: true, frame: true });
    if (S.p.shape !== 'zylinder' && !imRahmen(S.p) && S.p.width < sizeValue(S.p.shape, S.size) - 1) {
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
  const own = S.model && S.model.info.light;
  return { ...S.light, source: own ? S.light.source : 'uniform', color: own && own.led ? LED.color : S.light.color };
}

async function run() {
  if (!pending) return;
  const k = pending; pending = null; running = true;
  runStart(RUN, { size: S.size });
  try {
    if (k.image || k.model) {
      updatePhoto(S);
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
  for (const b of $$('#formen .opt')) { b.setAttribute('aria-pressed', String(b.dataset.v === p.shape)); b.hidden = b.dataset.v === 'zylinder' && !S.lampe; }
  $('#formen').style.setProperty('--n', S.lampe ? 3 : 2);
  $('#umrisse').hidden = p.shape !== 'flach';
  for (const b of $$('#umrisse .opt')) b.setAttribute('aria-pressed', String(b.dataset.v === p.contour));
  $('#groessen').innerHTML = sizesOf(p).map(([k, name]) => {
    const q = k === S.size ? p : sized(p, k);
    return `<button type="button" class="opt" data-v="${k}" aria-pressed="${k === S.size}">${name}<small>${esc(dimsText(q))}</small></button>`;
  }).join('');
  $('#groesse-info').textContent = imRahmen(p) ? 'Der Bilderrahmen hat feste Größen. Den Ausschnitt können Sie im Foto verschieben.' : p.shape === 'zylinder' ? `${p.repeats > 1 ? `Ihr Foto ist ${p.repeats}-mal ringsum zu sehen, damit man es von jeder Seite ganz sieht.` : 'Ihr Foto läuft einmal rund um die Lampe.'} Die Höhe richtet sich nach dem Foto.` : 'Die Höhe richtet sich nach dem Seitenverhältnis Ihres Fotos.';
  const hs = Object.keys(HOLDERS[p.shape]).filter((k) => k !== 'bilderrahmen' || S.rahmen);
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
  $('#btn-ganz').hidden = !S.ratio && Math.abs(p.image.zoom - 1) < 0.005 && !p.image.panX && !p.image.panY;
  const hell = liftNote();
  $('#hell-info').textContent = hell; $('#hell-info').hidden = !hell;
  $('#fuss-was').textContent = `${p.shape === 'flach' ? (CONTOURS[p.contour] || '').replace(' (Fenster)', '') : FORMS[p.shape]}, ${dimsText(p)}`;
  $('#fuss-wo').textContent = p.holder === 'keine' ? 'ohne Halterung' : `${HALTER[p.holder][0].replace(' und Deckel', '')} in ${col.label}`;
}

/** Dunkle Fotos hellt der Rechenkern von selbst auf; war es viel, sagt es ein kurzer Satz. */
const strongLift = () => { const t = S.gray && S.gray.tone; return S.srcPhoto && !!t && t.lifted && t.after - t.before >= LIFT.strong; };
function liftNote() {
  if (!strongLift()) return '';
  const t = S.gray.tone;
  return t.before < 0.12 || t.after < LIFT.target - 0.04
    ? 'Ihr Foto ist sehr dunkel. Wir haben es aufgehellt, ein helleres Foto wirkt im Licht aber besser.'
    : 'Ihr Foto ist recht dunkel. Wir haben es aufgehellt, damit es im Licht gut zu erkennen ist.';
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
  if (tooTallForTealight(p)) h += p.shape === 'zylinder' ? '' : ` Bei ${cm(p.height)} cm Höhe leuchtet das Bild oben etwas schwächer, bis ${cm(TALL_LIGHT)} cm ist es gleichmäßiger.`;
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
      p = { ...p, shape: s.shape === 'zylinder' && !S.lampe ? 'flach' : s.shape, contour: s.contour, holder: s.holder === 'bilderrahmen' && !S.rahmen ? 'standfuss' : s.holder, lights: s.lights || 0 };
      const c = COLORS.find((x) => x.hex === s.holderColor);
      if (c) { p.holderColor = c.hex; p.holderColorName = c.file; }
      if (['S', 'M', 'L'].includes(s.size)) S.size = s.size;
    }
  } catch (e) { /* Standardwerte */ }
  S.p = normalize(forNewPhoto(normalize(p)));      // beim Start liegt das Beispielmotiv im Bild
}

// ------------------------------------------------------------------ Auftrag abschicken
function summary(p, model) {
  const col = COLORS.find((c) => c.hex.toUpperCase() === p.holderColor.toUpperCase()) || COLORS[0];
  const n = model.lights.length;
  const form = p.shape === 'flach' ? `Flach, ${(CONTOURS[p.contour] || p.contour).replace(' (Fenster)', '')}` : p.shape === 'bogen' ? `Gebogen (${p.angle}°)` : `Lampe${p.repeats > 1 ? `, Foto ${p.repeats}-mal ringsum` : ''}`;
  let halter = p.holder === 'keine' ? 'ohne Halterung' : p.holder === 'lampensockel' ? `Lampensockel in ${col.label}, Deckel in Weiß` : `${HALTER[p.holder][0]} in ${col.label}`;
  if (imRahmen(p)) halter += `, ${p.width === p.height ? 'quadratisch' : p.quer ? 'quer' : 'hoch'}, mit Fuß und Aufhänger, ohne Leuchtplatten`;
  if (n) halter += `, ${n === 1 ? 'Platz für ein LED-Teelicht' : `Platz für ${n} LED-Teelichter`}`;
  if (model.info.ledMark) halter += ', „NUR LED“ eingeprägt';
  return [
    ['Produkt', 'Lithophanie'],
    ['Foto', `${S.srcName} (${S.srcW} × ${S.srcH} Pixel)${strongLift() ? ', aufgehellt' : ''}`],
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
  if (model.info.frame) out.push('Bilderrahmen: Lichtkasten in Weiß auf Platte 2, die übrigen Teile in der gewählten Farbe, 0,20 mm im Standard-Tempo.');
  else if (model.parts.length > 1) out.push(`Halterung auf eigener Platte in der gewählten Farbe, 0,20 mm im Standard-Tempo.${model.parts.some((q) => q.key === 'deckel') ? ' Deckel der Lampe in Weiß auf Platte 3.' : ''}`);
  out.push('Bei langen Drucken den oberen Glasdeckel abnehmen (Wärmestau im Gehäuse).');
  return out;
}

async function submit() {
  if (S.busy) return;
  if (S.phase !== 'ansehen' || !S.srcPhoto) { await toView(); return; }
  if (!$('#rechte').checked) {
    $('#s-rechte').classList.add('fehlt');
    toast('Bitte bestätigen Sie noch, dass Sie die Rechte an diesem Foto haben.', 6000);
    $('#s-rechte').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('#rechte').focus({ preventScroll: true });
    return;
  }
  S.busy = true;
  const title = 'Auftrag wird abgeschickt';
  runStart(RUN, { size: S.size });
  try {
    busy(title, 'Lithophanie in Druckauflösung berechnen …', 0.15, null);
    await tick();
    const nummer = orderNumber(produkt('lithophanie').kuerzel);
    const p = normalize({ ...S.p, name: nummer });
    const model = buildModel(p, finalPhoto(S), S.MF, { res: p.res, maxCells: 500000, holderCache: S.holderCache });
    const mf = await makeProject(model, S.viewer, (t) => busy(title, t, 0.6));
    busy(title, 'Vorschaubild …', 0.85);
    await tick();
    const was = S.light.on;
    if (!was) setLight(true);
    const png = await S.viewer.snapshot(1200, 900);
    if (!was) setLight(false);
    const now = new Date(), rights = { bestaetigt: true, text: 'Ich habe die Rechte an diesem Foto', foto: S.srcName, am: now.toISOString() };
    const rows = [...summary(p, model), ['Rechte am Foto', `vom Kunden bestätigt am ${now.toLocaleDateString('de-DE')} um ${now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`]];
    const info = { ...orderInfo(nummer, 'Lithophanie', $('#wunsch').value, rows), bildrechte: rights };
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
  const crop = () => drawCrop($('#crop'), S, { bg: '#1d2230' });
  bindCropDrag($('#crop'), S, () => schedule({ model: true }), (z) => { $('#zoom').value = z; }, {
    draw: crop,
    resize: (ratio) => { S.ratio = ratio; applySize(); schedule({ frame: true }); },
    label: (ratio) => dimsText(normalize({ ...S.p, ...sizeForRatio(sized(S.p, S.size), ratio) })).replace(' (abgewickelt)', ''),
  });
  $('#btn-ganz').addEventListener('click', () => {
    S.ratio = null;
    Object.assign(S.p.image, { zoom: 1, panX: 0, panY: 0 });
    applySize();
    schedule({ model: true, frame: true });
  });
  const hold = holdPhoto(S, () => schedule({ model: true }));
  $('#zoom').addEventListener('input', (e) => { hold.start(); S.p.image.zoom = Number(e.target.value); schedule({ model: true }); });
  $('#zoom').addEventListener('change', hold.end);
  $('#btn-drehen').addEventListener('click', () => {
    S.p.image.rotate = ((S.p.image.rotate || 0) + 1) % 4;
    S.p.image.panX = S.p.image.panY = 0;
    if (S.ratio) { S.ratio = null; S.p.image.zoom = 1; }      // gedrehtes Foto: wieder ganz zeigen
    applySize();
    schedule({ image: true, model: true, frame: true });
  });
  $('#formen').addEventListener('click', (e) => {
    const b = e.target.closest('.opt');
    if (!b || b.dataset.v === S.p.shape) return;
    if (imRahmen(S.p)) setHolder('standfuss');
    S.p.shape = b.dataset.v;
    S.p.holder = Object.keys(HOLDERS[S.p.shape])[0];
    S.p.lights = 0;   // neue Form: wieder die Empfehlung
    applySize();
    schedule({ model: true, frame: true });
  });
  $('#umrisse').addEventListener('click', (e) => {
    const b = e.target.closest('.opt'); if (!b) return;
    if (imRahmen(S.p) && b.dataset.v !== 'rechteck') {
      setHolder('standfuss');
      toast('Den Bilderrahmen gibt es nur für rechteckige Bilder. Wir haben den Standfuß gewählt.', 6000);
    }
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
    setHolder(b.dataset.v);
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
  $('#rechte').addEventListener('change', () => $('#s-rechte').classList.remove('fehlt'));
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
  window.__kunde = { S, submit, toView, toDesign, loadPhoto, setLight, rahmen: (an) => { S.rahmen = an; render(); }, lampe: (an) => { S.lampe = an; render(); } };      // rahmen() und lampe(): nur für die Tests
}

window.addEventListener('DOMContentLoaded', main);
