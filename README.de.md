# DockOttr

[English](README.md) · [Installation](#erste-schritte) · [Store](#store) · [Prüfregeln](#regeln-und-updates) · [Unraid](#unraid-und-folderview2) · [Lizenz](#lizenz)

DockOttr zeigt dir, welche Docker-Container laufen, wie viel Leistung sie brauchen und für welche Images Updates bereitstehen. Du kannst einzelne Container aktualisieren, feste Prüfzeiten einrichten und bei Ausfällen eine Nachricht erhalten. Im Store kannst du acht Apps einrichten, von Nextcloud und Immich bis zu Home Assistant und Technitium DNS Server.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/de/overview-dark.png">
  <img alt="Updateübersicht mit sieben Beispielcontainern, zwei verfügbaren Updates und individuellen Prüfintervallen" src="docs/screenshots/de/overview-light.png">
</picture>

## Erste Schritte

Das Image `ghcr.io/tg099/dockottr:latest` ist für Linux auf AMD64 gebaut. DockOttr verwendet die Docker Engine API 1.47, lauscht intern auf HTTP-Port 8080 und benötigt ein für UID 1000 beschreibbares Verzeichnis unter `/data`.

Mit `:latest` erhältst du das aktuelle stabile [Release](https://github.com/tg099/dockottr/releases). Wenn du neue Builds nach jedem erfolgreichen Branch-Push testen möchtest, verwende `ghcr.io/tg099/dockottr:testing`. Alle Branches teilen sich diesen Tag. Für eine feste Version verwende die Versionsnummer ohne vorangestelltes `v`, zum Beispiel `ghcr.io/tg099/dockottr:0.1.0`.

> [!IMPORTANT]
> Über den [Docker-Socket](https://docs.docker.com/engine/security/) hat DockOttr administrativen Zugriff auf deinen Host. Beschränke den Zugriff auf vertrauenswürdige Personen. Ohne `SETUP_CIDR` kann jeder, der die Oberfläche erreicht, das erste Administratorkonto anlegen.

### Beispiel für Docker Compose

Dieses Beispiel setzt ein vorhandenes Docker-Netz `proxy` und einen HTTPS-Reverse-Proxy voraus. Speichere es als `compose.yaml`. Passe Netzname, `TRUSTED_PROXY` und das erlaubte IPv4-Netz an. Der Proxy muss `X-Real-IP` selbst aus der tatsächlichen Clientadresse setzen und fremde Werte überschreiben.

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

Starte DockOttr im Verzeichnis der Compose-Datei. Falls das Image zugriffsbeschränkt ist, melde dich vorher bei der [GitHub Container Registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry) an.

```sh
export DOCKER_GID="$(stat -c %g /var/run/docker.sock)"
docker compose up -d
```

1. Leite HTTPS über den Proxy an `http://dockottr:8080` weiter. In diesem Beispiel ist kein Host-Port nötig.
2. Öffne DockOttr im erlaubten Netz. Wähle einen Benutzernamen und ein Passwort mit mindestens acht Zeichen. Das erste Konto erhält Administratorrechte. Danach schließt die Registrierung.
3. Unter **Benutzer** kannst du weitere Administratoren oder Konten mit Lesezugriff anlegen. Überprüfe den ersten Scan und passe unter **Prüfregeln** die Intervalle an. Automatische Installationen sind anfangs ausgeschaltet.

`SETUP_CIDR` beschränkt nur die Ersteinrichtung. Wenn es gesetzt ist, prüft DockOttr mit `TRUSTED_PROXY` auch den Absender der Anfrage. Richte eine dauerhafte Zugangsbeschränkung bei Bedarf am Proxy ein.

### Navigation auf dem Smartphone

Oben links öffnest du das Hauptmenü. Die Seiten sind wie am Desktop in **Arbeitsbereich**, **Überwachung** und **Verwaltung** gegliedert. Mit Lesezugriff siehst du die Übersicht, Container, Statistik, Netzwerke und den Verlauf. Oben rechts öffnest du dein Profil.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/de/mobile-dark.png">
  <img width="280" alt="Updateübersicht auf dem Smartphone" src="docs/screenshots/de/mobile-light.png">
</picture>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/de/menu-dark.png">
  <img width="280" alt="Geöffnetes Hauptmenü mit drei Bereichen" src="docs/screenshots/de/menu-light.png">
</picture>

### Sprache und Farbschema

**System** ist die Voreinstellung. DockOttr nimmt die erste unterstützte Sprache aus der Liste deines Browsers. Stehen dort weder Deutsch noch Englisch, erscheint die Oberfläche auf Englisch. Auf der Anmeldeseite und im Profil unter **Konto und Einstellungen** kannst du zwischen **System**, **Deutsch** und **English** wechseln. Am Desktop findest du dein Profil unten in der Seitenleiste. Der Browser speichert deine Auswahl unabhängig vom Farbschema. Die Zeitzone bestehender Prüfregeln bleibt erhalten.

### Private Images und Zugangsdaten

Für private GHCR-Images lässt sich ein einzelner Docker-Registry-Eintrag als schreibgeschützte JSON-Datei einbinden. Setze `GHCR_AUTH_FILE` auf den Dateipfad im Container. Die Datei enthält nur das Objekt aus `.auths["ghcr.io"]` mit dem Schlüssel `auth`. Nutze einen Zugang mit Leserechten und erneuere die Datei beim Tokenwechsel. Sichere die SQLite-Datenbank und die Datei vertraulich. Passwörter werden mit scrypt gehasht, Dienst-Tokens und Webhooks müssen für die Zustellung aus der Datenbank lesbar sein.

## Store

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/de/store-dark.png">
  <img alt="Alle acht Apps im Store mit Kurzbeschreibung und Einrichtung" src="docs/screenshots/de/store-light.png">
</picture>

Öffne als Administrator unter **Arbeitsbereich** den **Store**. Du kannst nach einer App oder einem enthaltenen Dienst suchen. Wähle **Einrichten**, um die Einstellungen und den Link zur Dokumentation zu sehen. Verwende für jedes Konto ein eigenes Passwort.

| App | Webport | Einrichtung und Dienste |
| --- | --- | --- |
| [Nextcloud](https://github.com/nextcloud/docker) | 8081 | Nextcloud 35 mit Apache, PostgreSQL 17 und Redis 8 |
| [Immich](https://docs.immich.app/install/docker-compose/) | 2283 | Immich 4, Machine Learning, PostgreSQL 19 mit VectorChord und Valkey 9 |
| [Nginx Proxy Manager](https://nginxproxymanager.com/setup/) | 8181 | Admin-E-Mail und Passwort, SQLite, Zertifikate, separate Ports für HTTP (80) und HTTPS (443) |
| [Vaultwarden](https://github.com/dani-garcia/vaultwarden/wiki/Enabling-admin-page) | 8082 | HTTPS-Adresse und Admin-Token mit mindestens 12 Zeichen, SQLite, öffentliche Registrierung gesperrt |
| [Home Assistant Container](https://www.home-assistant.io/installation/linux/) | 8123 | Benutzername und Passwort für das erste Konto. Nach der Anmeldung die Einrichtung abschließen. |
| [OpenSpeedTest](https://openspeedtest.com/selfhosted-speedtest) | 3000 | Geschwindigkeit zwischen Browser und Docker-Host messen, ohne Konto oder dauerhaften Speicher |
| [DDNS Updater](https://github.com/qdm12/ddns-updater#configuration) | 8000 | Anbieter, Zugangsdaten, Domains, IPv4 und/oder IPv6, Intervall ab 5 Minuten |
| [Technitium DNS Server](https://technitium.com/dns/) | 5380 | Passwort für `admin`, Servername, optional bis zu vier IPv4-Adressen für die Weiterleitung sowie DNS auf Port 53 (TCP und UDP) |

1. Prüfe die **IP des Docker-Hosts**. Bei direktem Zugriff über eine private IPv4-Adresse übernimmt DockOttr sie. Hinter einem Proxy trägst du die LAN-Adresse des Docker-Hosts ein. Für einen lokalen Zugriff kannst du `127.0.0.1` wählen. Beachte bei [Docker vor Version 28 die Einschränkung für lokale Ports](https://docs.docker.com/engine/network/port-publishing/). DockOttr überspringt bekannte TCP-Bindungen für den Webport und prüft zusätzliche Ports auf Konflikte mit Docker. Andere Prozesse können Ports ebenfalls belegen.
2. Prüfe bei Apps mit Datenablage die **Speicherorte** und den freien Platz. Du kannst die Vorgaben übernehmen oder auf **Laufwerke erkennen** klicken. [Immich benötigt mindestens 6 GB RAM und zwei CPU-Kerne](https://docs.immich.app/install/requirements/). Die Bildanalyse setzt auf AMD64 eine CPU mit x86-64-v2 voraus.
3. Klicke **Installieren**. DockOttr lädt die festgelegten Images, erstellt ein eigenes Docker-Netz und prüft die Dienste. Wenn DockOttr ein Admin-Konto anlegt, geschieht das vor der Freigabe der Ports. Du kannst den Tab schließen und den Fortschritt später im Store sehen. Währenddessen sind Prüfungen, Updates und die Containersteuerung gesperrt.
4. Nach dem Start führt **Öffnen** zur App. Nutze die lokalen HTTP-Ports nur in einem vertrauenswürdigen Netz und richte für externen Zugriff einen HTTPS-Reverse-Proxy ein. Bei Vaultwarden öffnet DockOttr die angegebene HTTPS-Adresse. Ergänze bei Nextcloud dessen Hostnamen in den [vertrauenswürdigen Domains](https://docs.nextcloud.com/server/latest/admin_manual/installation/installation_wizard.html#trusted-domains). Datenbank, Cache und Bildanalyse haben keine veröffentlichten Ports.

### Hinweise zu den Netzwerkdiensten

- **Nginx Proxy Manager und Technitium** benötigen zusätzlich zum Webport eigene Ports. Bei Konflikten kannst du Ports ab 1024 wählen. DNS-Clients erwarten normalerweise Port 53. DockOttr ändert weder Routerfreigaben noch die DNS-Einstellungen deiner Geräte.
- **Vaultwarden** braucht einen HTTPS-Reverse-Proxy zur lokalen HTTP-Adresse. Öffne anschließend `/admin` auf der HTTPS-Domain und [lade dein erstes Konto ein](https://github.com/dani-garcia/vaultwarden/wiki/Disable-registration-of-new-users). DockOttr übergibt den Admin-Token als Argon2id-Hash. Bewahre das Original separat auf.
- **Home Assistant** läuft im eigenen Docker-Netz ohne privilegierten Modus oder USB- und Bluetooth-Freigaben. Die automatische Geräteerkennung ist eingeschränkt. Du kannst Geräte über ihre IP-Adresse hinzufügen, sofern die Integration das unterstützt.
- **DDNS Updater** unterstützt Cloudflare, DuckDNS, STRATO, IONOS, Hetzner Cloud, netcup, No-IP, IPv64 und deSEC. Wähle einen Anbieter und bis zu 20 Domains. Der Dienst darf die Einträge sofort ändern. Seine Zugangsdaten stehen in `config.json` im ausgewählten Speicher. Schütze diesen Ordner und seine Sicherungen. Für IPv6 braucht der Container IPv6-Konnektivität. Prüfe den ersten Abgleich in der App.

### Laufwerke und Speicherorte

Bei Nextcloud und Immich kannst du Dateien oder Fotos, App-Daten samt Cache und PostgreSQL getrennt ablegen. Die anderen Apps mit Datenablage verwenden jeweils einen Speicherort. Wähle je Bereich ein neues Docker-Volume oder einen Ordner auf dem Host. Das folgende Beispiel nutzt Immich auf Unraid mit einem lokalen Pool namens `fast`.

| Bereich | Speicherort | Optionaler Unterordner |
| --- | --- | --- |
| Fotos und Videos | `/mnt/user` | `Fotos` |
| Cache und KI-Modelle | `/mnt/user/docker` | |
| PostgreSQL | `/mnt/fast` | `Datenbanken` |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/de/storage-dark.png">
  <img alt="Beispiel für Immich mit unterschiedlichen Speicherorten für Fotos, Cache und PostgreSQL" src="docs/screenshots/de/storage-light.png">
</picture>

**Laufwerke erkennen** sucht auf dem Docker-Host nach eingehängten Dateisystemen unter `/mnt` und zeigt den freien Platz an. Dafür startet DockOttr kurz einen Helfer aus seinem eigenen Image, ohne Netzwerk oder Docker-Socket. Er bindet `/mnt` [rekursiv schreibgeschützt](https://docs.docker.com/engine/storage/bind-mounts/#recursive-mounts) ein. Dafür ist Linux ab 5.12 nötig. Mit **Neu einlesen** aktualisierst du die Anzeige. Eine Partition wird weder angelegt noch formatiert.

Gib Unterordner relativ zum ausgewählten Laufwerk an, etwa `Familie/Fotos`. Bei automatisch erkannten Zielen prüft DockOttr den Pfad vor und nach dem Image-Download. Fehlt das Laufwerk, ist es voll oder führt der Pfad über eine symbolische Verknüpfung oder ein weiteres Dateisystem, stoppt die Installation.

Bei Ordnern ergänzt DockOttr den App-Namen, eine neue Installations-ID und das Verzeichnis des Dienstes. Im Beispiel aus der Tabelle landen die Fotos unter `/mnt/user/Fotos/immich/<ID>/library`. Die Vorschau zeigt die spätere ID als `…`. Nach der Installation findest du die genauen Pfade und Volume-Namen im Store unter **Details → Speicherorte**. Bereits vorhandene Bibliotheken werden nicht importiert oder verschoben.

PostgreSQL erhält standardmäßig ein eigenes Docker-Volume. Alternativ kannst du ein erkanntes lokales Laufwerk mit ext4, XFS, Btrfs oder ZFS auswählen. Unraid-Benutzerfreigaben wie `/mnt/user` und Netzwerkfreigaben stehen dafür nicht zur Auswahl.

### Vorgaben und erweiterte Einstellungen

Ohne Vorgaben legt Docker benannte Volumes an. Bei erkanntem Unraid-Label `net.unraid.docker.managed=dockerman` ist `/mnt/user/docker` für Dateien und App-Daten vorausgewählt. Die optionalen Umgebungsvariablen beziehen sich auf absolute Pfade **auf dem Docker-Host**. DockOttr selbst braucht sie nicht als Mount.

| Variable | Funktion |
| --- | --- |
| `STORE_ROOT` | Vorgabe für Konfiguration und Cache. Ein leerer Wert wählt Docker-Volumes. |
| `STORE_MEDIA_ROOT` | Vorgabe für Nextcloud-Dateien und die Immich-Bibliothek. Ohne Angabe gilt `STORE_ROOT`. |
| `STORE_DRIVES` | Weitere freigegebene Basisordner, durch Doppelpunkte getrennt, z. B. `/srv/fotos:/srv/appdata`. Diese sind auch ohne Laufwerkserkennung verfügbar. |

Gib nur vertrauenswürdige Ordner frei und prüfe vor dem Start, dass die zugehörigen Laufwerke eingehängt sind. Für manuell vorgegebene Ordner kann Docker fehlende Verzeichnisse auf dem darunterliegenden Dateisystem anlegen.

Unter **Erweiterte Einstellungen** kannst du für die Dienste die Zeitzone (`TZ`) und die Neustartregel ändern. Die Vorgaben sind die Zeitzone des Images und `unless-stopped`. CPU-Kerne (ab 0,25 in Viertelschritten) und RAM (ab 512 MiB) begrenzen nur den Webdienst. Leere Felder lassen die Ressourcen unbegrenzt. Die Eingabegrenzen sind keine Empfehlungen für den Betrieb.

### Sicherung

Sichere die Datenbank zusammen mit den Dateien und der Konfiguration. Das zufällige Datenbankpasswort ist über Docker Inspect lesbar. Das Passwort für das erste Admin-Konto wird nur an kurzlebige Einrichtungscontainer übergeben und nicht in der DockOttr-Datenbank gespeichert.

Der Store ist für Neuinstallationen ausgelegt. Er erkennt bekannte Images und belegte Namen. Bestehende Installationen behältst du unverändert. DockOttr verwendet die Docker-API direkt und erstellt keine Compose-Dateien. Die üblichen Prüfregeln gelten für jeden Container einzeln. Halte Immich-Server und Machine Learning auf dem gleichen Versionsstand.

Fehler findest du im **Verlauf**. DockOttr entfernt bei einem Fehlschlag die neu angelegten Container und das zugehörige Netzwerk. Unterbrochene Installationen prüft es beim nächsten Start. Benannte Volumes und Verzeichnisse bleiben erhalten. Prüfe ihren Inhalt vor einer manuellen Bereinigung.

## Container und Live-Logs

Unter **Container** siehst du den aktuellen Zustand, die Laufzeit und den letzten Docker-Healthcheck. Die Liste lässt sich nach Status, Unraid-Ordner, Name oder Ressourcenverbrauch filtern und sortieren. Klappe eine Zeile auf, um die Statistik und je nach Berechtigung die Live-Logs und die Steuerung aufzurufen.

In der **Updateübersicht** öffnet ein Klick auf eine Zeile die Containerdetails mit Prüfintervall und Regel. Über das Download-Symbol kannst du ein verfügbares Update prüfen und bestätigen.

- Administratoren können nach Bestätigung starten, stoppen, neu starten, pausieren und fortsetzen. DockOttr prüft vor der Aktion die ID, den Namen und den Zustand erneut und protokolliert die Aktion mit Benutzername. Während Prüfungen, Updates und Wiederherstellungen ist die Steuerung gesperrt. DockOttr selbst, seine Helfer und Swarm-Dienste sind ausgenommen. Container mit AutoRemove dürfen nicht gestoppt oder neu gestartet werden.
- Unter **Live-Logs** lesen Administratoren jede Sekunde die letzten 20 bis 1.000 Zeilen direkt von Docker. Wähle den Ausgabekanal, suche nach Text oder halte die Anzeige an. TTY-Container haben einen gemeinsamen Ausgabekanal. Pro Abruf sind 2 MiB möglich. Bei sehr hoher Ausgaberate können zwischen zwei Abrufen Zeilen fehlen. Der Log-Treiber muss das Lesen unterstützen. DockOttr archiviert die Ausgaben nicht. Logs können Zugangsdaten enthalten.
- Unter **Benachrichtigungen** lassen sich Störungen und die Rückkehr zum gesunden Zustand separat auswählen. DockOttr erkennt fehlgeschlagene Healthchecks, Neustartschleifen, tote Container und Abbrüche mit Fehlercode oder Speichermangel. Eine bestehende Störung wird pro laufender Überwachung und Container-ID einmal gemeldet. Die Überwachung greift nicht selbstständig in den Containerbetrieb ein.
- **Netzwerke** zeigt verbundene Container, IPv4 und IPv6, Treiber und Subnetze. Der Reiter **Ports** unterscheidet veröffentlichte Portbindungen nach Host-IP und Protokoll von internen Ports. Die Angaben kommen aus der Docker-API. Ob ein Dienst tatsächlich erreichbar ist, prüft diese Ansicht nicht.

## Messhistorie

DockOttr misst im Hintergrund auch bei geschlossenem Browser. Standardmäßig beginnt jede Sekunde ein Durchlauf. Mit `METRICS_SECONDS` kannst du den Abstand zwischen 1 und 60 Sekunden einstellen. Maximal zwölf Container werden parallel abgefragt. Langsame Antworten verlängern das Intervall. Auf großen Hosts können die Abfragen die Docker-Engine zusätzlich belasten. Überwache den freien Speicher im Datenverzeichnis.

Unter **Statistik** wählst du einen Container, die Summe verfügbarer Containerwerte oder ein Gerät. Auf dem Smartphone öffnest du über das Regler-Symbol den Vergleich und die Zeitsteuerung. Wähle eine zweite Quelle, um zwei Zeitreihen zu vergleichen. **Zeitpunkt auswählen** legt das Ende des Zeitraums fest. Die Pfeile blättern um einen Zeitraum vor und zurück. Mit **Live** kehrst du zur aktuellen Ansicht zurück. Wähle für sekundengenaue Details einen Fünf-Minuten-Ausschnitt der letzten 24 Stunden. Im Diagramm kannst du Messwerte per Maus, Berührung und Pfeiltasten untersuchen.

| Alter | Kleinste gespeicherte Zeitspanne |
| --- | --- |
| bis 24 Stunden | 1 Sekunde |
| bis 7 Tage | 10 Sekunden |
| bis 30 Tage | 1 Minute |
| bis 365 Tage | 15 Minuten |
| bis 730 Tage | 1 Stunde |

Ein separater Worker schreibt die Messungen komprimiert nach `/data/metrics.db` und entfernt alte Blöcke stündlich. Das Archiv verwendet SQLite im WAL-Modus. Sichere es mit einer konsistenten SQLite-Sicherung oder bei gestopptem Container. DockOttr speichert die laufende Minute beim Minutenwechsel und beim regulären Herunterfahren. Bei einem harten Abbruch kann die letzte Minute fehlen. Das Löschen des Ereignisverlaufs lässt die Messhistorie bestehen.

Die Historie folgt dem **Containernamen**, auch über Image-Updates hinweg. Ein später unter demselben Namen angelegter Dienst führt diese Reihe fort. Differenzen kumulativer Zähler werden nur für dieselbe Container-ID gebildet. Bei fehlenden Werten, erkannten Neustarts und großen Messlücken beginnt die Berechnung neu. Summen berücksichtigen nur beobachtete Differenzen. Für längere Ansichten fasst DockOttr Daten zu rund 800 Abschnitten zusammen. Anzahl, Summe, Minimum, Maximum und der Zeitpunkt der Spitze bleiben gespeichert. Die Grenzen können auf das jeweilige Speicherraster fallen.

### Messwerte und Auswertung

- **CPU und Arbeitsspeicher** zeigen die Auslastung je Kern (100 %), Gesamtverbrauch und aktiven RAM abzüglich inaktivem Dateicache, sofern gemeldet. Anonymer Speicher, Cache, Shared Memory und Swap hängen von den verfügbaren Docker-Feldern ab. Einzelwerte können sich überschneiden.
- **Netzwerk** zeigt Empfang, Versand, Pakete, Fehler und verworfene Pakete der gemeldeten Schnittstellen. Bei Host- oder geteilten Netzwerkstacks ist eine Zuordnung nicht immer möglich. Summen enthalten auch Verkehr zwischen Containern.
- **Speicherentwicklung** erfasst die beschreibbare Containerschicht alle 15 Minuten. Volumes und Bind-Mounts sind ausgenommen. Lese- und Schreibraten stammen aus den Block-I/O-Zählern. Die Latenz je Container setzt Servicezeit und abgeschlossene Vorgänge in der Docker-API voraus. **Hardware** zeigt separat die mittlere Lese- und Schreibdauer je Linux-Gerät aus [diskstats](https://docs.kernel.org/admin-guide/iostats.html). Über `DISKSTATS_FILE` kannst du einen alternativen schreibgeschützt eingebundenen Pfad wählen.
- **Laufzeit und Starts** zeigt den Anteil laufender Zustände an den erfassten Stichproben. Pausen zählen als inaktiv. Unbeobachtete Zeiten werden ausgelassen. Die Startdauer reicht vom Docker-Start bis zum ersten erkennbaren erfolgreichen Healthcheck. Ohne Healthcheck bleibt sie offen. Bis zu 100 Starts im gewählten Zeitraum fließen in den Mittelwert ein.
- **Heatmap** ordnet die stündlichen Mittelwerte der letzten 7 bis 30 Tage vor dem gewählten Endzeitpunkt nach Wochentag und lokaler Uhrzeit. **Analyse** zeigt Lastspitzen, hohe Ausreißer auf Basis von Median und absoluter Medianabweichung sowie die Pearson-Korrelation zeitgleicher Werte. Korrelationen setzen mindestens zehn schwankende Wertepaare voraus.
- **Prognosen** extrapolieren einen linearen Trend ab 20 Abschnitten über 30 Minuten um ein Viertel der beobachteten Dauer, höchstens einen Tag. Schwache Trends werden ausgeblendet. Ein möglicher Speicherverlust wird bei rund einer Stunde stetigen RAM-Wachstums mit R² über 0,85, mehr als 15 % und mehr als 32 MiB Zunahme markiert. Große Lücken, beobachtete Ausfälle oder erkannte Starts unterbrechen die Auswertung. **Ressourcenempfehlungen** nutzen das 95. Perzentil der Intervallmittel mit 25 % Reserve und berücksichtigen bei RAM zusätzlich die Spitze mit 10 % Reserve. Die Berechnungen sind Hinweise für den gewählten Zeitraum. Sie ändern keine Limits.

### Optionales GPU-Monitoring

Der [GPU-Exporter](deploy/unraid/gpu.py) benötigt Python 3 auf dem Linux-Host. Er liest NVIDIA-Karten über `nvidia-smi` und unterstützte DRM-Geräte mit `gpu_busy_percent` über sysfs. Die Zuordnung zu einzelnen Containern ist für NVIDIA möglich, wenn `pmon` die Prozessdaten liefert und die Docker-ID in der cgroup des Prozesses lesbar ist. Die Auslastung pro Container ist eine Schätzung aus den gemeldeten Prozessen.

1. Lege das Skript auf dem Host ab. Starte es zum Beispiel als Hintergrunddienst über Unraid User Scripts beim Array-Start. Verwende ein eigenes, vom Host verwaltetes Ausgabeverzeichnis außerhalb von `/data`.

   ```sh
   python3 /boot/config/plugins/dockottr/gpu.py /mnt/user/docker/dockottr/gpu --loop
   ```

2. Binde den Ausgabeordner schreibgeschützt in DockOttr ein. Der Exporter ersetzt die Datei atomar, binde deshalb den gesamten Ordner ein.

   ```yaml
   - /mnt/user/docker/dockottr/gpu:/run/dockottr:ro
   ```

3. Öffne **Statistik → Hardware**. Wähle ein Gerät für Auslastung, VRAM und Temperatur. Ohne unterstützte Messquelle erscheint ein Strich. DockOttr verwirft Berichte, die älter als 30 Sekunden sind. `GPU_FILE` kann einen abweichenden Dateipfad im Container festlegen.

## Container-Symbole

Für die Originalbilder aus Unraid binde den lokalen Icon-Cache schreibgeschützt ein. In Compose ergänzt du unter `volumes` diesen Eintrag.

```yaml
      - /var/lib/docker/unraid/images:/run/unraid-icons:ro
```

DockOttr sucht dort nach `<Containername>-icon.png`. Mit `UNRAID_ICONS_DIR` kannst du einen anderen Pfad im Container wählen. Fehlt das Bild, kannst du ein eigenes PNG unter `/data/icons/<Containername>.png` hinterlegen. Änderungen erkennt DockOttr beim nächsten Einlesen der Container. Ohne passende Datei oder bei Ladefehlern erscheint ein mitgeliefertes Symbol.

Die Bilder sind nur nach der Anmeldung abrufbar. Unterstützt werden PNG, JPEG und WebP bis 2 MiB pro Datei. DockOttr ermittelt das Format anhand des Dateiinhalts, da Unraid auch andere Formate mit der Endung `.png` speichert. Externe URLs aus Docker-Labels werden nicht aufgerufen.

## Unraid und FolderView2

Unter **Prüfregeln → Unraid-Ordner** zeigt DockOttr die Ordner und ihre aktuellen Mitglieder an. Über **+ Regel** wählst du ein Prüfintervall, erlaubst automatische Updates oder sperrst Updates für den Ordner. Auch in der Übersicht kannst du nach einem Ordner filtern und seine Regel öffnen. Der globale Knopf **Alle aktualisieren** umfasst weiterhin alle freigegebenen Container.

Die Zuordnung berücksichtigt die in FolderView2 ausgewählten Container, den regulären Ausdruck für Containernamen und das Docker-Label `folder.view2`. Bei Überschneidungen zählt der erste Ordner in der Unraid-Reihenfolge. Regeln referenzieren die Ordner-ID. Sie bleiben beim Umbenennen erhalten und gelten auch für neue Mitglieder. Gelöschte Ordner hinterlassen eine inaktive Regel. Ein gleichnamiger neuer Ordner übernimmt diese Regel nicht.

### Optionalen Export auf Unraid einrichten

Der mitgelieferte [Exporter](deploy/unraid/folderview2.php) liest die Zuordnung aus `/boot/config/plugins/folder.view2/docker.json` und, soweit vorhanden, die Reihenfolge aus `dockerMan/userprefs.cfg`. Er schreibt nur ID, Name, Namensmuster und die expliziten Zuordnungen nach `/data/folderview2.json`. Der Container braucht dafür keinen Zugriff auf den Boot-Stick. Die Konfiguration in FolderView2 bleibt unverändert.

1. Kopiere das PHP-Skript nach `/boot/config/plugins/dockottr/folderview2.php`. Das folgende Beispiel setzt ein nur für root beschreibbares Basisverzeichnis `/mnt/user/docker/dockottr` voraus. Dessen Unterverzeichnis `data` ist in DockOttr unter `/data` eingebunden. Passe den Basisordner an deine Installation an.
2. Speichere die folgende Zeile in `/boot/config/plugins/dynamix/dockottr-folderview2.cron` und führe `update_cron` auf Unraid aus.

```cron
* * * * * /usr/bin/php /boot/config/plugins/dockottr/folderview2.php /mnt/user/docker/dockottr
```

Der Export erscheint nach spätestens einer Minute. Fehlt er, ist er ungültig oder älter als drei Minuten, zeigt DockOttr bei eingerichteten Ordnerregeln eine Warnung und pausiert Installationen ohne vorrangige Container- oder Gruppenregel. Die Prüfung bleibt möglich. Bei der Deinstallation zuerst die Ordnerregeln entfernen, dann die Cron-Datei löschen, `update_cron` ausführen und die Exportdatei entfernen.

Falls die Originaldatei bereits für UID 1000 lesbar ist, kann `FOLDERVIEW_FILE` direkt auf eine schreibgeschützt eingebundene Datei verweisen. Dann gilt die Reihenfolge in der Datei und die Zeitprüfung für den minütlichen Export entfällt.

## Regeln und Updates

Unter **Prüfregeln** kannst du das **Standardintervall** über den Stift bearbeiten. Wähle zum Beispiel **Täglich**, trage **16:00** ein, schalte **Automatisch aktualisieren** ein und speichere. Das gilt für alle aktuellen und künftigen Container ohne passendere Regel. Für einzelne Container, Gruppen, Unraid-Ordner und Namensregeln kannst du Intervall, Uhrzeit und Automatik jeweils unabhängig einstellen. Mit **Nur prüfen** kannst du einen Container von der Automatik ausnehmen.

- Standardmäßig läuft alle sechs Stunden eine Prüfung. Kurze Intervalle von 1, 5 und 10 Minuten kannst du direkt auswählen. Unter **Benutzerdefiniert** sind 1 bis 43.200 Minuten möglich. Häufige Prüfungen können das Anfragelimit der Registry erreichen. **Nur manuell** setzt die geplanten Prüfungen aus. Der Scheduler prüft alle 30 Sekunden, was fällig ist.
- Ohne Uhrzeit zählt das Intervall ab der letzten Prüfung. Mit Uhrzeit beginnt die erste Prüfung zur nächsten gewählten Uhrzeit. **Alle 6 Std.** ab **16:00** ergibt 16:00, 22:00, 04:00 und 10:00 Uhr. Für Intervalle über einem Tag kannst du zusätzlich das Startdatum wählen. Die Containerdetails zeigen den nächsten Termin. Eine manuelle Prüfung verschiebt feste Termine nicht.
- DockOttr speichert die Zeitzone des Browsers mit der Uhrzeit. Beim Wechsel zur Sommerzeit entfallende Uhrzeiten werden übersprungen, beim Wechsel zur Winterzeit doppelte Uhrzeiten nur einmal ausgeführt. Laufende Aufgaben können den Start verzögern. Nach einem Neustart holt DockOttr verpasste feste Termine aus früheren Minuten nicht nach.
- Die Reihenfolge ist **einzelner Container → eigene Gruppe → Unraid-Ordner → Namensregel → Standard**. Innerhalb einer Kategorie zählt der erste Treffer. Die Regel gilt als Ganzes. Namensregeln suchen ohne Beachtung von Groß- und Kleinschreibung. Container und Mitglieder eigener Gruppen sind an den Namen gebunden.
- **Auto-Updates nur für laufende Container** ist standardmäßig aktiv. Diese Einstellung und die entsprechende Option je Regel betreffen ausschließlich die Automatik. Gestoppte Container lassen sich einzeln und gemeinsam manuell aktualisieren und bleiben gestoppt. **Updates deaktivieren** sperrt weiterhin jede Installation für den betroffenen Container.
- **Alle aktualisieren** zeigt vor dem Start alle verfügbaren, freigegebenen Updates unabhängig von den Ansichtsfiltern. Bereits laufende oder vorgemerkte Updates werden übersprungen. Bis zu drei verschiedene Container können gleichzeitig aktualisiert werden. Weitere Aufträge warten, bis Platz frei ist. DockOttr aktualisiert sich zuletzt und alleine. Pro Container wird ein eigener Wiederherstellungseintrag geführt.
- **Jetzt prüfen** vergleicht den lokalen Registry-Digest mit dem des konfigurierten Tags. Ein geänderter Digest bedeutet einen anderen Build. DockOttr wechselt dabei keine Versionstags. Images mit festem Digest werden als fixiert angezeigt.
- Bei vorübergehenden Serverfehlern wiederholt DockOttr die Digest-Abfrage nach 5 und 15 Sekunden. Bei einem Anfragelimit pausiert es die Abfragen für die betroffene Registry in diesem Prüflauf einmal für 60 Sekunden. Eine von Docker übermittelte Wartezeit (`Retry-After`) hat Vorrang. Ab dem ersten vorübergehenden Fehler bleibt für Wiederholungen ein Zeitfenster von 90 Sekunden. DockOttr meldet den Fehler nur, wenn die Prüfung am Ende scheitert.
- Automatische Installationen sind standardmäßig aus. Nur geplante Prüfungen mit explizit aktivierter Automatik lösen sie aus. Bei einem Fehler wird derselbe Digest bis zum manuellen Eingriff oder einem neuen Image von weiteren automatischen Versuchen ausgenommen.
- DockOttr lädt das Image, kontrolliert den Digest und prüft vor dem Austausch erneut die Regeln. Ein laufender Container wird gestoppt und umbenannt. Der Ersatz übernimmt die Konfiguration, Mounts und Netzwerke, soweit über Docker Inspect rekonstruierbar. Der neue Container muss den Healthcheck bestehen oder ohne Healthcheck rund zehn Sekunden laufen. Dann wird der alte Container entfernt. Bei Fehlern versucht DockOttr, ihn wiederherzustellen. Ein zuvor gestoppter Container bleibt gestoppt und erhält keine Startprüfung.
- Änderungen in der beschreibbaren Schicht des alten Containers gehen beim erfolgreichen Austausch verloren. Sichere wichtige Daten in Volumes oder Bind-Mounts. Eine Wiederherstellung des alten Containers kann Migrationen in Datenbanken oder Volumes nicht rückgängig machen. Prüfe bei kritischen Diensten Kompatibilität und Backups vor jedem Wechsel.
- Für ein Selbstupdate lädt DockOttr zuerst das neue Image. Ein temporärer Helfer aus der laufenden Version übernimmt dann den Austausch, wartet auf den Healthcheck und entfernt sich selbst. Währenddessen ist die Weboberfläche kurz nicht erreichbar. Für automatische Selbstupdates muss die Containerregel von DockOttr selbst die Automatik erlauben. Gruppen und Namensregeln reichen dafür nicht aus.
- Andere Compose- und Swarm-Dienste sowie Container mit geteiltem Netzwerkstack werden extern aktualisiert. Auch für spezielle Konfigurationen wie AutoRemove und VolumesFrom bricht DockOttr den Austausch ab.

## Benachrichtigungen

Wähle beim Verbinden oder später über den Stift unter **Benachrichtigungen** aus, welche Ereignisse du je Verbindung erhalten möchtest. Neue Updates und Prüffehler lassen sich einzeln wählen. Für automatische und manuelle Updates gibt es jeweils getrennte Schalter für Erfolg und Fehler. Selbstupdates zählen je nach Auslöser zu einer dieser beiden Gruppen.

Wenn DockOttr ein Update bei einer geplanten Prüfung zur automatischen Installation vormerkt, erhältst du nur die Erfolgs- oder Fehlermeldung. Für andere neu gefundene Updates erhältst du weiterhin **Update verfügbar**. Die Auswahl der Ereignisse pro Verbindung gilt in beiden Fällen.

Unter **Sprache der Nachrichten** wählst du Deutsch oder Englisch für die jeweilige Verbindung. Neue Verbindungen übernehmen die aktuelle Sprache der Oberfläche als Vorauswahl. Bestehende Verbindungen bleiben auf Deutsch, bis du sie umstellst. Ein späterer Wechsel der Oberfläche hat keinen Einfluss auf die Zustellung.

Bei Sammelmeldungen berücksichtigt DockOttr die Auswahl jeder Verbindung. Ohne ausgewählte Ereignisse kannst du weiterhin über den Papierflieger eine Testnachricht senden. Gespeicherte Zugangsdaten bleiben beim Ändern der Auswahl erhalten.

Die Meldungen zeigen Anlass, Containername und Image. Bei Fehlern steht der Grund direkt darunter. DockOttr fasst die Ergebnisse einer Prüfung je Verbindung zusammen und zeigt Fehler zuerst. Bei langen Listen findest du die übrigen Meldungen im Verlauf. Die Container-Icons bleiben lokal.

## Verlauf

DockOttr speichert die letzten 10.000 Ereignisse. Du kannst alle gespeicherten Einträge nach Ereignisart, Zeitraum und Suchbegriff filtern. Pro Seite erscheinen bis zu 50 Treffer. **Ausgeführte Updates** umfasst erfolgreiche automatische und manuelle Installationen einschließlich Selbstupdates. Ältere Selbstupdates ohne gespeicherten Auslöser erscheinen nur im gemeinsamen Updatefilter.

Bei Aktionen für einen einzelnen Container zeigt DockOttr das Icon mit einem kleinen Statussymbol an. Der Verlauf speichert den Containernamen und die Image-Bezeichnung zum Zeitpunkt der Aktion. Du kannst nach beiden suchen. Die Suche findet auch die angezeigten Meldungen in der gewählten Sprache. Bei älteren Einträgen ordnet DockOttr das Icon zu, wenn sich der Container aus der Meldung eindeutig erkennen lässt.

Über **Verlauf löschen** können Administratoren nach Bestätigung alle Einträge einschließlich ausgeblendeter Treffer entfernen. Die letzten Prüfergebnisse, Zeitpläne, Einstellungen und Daten zur Wiederherstellung bleiben erhalten.

## Entwicklung

Verwende Node.js 24.14 oder neuer. `npm ci`, `npm test` und `npm run build` installieren, testen und bauen die App. `HOST=127.0.0.1 npm start` startet Backend und gebaute Oberfläche. Für die Entwicklung kann parallel `npm run dev` laufen. Lokale Daten landen in `data/`. Ohne Docker-Socket bleibt der Server erreichbar und zeigt die Engine als offline an.

GitHub Actions testet bei jedem Push auf einen Branch die App, startet das gebaute Image und prüft Austausch und Wiederherstellung an einem temporären Container auf dem Runner. Erfolgreiche Builds erhalten den Tag `sha-<Commit>`. Ist der Commit noch der neueste auf seinem Branch, aktualisiert der Workflow auch `:testing`.

Ein Git-Tag wie `v0.1.0` veröffentlicht das bereits getestete Image unter der Versionsnummer aus `package.json`. Erst wenn du das zugehörige Release auf GitHub als aktuelles stabiles Release veröffentlichst, erhält dieses Image auch `:latest`. Der Workflow ändert keine laufende Installation.

## Lizenz

Für DockOttr gilt die **PolyForm Strict License 1.0.0** mit zusätzlichen Erlaubnissen für den kostenlosen, nicht kommerziellen Betrieb für persönlich bekannte Personen und für Beiträge zum Projekt. Verbindlich ist der vollständige Text in [LICENSE](LICENSE).
