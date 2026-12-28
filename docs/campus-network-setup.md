# Campus Wi-Fi networks: setting address ranges and access points

This guide explains how the attendance system decides that a student is on the hall's Wi-Fi, and how to fill in a campus network's **address ranges (CIDRs)** and **access points (BSSIDs)** so genuine students are not wrongly flagged. It is the companion to [geofence-radius.md](geofence-radius.md), which covers the location check.

## In short

Wi-Fi is verified only when **all three** of these match one of the hall's linked networks:

1. the **network name (SSID)** the phone reports;
2. the **access point (BSSID)** the phone reports;
3. the **address the request comes from**, as the server sees it, which must fall inside one of the network's address ranges.

The first two come from the phone. The third is observed by the server and cannot be faked by the phone. Most setup problems come from entering an address range the server never actually sees.

## How the Wi-Fi check decides

The server evaluates every scan against the networks currently linked to the session's hall. The list is read at scan time, so changes take effect without opening a new session.

| Situation | Wi-Fi result |
|---|---|
| The hall has no linked network | **could not be verified** |
| Address is in a linked network's ranges, and SSID + BSSID match a linked network | **verified** |
| Address is in a linked network's ranges, but SSID or BSSID is missing or unknown | **could not be verified** |
| Address is outside every range, and the phone says it is not on Wi-Fi or names a different network | **rejected** |
| Address is outside every range, but the phone claims a campus network (or sends nothing) | **could not be verified** |

Code: `evaluateWifiPresence` in [presence-evaluator.ts](../backend/src/services/attendance/models/presence-evaluator.ts).

The Wi-Fi result is combined with the location result (decision D-02):

| Location | Wi-Fi | Attendance |
|---|---|---|
| verified | verified | **PRESENT** |
| rejected | rejected | **REJECTED** |
| any other combination | | **REVIEW_REQUIRED** (a lecturer decides) |

So a wrong or missing address range does not reject a student whose location passes. It sends them to review instead of marking them present.

### Why the address is required

A modified app could report any SSID and BSSID it likes. The request's source address is seen by the server itself, so it confirms the phone's claim. A matching SSID and BSSID from an address outside the campus ranges is treated as unproven, never as verified.

## Understanding address ranges (CIDR)

An IPv4 address is four numbers from 0 to 255, for example `192.0.2.57`. A range is written `address/prefix`. The prefix says how many leading bits are fixed; each of the four numbers is 8 bits.

| Range | Fixed part | Addresses covered | Example |
|---|---|---|---|
| `/32` | all four numbers | 1 (exactly one address) | `203.0.113.7/32` → only 203.0.113.7 |
| `/28` | 28 bits | 16 | `203.0.113.64/28` → .64 to .79 |
| `/24` | first three numbers | 256 | `192.0.2.0/24` → 192.0.2.0 to 192.0.2.255 |
| `/16` | first two numbers | 65,536 | `10.20.0.0/16` → 10.20.0.0 to 10.20.255.255 |

The smaller the prefix number, the larger the range.

**Write the first address of the range.** Set the free part of the address to zero: `192.0.2.0/24`, not `192.0.2.57/24`. The server rejects the second form with `INVALID_CIDR`. IPv6 ranges are also accepted (prefix 1–128).

### How to get each kind of range

**A Wi-Fi network's private range, from a connected device.** Every device on a network has an **IP address** and a **subnet mask**:

- **Phone:** the hall survey screen (see below) calculates the range for you. Otherwise open Wi-Fi → the connected network → details.
- **Windows:** run `ipconfig` and read *IPv4 Address* and *Subnet Mask*.

Convert the mask to a prefix, then zero the free part of the address:

| Subnet mask | Prefix |
|---|---|
| `255.255.255.255` | /32 |
| `255.255.255.240` | /28 |
| `255.255.255.0` | /24 |
| `255.255.0.0` | /16 |

Example: address `192.0.2.57` with mask `255.255.255.0` gives `192.0.2.0/24`.

**A single public address (`/32`).** Use `/32` when you know one exact address, such as a router's public internet address. Ways to find it:

- the ngrok inspector at <http://127.0.0.1:4040>, which shows each request's sender address;
- the number embedded in an ngrok link (`xxxx-203-0-113-7.ngrok-free.app`);
- a "what is my IP" website opened from a device on that network.

**A campus's public range.** Internet providers assign blocks of addresses to organisations; in Africa these come from the regional registry, AFRINIC. The university's IT or network team knows exactly which block or blocks the campus holds. **Ask them; do not guess.**

`whois <address>` shows who owns an address block. If it names the internet provider rather than the university, that block covers the provider's other customers too. **Never enter a provider's whole block.**

## Which ranges to enter

Enter the addresses **the server sees** students' requests coming from. That depends on where the backend runs:

| Where the backend runs | What the server sees | Ranges to enter | Source |
|---|---|---|---|
| **Off campus**: cloud server, VPS, or a tunnel such as ngrok | The campus's **public** address(es). The campus router (NAT) replaces each phone's private address on the way out. | The campus's public range(s). Include every internet link, main and backup. | Campus IT |
| **On campus**, reached directly over the campus network with no NAT in between | Each phone's **private** address | The Wi-Fi's private range(s), e.g. `10.20.0.0/16` | Campus IT, or a connected device (see above) |

A private range such as `192.168.x.x` or `10.x.x.x` **never reaches a server outside the campus**, so entering it has no effect in the first case.

### Proxies and tunnels

If a reverse proxy, load balancer or tunnel sits in front of the backend, the server must be told to read the original sender's address from that proxy:

- Set `TRUSTED_PROXY_CIDRS` in `backend/.env` to **exactly** the proxy's own address ranges. For the local ngrok agent that is `127.0.0.1/32,::1/128`.
- Make sure clients cannot reach the backend directly from those ranges.

Without this, every request appears to come from the proxy. Trusting too much would let a phone fake its address. See the [backend README](../backend/README.md).

### Hosting the backend off campus

#### Why a private range never matches

When the backend runs outside the campus (cloud server, VPS, or a tunnel such as ngrok), a private range such as `192.168.1.0/24` can never match:

```
Student phone           Campus router (NAT)                Internet         Cloud / VPS / ngrok
192.168.1.57   ──►  replaces sender with 203.0.113.7  ─────────────►  sees 203.0.113.7
```

`192.168.1.57` exists only inside the campus network. The router swaps it for the campus's public address before the request leaves the campus. Hall networks that list only private ranges therefore never verify Wi-Fi.

Genuine students are not rejected outright: with location verified they land in **REVIEW_REQUIRED**. But every one of them then needs a lecturer's decision instead of being marked **PRESENT**.

#### Two settings that are easy to confuse

| | **Hall network address ranges** (admin portal) | **`TRUSTED_PROXY_CIDRS`** (`backend/.env`) |
|---|---|---|
| Question it answers | "Which sender addresses count as this campus network?" | "Which machines connecting to me may tell me who the original sender was?" |
| What it describes | Where **students** are | Where **your own proxy or tunnel** is, the machine directly in front of the backend |
| Example | Campus public range `203.0.113.64/28` | Local ngrok agent: `127.0.0.1/32,::1/128` |

`TRUSTED_PROXY_CIDRS` only decides when the server believes the forwarded-address header (`X-Forwarded-For`). **Do not point it at the campus network:**

- **The campus private range** has no effect: nothing ever connects to an off-campus server from those addresses.
- **The campus public range** changes nothing for normal phones, which send no such header, so the server still sees the campus public address. It is also harmful: any phone on campus could send a made-up header and choose the address the server records, defeating the one check a phone cannot fake.

#### Options that work

**A. Enter the campus's public range(s) (recommended).** Put the campus's public address range(s), from campus IT, in the hall networks. Leave `TRUSTED_PROXY_CIDRS` empty, or list only your own cloud load balancer if there is one. Development through ngrok works the same way, using the router's public address as a `/32` (see [Development testing through ngrok](#development-testing-through-ngrok)).

*Limit:* the whole campus usually shares a few public addresses, so the address check proves "on the campus network", not "in this hall". The BSSID is what ties a scan to a hall.

**B. Put a gateway on campus.** A small reverse proxy runs on the campus network:

- students' phones connect to it, so it sees their private addresses;
- it forwards each request to the cloud backend with the private address in `X-Forwarded-For`;
- the cloud backend sets `TRUSTED_PROXY_CIDRS` to **only the gateway's public address**;
- hall networks use the campus **private** ranges.

*Gain:* finer checks, if campus IT gives each building or floor its own range. *Cost:* campus IT must run and secure the gateway, and the mobile app must reach the backend through it.

**C. Connect campus and cloud with a private VPN.** Campus traffic reaches the server over a site-to-site VPN without address rewriting, so the server sees private addresses directly. Hall networks use private ranges; no proxy setting is needed. This needs campus IT and the most setup.

#### Summary

| Setup | Hall network ranges | `TRUSTED_PROXY_CIDRS` |
|---|---|---|
| Cloud, VPS or ngrok, nothing on campus (A) | Campus **public** range(s) | Empty, or your own cloud proxy only |
| Cloud plus a campus gateway (B) | Campus **private** range(s) | The gateway's public address only |
| Backend on the campus network, or a site-to-site VPN (C) | Campus **private** range(s) | Empty, or your own on-campus proxy only |

### Offline uploads use the same ranges

Offline check-ins are uploaded only from campus networks. The server's offline gate uses the same address ranges, and refuses uploads (`CAMPUS_BASELINE_NOT_CONFIGURED`) while no network is configured at all.

## Access points (BSSIDs)

The BSSID identifies one radio on one access point. Students connected to an access point whose BSSID is not registered get "could not be verified".

- **Register every access point that serves the hall.** Large halls often have more than one, and mesh systems add more.
- **Register every band.** A dual-band router usually has one BSSID on 2.4 GHz and another on 5 GHz; some routers also have a separate 5 GHz network name.
- **Use the hall survey screen** (**Capture this hall's location** in the mobile app, test account only). It shows the connected SSID, BSSID and address range. Walk around the hall, switch between bands if both exist, and note every BSSID that appears.
- **A BSSID belongs to exactly one network entry.** Adding one that is already registered elsewhere fails with `BSSID_ALREADY_CONFIGURED`.
- **One network can serve several halls, and one hall can have several networks.** Link them in the admin portal.

## Genuine students who cannot be verified

In each of these cases the Wi-Fi result is "could not be verified" or "rejected". With location verified, the student lands in **REVIEW_REQUIRED**; they are not rejected outright.

| Case | Why | What to do |
|---|---|---|
| **iPhone** | iOS sends no SSID or BSSID until the Access Wi-Fi Information entitlement is configured | Configure the entitlement in the iOS build |
| **Android without precise location** | Android hides SSID and BSSID without precise location permission and location turned on | The app asks for both before scanning |
| **On mobile data, not Wi-Fi** | The phone says it is not on Wi-Fi | Ask students to join the campus Wi-Fi. The exact rule is decision D-10, awaiting confirmation |
| **Unregistered access point or band** | BSSID not in the list | Add the BSSID |
| **Campus public address changed** | New internet link, or a provider change | Update the ranges with campus IT |

## Development testing through ngrok

In development the phone reaches the backend through ngrok, so the server sees the **home or office router's public address**. To get Wi-Fi verified in a test:

1. Find the public address: open the ngrok inspector at <http://127.0.0.1:4040> and read the sender address of an `/api/attendance/...` request.
2. In the admin portal, add it to the test network as a single address, e.g. `203.0.113.7/32`, alongside the SSID and BSSID from the survey screen.
3. Scan again. A new session is not needed.

Caveats:

- **Home and mobile-network public addresses change**, after a router restart or reassignment. If Wi-Fi stops verifying, check whether the number in the ngrok link has changed.
- **Mobile providers often share one public address among many customers.** A `/32` from a mobile provider is acceptable for testing only; a real campus needs addresses the university owns.
- **Do not commit real addresses, SSIDs or BSSIDs** to the repository. Enter them only through the admin portal (decision D-07).

## Setup checklist for a hall

1. Get the campus's public address range(s) from campus IT, or the private ranges if the backend is on the campus network.
2. Create the network in the admin portal: SSID, every BSSID, every address range.
3. Measure the hall centre and radius (see [geofence-radius.md](geofence-radius.md)).
4. Create the hall and link its network(s).
5. Open a session and scan from the hall:
   - on each access point and band;
   - with Android and, once configured, iPhone.

   Each scan should show **PRESENT**.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Wi-Fi "could not be verified", SSID and BSSID correct | Server-observed address not in the ranges | Find the address the server sees (ngrok inspector or proxy logs) and add the correct range |
| Wi-Fi never verified for anyone; backend is off campus and the ranges are private (`192.168.x.x`, `10.x.x.x`) | Private addresses never reach an off-campus server | Enter the campus public range(s), or use a campus gateway or VPN (see [Hosting the backend off campus](#hosting-the-backend-off-campus)) |
| Wi-Fi "could not be verified" for some students only | Their access point or band is not registered | Add the BSSID |
| Wi-Fi "rejected" | Phone was on mobile data or another network at scan time | Connect to the hall Wi-Fi and scan again |
| Every request appears to come from one internal address | `TRUSTED_PROXY_CIDRS` not set for the proxy | Set it to the proxy's exact range |
| `INVALID_CIDR` when saving | Range not written from its first address, or malformed | Use the first address, e.g. `192.0.2.0/24` |
| `BSSID_ALREADY_CONFIGURED` when saving | That BSSID is on another network entry | Remove it there, or link that network to the hall instead |
