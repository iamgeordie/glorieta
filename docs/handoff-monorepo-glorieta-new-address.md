# Handoff: let shared auth accept Glorieta's new address

**Status: done 2026-11-29, from the Glorieta session at Geordie's direction.**

- `uri_allow_list` now has 14 entries, `https://glorieta.linguamama.com/**` among them; `glorieta.anaidic.com/**`
  is kept.
- The Turnstile widget is capped at 10 hostnames, so step 2 as written fails. `glorieta.anaidic.com` was
  swapped for `glorieta.linguamama.com` instead.
- At the same moment a redirect rule on the anaidic.com zone began sending every `glorieta.anaidic.com`
  page to the new address (301, path and query kept). `/api/*` (the Stripe webhook) and `/brand/*` (Stripe
  product images) still answer there.

The record of what was asked follows.

**Run in:** the appliedrelevance monorepo root checkout (`/Volumes/Berthold/Landru/code/appliedrelevance/appliedrelevance`),
on the branch it is on. The shared Supabase project and its CAPTCHA widget belong to that repo.

**Why:** Glorieta's address is now `https://glorieta.linguamama.com`. Two auth settings on the shared
Supabase project (`qgfmwstgkwyqqwyqroav`) still list only `glorieta.anaidic.com`:

- The redirect allowlist (`uri_allow_list`). An email link or Google sign-in from the new address falls
  back to the site URL `https://auth.appliedrelevance.com` instead of returning to Glorieta.
- The Turnstile widget "AR shared Supabase auth (all apps)" (site key `0x4AAAAAAF0wyhN088zIoBhn`, AR
  Cloudflare account `b874dcd2a5021696567c4cf127e875b3`). On a hostname it doesn't list, it refuses the
  challenge, so sign-up, sign-in and password reset fail on the new address.

Until both are done, Glorieta keeps serving pages on `glorieta.anaidic.com` too, so sign-in still works there.
The Glorieta session switches the old address to a redirect once this is done.

## 1. Add the redirect URL

Read the list, append one entry, write it back. Every existing entry stays.

```bash
PAT=$(op read "op://AppliedRelevance/7c2pelgts36vzaucdbeiahbibu/credencial")
CUR=$(curl -s -H "Authorization: Bearer $PAT" https://api.supabase.com/v1/projects/qgfmwstgkwyqqwyqroav/config/auth | python3 -c 'import json,sys;print(json.load(sys.stdin)["uri_allow_list"])')
NEW=$(python3 -c 'import sys,json;l=sys.argv[1].split(",");u="https://glorieta.linguamama.com/**";l+=[u] if u not in l else [];print(json.dumps({"uri_allow_list":",".join(l)}))' "$CUR")
curl -s -X PATCH -H "Authorization: Bearer $PAT" -H "Content-Type: application/json" -d "$NEW" https://api.supabase.com/v1/projects/qgfmwstgkwyqqwyqroav/config/auth >/dev/null
```

## 2. Add the hostname to the Turnstile widget

```bash
T=$(op read "op://AppliedRelevance/AR Cloudflare Master Token/token")
W=https://api.cloudflare.com/client/v4/accounts/b874dcd2a5021696567c4cf127e875b3/challenges/widgets/0x4AAAAAAF0wyhN088zIoBhn
BODY=$(curl -s -H "Authorization: Bearer $T" $W | python3 -c 'import json,sys;r=json.load(sys.stdin)["result"];d=r["domains"];d+=["glorieta.linguamama.com"] if "glorieta.linguamama.com" not in d else [];print(json.dumps({"name":r["name"],"mode":r["mode"],"domains":d,"region":r["region"],"bot_fight_mode":r["bot_fight_mode"],"offlabel":r["offlabel"],"clearance_level":r["clearance_level"]}))')
curl -s -X PUT -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d "$BODY" $W | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d["success"], d["result"]["domains"])'
```

## Do not

- Remove `glorieta.anaidic.com` from either list. It still serves `/api/*` (the Stripe webhook) and is in use
  until the redirect is switched on.
- Change any other auth setting (site URL, providers, CAPTCHA provider, email hook).
- Rotate the widget secret: every app on the shared project would stop verifying.

## Verify

- `GET .../config/auth`: `uri_allow_list` contains `https://glorieta.linguamama.com/**` plus every entry
  it had before (13 before this change, 14 after).
- The widget's `domains` contains `glorieta.linguamama.com` plus the 10 it had before.
- Sign up at `https://glorieta.linguamama.com` with a fresh address. The CAPTCHA passes, the email
  arrives from Glorieta, and its link opens `glorieta.linguamama.com`.
