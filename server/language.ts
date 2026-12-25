export const eventTranslations = {
  'Update verfügbar': 'Update available',
  'Container gestört': 'Container unhealthy',
  'Container wieder bereit': 'Container recovered',
  'Prüfung fehlgeschlagen': 'Check failed',
  'Automatisch aktualisiert': 'Updated automatically',
  'Automatisches Update fehlgeschlagen': 'Automatic update failed',
  'Manuell aktualisiert': 'Updated manually',
  'Manuelles Update fehlgeschlagen': 'Manual update failed',
  Starten: 'Start',
  Stoppen: 'Stop',
  'Neu starten': 'Restart',
  Pausieren: 'Pause',
  Fortsetzen: 'Resume',
}

const messages: Record<string, string> = {
  ...eventTranslations,
  'Bitte die vollständige DuckDNS-Adresse angeben.': 'Enter the full DuckDNS address.',
  'Bitte mindestens 12 Zeichen ohne äußere Leerzeichen verwenden.':
    'Use at least 12 characters with no leading or trailing spaces.',
  'Bitte maximal 72 Bytes für das Proxy-Passwort verwenden.':
    'The proxy password cannot exceed 72 bytes.',
  'Bitte eine HTTPS-Adresse ohne Pfad angeben.': 'Enter an HTTPS address without a path.',
  'Lade Einrichtungshilfe': 'Pulling the setup helper',
  'Schreibe DNS-Konfiguration': 'Writing DNS configuration',
  'Suche Laufwerke': 'Scanning drives',
  'Laufwerkserkennung benötigt den DockOttr-Container. Weitere Speicherorte über STORE_DRIVES festlegen.':
    'Drive detection requires the DockOttr container. Configure STORE_DRIVES for additional locations.',
  'Laufwerke konnten nicht gelesen werden. Prüfe /mnt auf dem Docker-Host oder verwende STORE_DRIVES.':
    'Could not read the drives. Check /mnt on the Docker host or configure STORE_DRIVES.',
  'Wähle einen Unterordner ohne Verknüpfungen oder weitere Laufwerke.':
    'Choose a subfolder without symbolic links or nested mounts.',
  'Wähle für PostgreSQL ein lokales Laufwerk oder ein Docker-Volume.':
    'Choose a local drive or a Docker volume for PostgreSQL.',
  'Speicherort nicht verfügbar. Bitte die Laufwerke erneut erkennen.':
    'Storage location unavailable. Scan for drives again.',
  'Auf dem gewählten Laufwerk ist kein Speicherplatz frei.': 'The selected drive has no free space.',

  'Bitte die private IPv4-Adresse des Docker-Hosts eingeben.':
    'Enter the private IPv4 address of the Docker host.',
  'Bitte für Nextcloud ein Passwort wählen, das nicht mit einem Bindestrich beginnt.':
    'Choose a Nextcloud password that does not start with a hyphen.',
  'Benutzername mit bis zu 64 Zeichen wählen. Erlaubt sind Buchstaben, Zahlen, Punkt, Unterstrich und Bindestrich.':
    'Choose a username with up to 64 characters. Use letters, numbers, periods, underscores and hyphens.',
  'Bitte eine gültige E-Mail-Adresse eingeben.': 'Enter a valid email address.',
  'Bitte STORE_ROOT und STORE_MEDIA_ROOT auf dem Server prüfen.':
    'Check STORE_ROOT and STORE_MEDIA_ROOT on the server.',
  'Update fehlgeschlagen': 'Update failed',
  'Selbstupdate fehlgeschlagen': 'Self-update failed',
  'Containerkennung geändert.': 'Container ID changed.',
  'Unterbrochene Installation zurückgesetzt. Speicher bleibt erhalten.':
    'Interrupted installation rolled back. Storage was kept.',
  'Start fehlgeschlagen.': 'Failed to start.',
  'Zeitüberschreitung beim Start.': 'Startup timed out.',
  'Unterbrochene Installation prüfen. DockOttr neu starten.':
    'Check the interrupted installation. Restart DockOttr.',
  'Prüfe Netzwerk und Port': 'Checking network and port',
  'Richte Admin-Konto ein': 'Setting up the admin account',
  'Immich-Registrierung': 'Immich registration',
  'Prüfe Weboberfläche': 'Checking the web interface',
  'Benutzername mit 2 bis 40 Zeichen wählen. Erlaubt sind Buchstaben, Zahlen, Punkt, Unterstrich und Bindestrich.':
    'Choose a username with 2 to 40 characters. Use letters, numbers, periods, underscores and hyphens.',
  'Benutzername oder Passwort stimmt nicht.': 'Incorrect username or password.',
  'Dieser Name ist bereits vergeben.': 'This name is already in use.',
  'Konto angelegt': 'Account created',
  'Anfrage abgelehnt.': 'Request rejected.',
  'Zu viele Versuche. Bitte warte eine Minute.': 'Too many attempts. Wait a minute and try again.',
  'Einrichtung bereits abgeschlossen.': 'Setup has already been completed.',
  'Die Einrichtung ist nur im Heimnetz möglich.': 'Setup is only available on your home network.',
  'Bitte erneut anmelden.': 'Please sign in again.',
  'Bitte anmelden.': 'Please sign in.',
  'Administratorrechte erforderlich.': 'Administrator access required.',
  'Dein eigenes Konto bleibt aktiv. Das Passwort kannst du im Profil ändern.':
    'Your own account stays active. You can change your password in your profile.',
  'Konto nicht gefunden.': 'Account not found.',
  'Konto entfernt': 'Account removed',
  'Konto geändert': 'Account updated',
  'GHCR-Zugang ist unvollständig.': 'Incomplete GHCR credentials.',
  'IP-Adresse oder Port nicht verfügbar. Bitte die Bindung auf dem Docker-Host prüfen.':
    'IP address or port unavailable. Check the binding on the Docker host.',
  'Registry verweigert den Zugriff. Zugang prüfen.': 'Registry access denied. Check your credentials.',
  'Registry-Limit erreicht. Später erneut versuchen.': 'Registry rate limit reached. Try again later.',
  'Image oder Tag nicht gefunden.': 'Image or tag not found.',
  'Unerwartete Antwort von Docker.': 'Unexpected response from Docker.',
  'Docker antwortet nicht. Socket und Berechtigungen prüfen.':
    'Docker is not responding. Check the socket and permissions.',
  'Eine andere DockOttr-Instanz bitte separat aktualisieren.':
    'Update other DockOttr instances separately.',
  'DockOttr muss für ein Selbstupdate laufen.': 'DockOttr must be running to update itself.',
  'Diesen Dienst über Compose oder Swarm aktualisieren.': 'Update this service using Compose or Swarm.',
  'Geteilten Netzwerkstack extern aktualisieren.': 'Update this shared network stack externally.',
  'Container ist gerade nicht aktualisierbar.': 'This container cannot be updated right now.',
  'FolderView2 konnte nicht gelesen werden. Prüfe den Export und die regulären Ausdrücke.':
    'Could not read FolderView2. Check the export and regular expressions.',
  'Der letzte FolderView2-Export ist über drei Minuten alt.':
    'The latest FolderView2 export is over three minutes old.',
  'GPU-Export fehlt, ist ungültig oder älter als 30 Sekunden.':
    'GPU export missing, invalid or more than 30 seconds old.',
  'Ungültiger Docker-Logstream.': 'Invalid Docker log stream.',
  'Unvollständiger Docker-Logstream.': 'Incomplete Docker log stream.',
  'Logs nicht verfügbar. Container und Log-Treiber prüfen.':
    'Logs unavailable. Check the container and log driver.',
  'Mehr als 2 MiB. Weniger Zeilen auswählen.': 'Output exceeds 2 MiB. Select fewer lines.',
  'Regeln wurden zwischenzeitlich geändert. Bitte neu öffnen.':
    'The rules have changed. Reopen the editor.',
  'Automatische Updates brauchen ein Prüfintervall.': 'Automatic updates require a check interval.',
  'Eine Uhrzeit braucht ein Prüfintervall.': 'A fixed time requires a check interval.',
  'Dieser Ordner ist nicht mehr verfügbar.': 'This folder is no longer available.',
  'Die Zuordnung erfolgt in FolderView2.': 'FolderView2 manages folder membership.',
  'Nur Ordnerregeln dürfen einen Ordner referenzieren.': 'Only folder rules may reference a folder.',
  'Diese Regel existiert bereits.': 'This rule already exists.',
  'Bitte mindestens einen Container auswählen.': 'Select at least one container.',
  'Die Updatesperre schließt automatische Updates aus.':
    'Automatic updates cannot be enabled while updates are blocked.',
  'Prüfregeln geändert': 'Update rules changed',
  'Eine Prüfung, Installation oder ein Neustart läuft bereits.':
    'A check, installation or restart is already in progress.',
  'Dieser Container wird gerade aktualisiert.': 'This container is being updated.',
  'Prüfung fehlgeschlagen.': 'Check failed.',
  'Maximal 32 Dienste möglich.': 'You can connect up to 32 services.',
  'Dienst hinzugefügt': 'Service added',
  'Dienst nicht gefunden.': 'Service not found.',
  'Test gesendet': 'Test sent',
  'Status geändert': 'Status changed',
  'Dienst entfernt': 'Service removed',
  'Benachrichtigungen geändert': 'Notifications updated',
  'Nicht gefunden.': 'Not found.',
  'Eingaben prüfen.': 'Check your input.',
  'Ungültige Anfrage.': 'Invalid request.',
  'Interner Fehler.': 'Internal error.',
  'Unerwarteter Fehler. Bitte Protokoll prüfen.': 'Unexpected error. Check the logs.',
  'Wiederherstellung für diesen Container prüfen.': 'Check recovery for this container.',
  'Image ist auf einen Digest oder eine lokale ID festgelegt.': 'Image pinned to a digest or local ID.',
  'Kein lokaler Registry-Digest vorhanden.': 'No local registry digest available.',
  'Registry liefert keinen gültigen Digest.': 'Registry returned an invalid digest.',
  'Kein Image für diese Plattform gefunden.': 'No image found for this platform.',
  'Letztes Update fehlgeschlagen. Bitte manuell prüfen und erneut versuchen.':
    'Last update failed. Check manually and try again.',
  'Docker ist gerade nicht verfügbar. Laufende Aufträge prüfen.':
    'Docker is unavailable. Check active tasks.',
  'Prüfe Docker': 'Checking Docker',
  'Installation abgeschlossen': 'Installation completed',
  'Steuerung nicht verfügbar. Laufende Aufträge und Container prüfen.':
    'Controls unavailable. Check running tasks and the container.',
  'Aktion für diesen Container nicht möglich.': 'This action is unavailable for this container.',
  'Docker ist gerade nicht verfügbar.': 'Docker is currently unavailable.',
  'Dieser Container wird bereits aktualisiert.': 'This container is already being updated.',
  'Bitte den Container neu prüfen.': 'Check the container again.',
  'Keine der ausgewählten Aktualisierungen ist noch verfügbar.':
    'None of the selected updates are still available.',
  'Container nicht mehr vorhanden.': 'Container no longer exists.',
  'Prüfergebnis geändert. Bitte nochmals kontrollieren.': 'Check result changed. Review it again.',
  'Update ist durch die aktuellen Regeln gesperrt.': 'Current rules block this update.',
  'Image bereits aktuell. Kein Austausch erforderlich.':
    'Image already up to date. No replacement required.',
  'Prüfung für diesen Container derzeit nicht möglich.': 'Cannot check this container right now.',
  'Lese Container': 'Reading containers',
  'Container nicht gefunden.': 'Container not found.',
  'Prüfe Selbstupdate': 'Checking self-update',
  'Prüfe unterbrochene App-Installation': 'Checking interrupted app installation',
  'Unterbrochene App-Installation in Docker prüfen.':
    'Check the interrupted app installation in Docker.',
  'Prüfe unterbrochene Updates': 'Checking interrupted updates',
  'Bitte gib eine Discord-Webhook-URL ein.': 'Enter a Discord webhook URL.',
  'Bot-Token und Chat-ID prüfen.': 'Check the bot token and chat ID.',
  'Ungültige Serveradresse.': 'Invalid server address.',
  'Bitte eine HTTP(S)-Serveradresse ohne Zugangsdaten eingeben.':
    'Enter an HTTP(S) server address without credentials.',
  'App-Token fehlt.': 'Missing app token.',
  'Ungültiges ntfy-Thema.': 'Invalid ntfy topic.',
  'Dienst nicht erreichbar. Adresse und Verbindung prüfen.':
    'Service unreachable. Check the address and connection.',
  'Benachrichtigung konnte nicht zugestellt werden.': 'Notification delivery failed.',
  'Für ein Selbstupdate sind ein eigenes Datenvolume und der Docker-Socket nötig.':
    'Self-updates require a dedicated data volume and the Docker socket.',
  'Selbstupdate läuft bereits.': 'Self-update already in progress.',
  'Neues DockOttr-Image konnte nicht bestätigt werden.': 'Could not verify the new DockOttr image.',
  'Selbstupdate durch aktuelle Regeln gestoppt.': 'Current rules stopped the self-update.',
  'Updatehelfer vorzeitig beendet.': 'Update helper exited early.',
  'Selbstupdate fehlgeschlagen.': 'Self-update failed.',
  'Updatehelfer unerwartet beendet. Prüfe Wiederherstellung.':
    'Update helper exited unexpectedly. Check recovery.',
  'Kein Auftrag für diesen Helfer.': 'No job for this helper.',
  'DockOttr erfolgreich aktualisiert.': 'DockOttr updated successfully.',
  'Bitte Verlauf prüfen.': 'Check the history.',
  'Messarchiv ist gerade nicht verfügbar.': 'The metrics archive is currently unavailable.',
  'Messarchiv konnte nicht gelesen werden.': 'Could not read the metrics archive.',
  'RAM erschöpft': 'Out of memory',
  'Healthcheck fehlgeschlagen': 'Health check failed',
  'Container instabil': 'Container unstable',
  'Status unvollständig': 'Incomplete status',
  'Messwerte fehlen': 'Missing metrics',
  'Docker liefert keine Größen der beschreibbaren Schichten.':
    'Docker did not report writable layer sizes.',
  'Netzwerkliste konnte nicht aktualisiert werden.': 'Could not refresh the list of networks.',
  'Messarchiv nicht verfügbar. Datenverzeichnis und Speicherplatz prüfen.':
    'Metrics archive unavailable. Check the data directory and free space.',
  'Keine aktuellen Docker-Messwerte.': 'No recent Docker metrics.',
  'Zeitraum außerhalb der Aufbewahrung.': 'Time range outside the retention period.',
  'Container wurde geändert.': 'Container changed.',
  'Besondere Docker-Konfiguration. Bitte extern aktualisieren.':
    'Special Docker configuration. Update externally.',
  'Volume ohne Namen kann nicht übernommen werden.': 'Cannot reuse a volume without a name.',
  'Ursprünglicher Container fehlt. Bitte Docker prüfen.': 'Original container missing. Check Docker.',
  'Container wurde zwischenzeitlich umbenannt.': 'The container has been renamed.',
  'Ersatzcontainer wurde umbenannt.': 'The replacement container has been renamed.',
  'Ursprünglichen Container wiederhergestellt.': 'Original container restored.',
  'Startprüfung fehlgeschlagen.': 'Startup check failed.',
  'Zeitüberschreitung der Startprüfung.': 'Startup check timed out.',
  'Update ist derzeit nicht möglich.': 'Update currently unavailable.',
  'Container geändert. Bitte neu prüfen.': 'Container changed. Check again.',
  'Tag hat sich geändert. Bitte neu prüfen.': 'Tag changed. Check again.',
  'Konfiguration geändert. Update abgebrochen.': 'Configuration changed. Update cancelled.',
  'Update läuft bereits.': 'Update already in progress.',
  'Image oder Mounts weichen ab.': 'Image or mounts differ.',
  'Ersatz ist keine prüfbare DockOttr-Instanz.': 'Cannot verify the replacement as a DockOttr instance.',
  'FolderView2 ist nicht lesbar. Updates pausieren, bis die Ordnerregeln geprüft werden können.':
    'FolderView2 is unreadable. Updates are paused until folder rules can be checked.',
  'Updates sind durch die Prüfregel gesperrt. Die Prüfung bleibt unabhängig davon möglich.':
    'This rule blocks updates. You can still check for updates.',
  'Auto-Updates sind auf laufende Container beschränkt.':
    'Only running containers can update automatically.',
}

// Older entries and new scans share the same German text in SQLite. Translate
// only DockOttr's own messages, keeping user-provided names and images intact.
const operations = /^(Starten|Stoppen|Neu starten|Pausieren|Fortsetzen)( fehlgeschlagen)?$/
const serviceChange =
  /^(.*) · (Dienst hinzugefügt|Test gesendet|Status geändert|Dienst entfernt|Benachrichtigungen geändert|Benachrichtigung konnte nicht zugestellt werden\.)$/s

function detail(text: string): string {
  if (Object.hasOwn(messages, text)) return messages[text]
  const error =
    /^(Prüfung fehlgeschlagen|Automatisches Update fehlgeschlagen|Manuelles Update fehlgeschlagen|Selbstupdate fehlgeschlagen|Update fehlgeschlagen)\. (.+)$/.exec(
      text,
    )
  if (error) return messages[error[1]] + '. ' + single(error[2])
  return single(text)
}

function single(text: string): string {
  if (Object.hasOwn(messages, text)) return messages[text]
  const operation = operations.exec(text)
  if (operation) return messages[operation[1]] + (operation[2] ? ' failed' : '')
  const checks = /^(?:(\d+) Container|([\w.-]+)) geprüft$/.exec(text)
  if (checks) return (checks[1] ? checks[1] + ' containers' : checks[2]) + ' checked'
  return text
    .replace(
      /^Bitte mindestens (\d+) Zeichen für das Passwort verwenden\.$/,
      'Use at least $1 characters for the password.',
    )
    .replace(/^(.+) ist bereits vorhanden\.$/, '$1 already exists.')
    .replace(/^Port (\d+) ist bereits belegt\.$/, 'Port $1 is already in use.')
    .replace(/^Containername „(.+)“ ist bereits belegt\.$/, 'The container name “$1” is already in use.')
    .replace(
      /^Aufräumen fehlgeschlagen\. (.+) in Docker prüfen und DockOttr neu starten\.$/,
      'Cleanup failed. Check $1 in Docker and restart DockOttr.',
    )
    .replace(
      /^Wiederherstellung prüfen\. Sicherungsname (.+)\. Updates für diesen Container gesperrt\.$/,
      'Check recovery. Backup name $1. Updates are blocked for this container.',
    )
    .replace(/^Docker-Anfrage fehlgeschlagen \(HTTP (\d+)\)\.$/, 'Docker request failed (HTTP $1).')
    .replace(/^Zustellung fehlgeschlagen \(HTTP (\d+)\)\.$/, 'Delivery failed (HTTP $1).')
    .replace(/^Prüfe (\d+) von (\d+)$/, 'Checking $1 of $2')
    .replace(/^Lade Image (\d+) von (\d+)$/, 'Pulling image $1 of $2')
    .replace(/^Starte (.+)$/, 'Starting $1')
    .replace(/^Aktualisiere (.+)$/, 'Updating $1')
    .replace(/^(\d+) Updates laufen$/, '$1 updates in progress')
    .replace(/^(\d+) vorgemerkt$/, '$1 queued')
    .replace(/^(\d+) (Updates?)$/, (_, n) => n + (n === '1' ? ' update' : ' updates'))
    .replace(/^(\d+) Fehler$/, (_, n) => n + (n === '1' ? ' error' : ' errors'))
    .replace(/^Exit-Code (\d+)$/, 'Exit code $1')
    .replace(/^Installation angefordert von (.+)$/, 'Installation requested by $1')
    .replace(/^Update angefordert von (.+)$/, 'Update requested by $1')
}

export function englishMessage(text: string): string {
  if (!text) return text
  const service = serviceChange.exec(text)
  if (service) return service[1] + ' · ' + messages[service[2]]
  if (text.startsWith('Update verfügbar für '))
    return text.replace('Update verfügbar für ', 'Update available for ')
  if (text.startsWith('Unterbrochenes Update prüfen · '))
    return text
      .replace('Unterbrochenes Update prüfen', 'Check interrupted update')
      .replace(/\. Dieser Container bleibt gesperrt\.$/, '. This container remains blocked.')
  const parts = text.split(' · ')
  if (parts.length === 1) return detail(text)
  if (
    /^(Konto angelegt|Konto entfernt|Konto geändert|Prüfregeln geändert)$/.test(parts[0]) ||
    (operations.test(parts[0]) && parts.length === 2 && /^[\w.-]+$/.test(parts[1]))
  )
    return single(parts[0]) + ' · ' + parts[1]
  if (parts.length === 3 && (operations.test(parts[1]) || parts[1] === 'Installation abgeschlossen'))
    return parts[0] + ' · ' + single(parts[1]) + ' · ' + parts[2]
  // Scan summaries and progress messages begin with a status. Other events
  // have a container or application name as their first field.
  const status = / geprüft$|^Aktualisiere |^\d+ Updates laufen$|^Prüfe \d+ von |^Lese Container$/.test(
    parts[0],
  )
  return parts.map((part, i) => (i === 0 && !status ? part : detail(part))).join(' · ')
}
