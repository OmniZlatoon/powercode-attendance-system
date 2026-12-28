# Geofence radius: purpose and how to set it

Each lecture hall has a centre point (latitude, longitude) and a **geofence radius** of 10–50 m. This note explains what the radius does, what it cannot do, and how to measure and set it for a hall. It follows decision D-11 in [requirements-traceability.md](requirements-traceability.md).

## In short

The radius exists to **reject check-ins from phones that are clearly somewhere else**, while still accepting phones in the hall whose location reading is a little off. It is an allowance for location error, not an outline of the room's walls.

## How the location check works

When a session opens, the server copies the hall's centre point and radius into the session. Later changes to the hall do not affect sessions that are already open.

When a student scans, the phone sends the location it reports at that moment. The server then decides:

```
distance(phone's reported point, hall centre) ≤ radius  →  location verified
otherwise                                               →  location rejected
```

- Distance is the Haversine (great-circle) distance in metres.
- The phone's own accuracy estimate is deliberately not used.
- If the phone sends no location, the result is "needs review", not "rejected".

The server never knows where the phone really is, only **where the phone says it is**.

Code: `evaluateGpsPresence` in [presence-evaluator.ts](../backend/src/services/attendance/models/presence-evaluator.ts).

## What the radius protects against

The main threat is **remote check-in**: a student photographs the projected QR code and sends it to a friend who is at home, in a hostel, or in another building. The friend's phone reports a point hundreds of metres or kilometres from the hall, outside any allowed radius, so location fails.

## Why it is an error allowance, not the room's walls

Phones cannot place themselves to within a few metres indoors:

- Inside a building there is usually **no satellite GPS fix**. The phone estimates its position from the Wi-Fi routers it can see, using Google's database of router locations.
- Every phone that sees the same routers gets **nearly the same answer**, and that answer **barely changes as you move around the room**.
- Android typically reports this estimate as accurate to about ±20 m.

Two consequences follow.

1. **If the hall centre is measured the same way students' phones measure it**, from inside the room on the hall's Wi-Fi, scans land almost exactly on the centre. The distance is close to 0 m, so even a 10 m radius passes. The radius is not ignored; there is simply nothing for it to reject.
2. **The radius matters when readings vary.** Readings vary when:
   - a phone near a window or door gets a real GPS fix, which can land tens of metres from the Wi-Fi estimate;
   - a phone sees a different set of routers (another floor or wing);
   - a phone is a different brand or Android version;
   - Google updates its router database.

   The radius decides how much of that drift is tolerated.

A radius taken from the room's measured size, such as half the diagonal, assumes phones know their position to within a few metres. Indoors they do not, so a radius that small adds the risk of rejecting genuine students without making the check stricter.

## Choosing a radius

| Radius | Effect |
|---|---|
| **10–15 m** | Genuine students fail whenever their reading drifts: near a window, on another phone model, or after a database update. |
| **25–30 m (recommended indoors)** | Normal drift between phones is tolerated; anyone clearly away from the building is rejected. |
| **50 m (maximum)** | The most tolerant setting. Use it for large halls or where readings are unstable. |
| **Above 50 m** | Not allowed: people in nearby buildings or outside could pass. |

The database rejects any radius outside 10–50 m, or one that is not a whole number.

## What the radius cannot do

The radius cannot prove that a student is **inside this particular room** rather than the room next door or the corridor. A phone next door that sees the same routers reports the same point and passes the location check.

Room-level evidence comes from the **Wi-Fi check**. It needs both of these:

- the phone is connected to an approved access point for the hall (an SSID and BSSID pair from the hall's linked networks);
- the request comes from inside one of that network's address ranges.

A scan needs both checks to pass to be marked present (decision D-02):

| Location | Wi-Fi | Result |
|---|---|---|
| verified | verified | **PRESENT** |
| rejected | rejected | **REJECTED** |
| any other combination | | **REVIEW_REQUIRED** (a lecturer decides) |

Location says "near the building"; Wi-Fi says "on this hall's network". Each covers weaknesses in the other.

How to configure the networks, address ranges and access points is covered in [campus-network-setup.md](campus-network-setup.md).

## Measuring a hall's centre

Measure the centre **the same way students' phones will see it**: from inside the room, connected to the hall's Wi-Fi. Do not take it from a separate GPS app or a map. Earlier testing found a GPS-app point **88 m** away from what phones reported inside the same room, which failed every scan even with a 50 m radius.

### With the hall survey tool (recommended)

The mobile app has a setup screen, **Capture this hall's location**. It appears only on the hall-survey test account listed in [hall-survey.ts](../mobile-app/src/services/hall-survey.ts).

1. Stand at the centre of the hall. Location is on (high accuracy). Wi-Fi is on and connected to the hall's network.
2. Open **Scan QR → Capture this hall's location**.
3. Hold the phone still until the badge reads **Stable**: at least 5 readings within 10 m of each other.
4. Note the averaged **Latitude** and **Longitude** (6 decimal places). The same screen shows the **SSID**, **BSSID** and **address range** needed for the Wi-Fi network table. **Share readings** sends all of them as text.
5. In the admin portal, enter the values for the hall and link the network.
6. **Open a new session** for the hall. Sessions copy the centre point when they open.

### Without the app (USB and adb)

With the phone connected by USB, USB debugging on, and Android tools installed:

1. Stand at the centre of the hall, as in step 1 above.
2. Ask the phone for a fresh location: tap **Scan QR code** in the attendance app or open a maps app, then wait about 10 seconds.
3. Read the phone's last known position:

   ```powershell
   adb shell dumpsys location | Select-String "Location\[(fused|gps|network)"
   ```

   A line such as `Location[fused 10.123456,20.654321 hAcc=20 et=+1d9h55m…]` gives:
   - the latitude and longitude;
   - `hAcc`: the phone's error estimate in metres;
   - `et`: time since boot (the largest value is the newest reading);
   - the source: `gps` means a satellite fix, `network` a Wi-Fi or cell-tower estimate.
4. Repeat 2–3 times a minute apart and check that the readings agree.

## Checking the boundary (walk test)

After saving a hall, check where real students would start failing:

1. Open the survey screen at the hall centre.
2. Walk out: to the corridor, outside the building, to another floor.
3. Watch where the **Latest reading** jumps away from the centre.

Set the radius so readings from anywhere inside the hall are within it. Check with more than one phone model if you can.

## Limits to keep in mind

- **Rooms with no Wi-Fi:** phones fall back to cell towers, which can be hundreds of metres off. Location cannot be checked reliably there, whatever the radius.
- **Real campus values** (coordinates, SSIDs, BSSIDs, address ranges) are entered by an ADMIN or SUPER_ADMIN into the database. They are never committed to the repository (D-07).
