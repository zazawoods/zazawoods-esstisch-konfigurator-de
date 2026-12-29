#!/usr/bin/env python3
"""Baut configurator/js/interior.js für den niederländischen Konfigurator:
gleiche Funktion, niederländische Texte, Bilder kommen vom deutschen Server.
Aufruf: python3 tools/interieur-nl.py <Pfad zum NL-Repo>/configurator/js/interior.js
Bricht ab, wenn ein Text fehlt, damit nach Änderungen nichts Deutsches durchrutscht."""
import re, sys, os
SERVER = 'https://zazawoods-esstisch-konfigurator-production.up.railway.app'
T = [
 ("export const API = '', SHOP = '';", f"export const API = '{SERVER}', SHOP = '?shop=nl';"),
 ("const MERKEN = 'zw-interieur-bilder'", "const MERKEN = 'zw-interieur-bilder-nl'"),
 ("['skandi', 'Skandinavisch']", "['skandi', 'Scandinavisch']"), ("['loft', 'Industrial Loft']", "['loft', 'Industriële loft']"), ("['landhaus', 'Landhaus']", "['landhaus', 'Landelijk']"),
 ("Die Interieur-Ansicht ist gerade nicht verfügbar. Bitte versuchen Sie es später noch einmal.", "De interieurweergave is momenteel niet beschikbaar. Probeer het later nog eens."),
 ("Es werden gerade schon mehrere Bilder für Sie erstellt. Bitte warten Sie einen Moment.", "Er worden al meerdere afbeeldingen voor u gemaakt. Een moment geduld a.u.b."),
 ("Heute wurden bereits sehr viele Bilder erstellt. Bitte versuchen Sie es morgen wieder.", "Er zijn vandaag al heel veel afbeeldingen gemaakt. Probeer het morgen opnieuw."),
 ("Dieses Foto konnte nicht verwendet werden. Bitte wählen Sie ein anderes Foto (JPG oder PNG).", "Deze foto kon niet worden gebruikt. Kies een andere foto (JPG of PNG)."),
 ("Für diese Kombination ist die Interieur-Ansicht noch nicht verfügbar.", "Voor deze combinatie is de interieurweergave nog niet beschikbaar."),
 ("Ihr Tisch wird vorbereitet…", "Uw tafel wordt voorbereid…"), ("Der Raum wird eingerichtet…", "De ruimte wordt ingericht…"),
 ("Licht und Schatten werden gesetzt…", "Licht en schaduw worden toegevoegd…"), ("Gleich sind Ihre Bilder fertig…", "Uw afbeeldingen zijn bijna klaar…"),
 ("Im Interieur ansehen", "In interieur bekijken"), ("Interieur-Foto erstellen", "Interieurfoto maken"),
 ("Ihr Tisch im Interieur", "Uw tafel in het interieur"), ("Ihre Bilder aus dieser Sitzung", "Uw afbeeldingen uit deze sessie"),
 ("Die Bilder werden mit künstlicher Intelligenz (KI) erstellt. Farbe, Maserung, Größe und Details können vom echten Produkt abweichen. Maßgeblich ist Ihre Konfiguration.",
  "De afbeeldingen worden gemaakt met kunstmatige intelligentie (AI). Kleur, houtnerf, afmetingen en details kunnen afwijken van het echte product. Uw configuratie is bepalend."),
 ("Foto entfernen", "Foto verwijderen"), ("Foto vom eigenen Raum hochladen", "Foto van uw eigen ruimte uploaden"), ("Foto vom eigenen Raum machen", "Foto van uw eigen ruimte maken"),
 ("aria-label=\"Foto vom eigenen Raum\"", "aria-label=\"Foto van uw eigen ruimte\""), ("oder Wohnstil wählen:", "of kies een woonstijl:"), ("aria-label=\"Wohnstil\"", "aria-label=\"Woonstijl\""),
 ("Bild vom neuen Tisch erstellen", "Afbeelding van de nieuwe tafel maken"), ("Bild erstellen", "Afbeelding maken"), ("Neues Bild erstellen", "Nieuwe afbeelding maken"),
 ("Zweite Ansicht erstellen", "Tweede weergave maken"), ("Eine zweite Ansicht dieses Tisches ist inklusive und zählt nicht extra. ", "Een tweede weergave van deze tafel is inbegrepen en telt niet extra mee. "),
 ("Die zweite Ansicht konnte nicht erstellt werden. Bitte versuchen Sie es noch einmal.", "De tweede weergave kon niet worden gemaakt. Probeer het nog eens."),
 ("Bild herunterladen", "Afbeelding downloaden"), ("In den Warenkorb", "In winkelwagen"), ("Bild in groß", "Afbeelding groot"),
 ("Große Ansicht schließen", "Grote weergave sluiten"), ("aria-label=\"Schließen\"", "aria-label=\"Sluiten\""), ("Vorheriges Bild", "Vorige afbeelding"), ("Nächstes Bild", "Volgende afbeelding"), ("Bild vergrößern", "Afbeelding vergroten"),
 ("aria-label=\"Verkleinern\"", "aria-label=\"Verkleinen\""), ("aria-label=\"Vergrößern\"", "aria-label=\"Vergroten\""), ("KI-Bild, kann vom echten Produkt abweichen", "AI-afbeelding, kan afwijken van het echte product"),
 ("'de-DE'", "'nl-NL'"),
 (" Neue Anfragen sind ${d.toDateString() === new Date().toDateString() ? 'heute' : 'morgen'} ab ${uhr} Uhr möglich.", " Nieuwe aanvragen zijn ${d.toDateString() === new Date().toDateString() ? 'vandaag' : 'morgen'} vanaf ${uhr} uur mogelijk."),
 ("Sie haben das Limit von ${quota.limit} Anfragen pro Tag erreicht. Es wird 24 Stunden nach Ihrer ersten Anfrage zurückgesetzt.", "U heeft de limiet van ${quota.limit} aanvragen per dag bereikt. Deze wordt 24 uur na uw eerste aanvraag gereset."),
 ("Maximal ${quota.limit} Anfragen mit je 2 Bildern pro Tag und Gerät.", "Maximaal ${quota.limit} aanvragen met elk 2 afbeeldingen per dag en apparaat."),
 (" Tageslimit erreicht.", " Daglimiet bereikt."), (" Noch ${quota.rest} übrig.", " Nog ${quota.rest} over."), ("`Bild ${i + 1}: ", "`Afbeelding ${i + 1}: "),
 ("KI-Visualisierung Ihres Tisches in Ihrem Raum", "AI-visualisatie van uw tafel in uw ruimte"), ("KI-Visualisierung Ihres Tisches in einem Wohnraum", "AI-visualisatie van uw tafel in een woonruimte"),
 ("'KI-Visualisierung'", "'AI-visualisatie'"), ("Beispielbild (Test)", "Voorbeeldafbeelding (test)"),
 ("Dieses Bild zeigt eine frühere Auswahl: ", "Deze afbeelding toont een eerdere keuze: "), ("Mit den Pfeilen wechseln Sie zwischen den Bildern. ", "Met de pijlen wisselt u tussen de afbeeldingen. "), ("Zum Vergrößern auf das Bild tippen.", "Tik op de afbeelding om te vergroten."),
 ("Foto Ihres Raums'", "Foto van uw ruimte'"), ("Ihr Tisch in der 3D-Vorschau", "Uw tafel in 3D"), ("Anderes Foto wählen", "Andere foto kiezen"), ("Tisch in meinen Raum stellen", "Tafel in mijn ruimte plaatsen"),
 ("Ihr Foto wird zum Erstellen der Bilder an Google übermittelt und von uns nicht gespeichert. Bitte keine Fotos mit Personen verwenden.", "Uw foto wordt naar Google gestuurd om de afbeeldingen te maken en wordt niet door ons opgeslagen. Gebruik a.u.b. geen foto's met personen."),
 ("Wählen Sie einen Wohnstil oder machen Sie ein Foto Ihres Raums.", "Kies een woonstijl of maak een foto van uw ruimte."), ("Wählen Sie einen Wohnstil oder laden Sie ein Foto Ihres Raums hoch.", "Kies een woonstijl of upload een foto van uw ruimte."),
 (" Das Erstellen kann bis zu einer Minute dauern.", " Het maken kan tot een minuut duren."), ("Die Interieur-Ansicht ist gerade nicht verfügbar.", "De interieurweergave is momenteel niet beschikbaar."),
 ("Das Bild konnte nicht erstellt werden. Bitte versuchen Sie es noch einmal.", "De afbeelding kon niet worden gemaakt. Probeer het nog eens."),
 ("Das Bild konnte nicht heruntergeladen werden. Bitte versuchen Sie es noch einmal.", "De afbeelding kon niet worden gedownload. Probeer het nog eens."),
 ("Zaza-Woods-Tisch-KI-Bild-", "Zaza-Woods-tafel-AI-afbeelding-"),
]
src = open(os.path.join(os.path.dirname(__file__), '..', 'configurator', 'js', 'interior.js'), encoding='utf8').read()
T.sort(key=lambda x: -len(x[0]))
for de, nl in T:
    if de not in src: sys.exit(f'Text nicht gefunden: {de[:70]}')
for i, (de, nl) in enumerate(T): src = src.replace(de, f'\0{i}\0')
for i, (de, nl) in enumerate(T): src = src.replace(f'\0{i}\0', nl.replace("foto's", "foto\\'s"))
src = re.sub(r"Foto\\'s", "Foto\\'s", src)
code = '\n'.join(l.split(' // ')[0] for l in src.split('\n') if not l.strip().startswith('//'))
for w in ['Bitte', 'Bilder', 'Ihr ', 'Ihre', ' und ', 'Tisch ', 'können', 'wählen']:
    for m in re.finditer(r"""['"`>][^'"`<]*""" + re.escape(w) + r"""[^'"`<]*['"`<]""", code): sys.exit(f'Noch deutsch: {m.group(0)[:90]}')
open(sys.argv[1], 'w', encoding='utf8').write('// AUTOMATISCH ERZEUGT aus dem deutschen Repo mit tools/interieur-nl.py, nicht von Hand ändern.\n' + src)
print('ok', len(src))
