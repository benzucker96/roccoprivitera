# roccoprivitera

A black page with some text on it. Tap the faint dot in the top left three times to get to the admin page.

No dependencies, no build step. Needs Node 22+.

```bash
ADMIN_PASSCODE=000000 npm start
```

## Settings

| Variable | What it does |
| --- | --- |
| `ADMIN_PASSCODE` | The 6-digit admin code. Admin login stays off until it is set. Changing it signs everyone out. |
| `DATA_DIR` | Where settings and images are stored. Defaults to the Railway volume if there is one, otherwise `./data`. |
| `PORT` | Defaults to 3000. Railway sets it. |

On Railway, attach a volume (any mount path) or everything resets on each deploy. Run a single instance: live updates and login limits are held in memory.
