# Stand 29.12.2026
DE und NL live. Schalter: INTERIOR_DE=0 / INTERIOR_NL=0 (Railway, DE-Projekt) blendet den Knopf aus.
Störungen: interior/gesund.js (prüft Google, blendet aus und wieder ein). Tracker liest /api/interior/zustand (server/routes/photo-monitor.js in main-system).
Kosten: etwa 0,047 USD je Bild, Tagesgrenze INTERIOR_DAILY_LIMIT (80). NL-Datei neu erzeugen: tools/interieur-nl.py, Upload über GitHub-Web.
