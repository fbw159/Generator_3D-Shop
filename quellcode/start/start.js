// start.js – Startseite der internen Fassung: „Auftrag öffnen“ (großer Kasten, Knopf in der Kopfzeile,
// Ziehen und Ablegen). Liest ZIP oder JSON, erkennt den zuständigen Generator (Liste in produkte.js) und
// öffnet ihn mit dem Auftrag (Übergabe über IndexedDB, siehe gemeinsam/auftragsdatei.js).
import { readOrderFile, openInTool, productName } from '../gemeinsam/auftragsdatei.js';

const $ = (s) => document.querySelector(s);

function msg(text, bad = false) {
  const el = $('#auftrag-meldung');
  el.textContent = text || '';
  el.classList.toggle('bad', !!bad);
  el.hidden = !text;
}

async function open(file) {
  if (!file) return;
  msg(`»${file.name}« wird gelesen …`);
  let order;
  try {
    order = await readOrderFile(file);
  } catch (e) {
    msg('Der Auftrag ließ sich nicht öffnen: ' + e.message + '.', true);
    return;
  }
  const what = productName(order.produkt);
  const a = order.json.auftrag;
  msg(`${what}${a && a.nummer ? `, Kundenauftrag ${a.nummer}` : ''} – der Generator öffnet sich …`);
  try {
    await openInTool(order);
  } catch (e) {
    msg(`Dieser Browser erlaubt hier keine Übergabe an den Generator (${e.message || e}). Bitte oben „${what}“ öffnen und dort „Auftrag öffnen“ wählen.`, true);
  }
}

// großer Kasten und Knopf in der Kopfzeile
$('#btn-auftrag').addEventListener('click', () => $('#auftrag-datei').click());
$('#auftrag-datei').addEventListener('change', (e) => { open(e.target.files[0]); e.target.value = ''; });
const kopf = $('#auftraglink'), kopfDatei = $('#auftraglink-datei');
if (kopf && kopfDatei) {
  kopf.addEventListener('click', () => kopfDatei.click());
  kopfDatei.addEventListener('change', (e) => { open(e.target.files[0]); e.target.value = ''; });
}

let depth = 0;
const zone = $('#auftrag');
window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; zone.classList.add('drop-an'); });
window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; zone.classList.remove('drop-an'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  depth = 0;
  zone.classList.remove('drop-an');
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) open(f);
});
