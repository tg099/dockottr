#!/usr/bin/env python3
"""Read GPU counters on the Linux host and atomically publish a small JSON report."""
import argparse
import csv
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time


def smi(*args):
    return subprocess.check_output(
        ["nvidia-smi", *args], text=True, timeout=8, stderr=subprocess.DEVNULL
    ).splitlines()


def metric(row, key, value, scale=1):
    try:
        n = float(value) * scale
        if n >= 0:
            row[key] = n
    except (ValueError, TypeError):
        pass


def processes(lines, cgroup):
    containers = {}
    header = []
    for line in lines:
        if line.startswith("#"):
            fields = line.lstrip("# ").split()
            if "pid" in fields:
                header = fields
            continue
        entry = dict(zip(header, line.split()))
        pid = entry.get("pid", "")
        if not pid.isdigit():
            continue
        try:
            match = re.search(r"(?:^|/|docker-)([a-f0-9]{64})(?:\.scope|/|$)", cgroup(pid), re.M)
        except OSError:
            continue
        if not match:
            continue
        values = {}
        metric(values, "gpu", entry.get("sm"))
        metric(values, "vram", entry.get("fb"), 1048576)
        if values:
            row = containers.setdefault(match[1], {})
            for key, value in values.items():
                row[key] = row.get(key, 0) + value
            if "gpu" in row:
                row["gpu"] = min(100, row["gpu"])
    return containers


def report():
    devices = []
    containers = {}
    try:
        lines = smi("--query-gpu=index,name,utilization.gpu,memory.used,temperature.gpu",
                    "--format=csv,noheader,nounits")
        for idx, name, usage, memory, temperature in csv.reader(lines, skipinitialspace=True):
            row = {"name": idx + " " + re.sub(r"[^a-zA-Z0-9 .()_-]", "", name)[:88]}
            metric(row, "gpu", usage)
            metric(row, "vram", memory, 1048576)
            metric(row, "temp", temperature)
            devices.append(row)
        containers = processes(smi("pmon", "-s", "um", "-c", "1"),
                               lambda pid: Path("/proc", pid, "cgroup").read_text())
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    for card in Path("/sys/class/drm").glob("card[0-9]*"):
        if not card.name[4:].isdigit():
            continue
        device = card / "device"
        if not (device / "gpu_busy_percent").exists():
            continue
        row = {"name": card.name}
        for path, key, factor in [("gpu_busy_percent", "gpu", 1),
                                  ("mem_info_vram_used", "vram", 1),
                                  ("hwmon/hwmon*/temp1_input", "temp", .001)]:
            try:
                metric(row, key, next(device.glob(path)).read_text(), factor)
            except (OSError, StopIteration):
                pass
        if len(row) > 1:
            devices.append(row)
    return {"time": int(time.time() * 1000), "devices": devices, "containers": containers}


def publish(directory, data):
    directory.mkdir(mode=0o755, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=directory, mode="w", delete=False) as output:
        json.dump(data, output, allow_nan=False)
        os.fchmod(output.fileno(), 0o644)
    os.replace(output.name, directory / "gpu.json")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--loop", action="store_true")
    args = parser.parse_args()
    while True:
        publish(args.directory, report())
        if not args.loop:
            break
        time.sleep(4)
