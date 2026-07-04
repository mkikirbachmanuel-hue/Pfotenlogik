# PfotenLogik – Katzenrevier-Logikrätsel

Web-App / PWA, 200 Level, Genre: regionsbasiertes Platzierungsrätsel
("Queens"-Variante, verwandt mit Sudoku). Eigenständige Implementierung,
kein Bezug zu Meowdoku/Oakever Games – Name, Code, Icons und Level sind
selbst erstellt bzw. generiert.

## Spielregeln

In jedem Level gibt es ein N×N-Feld mit N farbigen Revieren. Gesucht ist
eine Katze pro Feld-Reihe, Spalte und Revier, wobei sich zwei Katzen nicht
einmal diagonal berühren dürfen. Tippen schaltet ein Feld durch: leer →
Ausschluss-Markierung (✕) → Katze → leer.

## Sofort starten

| Variante | Befehl / Schritt | Eignet sich für |
|---|---|---|
| Doppelklick | `index.html` im Browser öffnen | Schnelltest. Speicherstand (Fortschritt) funktioniert je nach Browser unter `file://` nicht zuverlässig – siehe Hinweis unten. |
| Lokaler Server | `python3 -m http.server 8000` im Projektordner, dann `http://localhost:8000` öffnen (vom Smartphone: gleiche WLAN, `http://<Rechner-IP>:8000`) | Vollständiger Test inkl. Speicherstand, ohne Internet-Hosting. |
| Echtes Hosting (HTTPS) | Ordner z. B. per [Netlify Drop](https://app.netlify.com/drop) hochladen, oder GitHub Pages/Vercel verwenden | Einzige Variante, mit der "Zum Homescreen hinzufügen" (PWA-Installation) und Offline-Cache per Service Worker funktionieren – Service Worker registrieren sich nur unter HTTPS oder `localhost`. |

**Hinweis `file://`:** Manche Browser blockieren unter dem `file://`-Protokoll
den lokalen Speicher (`localStorage`) wegen fehlendem Origin. Die App fängt
das ab (Toast-Hinweis statt Absturz), aber der Fortschritt wird dann nicht
gespeichert. Für echten Gebrauch daher Server- oder HTTPS-Variante nutzen.

## Architektur

| Datei | Inhalt |
|---|---|
| `index.html` | Markup aller Bildschirme (Start, Level-Auswahl, Spiel, Statistik, Anleitung) |
| `style.css` | Design-Tokens + Layout, mobile-first, `prefers-reduced-motion` respektiert |
| `app.js` | Spiellogik: State-Machine, Rendering, Konflikterkennung, Speicherstand, Hinweis-Engine |
| `assets/levels-data.js` | 200 Level als `window.LEVELS_DATA`, direkt eingebunden (kein `fetch()` nötig → läuft auch per Doppelklick) |
| `assets/levels.json` | Dieselben Daten als reines JSON (Referenz/Tooling) |
| `manifest.json`, `service-worker.js` | PWA-Installierbarkeit und Offline-Cache (benötigen HTTPS/`localhost`) |
| `dev/generate-levels.js` | Level-Generator (Node, keine Abhängigkeiten) |
| `dev/verify-levels.js` | Unabhängige Prüfung aller Level auf Eindeutigkeit/Korrektheit |
| `dev/generate_icons.py` | Icon-Erzeugung (Python/Pillow) |

## Wie die 200 Level erzeugt und geprüft wurden

1. **Regionen-Wachstum:** Reviere wachsen per gewichtetem Multi-Source-Dijkstra
   aus N Saatpunkten (verrauschtes Voronoi-Diagramm) – ergibt zusammenhängende,
   organisch wirkende Territorien.
2. **Eindeutigkeits-Reparatur:** Findet ein Backtracking-Solver mehr als eine
   Lösung, werden gezielt die Grenzzellen verändert, die die Mehrdeutigkeit
   verursachen, bis genau eine Lösung übrig bleibt.
3. **Reiner Logik-Solver:** Jedes Level wird zusätzlich mit einem Solver
   geprüft, der ausschließlich Ausschlussverfahren (Naked Single je Zeile/
   Spalte/Revier, Pointing/Line-Reduction, Widerspruchsbeweis) verwendet –
   kein Backtracking-Raten. Nur Level, die dieser Solver vollständig löst,
   werden übernommen. Damit ist sichergestellt, dass jedes Level laut
   Konstruktion rein durch Deduktion lösbar ist.
4. **Unabhängige Verifikation** (`dev/verify-levels.js`, separat vom
   Generator-Code): 200/200 Level, 0 Fehler – geprüft wurden Regionen-Validität,
   Eindeutigkeit der Lösung (erneuter Backtracking-Lauf), Einhaltung aller vier
   Regeln und Vollständigkeit der Hinweis-Spur.
5. **End-to-End-Test über die echte Spiel-Engine** (jsdom-Simulation, nicht im
   Lieferumfang enthalten): alle 200 Level wurden programmatisch über die
   tatsächlichen UI-Funktionen (`startLevel`, `applyMove`, Konflikterkennung)
   gelöst und als gewonnen erkannt – inklusive Speicherstand-Schreib-/Lesetest
   unter echtem HTTP-Origin.

Schwierigkeits-Progression: Feldgröße steigt in Bändern von 4×4 (Level 1–10)
bis 10×10 (Level 141–200); innerhalb jedes Bandes steigen Revier-Unregel­mäßigkeit
und Anteil fortgeschrittener Solver-Schritte (Pointing-Technik, Widerspruchsbeweis)
schrittweise an.

## Bewusste Abweichungen / Umfang

- **Kein Herzen-/Fehlschlag-System.** Konflikte werden live am Feld markiert,
  Fehlversuche werden nur für die Statistik gezählt – das Spiel blockiert nie.
- **Kein Speichern des Spielfeld-Zustands mitten in einem Level.** Gespeichert
  werden gelöste Level, Bestzeiten/-züge und Gesamtstatistik; ein begonnenes,
  aber nicht gelöstes Level startet beim erneuten Öffnen leer.
- **Keine native Veröffentlichung in App Store/Play Store.** Das hätte
  Entwicklerkonten, Code-Signierung und ein Build-Toolchain (Xcode/Android
  Studio) erfordert, die hier nicht zur Verfügung stehen.
- **Keine Werbung, kein Tracking, keine Server-Abhängigkeit.**

## Level neu generieren oder anpassen

```
cd dev
node generate-levels.js     # erzeugt assets/levels.json neu (deterministisch, Seed im Code)
node verify-levels.js       # unabhängige Kontrolle
node -e "const fs=require('fs');fs.writeFileSync('../assets/levels-data.js','window.LEVELS_DATA = '+fs.readFileSync('../assets/levels.json','utf8')+';\n')"
```

Stellgrößen in `generate-levels.js`: `BANDS` (Feldgrößen-Verteilung über die
200 Level), `targetIrregularity`/`minAdvancedForHard` in `generateLevel()`
(Schwierigkeits-Kurve).
