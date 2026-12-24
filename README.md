# DockOttr

<img src="public/otter.webp" width="116" alt="DockOttr mit türkisfarbener Mütze und blauem Container" align="right" />

DockOttr prüft die Images eines Docker-Hosts und zeigt verfügbare Updates auf einer deutschsprachigen Oberfläche für Desktop und Mobilgeräte. Du bestimmst, welche Container automatisch aktualisiert werden dürfen.

## Erste Schritte

1. Starte das private Image `ghcr.io/tg099/dockottr:latest` auf einem Linux-Host mit AMD64 und Docker Engine API 1.47. Der Dienst lauscht intern auf HTTP-Port 8080. Binde den Docker-Socket und ein für UID 1000 beschreibbares Verzeichnis unter `/data` ein.
2. Verbinde den Reverse Proxy mit demselben Docker-Netz und leite HTTPS an `http://dockottr:8080` weiter. In diesem Beispiel heißt der Container `dockottr`. Es ist kein Host-Port nötig.
3. Lege beim ersten Aufruf ein Administratorkonto mit mindestens acht Zeichen im Passwort an. Der erste erfolgreiche Abschluss schließt die Registrierung. Weitere Konten mit Lesezugriff oder Administratorrechten legst du unter **Benutzer** an.
4. Überprüfe den ersten Scan und konfiguriere unter **Prüfregeln** die gewünschten Ausnahmen. Unter **Benachrichtigungen** kannst du Discord, ntfy, Gotify und Telegram verbinden und jede Verbindung einzeln testen.

### Beispiel für Docker Compose

Passe das Netz, die Gruppe des Sockets aus `stat -c %g /var/run/docker.sock`, den Proxy und das erlaubte IPv4-Netz vor dem Start an. Der Proxy muss `X-Real-IP` selbst aus der tatsächlichen Clientadresse setzen und fremde Werte überschreiben.

```yaml
services:
  dockottr:
    image: ghcr.io/tg099/dockottr:latest
    container_name: dockottr
    restart: unless-stopped
    networks: [proxy]
    group_add: ["${DOCKER_GID}"]
    read_only: true
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - dockottr-data:/data
    environment:
      SETUP_CIDR: 192.168.1.0/24
      TRUSTED_PROXY: reverse-proxy
      COOKIE_SECURE: "true"
networks:
  proxy:
    external: true
volumes:
  dockottr-data:
```

Die optionale Einstellung `SETUP_CIDR` beschränkt ausschließlich die Ersteinrichtung. Ohne diese Einstellung darf jeder erreichbare Client das erste Konto anlegen. Mit `TRUSTED_PROXY` prüft DockOttr auch, ob die Anfrage vom eingestellten Proxy kommt. Verwende für private Installationen nach Möglichkeit auch eine dauerhafte Zugangsbeschränkung am Proxy. Behandle den [Docker-Socket](https://docs.docker.com/engine/security/) als administrativen Zugriff auf den Host.

Für private GHCR-Images lässt sich ein einzelner Docker-Registry-Eintrag als schreibgeschützte JSON-Datei einbinden. Setze `GHCR_AUTH_FILE` auf den Dateipfad im Container. Die Datei enthält nur das Objekt aus `.auths["ghcr.io"]` mit dem Schlüssel `auth`. Nutze einen Zugang mit Leserechten und erneuere die Datei beim Tokenwechsel. Sichere die SQLite-Datenbank und die Datei vertraulich. Passwörter werden mit scrypt gehasht, Dienst-Tokens und Webhooks müssen für die Zustellung aus der Datenbank lesbar sein.

## Regeln und Updates

- Standardmäßig läuft alle sechs Stunden eine Prüfung. Die kürzeste wählbare Zeit beträgt fünf Minuten. **Nur manuell** setzt die geplanten Prüfungen aus. Der Scheduler prüft alle 30 Sekunden, was fällig ist.
- Ein Container mit individueller Regel hat Vorrang vor Gruppen. Gruppen stehen vor Namensregeln. Innerhalb einer Kategorie zählt der erste Treffer. Die Regel gilt als Ganzes. Namensregeln suchen ohne Beachtung von Groß- und Kleinschreibung. Container und Gruppenmitglieder sind an den Namen gebunden.
- **Auto-Updates nur für laufende Container** ist standardmäßig aktiv. Diese Einstellung und die entsprechende Option je Regel betreffen ausschließlich die Automatik. Gestoppte Container lassen sich einzeln und gemeinsam manuell aktualisieren und bleiben gestoppt. **Updates deaktivieren** sperrt weiterhin jede Installation für den betroffenen Container.
- **Alle aktualisieren** zeigt vor dem Start alle verfügbaren, freigegebenen Updates unabhängig von den Ansichtsfiltern. Bereits laufende oder vorgemerkte Updates werden übersprungen. Bis zu drei verschiedene Container können gleichzeitig aktualisiert werden. Weitere Aufträge warten, bis Platz frei ist. DockOttr aktualisiert sich zuletzt und alleine. Pro Container wird ein eigener Wiederherstellungseintrag geführt.
- **Jetzt prüfen** vergleicht den lokalen Registry-Digest mit dem des konfigurierten Tags. Ein geänderter Digest bedeutet einen anderen Build. DockOttr wechselt dabei keine Versionstags. Images mit festem Digest werden als fixiert angezeigt.
- Automatische Installationen sind standardmäßig aus. Nur geplante Prüfungen mit explizit aktivierter Automatik lösen sie aus. Bei einem Fehler wird derselbe Digest bis zum manuellen Eingriff oder einem neuen Image von weiteren automatischen Versuchen ausgenommen.
- DockOttr lädt das Image, kontrolliert den Digest und prüft vor dem Austausch erneut die Regeln. Ein laufender Container wird gestoppt und umbenannt. Der Ersatz übernimmt die Konfiguration, Mounts und Netzwerke, soweit über Docker Inspect rekonstruierbar. Der neue Container muss den Healthcheck bestehen oder ohne Healthcheck rund zehn Sekunden laufen. Dann wird der alte Container entfernt. Bei Fehlern versucht DockOttr, ihn wiederherzustellen. Ein zuvor gestoppter Container bleibt gestoppt und erhält keine Startprüfung.
- Änderungen in der beschreibbaren Schicht des alten Containers gehen beim erfolgreichen Austausch verloren. Sichere wichtige Daten in Volumes oder Bind-Mounts. Eine Wiederherstellung des alten Containers kann Migrationen in Datenbanken oder Volumes nicht rückgängig machen. Prüfe bei kritischen Diensten Kompatibilität und Backups vor jedem Wechsel.
- Für ein Selbstupdate lädt DockOttr zuerst das neue Image. Ein temporärer Helfer aus der laufenden Version übernimmt dann den Austausch, wartet auf den Healthcheck und entfernt sich selbst. Währenddessen ist die Weboberfläche kurz nicht erreichbar. Für automatische Selbstupdates muss die Containerregel von DockOttr selbst die Automatik erlauben. Gruppen und Namensregeln reichen dafür nicht aus.
- Andere Compose- und Swarm-Dienste sowie Container mit geteiltem Netzwerkstack werden extern aktualisiert. Auch für spezielle Konfigurationen wie AutoRemove und VolumesFrom bricht DockOttr den Austausch ab.

## Entwicklung

Verwende Node.js 24.14 oder neuer. `npm ci`, `npm test` und `npm run build` installieren, testen und bauen die App. `HOST=127.0.0.1 npm start` startet Backend und gebaute Oberfläche. Für die Entwicklung kann parallel `npm run dev` laufen. Lokale Daten landen in `data/`. Ohne Docker-Socket bleibt der Server erreichbar und zeigt die Engine als offline an.

GitHub Actions testet bei jedem Push die App, startet das gebaute Image und prüft Austausch und Wiederherstellung an einem temporären Container auf dem Runner. Erfolgreiche Builds erhalten einen Tag aus dem Commit-Hash. Der aktuelle Stand von `main` erhält zusätzlich `latest`. Der Workflow ändert keine laufende Installation.
