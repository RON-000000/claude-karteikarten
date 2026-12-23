# Karteikarten

![Eine Krabbe hält eine Karte hoch, darunter drei Antworten](docs/karteikarten.svg)
![Der Krabbenlauf am Strand](docs/karteikarten-lauf.svg)

Claude arbeitet, du wartest. In der Zeit hält eine Krabbe dir in der Seitenleiste Karten zu dem hoch, was gerade gebaut wird. So lernst du nebenbei, was in deinem Projekt steckt.

Ist Claude fertig oder braucht er dich, hält alles sofort an. Dein Spiel wartet, bis du auf «Weiterspielen» drückst. Der Rekord im Krabbenlauf bleibt dabei erhalten.

## Die Spiele

- **Karten:** umdrehen, «Gewusst» oder «Nochmals üben».
- **Quizkrabbe:** eine Frage, drei Antworten. Was falsch war, kommt später wieder.
- **Fehlerfischer:** ein paar Zeilen Code, eine ist falsch. Zwei Versuche, der erste zählt.
- **Muschelpaare:** Begriff und Erklärung finden. Ab vier Karten.
- **Krabbenlauf:** über Steine und Wellen springen, mit Klick oder Leertaste. Hat nichts mit Lernen zu tun und geht auch ohne Karten.
- **Sandburg:** Jede gelernte Karte gibt einen Stein. Gelernt ist eine Karte, die du zweimal nacheinander richtig hattest, mit mindestens drei Minuten Abstand. Die Burg wächst über alle Projekte.

Karten, die du kannst, ruhen immer länger: drei Minuten, einen Tag, drei Tage, eine Woche, drei Wochen. Ruhen alle, steht «Alles geübt» da und wann die nächste wartet. Mit «Trotzdem üben» geht es weiter, nur zählt Richtig dann noch nicht.

Nach der Lösung gibt es zwei Knöpfe:

- **Claude dazu fragen** schreibt eine fertige Frage zur Karte ins Eingabefeld, hinter das, was dort schon steht. Abschicken musst du sie selbst.
- **Karte entfernen** nimmt eine falsche oder unnütze Karte aus dem Stapel. «Rückgängig» holt sie zurück, solange du nicht weitergehst. Haiku soll sie nicht nochmals machen, und kommt sie trotzdem, wird sie aussortiert. Gemerkt werden die letzten 60.

## Bedienen

- `/karteikarten` öffnet die Seitenleiste.
- **Karten machen** erstellt bis zu 6 Karten und 2 Fehler zum Fischen aus der laufenden Sitzung.
- Arbeitet Claude länger als 30 Sekunden, bietet eine Zeile über dem Eingabefeld die Karten an. Nach einer Rückfrage von Claude kommt sie wieder, sobald er nochmals 30 Sekunden gearbeitet hat. «Nicht jetzt» blendet sie für diese Sitzung aus. Steht dort schon eine wichtigere Zeile einer anderen Krabben-Mod, wartet sie.

Im Terminal nimmt der Krabbenlauf nach einem Klick die Tasten. Mit Esc gehen sie zurück ins Eingabefeld, und beim Anhalten von selbst.

## Was es kostet

Spielen kostet nichts. Nur der Knopf «Karten machen» stellt **eine Anfrage an Claude Haiku**, einige tausend Tokens. Das zählt zu deinem Verbrauch. Von selbst entsteht nie eine Karte.

## Was gelesen, gesendet und gespeichert wird

Beim Druck auf «Karten machen» liest die Mod das Ende der laufenden Sitzung: deine letzten Nachrichten, Claudes letzte Antworten und kurze Stücke aus Dateien, die Claude gelesen oder geändert hat. Höchstens rund 9000 Zeichen davon gehen an Haiku. Dateien wie `.env` oder `*.pem` und Stellen, die nach einem Schlüssel oder Passwort aussehen, bleiben draussen. Lässt sich das nicht prüfen, wird nichts gesendet.

Begriffe und Code-Anfänge entfernter Karten gehen mit, damit sie nicht nochmals entstehen.

Karten, Steine, Rekord und die Liste der entfernten Karten liegen im Speicher von Claude Code auf deinem Rechner, die Karten getrennt nach Projekt, höchstens 60 und 20 Fehler. Worktrees unter `.claude/worktrees` teilen sich die Karten ihres Projekts. Ältere Stapel aus Worktrees kommen beim nächsten Öffnen dazu. Wird es dabei zu viel, bleiben die Karten, die du am besten kannst.

«Claude dazu fragen» schaut nach, ob im Eingabefeld schon etwas steht, und speichert davon nichts.

## Einstellungen

| Einstellung | Ab Werk | Was sie tut |
| --- | --- | --- |
| Hinweis beim Warten | an | aus: nur noch mit `/karteikarten` |
| Bewegung | an | aus: die Krabbe steht still. Der Krabbenlauf bewegt sich trotzdem, sobald du ihn startest |
| Lieblingskrabbe | leer | Krabben-Code nur für diese Mod. Leer: die Lieblingskrabbe aller Mods, sonst eine mit Strohhut |

## Grenzen

- Haiku kann sich irren. Eine Karte ist ein Anstoss, kein Lehrbuch. Falsche kannst du entfernen.
- Ist in der Sitzung noch kaum etwas passiert, gibt es keine Karten.
- Der Krabbenlauf läuft in der Desktop-App und im Terminal, nicht auf dem Handy und nicht in VS Code.
- Sind noch Sub-Agenten im Hintergrund am Werk, meldet die Krabbe trotzdem «Claude ist fertig», sobald die Hauptsitzung antwortet.

## Installieren

Im Terminal, in Claude Code:

```
/plugin install karteikarten --marketplace RON-000000/claude-karteikarten
```

Aus der Shell:

```bash
claude plugin install karteikarten --marketplace RON-000000/claude-karteikarten
```

In der Desktop-App: neben dem Eingabefeld auf +, dann Plugins, «Add marketplace» mit `RON-000000/claude-karteikarten`, dann «Add plugin».

Entwickeln: `claude plugin validate .` und `claude plugin test .`

## Herkunft

Eigene Umsetzung. Die Figur ist selbst gezeichnet und eng an das Maskottchen von Claude Code angelehnt, das Anthropic gehört. Das Projekt steht in keiner Verbindung zu Anthropic. Lizenz des Codes: MIT
