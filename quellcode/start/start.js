// start.js – Startseite der internen Fassung: Knopf „Auftrag öffnen“ (auch Ziehen und Ablegen).
// Liest ZIP oder JSON, erkennt Stadtkarte oder Lithophanie und öffnet den passenden Generator mit dem
// Auftrag (Übergabe über IndexedDB, siehe gemeinsam/auftragsdatei.js).
import { readOrderFile, openInTool } from '../gemeinsam/auftragsdatei.js';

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
  const what = order.produkt === 'stadtkarte' ? 'Stadtkarte' : 'Lithophanie';
  const a = order.json.auftrag;
  msg(`${what}${a && a.nummer ? `, Kundenauftrag ${a.nummer}` : ''} – der Generator öffnet sich …`);
  try {
    await openInTool(order);
  } catch (e) {
    msg(`Dieser Browser erlaubt hier keine Übergabe an den Generator (${e.message || e}). Bitte „${what} erstellen“ öffnen und dort oben links „Auftrag öffnen“ wählen.`, true);
  }
}

$('#btn-auftrag').addEventListener('click', () => $('#auftrag-datei').click());
$('#auftrag-datei').addEventListener('change', (e) => { open(e.target.files[0]); e.target.value = ''; });
let depth = 0;
const zone = $('#auftrag');
window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; zone.classList.add('drop'); });
window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; zone.classList.remove('drop'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  depth = 0;
  zone.classList.remove('drop');
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) open(f);
});
