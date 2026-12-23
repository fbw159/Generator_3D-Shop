# Gegenprobe der Dateien aus test_modell.mjs (tests/tmp/varianten) mit den Prüfprogrammen der Stadtkarte:
# verify3mf (Importer-Regeln von Bambu Studio), lib3mf (Referenzbibliothek), Überschneidungen der Farbteile
# und Schichtenprüfung (Filamente je Schicht, Farbwechsel) – ohne Testschnitt.
# Aufruf: python3 topografie/tests/pruefe_dateien.py [Ordner …]
import glob, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'stadtkarte', 'tests'))
import verify_all  # noqa: E402

dirs = [a for a in sys.argv[1:] if not a.startswith('--')] or sorted(glob.glob(os.path.join(HERE, 'tmp', 'varianten', '*/')))
if not dirs:
    sys.exit('Keine Varianten gefunden – erst node topografie/tests/test_modell.mjs ausführen.')
# Land und Wasser werden getrennt auf 0,004 mm genau vereinfacht. An langen Küsten überschneiden sie sich deshalb um ein paar
# Hundertstel mm³ (Haut unter 0,001 mm, an einer Flussmündung einmal 0,02 mm dick) – im Druck ohne Folgen.
out = verify_all.main(dirs, slice_check=False, max_overlap=0.1)
bad = 0
print('\n===== Zusammenfassung =====')
for r in out:
    probs = []
    if r['verify_errors']: probs.append(f"verify3mf: {r['verify_errors']}")
    if not r['lib3mf_ok']: probs.append('lib3mf: Netze nicht in Ordnung')
    for pl in r['plates']:
        if pl['overlaps']: probs.append(f"Platte {pl['plate']}: Überschneidungen {pl['overlaps']}")
        # Die Schichtenprüfung schneidet in Schichtmitte, der Generator zählt jede berührte Schicht: er darf
        # etwas mehr Wechsel nennen, aber nicht weniger (dann fehlte Zeit und Spülmaterial im Richtwert)
        if pl['swaps_py'] > pl['swaps_js'] + 2: probs.append(f"Platte {pl['plate']}: {pl['swaps_py']} Farbwechsel gezählt, der Generator nennt {pl['swaps_js']}")
    print(('✗ ' if probs else '✓ ') + r['name'] + ('' if not probs else ': ' + '; '.join(probs))
          + '   ' + ', '.join(f"Platte {pl['plate']}: {pl['swaps_py']}/{pl['swaps_js']} Wechsel, {pl['unsupported']} Überhänge, {pl['thin_layers']} Schichten mit dünnen Stellen" for pl in r['plates']))
    bad += bool(probs)
json.dump(out, open(os.path.join(HERE, 'tmp', 'pruefung.json'), 'w'), indent=1, default=str)
sys.exit(1 if bad else 0)
