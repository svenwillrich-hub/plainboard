# Plainboard

A simple self-hosted online whiteboard for workshops. Guests join by link, no account needed. English and German. Can be driven by AI assistants through a built-in MCP server.

## What it does

- **Board:** sticky notes, text, shapes, connectors, pen, frames, tables, emoji, images, files. PDFs show a preview and can be laid out page by page.
- **Insert:** drag and drop files, paste images, paste ranges from a spreadsheet as a table, insert ready-made building blocks and templates.
- **Workshops:** hidden writing, dot voting, timer, reactions, raise hand, comments, "bring everyone to me", presentation mode, QR code for joining.
- **Together:** live cursors, simultaneous typing, edit and view-only links, optional board password. Falls back to plain HTTPS where a network blocks WebSockets.
- **Keep:** search, version history, export as PNG or PDF, import from and export to Miro.
- **MCP server:** create, read, view, change and comment on boards.

## Run it locally

You need Docker. On Windows start `start.bat`, stop with `stop.bat`. Elsewhere:

```
docker compose up -d --build --wait
```

Then open http://localhost:8090. It is only reachable from your own machine. The password is `lokal` unless you set `ADMIN_PASSWORD` in a file `.env` next to this one. Boards survive a restart.

## MCP

Address `http://localhost:8090/mcp`, header `Authorization: Bearer lokal`. For Claude Code:

```
claude mcp add --transport http plainboard http://localhost:8090/mcp --header "Authorization: Bearer lokal"
```

## Roles

| Who | May |
|---|---|
| Host (password) | create, share and delete boards, run votes and hidden writing, unlock protected items |
| Guest with edit link | change everything on the board except locked items |
| Guest with view link | look only; the server rejects changes |

Locks protect against accidents. They are enforced in the interface, not on the server. The same goes for hidden writing: it keeps notes out of sight, not secret from someone reading the network traffic.

## Miro

Choose "From Miro" on the start page and paste the access token of your own Miro app (`boards:read`, `boards:write`). Miro's API does not hand out drawings, emoji, tables, action buttons, or the question and dots of scales. Export always creates a new Miro board. Plainboard is not affiliated with Miro.

## Run it on a server

`docker-compose.prod.yml` expects a Traefik with the network `traefik-proxy` and the certificate resolver `mytlschallenge`. `scripts/deploy.py` rolls out over SSH: it backs up the database, builds and tests the current commit, switches over and falls back to the previous version if the new one does not respond.

1. Create `.deploy.env` next to this file (it is ignored by Git):
   ```
   SSH_HOST=root@your-server
   SSH_KEY=~/.ssh/your-key
   DOMAIN=board.example.com
   ```
2. Copy `site.example` to `site` and write your own "About me" and privacy pages (`about.en.md`, `about.de.md`, `privacy.en.md`, `privacy.de.md`, `photo.webp`). They are linked in the footer and stay out of Git.
3. Set `ADMIN_PASSWORD` (12+ characters) and `MCP_KEY` (24+) as environment variables and run `python scripts/deploy.py zugang`.
4. Run `python scripts/deploy.py ausrollen`. On Windows, `release.bat` commits, pushes and rolls out.

The server refuses to start on HTTPS with short secrets. A backup is written every day to `backups/` and kept for 30 days; copy it off the server from time to time.

## Author

Made by [Dr. Sven-Erik Willrich](https://svenwillrich.de/).

## Built with

Node.js, PostgreSQL, Yjs, React, Vite. Structure and conventions: `AGENTS.md` (German).
