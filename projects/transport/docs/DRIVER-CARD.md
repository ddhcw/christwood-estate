# Bus tracking: driver card (pilot bus)

**DRAFT. Not signed off.** The consent wording needs sign-off by the school leadership before use (PRD Q6). Who signs it off: TODO(human).
English only for now. Tamil and Tanglish are a later step (PRD T21).

---

## What this is

The school is testing a phone app that shows where the pilot bus is.
Only named school staff can see the bus on a map.
Parents do not see the map.

---

## What the app does

1. The app sends the phone's location to the school's bus system.
2. It sends about every 30 seconds while tracking is on.
3. It does not send any student names or student numbers.

---

## When it is on

1. Tracking is on **only while you are on duty**.
2. Start it at the start of your duty.
3. Stop it at the end of your duty.
4. The transport in-charge checks that the bus shows **Live** before the bus leaves.

---

## What is collected

For each point the app sends:
- the phone's location (latitude and longitude)
- the time of the reading
- speed and direction of travel
- how accurate the reading is
- the phone's battery level

---

## Who can see it

- Only school staff named on the school's list, and only after they sign in with their own school account.
- Parents do not see the map.
- Do not share the app link or the QR code with anyone.

---

## How long it is kept

- Raw location points: 90 days.
- Summaries (for example, one line per trip per day): kept longer.

---

## Phone set-up (once, with the in-charge)

**Android**
1. Install **Traccar Client**. Scan the QR code the in-charge gives you.
2. In the app, set: accuracy High, frequency 30 seconds, distance 0, angle 30 degrees. Turn on offline buffering and wake lock.
3. Location: "Allow all the time" and precise.
4. Battery: "Unrestricted".
5. Some phone makes need more steps:
   - Xiaomi: turn on Autostart, and set "No restrictions".
   - Oppo, Vivo, Realme: allow background activity, and lock the app in Recents.
   - Samsung: add the app to "Never sleeping apps".
6. Leave mobile data on.

**iPhone**
1. Install **Traccar Client**. Scan the QR code.
2. Location: "Always" and Precise.
3. Background App Refresh: on.
4. Low Power Mode: off.

**NOT VERIFIED:** the exact screen names in Traccar Client. Check them on the phone with the in-charge.

---

## Battery and charging

1. Keep the phone on a charger during the run.
2. Keep the phone in a mount.
3. The app uses battery. Tell the in-charge if the phone is low.

---

## Do not

1. Do not swipe the app away.
2. Do not force-stop it.
3. Do not turn off location for the app.
4. Do not share the QR code or the app link.

While tracking is on, the app shows a notification. It must stay visible. If it goes away, open the app again and tell the in-charge.

---

## How to stop

1. At the end of your duty, press **Stop** in Traccar Client.
2. If you must stop during a run, tell the in-charge first.
3. The bus will then not show as Live on the map.

**NOT VERIFIED:** the name of the Stop button in your version of the app.

---

## Helping with stops (pilot)

On the first verified drive of each trip, the in-charge may ask for your help. The in-charge rides with the bus and taps "Mark this stop" at each stop. The bus phone's position is what gets recorded. Drive the route as usual.

---

## Who to call

- If the app stops or the bus does not show: TODO(human): name and phone number.
- For questions about your data: TODO(human): name and phone number.

---

## Your consent

Please read this and tick each line.

- [ ] I understand the app sends the bus's location to the school's bus system while I am on duty and tracking is on.
- [ ] I understand it sends my phone's battery level too, and I will keep the phone charged and in its mount.
- [ ] I understand that only named school staff can see the bus location.
- [ ] I understand I should start tracking at the start of duty and stop it at the end of duty.
- [ ] I know how to stop tracking, and who to call if I have a problem.
- [ ] I agree to use the app on these terms. I can ask questions at any time.

Driver name: ______________________________

Signature: ______________________________   Date: ______________

In-charge name: ______________________________

Signature: ______________________________   Date: ______________

---

## NOT VERIFIED (for the sign-off team)

1. Who signs off this consent note (PRD Q6, open).
2. Whether the pilot driver uses their own phone or a school phone (PRD Q5, open).
3. The exact screen names in Traccar Client, and the Android steps for each phone make.
4. Whether the app keeps running in the background on the pilot phone.
5. The Tamil and Tanglish versions (PRD T21, not in this card).
