// produkte.js – die Liste der Generatoren. Sie bestimmt für beide Fassungen (intern und Kundenversion):
// Startseiten-Kacheln, Navigation in der Kopfzeile, Auftragsnummern und welcher Generator eine
// Auftragsdatei öffnet. Wie die Seiten gebaut werden, steht in build.mjs (BAU, gleiche id).
//
// Neuen Generator hinzufügen (so kam in 3.1 die Topografie dazu, id 'topografie'):
//   1. Rechenkern und interne Oberfläche in quellcode/<id>/ (wie stadtkarte/, topografie/ oder lithophanie/),
//      Kundenoberfläche in quellcode/kunde/<id>.html und .js
//   2. hier einen Eintrag anlegen (id, Namen, Datei, Kürzel, app, erkennen, Texte, Bild)
//   3. in build.mjs unter BAU.<id> angeben, wie die beiden Seiten gebaut werden
//   4. node build.mjs – Startseiten, Kopfzeilen und „Auftrag öffnen“ kennen ihn dann automatisch
//
// Kundenversion: kunde.aktiv = false blendet einen Generator dort aus – Kachel, Navigation, Seite und die Nennung auf
// der Startseite entfallen, intern bleibt er. Gedacht für Produkte, die erst später in den Shop kommen (die
// Topografie ist laut Treffen vom 21.12.2026 „Phase 2“). Danach neu bauen: node build.mjs --kunde <ziel>.
// kunde.mehrzahl, kunde.beschreibung und kunde.wahl stehen in Titel, Beschreibung und Ablauf der Kunden-Startseite;
// kunde.nav ist der Name in der Navigation der Kundenversion (fehlt er, gilt name).
export const PRODUKTE = [
  {
    id: 'lithophanie',
    name: 'Lithophanie',               // Navigation in der Kopfzeile
    datei: 'lithophanie.html',
    kuerzel: 'LI',                     // Auftragsnummer LI-JJMMTT-XXXX
    app: 'Lithophanie-Generator',      // Kennung in auftrag.json / einstellungen.json
    erkennen: (j) => ['flach', 'bogen', 'zylinder'].includes(j.params.shape) || typeof j.image === 'string',
    kunde: {
      aktiv: true,
      mehrzahl: 'Lithophanien', beschreibung: 'Ihr Leuchtbild aus einem Foto', wahl: 'Foto',
      titel: 'Lithophanie',
      text: 'Ihr Foto als Leuchtbild – flach, gebogen oder als kleine Lampe. Im Gegenlicht erscheint das Motiv in feinen Graustufen.',
      knopf: 'Lithophanie gestalten',
    },
    intern: {
      titel: 'Lithophanie',
      text: 'Fotos werden zu Bildern, die im Gegenlicht leuchten.',
      punkte: ['flach (sechs Umrisse), gebogen oder als Zylinder-Lampe', 'passende Halterung, LED-Teelicht auf einer Säule in halber Bildhöhe', 'dunkle Fotos werden von selbst aufgehellt', 'läuft offline, die Fotos bleiben auf dem Rechner'],
      knopf: 'Lithophanie erstellen',
    },
    bild: `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
  <defs>
    <radialGradient id="litho-glow" cx="50%" cy="78%" r="62%"><stop offset="0" stop-color="#ffc46a" stop-opacity=".62"/><stop offset=".42" stop-color="#ff9b38" stop-opacity=".2"/><stop offset="1" stop-color="#0b0f18" stop-opacity="0"/></radialGradient>
    <linearGradient id="litho-licht" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff4d2"/><stop offset=".55" stop-color="#f8d58f"/><stop offset="1" stop-color="#e7a650"/></linearGradient>
  </defs>
  <rect width="320" height="200" fill="#0b0f18"/>
  <ellipse cx="160" cy="160" rx="170" ry="120" fill="url(#litho-glow)"/>
  <rect x="106" y="30" width="108" height="122" rx="3" fill="url(#litho-licht)" stroke="#7a5326" stroke-width="5"/>
  <g fill="#7f5122">
    <path d="M151 140 154.5 80h11l3.5 60z" opacity=".5"/>
    <path d="M152.5 70h15v10h-15z" opacity=".72"/>
    <path d="M150 70 160 61l10 9z" opacity=".72"/>
    <path d="M154.5 98h11v6h-11zM153.4 118h13.2v6h-13.2z" opacity=".35"/>
    <path d="M109 133q13-7 26 0t26 0 26 0 26 0V150H109z" opacity=".34"/>
    <path d="M170 74 211 62v18z" opacity=".12"/>
  </g>
  <path d="M92 150h136l-9 19H101z" fill="#0078bf"/>
  <ellipse cx="160" cy="159" rx="14" ry="3.4" fill="#ffd27a"/>
</svg>`,
  },
  {
    id: 'stadtkarte',
    name: 'Stadtkarte',
    datei: 'stadtkarte.html',
    kuerzel: 'SK',
    app: 'Stadtkarten-Generator',
    erkennen: (j) => (j.params.groundWidth != null || !!j.params.center) && !j.params.relief && !j.params.zones,
    kunde: {
      aktiv: true,
      mehrzahl: '3D-Stadtkarten', beschreibung: 'eine 3D-Stadtkarte Ihres Lieblingsortes', wahl: 'Ort',
      titel: '3D-Stadtkarte',
      text: 'Ihr Lieblingsort als Relief mit Rahmen und Beschriftung – vom Viertel bis zur ganzen Stadt, auf Wunsch mit Herz.',
      knopf: 'Stadtkarte gestalten',
    },
    intern: {
      titel: 'Stadtkarte',
      etikett: 'mit Laserscan',
      text: '3D-Karten von Städten und Orten – Ausschnitt, Form, Rahmen, Schrift und Farben frei wählbar.',
      punkte: [
        'Straßen, Wasser und Grün aus OpenStreetMap (weltweit)',
        'Laserscan: amtliche 3D-Gebäude in Deutschland, der Schweiz, den Niederlanden und Frankreich, vermessene Häuser z. B. in Österreich, Südtirol, Tschechien, Norwegen, Großbritannien und Spanien',
        'Standardfarben Weiß, Marineblau, Schwarz und Grün (PLA Matte)',
      ],
      knopf: 'Stadtkarte erstellen',
    },
    bild: `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
  <defs><clipPath id="stadt-innen"><rect x="-66" y="-66" width="132" height="132"/></clipPath></defs>
  <rect width="320" height="200" fill="#dfe8ee"/>
  <g transform="translate(160 106) rotate(-7)">
    <rect x="-84" y="-84" width="168" height="168" rx="4" fill="#16202a" opacity=".16" transform="translate(5 9)"/>
    <rect x="-84" y="-84" width="168" height="168" rx="4" fill="#ffffff"/>
    <g clip-path="url(#stadt-innen)">
      <rect x="-66" y="-66" width="132" height="132" fill="#f6f7f8"/>
      <path d="M-70 26C-40 8-20 44 8 30S48 6 70 16V70H-70Z" fill="#0078bf"/>
      <path d="M22-66h44v30H22z" fill="#61c680"/>
      <g fill="none" stroke="#16191c" stroke-width="3.2" stroke-linecap="round"><path d="M-70-18H70M-14-70V24M-70-52 70 2"/></g>
      <g fill="#ffffff" stroke="#b9c3ca" stroke-width="1.2">
        <path d="M-58-10h14v10h-14zM-40-10h12v14h-12zM-58 4h10v8h-10zM-4-10h12v12h-12zM12-10h16v9h-16zM-4 6h9v9h-9zM34-10h10v14h-10zM-58-44h11v15h-11zM-40-40h14v10h-14zM2-44h12v12h-12zM-36-62h12v9h-12z"/>
      </g>
      <path d="M-26-33c-3.4-3.6-9.4-1.2-9.4 3.4 0 4.8 6.6 8.6 9.4 11.6 2.8-3 9.4-6.8 9.4-11.6 0-4.6-6-7-9.4-3.4z" fill="#16191c" transform="translate(28 4)"/>
    </g>
    <text x="0" y="-70.5" text-anchor="middle" font-family="Archivo Black, sans-serif" font-size="12" fill="#16191c" letter-spacing=".6">ROSTOCK</text>
    <text x="0" y="79" text-anchor="middle" font-family="Archivo Black, sans-serif" font-size="7.5" fill="#16191c" letter-spacing=".4">54°05′N 12°08′O</text>
  </g>
</svg>`,
  },
  {
    id: 'topografie',
    name: 'Topografie',
    datei: 'topografie.html',
    kuerzel: 'TO',
    app: 'Topografie-Generator',
    // auch gespeicherte Einstellungen aus Lennarts Topografie-Generator 4.0 (relief, snow, rock)
    erkennen: (j) => !!j.params.relief && (!!j.params.zones || !!j.params.snow || !!j.params.water),
    kunde: {
      aktiv: true,                     // false = in der Kundenversion ausgeblendet (Phase 2, siehe oben)
      nav: 'Reliefkarte',              // Navigation der Kundenversion (sonst name) – Kund:innen kennen sie als Reliefkarte
      mehrzahl: 'Reliefkarten', beschreibung: 'eine Reliefkarte Ihres Lieblingsgebirges', wahl: 'Gebiet',
      titel: '3D-Reliefkarte',
      text: 'Ihr Lieblingsgebirge, Ihre Insel oder Ihr Urlaubsland als Relief zum Anfassen – mit Rahmen und Beschriftung, auf Wunsch mit Ihrer Tour.',
      knopf: 'Reliefkarte gestalten',
    },
    intern: {
      titel: 'Topografie',
      etikett: 'neu',
      text: 'Reliefkarten vom Tal bis zum Kontinent – Reliefhöhe und Höhenfarben stellt der Generator selbst ein.',
      punkte: [
        'Höhen weltweit aus freien Daten, bis 25 km Breite aus dem Laserscan, wo es ihn gibt',
        'Fels und Schnee nach Klima und Maßstab, natürliche Übergänge mit wenigen Farbwechseln',
        'Standardfarben Weiß, Marineblau, Grau und Grün (PLA Matte); eigene Strecke (GPX) in Rot',
      ],
      knopf: 'Topografie erstellen',
    },
    bild: `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
  <defs><clipPath id="topo-innen"><rect x="-66" y="-66" width="132" height="132"/></clipPath></defs>
  <rect width="320" height="200" fill="#dfe8ee"/>
  <g transform="translate(160 106) rotate(5)">
    <rect x="-84" y="-84" width="168" height="168" rx="4" fill="#16202a" opacity=".16" transform="translate(5 9)"/>
    <rect x="-84" y="-84" width="168" height="168" rx="4" fill="#ffffff"/>
    <g clip-path="url(#topo-innen)">
      <rect x="-66" y="-66" width="132" height="132" fill="#61c680"/>
      <path d="M-70 38C-44 28-30 52-6 44S30 30 44 40s20 2 30-4V70H-70Z" fill="#0078bf"/>
      <path d="M-66 8-42-24-30-10-12-40 6-14 16-26 40 2 52-8 70 14V30C52 22 40 34 24 28S-2 38-20 32-50 16-70 22Z" fill="#4fae6c"/>
      <path d="M-52-12-42-24-34-14-26-24-12-40-2-26 6-14 16-26 30-10 22-6 14-12 6-2-4-12-14-4-24-12-34-2-44-10Z" fill="#9b9ea0"/>
      <path d="M-18-32-12-40-6-32-10-28-14-31ZM12-22 16-26 21-21 17-18ZM-44-21-42-24-39-20-42-18Z" fill="#ffffff"/>
      <path d="M-36 30c8-10 14-4 20-12s10-6 18-14" fill="none" stroke="#de4343" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="0.1 4.4"/>
    </g>
    <text x="0" y="-70.5" text-anchor="middle" font-family="Archivo Black, sans-serif" font-size="12" fill="#0078bf" letter-spacing=".6">ZUGSPITZE</text>
    <text x="0" y="79" text-anchor="middle" font-family="Archivo Black, sans-serif" font-size="7.5" fill="#0078bf" letter-spacing=".4">47°25′N 10°59′O</text>
  </g>
</svg>`,
  },
];

/** Generator zur id (oder undefined). */
export const produkt = (id) => PRODUKTE.find((p) => p.id === id);
