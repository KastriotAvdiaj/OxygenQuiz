# The production server — how the netcup VPS was built

How the box behind `api.oxygenquiz.com` was set up, in order, so it can be rebuilt from nothing.
**What** runs on it and why is [`production-topology.md`](production-topology.md); the commands for
everyday deploys are in [`cheatsheet.md`](cheatsheet.md).

**Why this exists.** Production ran on a Hetzner VPS until a dispute with the host (late November
2026: the site went behind the maintenance page on 2026-11-30). That server, its database and its
`.env.prod` were never recovered — nothing had been copied off the box. The API moved to a new netcup
VPS on 2026-12-05/06 and **production started over with an empty database**. The one thing to take
from that: see "Backups" at the bottom.

## The server

| | |
|---|---|
| Provider / plan | netcup, VPS Lite 1 G12s — 2 shared vCores, 4 GB RAM, 80 GB SSD, about €5/month |
| Location | Nuremberg, Germany |
| Name in the panel | `v2202612474353573570` (hostname `oxygen`) |
| IPv4 / IPv6 | `62.83.174.44` / `2a03:4000:24:1f1c::/64` |
| OS | Debian 13 (trixie), netcup's *minimal* image, BIOS boot |
| Login | `ssh kaloti@62.83.174.44` — key-only, sudo. Root can't log in over SSH. |
| Repo | `~/OxygenQuiz` (public GitHub clone) |
| Panel | netcup Server Control Panel (SCP). **Screen** tab = a console that works even when SSH doesn't. |

"Shared vCores" means a busy neighbour on the host can slow the box down now and then. Fine at this
size; the heavy moments are ffmpeg cutting a Video question video ([`../media/video-cuts.md`](../media/video-cuts.md)).

## Setup, in order

Each step's status is as of 2026-12-07.

### 1. Install the OS ✅

SCP → the server → **Media → Images** → *Debian 13.8.0 BIOS amd64* (minimal). The install wipes the
disk.

| Field | Value |
|---|---|
| Partitioning | One large partition with all the disk |
| Hostname | `oxygen` |
| Locale | `en_US.UTF-8` — English error messages are the ones you can search for |
| Timezone | `Europe/Berlin` (same time as Prishtina) |
| Create additional user | on — `kaloti`, with a password (it's the `sudo` password) |
| SSH Keys | the desktop's `id_ed25519.pub`, added under **SSH Keys** in the SCP top menu first. The key goes to the additional user, not root. |
| SSH password authentication | off |
| Send e-mail to me | on — the mail carries root's password and the host key fingerprints |

Root's password from that mail works only on the **Screen** console (root SSH is off, step 3). Keep it
in the password manager and delete the mail, or replace it: `sudo passwd root`.

First connection from Windows (the fingerprint must match the ED25519 line in the mail):

```powershell
ssh-keygen -R 62.83.174.44     # only after a reinstall: forget the old host key
ssh kaloti@62.83.174.44
```

A second machine needs its own key, added from a session that already works:
`echo "ssh-ed25519 AAAA… kastriot-laptop" >> ~/.ssh/authorized_keys`.

### 2. Update ✅

```bash
sudo apt update && sudo apt full-upgrade -y
```

### 3. Lock SSH down ✅

```bash
sudo tee /etc/ssh/sshd_config.d/00-hardening.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AllowUsers kaloti
EOF
sudo sshd -t && sudo systemctl reload ssh
sudo sshd -T | grep -Ei 'permitrootlogin|passwordauthentication|kbdinteractive'   # all three: no
```

The `00-` prefix matters: sshd keeps the **first** value it reads for a setting, so this file wins
over any later one. Keep a second SSH session open while doing this — a mistake then can't lock you
out. Bots were trying root logins within 20 minutes of the server getting its IP.

### 4. Firewall and fail2ban ✅

```bash
sudo apt install -y ufw fail2ban python3-systemd
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw enable

sudo tee /etc/fail2ban/jail.local >/dev/null <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
bantime = 1h
EOF
sudo systemctl enable --now fail2ban
sudo fail2ban-client status sshd
```

- **ufw** lets in SSH only, until step 11 opens 80/443 to Cloudflare's ranges. Docker's published
  ports bypass ufw — harmless here, because the backend publishes on `127.0.0.1` only and Postgres
  publishes nothing.
- **fail2ban** bans an IP for an hour after 5 failed SSH logins. `backend = systemd` because Debian 13
  logs to the journal, not `/var/log/auth.log` (hence `python3-systemd`).

### 5. Swap ✅

```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf && sudo sysctl vm.swappiness=10
free -h
```

4 GB of RAM holds the API and Postgres comfortably, but a spike (a build, an ffmpeg cut) without swap
ends with the kernel killing a process — possibly Postgres. With swap it gets slow instead.
`swappiness=10` keeps swap a last resort.

### 6. Automatic security updates ✅

```bash
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades     # answer Yes
```

Installs Debian **security** updates daily. It does **not** reboot, and it doesn't touch Docker (Docker
comes from Docker's own repository, step 7), so it can't take the app down by itself. A kernel update
waits for a reboot you choose:

```bash
ls /var/run/reboot-required 2>/dev/null && echo "reboot needed" || echo "no reboot needed"
sudo reboot     # at a quiet hour; both containers have restart: unless-stopped
```

### 7. Docker, git, nginx ✅

From Docker's repository, not Debian's `docker.io`:

```bash
sudo apt install -y ca-certificates curl git nginx
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: $(. /etc/os-release && echo "$VERSION_CODENAME")
Components: stable
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker $USER      # then log out and back in — a group applies to new sessions only
docker run --rm hello-world
```

Membership of `docker` is root-equivalent; it's the deploy user's own account, so that's accepted.

### 8. The code ✅

```bash
cd ~ && git clone https://github.com/KastriotAvdiaj/OxygenQuiz.git
```

While the repo is public a plain clone works. When it goes private, the server needs a read-only
**deploy key** (generate one on the server, add the `.pub` under the repo's *Settings → Deploy keys*).

### 9. `.env.prod` ✅

Every `${…}` name in `docker-compose.prod.yml` (checked 2026-12-06). How a name becomes a setting:
[`configuration.md`](configuration.md) §4.

| Name | Needed? | What it is |
|---|---|---|
| `POSTGRES_PASSWORD` | **yes** | Database password. Generated; nobody types it. |
| `MONGO_PASSWORD` | for messages | The message store's. Generated, before its first start. |
| `JWT_KEY` | **yes** | Signs login tokens. Generated; a new one only signs everyone out. |
| `ADMIN_PASSWORD` | **yes** | The SuperAdmin's password, used once at the first seed |
| `ADMIN_USERNAME`, `ADMIN_EMAIL` | should be | The SuperAdmin's name and login email, used once (fallbacks `admin` / `admin@example.com`) |
| `GOOGLE_CLIENT_ID` | **yes** | Google sign-in is on in the compose file, and a blank client id stops the API. Not secret — it is also in `appsettings.Development.json`. |
| `AI_API_KEY` | no | OpenRouter key. Blank: AI generation is off. |
| `BREVO_API_KEY` | no | Verification and reset mail. Blank: the API logs that it isn't sending. If Brevo's *authorised IPs* is on, the server's IP must be listed. |
| `MEDIA_STORAGE`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | no | All four or none (step 10). `MEDIA_STORAGE=R2` with a blank R2 value stops the API. `R2_BUCKET` only for a bucket not called `oxygenquiz-media-prod`. |
| `SIGNUP_REQUIRE_INVITE_CODE` | no | `true` closes sign-up to invite codes |
| `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `WIKIMEDIA_ACCESS_TOKEN` | no | Extra sources: Pexels for images and free videos, Pixabay for free videos, a Wikimedia token if Commons throttles the server |

```bash
openssl rand -hex 32       # once each for POSTGRES_PASSWORD, MONGO_PASSWORD and JWT_KEY (hex: safe in a connection string)
nano ~/OxygenQuiz/.env.prod
chmod 600 ~/OxygenQuiz/.env.prod
ln -s .env.prod ~/OxygenQuiz/.env      # compose reads .env by itself — see production-topology.md
```

**Fill it before the first `up`.** Postgres takes its password only when it creates the
`postgres-data` volume; started with a blank or wrong one, the volume has to be deleted to change it.

**A copy of the whole file lives in the password manager.** The old server's copy was the only one,
and it was lost with the server.

### 10. Media storage — Cloudflare R2 ✅ (2026-12-07)

Bucket `oxygenquiz-media-prod` (automatic location, Standard class, no jurisdiction — an EU
jurisdiction changes the endpoint the app talks to), custom domain `media.oxygenquiz.com` (minimum TLS
1.2), CORS for the browser's video upload, a lifecycle rule deleting `incoming/` after 1 day, and an
*Object Read & Write* token scoped to that bucket, no expiry and **no IP filter** — the browser uses
the token's signed URLs from the author's own IP, so a filter on the server's IP would refuse every
video upload. The steps: [`production-topology.md`](production-topology.md), "Media — R2". The four
`MEDIA_STORAGE`/`R2_*` lines are in `.env.prod`.

R2 was switched on before the first upload on purpose: files on the server's disk would have been
lost with the server, and anything uploaded while storage was Disk stays on the disk.

### 11. Origin certificate, nginx, firewall, DNS ✅ (2026-12-07)

1. **Origin certificate.** The old one's private key was on the old server, so a new one was made and
   **both old ones revoked**. Cloudflare → SSL/TLS → Origin Server → Create Certificate (RSA 2048,
   `oxygenquiz.com` + `*.oxygenquiz.com`, 15 years, PEM). The key is shown once — it is in the
   password manager. On the server:
   ```bash
   sudo mkdir -p /etc/ssl/cloudflare
   sudo nano /etc/ssl/cloudflare/origin.pem      # the certificate
   sudo nano /etc/ssl/cloudflare/origin.key      # the private key
   sudo chmod 600 /etc/ssl/cloudflare/origin.key
   ```
2. **nginx** — the Cloudflare real-IP snippet, the site config, and Debian's default site removed so
   only the API answers:
   ```bash
   cd ~/OxygenQuiz && git pull
   sudo mkdir -p /etc/nginx/snippets
   sudo bash deploy/nginx/update-cloudflare-ips.sh
   sudo cp deploy/nginx/api.oxygenquiz.com.conf /etc/nginx/sites-available/api.oxygenquiz.com
   sudo ln -s /etc/nginx/sites-available/api.oxygenquiz.com /etc/nginx/sites-enabled/
   sudo rm /etc/nginx/sites-enabled/default
   sudo nginx -t && sudo systemctl reload nginx
   ```
   Check on the box (`-k`: only Cloudflare trusts an Origin certificate):
   `curl -sk -H "Host: api.oxygenquiz.com" https://127.0.0.1/api/Authentication/auth-config` → JSON.
   A `502` there means nginx is fine and the backend is down — `docker compose … logs backend` says
   why (on the first start it was a blank `GOOGLE_CLIENT_ID`).
3. **80/443 from Cloudflare only, in `ufw`.** nginx is a host process, so Docker's iptables rules
   don't come into it and `ufw` is a reliable gate here:
   ```bash
   for ip in $(curl -fsS https://www.cloudflare.com/ips-v4) $(curl -fsS https://www.cloudflare.com/ips-v6); do
     sudo ufw allow proto tcp from "$ip" to any port 80,443 comment 'Cloudflare'
   done
   sudo ufw status numbered
   ```
   When Cloudflare changes its ranges, run the loop again (existing rules are skipped) and delete a
   withdrawn range's rule by number; re-run `update-cloudflare-ips.sh` too.
4. **DNS** — Cloudflare → DNS: `A api → 62.83.174.44`, **proxied**; the old server's `AAAA api`, if
   any, deleted. The apex is the Worker, `media` is R2.

Checks from Windows, both passed 2026-12-07:

```powershell
curl.exe -s https://api.oxygenquiz.com/api/Authentication/auth-config          # JSON
curl.exe -k -i -m 10 https://62.83.174.44/ -H "Host: api.oxygenquiz.com"       # must time out
```

### 12. First start ✅, test and reopen ✅ (reopened 2027-01-01)

```bash
cd ~/OxygenQuiz
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml logs -f backend
```

The first start migrates the empty database and seeds the SuperAdmin from `ADMIN_USERNAME` /
`ADMIN_EMAIL` / `ADMIN_PASSWORD` — once. Log in with the **email**.

Then test the real site behind the maintenance page with the **preview pass**
([`frontend-worker.md`](frontend-worker.md), "Preview pass"): sign in (password and Google), add an
image to a question (its URL starts `https://media.oxygenquiz.com/`), upload a Video question
clip, sign up a second account (Brevo mail), play a quiz through. When it all works, switch
maintenance mode off.

## Backups

**There are none yet**, and that is how the last database was lost. The repo has
`deploy/backup-postgres.sh`, but it was written for the unadopted design B (`/opt/oxygenquiz`) and
keeps the dumps on the same disk. Tracked in [`known-issues.md`](known-issues.md), "Operations /
deployment": a nightly `pg_dump` copied **off the box** (R2) is the fix.
