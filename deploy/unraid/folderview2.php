<?php
// Run from the Unraid host. Never expose the flash drive or plugin actions to the app.
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || $argc !== 2) exit(1);
$base = $argv[1];
if (!is_dir("$base/data")) exit(0); // Array offline
if (is_link($base) || is_link("$base/data") || fileowner($base) !== 0 || (fileperms($base) & 0022)) exit(1);

function folders(): object {
    $source = '/boot/config/plugins/folder.view2/docker.json';
    $prefs = '/boot/config/plugins/dockerMan/userprefs.cfg';
    if (!is_file($source) || !is_readable($source)) throw new RuntimeException();
    $data = json_decode(file_get_contents($source), true, 64, JSON_THROW_ON_ERROR);
    if (!is_array($data)) throw new RuntimeException();
    $order = is_file($prefs) ? parse_ini_file($prefs, false, INI_SCANNER_RAW) : [];
    if ($order === false) throw new RuntimeException();
    $sorted = [];
    foreach ($order as $entry) {
        if (str_starts_with($entry, 'folder-') && isset($data[substr($entry, 7)])) {
            $sorted[substr($entry, 7)] = $data[substr($entry, 7)];
        }
    }
    $export = [];
    foreach ($sorted + $data as $id => $folder) {
        if (!is_array($folder) || !isset($folder['name'])) throw new RuntimeException();
        $export[$id] = [
            'name' => $folder['name'],
            'regex' => $folder['regex'] ?? '',
            'containers' => $folder['containers'] ?? [],
        ];
    }
    return (object)$export;
}

try {
    $json = json_encode(folders(), JSON_THROW_ON_ERROR);
} catch (Throwable $e) {
    // Invalidate the snapshot instead of silently continuing with outdated membership.
    $json = 'null';
}
umask(0077);
// Stage in the root-owned parent. Never follow or change permissions on a file
// inside the writable container volume. The mtime also serves as a heartbeat.
$temp = tempnam($base, '.folderview2-');
if ($temp === false) exit(1);
if (file_put_contents($temp, $json) !== strlen($json)
    || !chown($temp, 1000)
    || !rename($temp, "$base/data/folderview2.json")) {
    unlink($temp);
    exit(1);
}
