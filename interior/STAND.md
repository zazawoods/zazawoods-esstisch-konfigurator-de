# Stand 28.12.2026, 16:25 (nur Test-Zweig)

LIVE: Knopf in DE und NL ausgeschaltet. Schalter in interior/index.js auf main: PAUSE=true (DE), NL_AN=false (NL).
NL-Code ist hochgeladen (Test: <NL-Server>/?interieur=1). Test-Zweig hat zusätzlich interior/studio.js, darf NIE auf main.

NEU im Test-Zweig, noch NICHT live:
- Zweite Ansicht erst auf Wunsch (Knopf/Pfeil), zählt nicht extra: bild:0 / bild:1, limit.zweites()
- Feste Regeln und Namen aus dem Google-Flow-Chat "Перекраска ножек для столов" (Projekt дек. 26 - 12:14) im Prompt, Lamellen 15 cm, Bootsform mit klaren Ecken
- Tagesgrenze 80 Erstellungen, Protokoll der Token (GET /api/studio mit Schlüssel)

OFFEN, in dieser Reihenfolge:
1. UI-Test (/home/claude/zwde.py, zw.py mit mock2.js): Fall "Fehler bei Bild 2" klären. Nach dem Fehler (HTTP 400) kam ungefragt eine zweite Anfrage. Alles andere bestanden.
2. Google: Spend cap prüfen (21,16 von 25 USD belegt, Guthaben 24,60), Nutzer muss anheben. Danach EINE echte Anfrage, Kosten ablesen. Tests insgesamt höchstens 1-2 USD.
3. Eigener Raum: Bild 2 (neue beige Stühle) unterscheidet sich? (Die 30er-Fotoserie macht der Nutzer selbst, nichts mehr dafür erzeugen.)
4. Auf main bringen, PAUSE=false, im Shop testen.
5. NL: interior.js mit tools/interieur-nl.py neu erzeugen, über GitHub-Web hochladen, Text in Shopify NL > Settings > Policies > Privacy policy als neuer Artikel vor "Contact" (Nutzer hat zugestimmt), dann NL_AN=true, Test.
6. studio.js entfernen. Alle Wünsche des Nutzers noch einmal abgleichen.
