# Topografie – 3D-Reliefkarten für den Bambu Lab P1S

<p><img src="bilder/topografie/uebersicht.png" width="80%" alt="Topografie in der internen Fassung: Tirol um Innsbruck als Relief mit weißem Rahmen, grünem Land und grauem Fels"></p>

Gebiet suchen, Breite wählen (1 km bis 6.000 km – vom Tal bis Europa), Form und Größe einstellen, „Modell erzeugen“. Der Generator lädt Höhendaten und Gewässer und baut daraus eine druckfertige Reliefkarte mit Rahmen, Beschriftung und Rückseite. Heraus kommt eine Projektdatei für Bambu Studio (P1S, Filamente, Platten und Druckeinstellungen vorbelegt), dazu STL-Einzelteile, Vorschaubild und Prüfbericht.

**Generator 3D-Shop 3.1 · Stand 21.12.2026** · Teil des Generator 3D-Shop (Startseite → *Topografie erstellen*), Kundenversion: *3D-Reliefkarte*. Grundlage ist der Topografie-Generator 4.0 von Lennart ([github.com/lennartbrokate-hue/Topographie-Generator-](https://github.com/lennartbrokate-hue/Topographie-Generator-), dort unverändert); seit dem Treffen vom 21.12.2026 wird er hier weitergebaut. Rechenkern für Flächen und Körper, Projektdatei, Prüfungen, Plattenbelegung, Schlüssellöcher und Standfüße teilt sie sich mit der Stadtkarte. Mit nachgebildeten Diensten und online mit echten Daten getestet (siehe „Stand der Prüfung“) – noch ohne Bambu Studio und ohne Probedruck.

**Standardfarben** (Bambu PLA Matte, Standardpalette): **Weiß** für Rahmen, Sockel und Schnee, **Marineblau** für Gewässer, Schrift und Markierung, **Grün** fürs Land, **Grau** für Fels. Eine farbige Strecke (GPX) ist **Rot** und nimmt den Platz von Grau – mehr als vier Farben fasst ein AMS nicht.

---

## Neu gegenüber Lennarts Generator 4.0

| Was | Vorher | Jetzt |
|---|---|---|
| Reliefhöhe | Überhöhung nach Kartenbreite, Schnellwahl oder Millimeter | **Automatik nach dem Gelände**, ein Regler −50 % … +50 % |
| Fels und Schnee | zwei Höhen in Metern (automatisch nach Breitengrad oder Regler) | **Automatik nach Klima, Gelände und Maßstab**, ein Regler −50 % … +50 % |
| Farbgrenzen | waagerechte Linie | **natürliche Übergänge** (folgen Schatten, Mulden, Steilhängen); „gerade“ bleibt wählbar |
| Rahmen | grün wie das Land | **weiß**, Schrift marineblau (Entscheidung 21.12.2026) |
| Flüsse | überall farbig (ein Farbwechsel je Schicht) | farbig, soweit sie nicht höher liegen als der Rahmen; darüber eingetieft |
| Markierung | 1 mm dick dem Gelände folgend | **ebene Plattform** mit farbiger Deckschicht (drei Schichten) |
| Gipfel, Orte, Skilifte | wählbar | **entfallen** – die Karte soll einfach und hochwertig wirken |
| „Nur Landmasse in der Mitte“ | nur das Land unter der Kartenmitte | dazu alle Inseln, die ganz auf der Karte liegen (Wunsch Lennart 21.12.2026) |
| Aussehen | eigenes Design | wie Stadtkarte und Kundenversion; „Auftrag öffnen“ kennt die Topografie |

Gespeicherte Einstellungen aus Lennarts Generator lassen sich über **Auftrag laden** öffnen; was es nicht mehr gibt, fällt weg, eine feste Überhöhung bleibt.

---

## Die Automatik

### Reliefhöhe

<p><img src="bilder/topografie/relief_regler.png" width="100%" alt="Dasselbe Gebiet mit Regler −50 %, Automatik und +50 %"></p>

Früher hing die Überhöhung nur an der Kartenbreite – ein flaches und ein gebirgiges Gebiet gleicher Breite bekamen denselben Faktor, eines wurde zu flach, das andere zu hoch. Jetzt sieht der Generator das Gelände an:

1. **Zielhöhe** aus dem Höhenunterschied im Ausschnitt: 2 % der Geländebreite bei fast ebenem Land bis 8,5 % im Hochgebirge (bei 176 mm Geländebreite also etwa 3,5 bis 15 mm).
2. **Maßstabsgetreu flacher als das Ziel:** überhöhen bis zum Ziel. Zwei Bremsen: nie mehr als 0,04 mm je Höhenmeter (sonst würden in der Ebene Wälder und Dämme zu Hügeln) und nie so steil, dass Berge zu Nadeln werden (99,5 % der Hänge unter 76°).
3. **Maßstabsgetreu schon so hoch wie das Ziel:** nicht überhöhen – bis 11 % der Breite bleibt das Relief, wie es ist.
4. **Noch höher** (ein enges Tal mit 2.000 m Wänden): etwas gestaucht, höchstens 15 % der Breite.

Der Faktor wird auf runde Stufen gelegt (1,3-fach, 2-fach, 30-fach …) und steht nach dem Erzeugen unter dem Regler, im Prüfbericht und auf der Rückseite. Der **Regler** macht das Relief bis zu 50 % flacher oder höher. Wer eine bestimmte Überhöhung will: *Feineinstellungen → Feste Überhöhung* (0 = Automatik).

Beispiele mit echten Höhendaten, Karte 200 mm (Gelände 176 mm) – online gemessen am 21.12.2026, die Tiroler Werte aus den Testdaten:

| Gebiet | Breite | Relief | Überhöhung |
|---|---|---|---|
| Garmisch (amtliches Geländemodell) | 12 km | 25 mm | 0,75-fach (gestaucht) |
| Inntal | 30 km | 14 mm | maßstabsgetreu |
| Zugspitze | 40 km | 13 mm | 1,3-fach |
| Tirol um Innsbruck | 45 km | 13,5 mm | 1,3-fach |
| Jotunheimen (Norwegen) | 60 km | 13,5 mm | 2-fach |
| Mecklenburg | 60 km | 5 mm | 12-fach |
| Rügen | 75 km | 4,5 mm | 12-fach |
| Deutschland | 900 km | 16 mm | 30-fach |
| Europa | 4.000 km | 10 mm | 80-fach |

Bei Deutschland zählt für die Zielhöhe der Höhenunterschied ohne die wenigen höchsten Gipfel – die Alpen am Kartenrand ragen deshalb darüber hinaus, die Mittelgebirge bleiben unter etwa 9 mm. Bei Europa greift die Bremse für zu steile Hänge.

### Fels und Schnee

<p><img src="bilder/topografie/fels_regler.png" width="100%" alt="Dasselbe Gebiet mit Regler „Fels und Schnee“ −50 %, Automatik und +50 %"></p>

- **Klima:** Schneegrenze und Baumgrenze hängen vom Breitengrad ab (Alpen bei 47°: Schnee ab etwa 2.800 m, Bäume bis etwa 1.900 m; Südnorwegen 1.700 und 1.050 m; Tropen 4.800 und 3.800 m; Südhalbkugel eigene Werte). **Fels** beginnt ein Viertel des Wegs von der Baum- zur Schneegrenze – in den Alpen bei etwa 2.150 m.
- **Maßstab:** Auf einer Karte von Deutschland ist ein Rasterpunkt mehrere Kilometer breit, Gipfel und Grate sind darin eingeebnet. Die Grenzen rücken deshalb so weit nach unten, dass der Anteil an Fels und Schnee derselbe bleibt wie in der Natur.
- **Kleine Flecken** unter 1,5 mm² und Zonen unter 12 mm² entfallen. Reicht nichts hoch genug, bleibt alles grün; die Seite nennt dann, ab welcher Höhe es Fels und Schnee gäbe.
- Der **Regler** schiebt beide Grenzen tiefer („mehr“) oder höher („weniger“) – ganz rechts um 35 % der Höhe über dem tiefsten Punkt. **Fels grau** und **Schnee weiß** lassen sich einzeln abschalten.
- Bei Karten über 150 km Breite gilt der Breitengrad jedes Punktes (in Europa liegt die Schneegrenze in Norwegen tiefer als in den Alpen).
- **Grenze der Automatik:** Die Tabelle kennt nur den Breitengrad. Im Binnenland Skandinaviens liegt die echte Schneegrenze höher als an der Küste – Jotunheimen (60 km) wird mit Schnee ab 1.570 m zu 30 % weiß und mit Fels ab 1.100 m zur Hälfte grau. Wirkt das zu winterlich: Regler auf „weniger“.

### Natürliche Übergänge

<p><img src="bilder/topografie/uebergaenge.png" width="80%" alt="Farbgrenze zwischen Grün und Grau: links natürlich, rechts gerade"></p>

Eine Höhenlinie als Farbgrenze wirkt hart. Mit **Übergänge: Natürlich** (Standard) weicht die Grenze bis zu 0,5 mm nach oben oder unten aus: Schattenhänge und Mulden bekommen Schnee und Fels tiefer, Sonnenhänge später, dazu eine leichte Unruhe. Das kostet wenig, weil die zwei Farben nur in sieben Schichten nebeneinander liegen (bei einer geraden Grenze in einer). Beim Testmodell (Tirol 45 km, 200 mm): 33 Farbwechsel mit natürlichen Übergängen, 21 mit geraden.

---

## Die acht Schritte

1. **Gebiet** – Suche (Gebirge, Insel, Ort, Land oder Koordinaten); hat der Treffer einen Umriss, stellt er die Breite ein. Kartenbreite per Regler, Feld oder Schnellwahl (Tal 15 km, Gebirge 60 km, Region 250 km, Land 900 km, Europa 4.000 km). Auf der Karte am ⊕ verschieben. **Inseln und Küsten ausblenden:** „Landmassen zeigen“ färbt jede Landmasse ein – antippen macht sie zu Meer. „Nur die Landmasse in der Mitte“ behält die Mitte und alle Inseln, die ganz auf der Karte liegen; was der Kartenrand anschneidet (gegenüberliegendes Festland), wird Meer.
2. **Form und Größe** – Quadrat, Rechteck, Kreis, Sechseck; Breite (Standard 200 mm), beim Rechteck auch die Höhe.
3. **Relief und Höhenfarben** – die zwei Regler der Automatik, Fels und Schnee an/aus, Übergänge natürlich oder gerade. *Feineinstellungen:* feste Überhöhung, Sockel (bis zum Meeresspiegel, Standard 2 mm), Glättung, amtliche Laserscan-Höhen (bis 25 km Breite: Deutschland, Schweiz, Niederlande, Frankreich, Spanien, Tschechien, USA, Japan).
4. **Gewässer** – Meer, Seen (eben), Flüsse farbig, eingetieft oder aus; Bäche (nur bis 60 km). *Feineinstellungen:* Flussbreite, „Flüsse auch oberhalb des Rahmens farbig“.
5. **Strecke** – GPX-Datei laden (auch per Ziehen ins Fenster), Ausschnitt anpassen. Darstellung **Rot** (erhaben, eigene Farbe), **Erhaben** in Landfarbe oder **Eingetieft**. Start ● und Ziel ■. Rückseite: Name, Datum, Strecke, Höhenmeter, Dauer und Tempo.
6. **Markierung** – Herz, Stern, Punkt oder Pin, in der Kartenmitte, auf dem Suchergebnis oder frei gezogen. Gedruckt als ebene Plattform mit farbiger Deckschicht (siehe „Farbwechsel“).
7. **Rahmen und Schrift** – Text oben und unten (auch Koordinaten), Schrift, **Schlüssellöcher** (Rahmen dann 7 mm dick; Kreis 13 mm, Sechseck 14 mm breit) und **zwei Standfüße** (eigene Platte, nur eckige Formen). *Feineinstellungen:* Rahmenbreite und -höhe, Versalhöhe.
8. **Farben** – Vorlage *Standard* (folgt den Einstellungen: mit roter Strecke entfällt Grau, ohne Fels drei Farben) oder eigene Zuordnung aus der Palette: Alpin mit roter Strecke, Wüste, Schwarzer Rahmen, Zweifarbig, Einfarbig.

Darunter: **Rückseite** (Name, Koordinaten, Maßstab, Überhöhung, Quellen spiegelverkehrt eingeprägt, eigene Zeile) und **Auftrag und Daten** (Auftrag speichern und laden – mit Höhendaten, Gewässern und Strecke, also ohne neuen Abruf; Overpass-Server; Daten neu laden).

Oben auf der Bühne: **Karte**, **3D-Vorschau** (Produkt, Druckplatten, Draufsicht, Schräg, Farben an/aus) und **Prüfbericht**. Unten: **Modell erzeugen**, danach **Bambu-Projekt (.3mf)**, **STL-Teile (.zip)**, **Alles (.zip)**.

### Kundenversion: „3D-Reliefkarte“

Bewusst einfach: 1 Gebiet und Ausschnitt (Suche, Karte unter dem Rahmen verschieben und zoomen, Regler für die Breite), 2 Form und Größe (15, 18, 21 bzw. 23 cm; aufhängen oder Standfüße), 3 Beschriftung, 4 Markierung (Herz, Stern, Pin), 5 eigene Strecke (GPX). Keine Farbauswahl, keine Einstellungen zu Relief, Gewässern oder Höhenfarben – alles Automatik. In der 3D-Ansicht gibt es genau **einen Regler: Relief flacher oder höher** (±50 %). Sonderwünsche stehen im Wunschfeld und werden hier nach „Auftrag öffnen“ eingestellt (Fels und Schnee, Landmassen, Strecke in Landfarbe, Farben).

Laut Treffen vom 21.12.2026 kommt die Reliefkarte erst in **Phase 2** in den Shop. Im Testbetrieb der Kundenversion ist sie sichtbar; ausblenden lässt sie sich mit `kunde.aktiv: false` in `quellcode/gemeinsam/produkte.js` (siehe README).

---

## Aufbau des Modells

```
        Schrift 0,6 mm ──┐
   ┌────────────────────┐│        Gelände (grün), oben Fels (grau) und Schnee (weiß)
   │ Rahmen weiß, 4 mm  ├┘   ╱╲╱╲
   │ (7 mm mit          │ ╱╲╱    ╲╱╲     Wasser: oberste 0,6 mm marineblau
   │  Schlüssellöchern) │╱          ╲~~~~~  ← Meeresspiegel = Sockelhöhe (2 mm)
   │        Sockel weiß bis 0,8 mm unter dem Meeresspiegel
   └──────────────────────────────────────  Rückseite: Angaben und Quellen eingeprägt
```

- **Raster:** etwa 520 Punkte über die Breite (am Handy 400; ein Auftrag vom Handy behält sein Raster, damit intern genau dasselbe Modell entsteht). Tiefstes Land 0,4 mm über dem Meeresspiegel; Seen eben und Flüsse je 0,4 mm unter dem Ufer.
- **Projektion:** flächentreue Azimutalprojektion um die Kartenmitte – auch Europa ohne die Verzerrung der Webkarte. (Die Auswahl auf der Karte zeigt den Ausschnitt deshalb bei großen Karten mit gebogenen Kanten.)
- **Mit Schlüssellöchern** wächst der Sockel mit dem Rahmen (5 statt 2 mm): Das Gelände sitzt immer gleich tief im Rahmen.
- **Höhen:** bis 25 km Breite amtliche Laserscan-Modelle, wo es sie gibt, sonst Terrain Tiles. **Gewässer:** bis 60 km OpenStreetMap, darüber Natural Earth.

## Farbwechsel – was sie kostet

Jede Schicht, in der zwei Farben liegen, kostet einen Farbwechsel (etwa 80 s und etwas Spülmaterial). Der Prüfbericht nennt die Zahl; über 60 warnt der Generator und nennt Ursache und Abhilfe.

| Was | Farbwechsel | Bemerkung |
|---|---|---|
| Weißer Rahmen um grünes Land | 14 | so viele Schichten liegt das Land im Rahmen (unabhängig von den Schlüssellöchern) |
| Schrift auf dem Rahmen | 3 | |
| Fels, Schnee | je 7 | mit natürlichen Übergängen; gerade je 1 |
| Meer, Seen, Flüsse im Tal | 0–12 | liegen meist in Schichten, die schon zwei Farben haben |
| Markierung | 0–4 | ebene Plattform: Farbe nur in drei Schichten, auch am Hang (dem Gelände folgend wären es am Berg 30–40) |
| **Seen in vielen Höhen** | +1 je Schicht mit Wasserfarbe über dem Rahmen | Seenreiches Gebirge: Jotunheimen 60 km mit 128 Seen 85 statt 49 Farbwechsel (etwa 55 min mehr). Der Hinweis nennt die Zahl der Schichten; Abhilfe: Relief flacher oder Seen aus |
| Flüsse überall farbig | +1 je Schicht bis zur Quelle | deshalb Standard: nur bis zur Rahmenhöhe |
| **Rote Strecke am Berg** | **+1 je Schicht, über die sie steigt** | Testtour an der Nordkette (1.300 Höhenmeter, Karte 11 km breit, 18 cm): 107 statt 32 Farbwechsel, nach Richtwert etwa 1¾ Stunden und 40 g Spülmaterial mehr. Online mit echten Höhen (Testlinie Garmisch–Reintal–Zugspitze, von 730 auf 2.940 m, Karte 13 km breit, 20 cm): 162 Farbwechsel mit roter Strecke, 52 mit der Strecke in Landfarbe – laut Prüfbericht 6 h 46 min statt 4 h 3 min und 279 statt 213 g. Abhilfe: Strecke „Erhaben“ oder „Eingetieft“ (kein zusätzlicher Wechsel), Relief flacher (mit −50 % noch 65) |

Typisch ohne Strecke: 25–50 Farbwechsel. Die Markierung sitzt am Steilhang etwas im Hang (höchstens 4 mm über dem tiefsten Punkt darunter); ihr Unterbau hat die Farbe des Geländes.

## Drucken

1. **Bambu-Projekt (.3mf)** in Bambu Studio mit *Datei → Projekt öffnen* laden (nicht importieren). Hinterlegt sind Prozess „0.20mm Standard“, 0,20 mm Schichthöhe und Wandgenerator Arachne für alle Teile, Textured PEI Plate, die Filamente und der Reinigungsturm – nichts anpassen.
2. Projekt-Filamente mit dem AMS abgleichen, slicen, Farbwechsel und Zeit in der Vorschau prüfen.
3. Standfüße liegen auf Platte 2; sie kommen links und rechts neben den unteren Text.

**Größen:** Mit Reinigungsturm passen Quadrat und Kreis bis 210 mm, Rechteck und Sechseck bis 230 mm auf die Platte (geprüft für alle Formen, hängend und stehend). Material und Zeit im Prüfbericht sind Richtwerte nach der Formel der Stadtkarte und für Reliefkarten noch nicht geeicht – verbindlich ist Bambu Studio. Richtwerte der Tests: 150 mm etwa 65–120 g, 180 mm 95–170 g, 210/230 mm 160–235 g.

## Recht und Quellen

- Die Quellen der Höhendaten und Gewässer stehen auf der Rückseite, im Prüfbericht und in `LIESMICH.txt`. **Sie gehören auch ins Angebot und auf den Beileger** – vollständige Texte in [DATENQUELLEN.md](DATENQUELLEN.md).
- **Großbritannien und Neuseeland:** Die Terrain Tiles nennen dort Vermerke mit „All rights reserved“. Liegt die Kartenmitte dort, warnt der Generator – vor einem Verkauf die Bedingungen prüfen.
- **GPX-Dateien** von Kund:innen nur für den Auftrag verwenden und danach löschen (Datenschutzerklärung). Fremde Routen aus Tourenportalen nicht als Motiv übernehmen.

## Stand der Prüfung (22.12.2026)

- **Rechenkern (Node, in `npm test`):** Automatik (`test_relief.mjs`), 18 Modellvarianten aus echten Höhen (Tirol) und einer künstlichen Insel – alle Formen, Schlüssellöcher, Standfüße, Strecke rot und eingetieft, beide Regler an den Anschlägen, gerade Grenzen, Landmassen (auch vom Kartenrand angeschnitten), ein- und zweifarbig: Netze geschlossen, keine Überschneidung der Farbteile, Projektdateien mit `verify3mf` und lib3mf ohne Fehler (`test_modell.mjs`, `pruefe_dateien.py`). Dazu alle Größen der Kundenversion mit Reinigungsturm und die Markierung am Hang (`test_groessen.mjs`).
- **Große Karten mit echten Küsten und Flüssen** (Natural Earth, Höhen aus ETOPO): Deutschland, Europa mit „Nur die Landmasse in der Mitte“, Rügen, Island, Skandinavien, Italien, Alpen, Neuseeland (mit Lizenz-Hinweis), Mittelmeer 6.000 km – ohne Fehler, 26–60 Farbwechsel.
- **Browser (Chrome, Netz nachgebildet):** Kundenversion am Rechner und am Handy (Touch), Auftrag in der internen Fassung öffnen (auch der vom Handy: dasselbe Modell ohne neuen Abruf), beide Regler, Downloads, Landmassen, Ausfall der Gewässer-Dienste – 116 Prüfungen ohne Fehler. Die Tests von Stadtkarte, Lithophanie und Kundenversion laufen unverändert durch.
- **Online mit echten Daten** (21.12.2026 abends und in der Nacht zum 22.12., Chrome am Rechner, beide Seiten auf GitHub Pages): interne Fassung – Zugspitze 40 km (13,2 mm, Fels ab 2.125 m auf 6 % der Fläche, 13 Seen, 42 Farbwechsel), Garmisch 12 km mit amtlichem DGM5 (25 mm, 50 Wechsel), Rügen 75 km mit „Nur die Landmasse in der Mitte“ (Festland wird Meer, Hiddensee bleibt, 25 Wechsel), Mecklenburg 60 km (97 Seen, 31 Wechsel), Deutschland 900 km (41 Wechsel), Europa 4.000 km (Afrika wird Meer, 42 Wechsel), Jotunheimen 60 km (85 Wechsel, siehe oben; der Hinweis nennt „Seen in vielen Höhen (Wasserfarbe in 38 Schichten über dem Rahmen)“), Strecke als GPX-Datei ohne Höhen (Testlinie Garmisch–Reintal–Zugspitze, 361 Punkte, 22 km: Der Ausschnitt stellt sich auf die Strecke ein – 13 km –, die Höhen kommen aus dem amtlichen Geländemodell, Relief 24,4 mm, 0,8-fach gestaucht; rot 162 Wechsel, in Landfarbe 52). Kundenversion – Suche „Watzmann“, Herz, 3D-Ansicht (11,6 mm, 49 Wechsel), Regler +30 % (15 mm). Alle Prüfberichte ohne Fehler; Rechnen 10–23 s, mit Laden der Daten 40–100 s. Die online abgerufenen Seiten sind Byte für Byte gleich mit dem geprüften Bau.
- **Offen:** echte Handys, Bambu Studio, Probedruck (Stand auf den Füßen, Schlüssellöcher, Lesbarkeit der Rückseite, Plattform der Markierung); eine echte aufgezeichnete Tour (mit Höhen und Zeiten) und der Auftragsweg der Kundenversion bis „Auftrag öffnen“ mit echten Daten; die Höhen für Fels und Schnee im Binnenland Skandinaviens.

Wünsche für die nächste Version stehen in [Liste_naechste_Version.md](Liste_naechste_Version.md) – darunter der Rahmen als eigenes Teil und die Strecke als Einlage (beides von Lennart).
