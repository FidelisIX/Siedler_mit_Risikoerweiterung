# Regelvergleich: Archipel – Catan – Risiko

Stand: 2026-11-30, Archipel-Code auf `main` (nach Positionsspiel, Truppen nur in Städten, stärkerem Wachturm). Vergleich der **Regelstrukturen**, nicht der Inhalte
im Detail. Bei Regeländerungen in Archipel diese Datei mit anpassen.

## Quellen

Die Regeln von Catan und Risiko stammen aus den Recherche-Dokumenten früherer Claude-Sitzungen in diesem Repository.
Sie verweisen dort Regel für Regel auf ihre Primärquellen. Für diesen Vergleich wurden sie **nicht** erneut mit den
Anleitungen abgeglichen.

| Kürzel | Dokument | Fester Stand (verwendete Version) | Aktueller Stand | Primärquellen darin |
|---|---|---|---|---|
| **[C]** | Catan Basisspiel | [catan_basisspiel_regeln.md @ 3399a95](https://github.com/FidelisIX/siedler_mit_risikoerweiterung/blob/3399a95880a671ed61f924673958fa0b3c01f006/regeln/catan_basisspiel_regeln.md) ([JSON](https://github.com/FidelisIX/siedler_mit_risikoerweiterung/blob/3399a95880a671ed61f924673958fa0b3c01f006/regeln/catan_basisspiel_regeln.json)) | [Branch `claude/gracious-keller-mmnckx`](https://github.com/FidelisIX/siedler_mit_risikoerweiterung/blob/claude/gracious-keller-mmnckx/regeln/catan_basisspiel_regeln.md) | CATAN GmbH / CATAN Studio: *CATAN – The Game, Rulebook*, 6. Ed., © 2025; CATAN Studio: *Game Rules & Almanac*, 2020; Kosmos: *Almanach*, 2015 und *Jubiläumsausgabe* |
| **[S]** | Catan Seefahrer (allgemeine Regeln, ohne Szenarien) | [catan_seefahrer_regeln.md @ 3399a95](https://github.com/FidelisIX/siedler_mit_risikoerweiterung/blob/3399a95880a671ed61f924673958fa0b3c01f006/regeln/catan_seefahrer_regeln.md) ([JSON](https://github.com/FidelisIX/siedler_mit_risikoerweiterung/blob/3399a95880a671ed61f924673958fa0b3c01f006/regeln/catan_seefahrer_regeln.json)) | [Branch `claude/gracious-keller-mmnckx`](https://github.com/FidelisIX/siedler_mit_risikoerweiterung/blob/claude/gracious-keller-mmnckx/regeln/catan_seefahrer_regeln.md) | CATAN GmbH: *Seafarers Rulebook*, © 2025; Kosmos: *Seefahrer, Spielanleitung*, © 2025 |
| **[R]** | Risiko | [docs/risiko/regeln.md @ 8bcf764](https://github.com/FidelisIX/siedler_mit_risikoerweiterung/blob/8bcf764af07f3fa3f455ea7a10bcb2c4db1947b6/docs/risiko/regeln.md) ([JSON](https://github.com/FidelisIX/siedler_mit_risikoerweiterung/blob/8bcf764af07f3fa3f455ea7a10bcb2c4db1947b6/docs/risiko/regeln.json)) | [Branch `claude/determined-ramanujan-f792zo`](https://github.com/FidelisIX/siedler_mit_risikoerweiterung/blob/claude/determined-ramanujan-f792zo/docs/risiko/regeln.md) | Hasbro: *RISIKO Regelbuch B7404*, © 2015 (Primärquelle); ältere Hasbro-Ausgaben 1999/2004; Osborne (2003), *Mathematics Magazine* 76(2) |
| **[A]** | Archipel | Code: [`server/game.js`](../server/game.js), [`server/map.js`](../server/map.js), Regeln im [README](../README.md) | – | – |

Abschnittsangaben wie „[C] §6“ beziehen sich auf die Kapitel des jeweiligen Dokuments.

## Regelstruktur im Vergleich

| Bereich | Catan | Risiko | Archipel |
|---|---|---|---|
| **Spielerzahl** | 3–4 [C] (Titel) | 2–5; zu zweit nur als Duell mit neutraler Armee [R] §2, §5.2 | 2–6, dazu Computergegner |
| **Karte** | Hexfelder, Gebäude auf Kreuzungen, Straßen auf Wegen, variabler Aufbau [C] §1, §3; Meerfelder nur mit Seefahrer [S] §1 | 42 feste Gebiete in 6 Kontinenten [R] §1, §6 | Hexfelder, Gebäude **auf** den Feldern; zufällige Inselgruppen, Vorlagen, Karteneditor; Wasser |
| **Gebietseinteilung** | – | Kontinente mit Verstärkungsbonus bei vollständigem Besitz [R] §4.1 | 6 Regionen, automatisch gleich groß; Streuungs-Bonus +1/+2 Punkte für Gebäude in 4/6 Regionen |
| **Platzwahl** | Zahlenchips machen Felder unterschiedlich ertragreich [C] §5 | Kontinentboni [R] §4.1 | Feldqualität karg/normal/reich, je Region gleich verteilt |
| **Aufbau** | Schlangenreihenfolge, 2 Siedlungen + Straßen, Abstandsregel, Startrohstoffe von der 2. Siedlung [C] §3.3 | Gebiete verteilt oder gewählt, 25–40 Start-Infanterie [R] §3 | Schlangenreihenfolge, 2 Start-Dörfer, Abstandsregel; feste Startrohstoffe |
| **Zugablauf** | Würfeln → Handeln/Bauen/Karte in beliebiger Reihenfolge; DE 2015: feste Reihenfolge [C] §4 | Verstärken → Angreifen → Truppen bewegen [R] §4 | Würfeln → Bauen/Handeln/Militär beliebig → Zugende |
| **Einnahmen** | Augensumme 2W6, Zahlenchips; Siedlung 1, Stadt 2 [C] §5 | Keine Würfel: max(3, Gebiete/3) + Kontinentbonus + Kartensätze [R] §4.1 | Regionswürfel + Geländewürfel in jedem Zug; Ertrag nach Feldqualität (Dorf 1–2, Stadt 1–3), bei doppeltem Treffer doppelt |
| **Störmechanik** | Bei 7: Handlimit 7, Räuber blockiert Feld und raubt [C] §6; Seeräuber [S] §5 | – | **keine** |
| **Handel** | Nur der aktive Spieler; kein Verschenken; Bank 4:1, Häfen 3:1 / 2:1 [C] §7 | keiner | Nur der aktive Spieler, Angebot an einen Mitspieler, beide Seiten nicht leer; Bank 3:1, Markt 2:1, Team-Häfen 2:1 |
| **Bauen** | Straße, Siedlung (Limit 5), Stadt (Limit 4), Entwicklungskarte [C] §8; Schiffe bauen und versetzen [S] §4 | Nicht vorhanden | 9 Gebäudetypen ohne Limit, Dorf → Stadt als Ausbau, Schiffe; **keine Straßen** (Reichweite über Nachbarfelder und Schiffe) |
| **Karten** | 25 Entwicklungskarten, Größte Rittermacht, Längste Handelsstraße [C] §9, §10 | Gebietskarten mit Satztausch, Missionskarten [R] §4.2, §5.1 | **keine** |
| **Truppen** | – | Kostenlose Verstärkung jeden Zug [R] §4.1 | Rekrutieren nur in eigenen Städten, kostet 1 Nahrung + 1 Erz, höchstens 6 pro Feld |
| **Kampf** | – | Bis zu 3 gegen 2 Würfel, paarweise verglichen, beliebig oft wiederholbar [R] §4.3 | Ein Wurf pro Angriff: Truppen + 1W6 gegen Truppen + stationäre Truppen + Wachturm + 1W6; höchstens 2 Angriffe pro Zug, je 1 Nahrung; Schonfrist 2 Runden |
| **Gleichstand** | – | Verteidiger gewinnt [R] §4.3 | Verteidiger gewinnt |
| **Nach dem Sieg** | – | Einheiten ziehen ein, mindestens 1 bleibt zurück [R] §4.3 | Das Gebäude wechselt den Besitzer, die Überlebenden ziehen ein |
| **Bewegung** | Schiffe versetzen [S] §4 | 1× pro Zug entlang eigener Gebiete [R] §4.4 | 1× pro Zug zu einem erreichbaren eigenen oder Team-Gebäude, auch über Schiffe |
| **Befestigung** | – | – | Stationäre Truppen je Gebäude; Wachturm (+1 im Umkreis 2, bis +2; Schutz vor Angriffen von See); Limes (schirmt Nachbarn ab) |
| **Ausscheiden** | In [C] nicht vorgesehen (kein Kampf) | ja, die Karten gehen an den Eroberer [R] §4.3 | In der Eroberungs-Variante wählbar |
| **Sieg** | 10 Siegpunkte, nur im eigenen Zug geprüft [C] §2, §11 | Mission, Weltherrschaft oder Hauptquartiere [R] §2, §5 | Wählbar: Punkteziel 10–20 (am Ende des eigenen Zuges), alle besiegen, optionales Rundenlimit, Abstimmung nach 150 Runden |
| **Teams** | In [C] nicht enthalten | In [R] nicht enthalten | ja, Punkte werden addiert |

## Zusammenfassung

**Gemeinsamkeiten**

- **Mit Catan:** würfelgesteuerte Produktion auf Hexfeldern, zweistufiges Bauen (Dorf → Stadt), Aufbau in
  Schlangenreihenfolge mit Abstandsregel, Handel nur durch den aktiven Spieler, Punkteziel, das im eigenen Zug
  geprüft wird.
- **Mit Risiko:** Gebiete bzw. Gebäude mit Truppen erobern, Ausscheiden, eine Truppenbewegung pro Zug,
  Gleichstand für den Verteidiger.

**Bewusst anders**

- Regions- und Geländewürfel statt Zahlenchips
- Kein Räuber und keine Karten
- Keine Straßen; die Gebäude stehen auf den Feldern
- Rekrutieren kostet Rohstoffe, statt dass es kostenlose Verstärkung gibt
- Ein Kampfwurf mit Summen statt paarweisem Würfelvergleich
- Stationäre Besatzungen und Befestigungsgebäude

**Nur in Archipel:** Feldqualität und Streuungs-Bonus, Teams, Karteneditor mit asymmetrischen Inseln, Fischerei, wählbare Siegbedingungen mit Abstimmung,
Computergegner, Statistik, Raumsicherung über Neustarts.

**Nur in den Vorlagen:** Kartenmechaniken (Entwicklungs-, Gebiets- und Missionskarten), Störmechaniken (Räuber,
Handlimit), Bonuspunkte für Wege oder Armeegröße, Verstärkung durch den Besitz ganzer Gebiete.
