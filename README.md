# Karteikarten

![Eine Krabbe hält eine Karte hoch, darunter drei Antworten](docs/karteikarten.svg)
![Der Krabbenlauf am Strand](docs/karteikarten-lauf.svg)

Claude arbeitet, du wartest. In der Zeit hält eine Krabbe dir in der Seitenleiste Karten zu dem hoch, was gerade gebaut wird. So lernst du nebenbei, was in deinem Projekt steckt.

Ist Claude fertig oder braucht er dich, hält alles sofort an. Dein Spiel wartet, bis du auf «Weiterspielen» drückst.

## Die Spiele

- **Karten:** umdrehen, «Gewusst» oder «Nochmals üben».
- **Quizkrabbe:** eine Frage, drei Antworten. Was falsch war, kommt später wieder.
- **Fehlerfischer:** ein paar Zeilen Code, eine ist falsch. Zwei Versuche, der erste zählt.
- **Muschelpaare:** Begriff und Erklärung finden. Ab vier Karten.
- **Krabbenlauf:** über Steine und Wellen springen, mit Klick oder Leertaste. Hat nichts mit Lernen zu tun und geht auch ohne Karten.
- **Sandburg:** Jede gelernte Karte gibt einen Stein. Gelernt ist eine Karte, die du zweimal nacheinander richtig hattest, mit mindestens drei Minuten Abstand. Die Burg wächst über alle Projekte.

Karten, die du kannst, ruhen immer länger: drei Minuten, einen Tag, drei Tage, eine Woche, drei Wochen.

## Bedienen

- `/karteikarten` öffnet die Seitenleiste.
- **Karten machen** erstellt bis zu 6 Karten und 2 Fehler zum Fischen aus der laufenden Sitzung.
- Arbeitet Claude länger als 30 Sekunden, bietet eine Zeile über dem Eingabefeld die Karten an. «Nicht jetzt» blendet sie für diese Sitzung aus.

Im Terminal nimmt der Krabbenlauf nach einem Klick die Tasten. Mit Esc gehen sie zurück ins Eingabefeld, und beim Anhalten von selbst.

## Was es kostet

Spielen kostet nichts. Nur der Knopf «Karten machen» stellt **eine Anfrage an Claude Haiku**, einige tausend Tokens. Das zählt zu deinem Verbrauch. Von selbst entsteht nie eine Karte.

## Was gelesen, gesendet und gespeichert wird

Beim Druck auf «Karten machen» liest die Mod das Ende der laufenden Sitzung: deine letzten Nachrichten, Claudes letzte Antworten und kurze Stücke aus Dateien, die Claude gelesen oder geändert hat. Höchstens rund 9000 Zeichen davon gehen an Haiku. Dateien wie `.env` oder `*.pem` und Stellen, die nach einem Schlüssel aussehen, bleiben draussen. Lässt sich das nicht prüfen, wird nichts gesendet.

Karten, Steine und Rekord liegen im Speicher von Claude Code auf deinem Rechner, die Karten getrennt nach Projekt, höchstens 60 und 20 Fehler.

## Einstellungen

| Einstellung | Ab Werk | Was sie tut |
| --- | --- | --- |
| Hinweis beim Warten | an | aus: nur noch mit `/karteikarten` |
| Bewegung | an | aus: die Krabbe steht still. Der Krabbenlauf bewegt sich trotzdem, sobald du ihn startest |
| Lieblingskrabbe | leer | Krabben-Code nur für diese Mod. Leer: die Lieblingskrabbe aller Mods, sonst eine mit Strohhut |

## Grenzen

- Haiku kann sich irren. Eine Karte ist ein Anstoss, kein Lehrbuch.
- Ist in der Sitzung noch kaum etwas passiert, gibt es keine Karten.
- Der Krabbenlauf läuft in der Desktop-App und im Terminal, nicht auf dem Handy und nicht in VS Code.
- Sind noch Sub-Agenten im Hintergrund am Werk, meldet die Krabbe trotzdem «Claude ist fertig», sobald die Hauptsitzung antwortet.

## Installieren

```
/plugin install karteikarten --marketplace RON-000000/claude-karteikarten
```

Entwickeln: `claude plugin validate .` und `claude plugin test .`

## Herkunft

Eigene Umsetzung. Die Figur ist selbst gezeichnet und eng an das Maskottchen von Claude Code angelehnt, das Anthropic gehört. Das Projekt steht in keiner Verbindung zu Anthropic. Lizenz des Codes: MIT
