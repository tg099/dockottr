# DockOttr

[Deutsch](README.de.md) · [Installation](#getting-started) · [Store](#store) · [Update rules](#update-rules) · [Unraid](#unraid-and-folderview2) · [License](#license)

DockOttr is a self-hosted dashboard for one Docker host. See which containers are running, how much memory they use and which images have updates. You can install updates individually, schedule checks and get notified when a service fails. The built-in Store sets up eight apps, from Nextcloud and Immich to Home Assistant and Technitium DNS Server.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/en/overview-dark.png">
  <img alt="Update overview with seven example containers, two available updates and custom check intervals" src="docs/screenshots/en/overview-light.png">
</picture>

## Getting started

The `ghcr.io/tg099/dockottr:latest` image targets Linux on AMD64. DockOttr uses Docker Engine API 1.47, serves HTTP on port 8080 inside the container and needs a persistent directory writable by UID 1000 at `/data`.

Use `:latest` for the current stable [release](https://github.com/tg099/dockottr/releases). To try new builds after each successful branch push, use `ghcr.io/tg099/dockottr:testing`. All branches share this tag. To stay on a specific version, use its version number without the leading `v`, for example `ghcr.io/tg099/dockottr:0.1.0`.

> [!IMPORTANT]
> Access to the [Docker socket](https://docs.docker.com/engine/security/) gives DockOttr administrative control over your host. Restrict access to people you trust. Without `SETUP_CIDR`, anyone who can reach the interface can create the first administrator account.

### Docker Compose example

This example assumes you already have a Docker network called `proxy` and an HTTPS reverse proxy. Save it as `compose.yaml`. Adjust the network name, `TRUSTED_PROXY` and the allowed IPv4 subnet. Configure the proxy to overwrite `X-Real-IP` with the actual client address.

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

Run the following commands in the directory containing the Compose file. If the image requires authentication, sign in to [GitHub Container Registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry) first.

```sh
export DOCKER_GID="$(stat -c %g /var/run/docker.sock)"
docker compose up -d
```

1. Forward HTTPS traffic from your reverse proxy to `http://dockottr:8080`. This example needs no published host port.
2. Open DockOttr from the allowed network. Choose a username and a password of at least eight characters. The first account becomes an administrator and registration closes.
3. Add administrators or read-only accounts under **Users**. Review the first scan and adjust **Update rules**. Automatic installations are off by default.

`SETUP_CIDR` restricts initial setup only. When configured together with `TRUSTED_PROXY`, DockOttr verifies that the request comes from the specified proxy. Use your proxy for ongoing network restrictions.

### Mobile navigation

Tap the menu button at the top left. The menu groups pages under **Workspace**, **Monitoring** and **Administration**, just like the desktop sidebar. Read-only users can access Overview, Containers, Statistics, Networks and History. Tap your initial at the top right to open your profile.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/en/mobile-dark.png">
  <img width="280" alt="Update overview on a phone" src="docs/screenshots/en/mobile-light.png">
</picture>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/en/menu-dark.png">
  <img width="280" alt="Mobile menu with three groups of pages" src="docs/screenshots/en/menu-light.png">
</picture>

### Language and appearance

The default is **System**. DockOttr uses the first supported language in your browser's preference list and falls back to English. Choose **System**, **Deutsch** or **English** on the sign-in page or under **Account and preferences** in your profile. On desktop, select your profile at the bottom of the sidebar. Your browser saves this choice independently of the color scheme. Switching languages keeps the time zones of your existing schedules.

### Private images and credentials

To check private GHCR images, mount a read-only JSON file containing just the entry from `.auths["ghcr.io"]` with its `auth` key. Set `GHCR_AUTH_FILE` to its path inside the container. Use a read-only credential and replace the file when rotating it.

Protect this file and backups of `/data`. DockOttr hashes user passwords with scrypt. Notification tokens and webhooks need to remain readable in the database for delivery.

## Store

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/en/store-dark.png">
  <img alt="All eight Store apps with short descriptions and setup buttons" src="docs/screenshots/en/store-light.png">
</picture>

Sign in as an administrator and open **Store** under **Workspace**. Search by app name or by a service it includes. Choose **Set up** to see the settings and a link to the documentation. Use a different password for each account.

| App | Web port | Setup and services |
| --- | --- | --- |
| [Nextcloud](https://github.com/nextcloud/docker) | 8081 | Nextcloud 35 with Apache, PostgreSQL 17 and Redis 8 |
| [Immich](https://docs.immich.app/install/docker-compose/) | 2283 | Immich 4, Machine Learning, PostgreSQL 19 with VectorChord and Valkey 9 |
| [Nginx Proxy Manager](https://nginxproxymanager.com/setup/) | 8181 | Admin email and password, SQLite, certificates, separate ports for HTTP (80) and HTTPS (443) |
| [Vaultwarden](https://github.com/dani-garcia/vaultwarden/wiki/Enabling-admin-page) | 8082 | HTTPS URL, admin token of at least 12 characters, SQLite, public registration disabled |
| [Home Assistant Container](https://www.home-assistant.io/installation/linux/) | 8123 | Username and password for the first account. Sign in to finish setup. |
| [OpenSpeedTest](https://openspeedtest.com/selfhosted-speedtest) | 3000 | Measure the connection between your browser and the Docker host. No account or persistent storage required. |
| [DDNS Updater](https://github.com/qdm12/ddns-updater#configuration) | 8000 | Provider, credentials, domains, IPv4, IPv6 or both, interval of at least 5 minutes |
| [Technitium DNS Server](https://technitium.com/dns/) | 5380 | Password for `admin`, server name, up to four optional IPv4 forwarders and DNS on port 53 (TCP and UDP) |

1. Check **Docker host IP**. DockOttr fills in the private IPv4 address when you connect directly. Behind a proxy, enter the Docker host's LAN address. Use `127.0.0.1` for local access and review the [localhost caveat on Docker versions before 28](https://docs.docker.com/engine/network/port-publishing/). DockOttr skips known TCP bindings when suggesting the web port and checks additional ports for Docker conflicts. Other processes can also occupy ports.
2. For apps with persistent data, check **Storage** and available space. Keep the defaults or choose **Detect drives**. [Immich needs at least 6 GB of RAM and two CPU cores](https://docs.immich.app/install/requirements/). Machine learning on AMD64 requires x86-64-v2 support.
3. Choose **Install**. DockOttr pulls the images, creates a dedicated Docker network and checks the services. Where applicable, DockOttr creates the first admin account before publishing the ports. You can close the tab and return to check progress. Checks, updates and container controls pause during installation.
4. Choose **Open** to launch the app. Use local HTTP ports only on a trusted network. Set up an HTTPS reverse proxy for external access. For Vaultwarden, DockOttr opens the configured HTTPS URL. Add the public hostname to Nextcloud's [trusted domains](https://docs.nextcloud.com/server/latest/admin_manual/installation/installation_wizard.html#trusted-domains). The database, cache and machine learning service have no published ports.

### Network services

- **Nginx Proxy Manager and Technitium** need additional ports. If the defaults are in use, choose ports of 1024 or higher. Most DNS clients expect port 53. DockOttr leaves router forwarding and device DNS settings unchanged.
- **Vaultwarden** requires an HTTPS reverse proxy pointing to its local HTTP address. Visit `/admin` on your HTTPS domain to [invite your first account](https://github.com/dani-garcia/vaultwarden/wiki/Disable-registration-of-new-users). DockOttr passes an Argon2id hash of the admin token to Vaultwarden. Keep the original in a safe place.
- **Home Assistant** runs on its own Docker network without privileged mode or USB and Bluetooth access. Automatic discovery is limited. Add devices by IP address where the integration supports it.
- **DDNS Updater** supports Cloudflare, DuckDNS, STRATO, IONOS, Hetzner Cloud, netcup, No-IP, IPv64 and deSEC. Choose one provider and up to 20 domains. Updates can start immediately. Credentials are stored in `config.json` at the selected location. Protect that directory and its backups. IPv6 requires connectivity from the container. Check the first update in the app.

### Drives and storage

For Nextcloud and Immich, choose separate locations for files or photos, application data including cache, and PostgreSQL. Other apps with persistent data use one location. Each can use a new Docker volume or a folder on the host. This example uses Immich on Unraid with a local pool called `fast`.

| Data | Location | Optional subfolder |
| --- | --- | --- |
| Photos and videos | `/mnt/user` | `Photos` |
| Cache and AI models | `/mnt/user/docker` | |
| PostgreSQL | `/mnt/fast` | `Databases` |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/en/storage-dark.png">
  <img alt="Immich setup with separate locations for photos, cache and PostgreSQL" src="docs/screenshots/en/storage-light.png">
</picture>

**Detect drives** finds mounted filesystems under `/mnt` on the Docker host and shows free space. DockOttr starts a temporary helper from its own image with no network or Docker socket. It mounts `/mnt` [recursively read-only](https://docs.docker.com/engine/storage/bind-mounts/#recursive-mounts), which requires Linux 5.12 or later. Choose **Rescan** to refresh the list. DockOttr does not partition or format disks.

Enter a subfolder relative to the selected drive, such as `Family/Photos`. For automatically detected locations, DockOttr checks the path before and after downloading images. Installation stops if the drive is missing or full, or if the path crosses a symbolic link or another mount point.

For folders, DockOttr appends the app name, a new installation ID and the service directory. In the example above, photos go to `/mnt/user/Photos/immich/<id>/library`. The preview uses `…` for the pending ID. After installation, choose **Details** on the Store card to see the exact paths and volume names under **Storage**. Existing libraries are never imported or moved.

PostgreSQL defaults to a dedicated Docker volume. You can also choose a detected local drive formatted with ext4, XFS, Btrfs or ZFS. Unraid user shares such as `/mnt/user` and network shares are excluded from the database choices.

### Defaults and advanced settings

Docker creates named volumes by default. When DockOttr detects the Unraid label `net.unraid.docker.managed=dockerman`, files and app data default to `/mnt/user/docker`. These optional environment variables refer to absolute paths on the **Docker host**. DockOttr itself needs no mount for these paths.

| Setting | Purpose |
| --- | --- |
| `STORE_ROOT` | Default directory for configuration and cache. An empty value selects Docker volumes. |
| `STORE_MEDIA_ROOT` | Default directory for Nextcloud files and the Immich library. Defaults to `STORE_ROOT`. |
| `STORE_DRIVES` | Additional approved base folders separated by colons, e.g. `/srv/photos:/srv/appdata`. These work without drive detection. |

Only approve trusted folders and verify the underlying drives are mounted before installing. Docker can create missing directories on the underlying filesystem for manually configured paths.

**Advanced settings** lets you change the services' time zone (`TZ`) and restart policy. Defaults are the image's time zone and `unless-stopped`. CPU cores (in increments of 0.25) and RAM (from 512 MiB) limit only the web service. Leave both blank for no limits. The minimum accepted values are not sizing recommendations.

### Backups

Back up the database together with the app files and configuration. Anyone with Docker Inspect access can see the generated database password. Only temporary setup containers receive the initial admin password. DockOttr does not save it in its database.

The Store is for new installations. It detects known images and occupied names and leaves existing installations alone. DockOttr uses the Docker API directly without generating Compose files. Each service follows its own update rules. Keep the Immich server and machine learning service on matching versions.

If an installation fails, check **History**. DockOttr attempts to remove the containers and network it just created. It checks interrupted installations on startup. Named volumes and directories are retained. Review their contents before removing them.

## Containers and live logs

**Containers** shows status, uptime and Docker health checks. Filter by state, name or Unraid folder, or rank containers by a resource. Expand a row to view statistics. Administrators can also access live logs and container controls here.

In the **Update overview**, select a row to see the check interval and rule for that container. Select the download icon to review and confirm an available update.

- Administrators can start, stop, restart, pause or resume a container after confirmation. DockOttr checks the ID, name and state again, then records the action with the username. Controls are unavailable during checks, updates and recovery. DockOttr itself, its helpers and Swarm services are excluded. Containers with AutoRemove cannot be stopped or restarted here.
- **Live logs** polls Docker every second for the last 20 to 1,000 lines. Administrators can choose a stream, search text or pause the display. TTY output uses one stream. Each request is limited to 2 MiB. High output rates may leave gaps. The log driver must support reading. DockOttr does not archive logs. They may contain credentials.
- **Notifications** can report failed health checks, restart loops, dead containers, nonzero exits, out-of-memory exits and recovery. For each container ID, an ongoing problem triggers one alert during continuous monitoring. These alerts do not trigger recovery actions.
- **Networks** lists members, IPv4 and IPv6 addresses, drivers and subnets. **Ports** separates internal ports from published host bindings by IP and protocol. The information comes from Docker. DockOttr does not probe the services.

## Metrics history

DockOttr keeps collecting samples while your browser is closed. A cycle starts every second by default. Set `METRICS_SECONDS` to a value from 1 to 60 to adjust it. At most twelve containers are polled concurrently. Slow responses can extend a cycle. On larger hosts, watch Docker Engine load and free space under `/data`.

In **Statistics**, choose one container, the sum of available readings or a device. On mobile, tap the sliders icon to access comparisons and time controls. Select a second source for comparison. **Select time** sets the end of the range. Use the arrows to move by one range and **Live** to return to the present. For one-second detail, select a five-minute window within the last day. Inspect the chart using the pointer, touch or arrow keys.

| Sample age | Finest stored resolution |
| --- | --- |
| Up to 24 hours | 1 second |
| Up to 7 days | 10 seconds |
| Up to 30 days | 1 minute |
| Up to 365 days | 15 minutes |
| Up to 730 days | 1 hour |

A worker writes compressed samples to `/data/metrics.db` and removes expired blocks hourly. The database uses SQLite WAL mode. Use a consistent SQLite backup or stop the container before copying it. The current minute is saved on rollover and clean shutdown. An abrupt shutdown may lose the last minute. Clearing event history preserves metrics.

History follows the **container name** across updates, including later reuse of the name. Counter differences are calculated only for the same container ID. Missing readings, detected restarts and large gaps reset the baseline. Totals include observed differences only. Longer views group data into about 800 intervals, retaining the count, sum, minimum, maximum and peak time. Window boundaries may align with storage intervals.

### Reading the charts

- **CPU and memory** report 100% CPU per core, total memory and active RAM after subtracting inactive file cache where available. Anonymous memory, cache, shared memory and swap depend on Docker's fields and can overlap.
- **Network quality** includes bytes, packets, errors and drops on reported interfaces. Host and shared networking can make attribution impossible. Totals include traffic between containers.
- **Storage trends** samples the writable layer every 15 minutes, excluding volumes and bind mounts. Read and write rates use block I/O counters. Per-container latency needs service time and completed operations. **Hardware** shows separate device averages from Linux [diskstats](https://docs.kernel.org/admin-guide/iostats.html). Set `DISKSTATS_FILE` to use an alternative read-only mount.
- **Uptime and starts** counts running states among observed samples. Pauses count as inactive and unobserved periods are excluded. Startup time runs from Docker start to the first observed successful health check. Without a health check the value stays empty. The average includes up to 100 starts.
- **Heatmap** groups hourly averages from the preceding 7 to 30 days by weekday and local time. **Analysis** shows peaks, high outliers based on the median and median absolute deviation, and Pearson correlation for at least ten paired, varying samples.
- **Forecasts** use a linear trend from at least 20 intervals over 30 minutes. The horizon is one quarter of the observed period, capped at a day. Weak trends are hidden. The leak indicator looks for roughly an hour of sustained RAM growth with R² above 0.85 and increases exceeding both 15% and 32 MiB. Large gaps, observed downtime or starts interrupt the analysis.
- **Resource recommendations** use the 95th percentile of interval averages plus 25%. The RAM recommendation also accounts for the peak plus 10%. These estimates do not change resource limits.

### Optional GPU monitoring

The included [GPU exporter](deploy/unraid/gpu.py) needs Python 3 on the Linux host. It reads NVIDIA devices through `nvidia-smi` and supported DRM devices through `gpu_busy_percent` in sysfs. NVIDIA usage by container is an estimate based on process data from `pmon` and the Docker ID in the process cgroup.

1. Save the script on the host. For example, start it at array startup through Unraid User Scripts, writing to a dedicated host directory outside `/data`.

   ```sh
   python3 /boot/config/plugins/dockottr/gpu.py /mnt/user/docker/dockottr/gpu --loop
   ```

2. Mount the output directory read-only. The exporter replaces its file atomically, so mount the whole directory.

   ```yaml
   - /mnt/user/docker/dockottr/gpu:/run/dockottr:ro
   ```

3. Open **Statistics → Hardware** and select a device for usage, VRAM and temperature. Missing readings appear as a dash. Reports older than 30 seconds are ignored. Set `GPU_FILE` for a different file path inside the container.

## Container icons

To use Unraid's local icon cache, add this read-only mount under `volumes` in Compose.

```yaml
      - /var/lib/docker/unraid/images:/run/unraid-icons:ro
```

DockOttr looks for `<container-name>-icon.png`. Override the directory with `UNRAID_ICONS_DIR`. If an icon is missing, put your own file at `/data/icons/<container-name>.png`. DockOttr picks up changes when it next reads the containers and falls back to a built-in icon if needed.

Icons require sign-in. PNG, JPEG and WebP files up to 2 MiB are recognized by content because Unraid sometimes saves other formats with a `.png` extension. DockOttr does not fetch external URLs from Docker labels.

## Unraid and FolderView2

**Update rules → Unraid folders** lists folders and members. Choose **+ Rule** to set an interval, enable automatic updates or block updates for that folder. You can also filter the overview by folder and open its rule there. **Update all** still includes all eligible containers.

Membership comes from FolderView2 selections, name patterns and the `folder.view2` label. The first folder in Unraid order wins. Rules track folder IDs, survive renames and apply to new members. Deleting a folder leaves its rule inactive. A new folder with the same name does not inherit it.

### Optional Unraid export

The [exporter](deploy/unraid/folderview2.php) reads `/boot/config/plugins/folder.view2/docker.json` and, when available, ordering from `dockerMan/userprefs.cfg`. It writes only IDs, names, patterns and explicit memberships to `/data/folderview2.json`. This keeps the boot drive outside the container and leaves FolderView2 unchanged.

1. Copy the PHP script to `/boot/config/plugins/dockottr/folderview2.php`. This example assumes a root-writable-only base directory at `/mnt/user/docker/dockottr` with its `data` subdirectory mounted at `/data`. Adjust the base path for your setup.
2. Save the following line in `/boot/config/plugins/dynamix/dockottr-folderview2.cron` and run `update_cron` on Unraid.

```cron
* * * * * /usr/bin/php /boot/config/plugins/dockottr/folderview2.php /mnt/user/docker/dockottr
```

The export should appear within a minute. If folder rules exist and the export is missing, invalid or more than three minutes old, DockOttr warns you and pauses installations without a higher-priority container or group rule. Checks remain available. To uninstall, remove the folder rules first, delete the cron file, run `update_cron` and remove the export.

If UID 1000 can already read the original file, point `FOLDERVIEW_FILE` to a read-only mount of it. DockOttr then uses the order in that file and skips the freshness check for the scheduled export.

## Update rules

Open **Update rules** and edit the **Default interval** with the pencil icon. For example, choose **Daily**, enter **16:00**, enable **Update automatically** and save. This applies to current and future containers without a more specific rule. Create individual, group, folder or name rules to override the default. Choose **Check only** to opt a container out of automatic installation.

- Checks run every six hours by default. Choose a preset or set a **Custom** interval of 1 to 43,200 minutes. Frequent checks may hit registry rate limits. **Manual only** disables scheduled checks. The scheduler checks for due tasks every 30 seconds.
- Without a fixed time, the interval starts after the last check. With a time, the next matching slot starts the schedule. For example, every six hours from 16:00 runs at 16:00, 22:00, 04:00 and 10:00. Intervals longer than a day can have a start date. Container details show the next check. Manual checks leave fixed schedules unchanged.
- DockOttr saves your browser's time zone with the schedule. It skips nonexistent times during the spring clock change and runs repeated times once in autumn. Active jobs may delay a check. On restart, missed fixed slots from earlier minutes are skipped.
- Priority is **individual container → custom group → Unraid folder → name rule → default**. The first match within a category wins. The whole rule applies. Name matching ignores case. Individual rules and custom group members follow container names.
- **Only auto-update running containers** is on by default. This switch and its per-rule counterpart apply to automatic updates. Manually updating a stopped container leaves it stopped. **Disable updates** blocks all installations for that container.

### Installing updates

**Check now** compares local registry digests with the configured tag. A different digest indicates a different build. DockOttr keeps the tag and marks images pinned by digest as pinned.

For temporary server errors, DockOttr retries the digest lookup after 5 and 15 seconds. A rate limit pauses lookups for the affected registry once per scan for 60 seconds. A `Retry-After` delay returned by Docker takes precedence. Retries have a 90-second window starting at the first temporary error. DockOttr only reports a failure if the check still fails.

**Update all** previews all eligible updates, including containers hidden by filters. It skips running and queued jobs. Up to three containers can update concurrently, each with a separate recovery record. DockOttr updates itself last, on its own.

Only scheduled checks with automatic installation explicitly enabled can trigger automatic updates. If an update fails, DockOttr suppresses further automatic attempts for the same digest until manual intervention or a new image.

DockOttr pulls the image, verifies its digest and rechecks the rules. It stops and renames a running container, then recreates its configuration, mounts and networks using Docker Inspect. The replacement must pass its health check or run for about ten seconds without one. On success, the old container is removed. On failure, DockOttr attempts to restore it. A stopped container stays stopped and skips the startup check.

> [!WARNING]
> A successful replacement discards changes in the old container's writable layer. Keep persistent data in volumes or bind mounts. Restoring a previous container cannot undo database or volume migrations. Check compatibility and backups before updating critical services.

For a self-update, a temporary helper from the running version replaces DockOttr, waits for its health check and removes itself. The interface is briefly unavailable. Automatic self-updates require an explicit individual rule for DockOttr.

Manage other Compose services, Swarm services and containers with shared network stacks externally. DockOttr also stops replacement for special configurations such as AutoRemove and VolumesFrom.

## Notifications

Connect Discord, ntfy, Gotify or Telegram under **Notifications**. Choose events when creating a connection or edit them later with the pencil icon. Updates available, check failures, health failures and recovery have separate switches. Automatic and manual installations each have success and failure switches. Self-updates follow the trigger that started them.

When a scheduled check queues an update for automatic installation, you receive only the success or failure notification. Other newly detected updates still trigger **Update available**. Your event selections apply to both cases.

Choose English or German under **Message language**. New connections initially use the current interface language. Existing connections stay in German until edited. Changing your interface language later does not affect delivery.

Use the paper plane icon to send a test, even when no events are selected. Changing events or language keeps saved credentials. DockOttr groups results per check and connection, lists failures first and includes the container, image and error details. For long lists, see **History** for the remaining entries. Container icons stay local.

## History

DockOttr keeps the latest 10,000 events. Filter by event type and time range or search the displayed messages, container names and images in the selected language. Each page contains up to 50 matches. **Installed updates** includes successful manual and automatic installations, including self-updates. Older self-updates with no recorded trigger appear only in the combined filter.

Single-container events show the icon and a status badge. History preserves the container name and image at the time of the event. Older entries get an icon when the container can be identified unambiguously.

Administrators can confirm **Clear history** to delete all events, including hidden results. This preserves current check results, schedules, settings, recovery data and metrics.

## Development

Use Node.js 24.14 or newer.

```sh
npm ci
npm test
npm run build
HOST=127.0.0.1 npm start
```

Open [localhost:8080](http://127.0.0.1:8080). For frontend development run `npm run dev` in a second terminal. Local state lives in `data/`. Without a Docker socket, the server remains accessible and reports the engine as offline.

GitHub Actions tests each branch push, builds the image, runs a smoke test, checks container replacement and rollback, and tests self-updates with a local registry. Successful builds get a `sha-<commit>` tag. If the commit is still at the tip of its branch, the workflow also updates `:testing`.

Pushing a Git tag such as `v0.1.0` publishes the tested image under the matching version number from `package.json`. The image gets `:latest` only when you publish the corresponding release as the latest stable release on GitHub. The workflow leaves running installations untouched.

## License

DockOttr uses the **PolyForm Strict License 1.0.0** with additional permissions for free, noncommercial hosting for people you personally know and for contributions to this project. See [LICENSE](LICENSE) for the binding terms.
