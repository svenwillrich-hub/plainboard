# Plainboard – Arbeitsweise und Aufbau

- `shared/` läuft im Browser **und** auf dem Server: Datenmodell (`model.mjs`), Geometrie (`geo.mjs`), Textumbruch (`text.mjs`), Zeichnen (`draw.mjs`), Beschreibungsformat für MCP und Vorlagen (`spec.mjs`), Tabellen (`table.mjs`), Bausteine (`blocks.mjs`), Vorlagen (`templates.mjs`), Name (`brand.mjs`).
- `server/`: `index.mjs` (HTTP, Anmeldung, WebSocket), `rooms.mjs` (Live-Dokumente mit Yjs, Speichern, Stände), `pipe.mjs` (Ersatzweg per Long Polling, wenn ein Netz WebSockets sperrt), `mcp.mjs`, `miro.mjs`, `render.mjs` (Bilder auf dem Server), `db.mjs` (PostgreSQL 16).
- `client/src/`: `editor.js` (Kamera, Werkzeuge, Auswahl, eigener Canvas), `Board.jsx`, `Panels.jsx` (Suche, Kommentare, Bibliothek, Reaktionen, QR-Code), `Home.jsx`, `Miro.jsx`, `Info.jsx` (Fußzeile, Über mich, Datenschutz), `main.jsx` (Anmeldung, Beitritt), `i18n.js`, `net.js`, `styles.css`.

## Regeln

- Jeder Text der Oberfläche steht in `client/src/i18n.js` auf Englisch und Deutsch. Vorlagen: `t(englisch, deutsch)`.
- Neue Elementtypen: `model.mjs` (Vorgaben), `draw.mjs`, `geo.mjs` (Treffer), `spec.mjs`/`mcp.mjs`, `miro.mjs` (Import und Export).
- Ein Element ist ein flaches Objekt in der Yjs-Map `els`. Koordinaten sind absolut, `p` ist der Frame. Änderungen in der Oberfläche nur über `editor.patch`/`put`/`remove`, sonst fehlt Rückgängig.
- `text` ist ein `Y.Text` (gleichzeitiges Schreiben), alles andere einfache Werte. Schreiben nur über `shared/ytext.mjs`.
- Tabellen: Zellen sind eigene `Y.Text` im Element, Schlüssel `c_<Zeile>_<Spalte>`; ändern nur über `shared/table.mjs`.
- Kommentare liegen in der Map `comments`, Abstimmung, Timer und verdecktes Schreiben in `meta`.
- React-Komponenten nie innerhalb einer anderen Komponente definieren, sonst werden sie bei jeder Änderung am Board neu aufgebaut.
- Sperren (`lk`): 1 = gesperrt, 2 = für alle gesperrt, nur Moderation entsperrt, 3 = nur für Gäste gesperrt. In der Oberfläche immer `editor.lk(e)` fragen, nie `e.lk`.
- Tests: `npm test`. Sie laufen auch beim Docker-Build; schlägt einer fehl, startet die neue Fassung nicht.
- Kein `node_modules` in diesem Ordner anlegen (OneDrive). Gebaut wird im Container.
- Eigene Gestaltung beibehalten: keine Namen, Logos, Symbole oder Vorlagen von Miro übernehmen.


## Veröffentlichen

- Das Repository ist öffentlich: keine Zugangsdaten, Serveradressen, Namen von Kunden oder echten Board-Inhalte, auch nicht in Tests.
- Texte für „Über mich“ und „Datenschutz“ liegen in `site/` (nicht in Git). Ändert sich, was die App speichert oder weitergibt, `site/privacy.*.md` anpassen.
- Serverdaten stehen in `.deploy.env` (nicht in Git), Geheimnisse nur auf dem Server und im Passwortmanager.
- `release.bat`: prüfen, committen, zu GitHub, dann `scripts/deploy.py ausrollen`. Nur auf ausdrücklichen Wunsch ausführen.
- Zurück zur vorherigen Fassung: `py -3 scripts/deploy.py zurueck`.
