# The Colony

A living ant colony for a hallway iPad. It digs a little every day and reacts to real-world events: earthquakes cause cave-ins, rocket launches send out winged queens, frost drives the brood deeper, and your own dates become chambers you can find years later.

## Run it

```bash
# 1. Set a password in docker-compose.yml (ADMIN_PASSWORD)
# 2. Build and start
docker compose up -d --build
```

- Display: `http://<server-ip>:8080/display/`
- Admin: `http://<server-ip>:8080/admin/` (user `admin`, your password)

Without Docker: `npm install && ADMIN_PASSWORD=secret npm start` (Node 20+).

## Set up the iPad

1. Open the display URL in Safari, then **Share → Add to Home Screen**, and launch it from there (full screen, no browser bars).
2. **Settings → Display & Brightness → Auto-Lock → Never.**
3. **Settings → Accessibility → Guided Access → On**, then triple-click the side button in the app to lock it there.
4. Keep it plugged in. The page dims itself at night (Admin → Display → Night mode) and reloads itself at 4am.

## Admin page

| Tab | What it does |
|---|---|
| Dashboard | Connected screens, feed health with "Run now", reload all screens, backup and restore |
| Clock | Style (flip, digital, serif, minimal), 12/24h, AM/PM style, seconds, date format; position (9 presets, or drag it in the preview), size, margin, opacity; font, weight, colours, card radius and gap, split line, flip animation, glow, shadow, backdrop; five presets |
| Display | Live sky (real sunrise, sunset and moon phase; clouds, rain, snow, fog and storms from live weather) or always night/day, with a time-of-day and weather preview; theme (ember, moss, frost, ink), stars, labels, stats, latest-event strip, ant speed and numbers, quieter at night, night dimming hours |
| Colony | Name, founding date, seed, growth speed, cave-in repair time, and a slider to preview the colony on any day up to year three |
| Event rules | What each event type does: chamber, cave-in, winged queen, frost, or ignore |
| Data sources | Turn feeds on/off and set thresholds; location for weather; iCal link for personal dates |
| Events | Full history, delete, add your own (future dates appear on the day), and "Try in preview" |

Every change shows in the live preview first and goes to the iPad when you press **Save**.

## How it works

- **Server** (`server/`): Fastify + SQLite. Polls the feeds, stores events, serves the display and admin, pushes updates over a WebSocket.
- **Engine** (`shared/colony.js`): deterministic. The nest is rebuilt from the seed, founding date, growth speed and event log, so the database only stores events. A backup file recreates the colony exactly, and changing the seed gives a whole new layout.
- **Display** (`public/display/`): draws the nest on a canvas and animates the ants on the device (about 30 fps), so they keep walking even if the server is briefly unreachable.

## Data sources

| Feed | Source | Checked |
|---|---|---|
| Earthquakes | USGS significant-quake GeoJSON | every 5 min |
| Rocket launches | Launch Library 2 (free tier, ~15 requests/hour) | hourly |
| Solar storms | NOAA SWPC planetary Kp index | every 30 min |
| Frost, snow, heatwaves | Open-Meteo daily | every 3 h |
| Current sky (cloud, rain, snow, fog, storms) | Open-Meteo current | every 15 min |
| Personal dates | Any iCal (.ics) link, e.g. a Google Calendar secret address | hourly |

No API keys needed. Only events after the founding date affect the colony.

## Remote access

Keep port 8080 on your home network. To reach the admin page from outside, use Tailscale (or Cloudflare Access) rather than exposing the port to the internet.

## Data and backups

Everything lives in one SQLite file in the `colony-data` Docker volume. Use **Admin → Dashboard → Download backup** now and then, or copy the volume.

## Ideas for later

- News mood from headlines (Guardian API + an LLM) setting how busy the ants are
- Daily snapshots and a time-lapse export
- A second colony founded by each winged queen
