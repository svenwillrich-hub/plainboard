#!/usr/bin/env python3
"""Plainboard per SSH auf den eigenen Server ausrollen.

    py -3 scripts/deploy.py pruefen     Stand auf dem Server ansehen (ändert nichts)
    py -3 scripts/deploy.py ausrollen   aktuellen Commit bauen und live schalten (ruft release.bat auf)
    py -3 scripts/deploy.py zurueck     auf die Fassung vor dem letzten Ausrollen zurück
    py -3 scripts/deploy.py zugang      Passwort und MCP-Schlüssel setzen (aus ADMIN_PASSWORD und MCP_KEY der Umgebung)

Ausgerollt wird immer der Commit, nie der Arbeitsstand. Vor dem Umschalten wird die Datenbank gesichert.
Antwortet die neue Fassung nicht, läuft automatisch wieder die vorherige.
Welcher Server: Datei .deploy.env neben der README (nicht in Git) mit SSH_HOST, SSH_KEY, DOMAIN.
Der Ordner site/ (Über mich, Datenschutz, photo.webp; Vorlage: site.example) geht mit auf den Server.
Geheimnisse stehen nur auf dem Server in /docker/plainboard/.env und werden nie ausgegeben.
"""
import io
import json
import os
import re
import subprocess
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CFG = dict(os.environ)
if (ROOT / ".deploy.env").exists():
    for zeile in (ROOT / ".deploy.env").read_text(encoding="utf-8").splitlines():
        if "=" in zeile and not zeile.startswith("#"):
            k, v = zeile.split("=", 1)
            CFG[k.strip()] = v.strip()

GEMEINSAM = r"""
set -euo pipefail
mkdir -p /docker/plainboard/backups; cd /docker/plainboard; chmod 700 . backups
dc() { docker compose -f docker-compose.prod.yml "$@" </dev/null; }
gesund() {
  for i in $(seq 1 40); do
    if dc exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null; then return 0; fi
    sleep 3
  done
  return 1
}
zurueck() {
  docker tag plainboard:vorher plainboard:latest
  if [ -f docker-compose.prod.yml.vorher ]; then cp docker-compose.prod.yml.vorher docker-compose.prod.yml; fi
  dc up -d
}
"""

PRUEFEN = GEMEINSAM + r"""
if [ ! -f docker-compose.prod.yml ]; then echo "Noch nicht ausgerollt."; exit 0; fi
dc ps --format 'table {{.Service}}\t{{.Status}}'
dc exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>r.text()).then(console.log)"
echo "Sicherungen: $(ls backups | wc -l), letzte: $(ls -t backups | head -1)"
df -h / | tail -1 | awk '{print "frei: "$4}'
"""

AUSROLLEN = GEMEINSAM + r"""
B=/docker/plainboard/.build
trap 'rm -rf $B' EXIT
if [ ! -s .env ]; then echo "FEHLT: Zugangsdaten. Zuerst: deploy.py zugang"; exit 3; fi
ERST=1; if [ -f docker-compose.prod.yml ] && [ -n "$(dc ps -q app)" ]; then ERST=; fi
echo "[1/4] Datenbank sichern ..."
if [ -z "$ERST" ]; then
  S=backups/vor-$SHA.sql.gz
  ( umask 077; dc exec -T db pg_dump -U plainboard plainboard | gzip > $S.tmp ); mv $S.tmp $S; ls -lh $S | awk '{print "      "$9" ("$5")"}'
  ls -t backups/vor-*.sql.gz | tail -n +11 | xargs -r rm --
else echo "      erstes Ausrollen, noch nichts zu sichern"; fi
echo "[2/4] Bauen und testen ..."
docker build -q --build-arg VERSION=$SHA -t plainboard:$SHA $B </dev/null
echo "[3/4] Umschalten ..."
if [ -z "$ERST" ]; then docker tag "$(docker inspect "$(dc ps -q app)" --format '{{.Image}}')" plainboard:vorher; cp docker-compose.prod.yml docker-compose.prod.yml.vorher; fi
cp $B/docker-compose.prod.yml docker-compose.prod.yml
docker tag plainboard:$SHA plainboard:latest
if ! dc up -d || ! { echo "[4/4] Warten, bis alles antwortet ..."; gesund; }; then
  echo "FEHLER: Die neue Fassung antwortet nicht. Protokoll:"; dc logs --tail 30 app || true
  if [ -z "$ERST" ]; then echo "Rolle zurück ..."; zurueck; gesund && echo "Die vorherige Fassung läuft wieder." || echo "ACHTUNG: Auch die vorherige antwortet nicht!"; fi
  exit 1
fi
docker images --format '{{.Repository}}:{{.Tag}}' plainboard | grep -vE ":(latest|vorher|$SHA)$" | xargs -r docker rmi >/dev/null 2>&1 || true
echo "      gesund"
"""

ZURUECK = GEMEINSAM + r"""
docker image inspect plainboard:vorher >/dev/null
zurueck
gesund && echo "Die vorherige Fassung läuft wieder."
"""

# Werte kommen über die Standardeingabe, nie über die Befehlszeile. Das Datenbank-Passwort entsteht auf dem Server.
ZUGANG = r"""
import json, os, secrets, sys
neu = json.load(sys.stdin); d = "/docker/plainboard"; p = d + "/.env"
os.makedirs(d, mode=0o700, exist_ok=True)
alt = dict(z.split("=", 1) for z in open(p).read().splitlines() if "=" in z) if os.path.exists(p) else {}
w = {**alt, **neu}; w.setdefault("DB_PASSWORD", secrets.token_hex(24))
fd = os.open(p + ".neu", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, "w") as f: f.write("".join(f"{k}={v}\n" for k, v in w.items()))
os.replace(p + ".neu", p); print("Gespeichert:", ", ".join(sorted(w)))
"""


def ssh(befehl, daten):
    exe = "ssh"
    if os.name == "nt":  # Windows-OpenSSH spricht mit dem SSH-Agenten von 1Password
        exe = os.path.join(os.environ.get("SYSTEMROOT", r"C:\Windows"), "System32", "OpenSSH", "ssh.exe")
    args = [exe, "-T", "-a", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", "ConnectTimeout=12", "-o", "ServerAliveInterval=20"]
    if CFG.get("SSH_KEY"):
        args += ["-o", "IdentitiesOnly=yes", "-i", Path(CFG["SSH_KEY"]).expanduser().as_posix()]
    return subprocess.run([*args, CFG["SSH_HOST"], befehl], input=daten).returncode


def git(*args, roh=False):
    p = subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True)
    if p.returncode:
        sys.exit(f"git {' '.join(args)}: {p.stderr.decode('utf-8', 'replace').strip()}")
    return p.stdout if roh else p.stdout.decode("utf-8").strip()


def ausrollen():
    if git("status", "--porcelain"):
        sys.exit("Es gibt nicht gesicherte Änderungen. Erst committen.")
    git("fetch", "-q", "origin")
    if git("rev-parse", "HEAD") != git("rev-parse", "origin/main"):
        sys.exit("Dieser Commit ist nicht der Stand von main auf GitHub. Bitte release.bat verwenden.")
    sha = git("rev-parse", "--short=12", "HEAD")
    print(f"Übertrage Commit {sha} ...", flush=True)
    ziel = "/docker/plainboard/.build"
    if ssh(f"rm -rf {ziel} && mkdir -p {ziel} && tar -xzf - -C {ziel}", git("archive", "--format=tar.gz", "HEAD", roh=True)):
        sys.exit("Übertragung fehlgeschlagen. Auf dem Server wurde nichts umgeschaltet.")
    if (ROOT / "site").is_dir():
        puffer = io.BytesIO()
        with tarfile.open(fileobj=puffer, mode="w:gz") as tar:
            for f in sorted((ROOT / "site").iterdir()):
                if f.suffix in (".md", ".webp"):
                    tar.add(f, f.name)
        if ssh("cd /docker/plainboard && mkdir -p site && tar -xzf - --no-same-owner --no-same-permissions -C site && chmod -R a+rX site", puffer.getvalue()):
            sys.exit("Die Texte aus site/ ließen sich nicht übertragen.")
    if ssh("bash -s", f"SHA={sha}\n{AUSROLLEN}".encode()):
        sys.exit("Ausrollen fehlgeschlagen, siehe oben.")
    url = f"https://{CFG['DOMAIN']}"
    for _ in range(20):  # beim ersten Mal holt Traefik noch das Zertifikat
        try:
            with urllib.request.urlopen(url + "/api/health", timeout=15) as r:
                if json.load(r).get("version") == sha:
                    return print(f"Live: {url} (Commit {sha})")
        except (OSError, ValueError):
            pass
        time.sleep(3)
    sys.exit(f"Die Container laufen, aber {url} liefert die neue Fassung nicht. Bitte nachsehen.")


def zugang():
    w = {k: CFG.get(k, "") for k in ("ADMIN_PASSWORD", "MCP_KEY", "DOMAIN")}
    if len(w["ADMIN_PASSWORD"]) < 12 or len(w["MCP_KEY"]) < 24:
        sys.exit("ADMIN_PASSWORD braucht mindestens 12, MCP_KEY mindestens 24 Zeichen.")
    if not all(re.fullmatch(r"[\w.:/-]+", v) for v in w.values()):
        sys.exit("Bitte nur Buchstaben, Ziffern und . : / _ - verwenden.")
    sys.exit(ssh("python3 -c '%s'" % ZUGANG.replace("'", "'\\''"), json.dumps(w).encode()))


if __name__ == "__main__":
    for strom in (sys.stdout, sys.stderr):
        strom.reconfigure(encoding="utf-8")
    was = sys.argv[1] if len(sys.argv) == 2 else ""
    if was in ("pruefen", "ausrollen", "zurueck", "zugang") and not (CFG.get("SSH_HOST") and CFG.get("DOMAIN")):
        sys.exit("Es fehlt die Datei .deploy.env mit SSH_HOST und DOMAIN (Beispiel in der README).")
    if was == "ausrollen":
        ausrollen()
    elif was == "zugang":
        zugang()
    elif was in ("pruefen", "zurueck"):
        sys.exit(ssh("bash -s", (PRUEFEN if was == "pruefen" else ZURUECK).encode()))
    else:
        sys.exit(__doc__)
