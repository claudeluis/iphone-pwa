# GymTrack

Eine PWA fürs iPhone zum Tracken von:
- **Training**: Übungen, Gewichte und Wiederholungen pro Satz, mit Anzeige vom letzten Mal und PR-Markierung
- **Protein**: Tagesziel, Schnell-Buttons, Fortschrittsring, Serie in Tagen
- **Körpergewicht**: tägliche Einträge, 7-Tage-Durchschnitt, Zielgewicht
- **Fortschritt**: Graphen pro Übung (Max. Gewicht, geschätztes 1RM, Volumen)

Alle Daten bleiben lokal auf dem Gerät (localStorage). Unter ⚙︎ kannst du ein Backup exportieren und wieder importieren.

## Aufs iPhone holen
1. Die URL in **Safari** öffnen.
2. Auf **Teilen** tippen, dann **Zum Home-Bildschirm**.
3. Die App über das Icon starten. Sie läuft im Vollbild und funktioniert auch offline.

## Lokal starten
```
python3 -m http.server 8000
```
Danach http://localhost:8000 öffnen.

Ohne Build-Schritt und ohne Abhängigkeiten: reines HTML, CSS und JS.
