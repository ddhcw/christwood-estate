# GCM request: 📝 TEMPLATES rows for `cw-bus-notify`

**Status:** Draft, for the GCM maintainer to apply. **Not applied.** Two rows only: the school events. The two stop-level templates (`cw-bus-approaching`, `cw-bus-previous-stop`) are **not drafted**: they wait for Gate L (PRD §6.3c), and nothing here may build anything that only stop-level delivery would use.
**From:** transport live GPS, ticket G-E. **Parent wording review and safeguarding review are still to be done** by the school's safeguarding lead (PRD §6.3d). Every new wording goes through TEST before LIVE, as GCM requires.

Headers are the real ones from `library/01_Constants.gs` `TABS.TEMPLATES`: `Template ID · Format · Title · Body · Item Body · Footer · Image URL · Button Text · Button URL · Notes`. Quote them from row 1 of the sheet when you paste.

## Rules these wordings follow

- **TEXT only.** DMs cannot carry cards.
- **The bus is described, never the child.** No "your child has boarded". That would be attendance information, which GCM v1 bans, and GPS on a bus cannot know it.
- **The student's own stop is never named.** These two events name no stop at all.
- No times of future runs.
- **English only** (Christwood Q8, answered 29 Sep 2026). The estate rule is en, ta and ta-Latn for parent-facing text. Delivery in Tamil is **open question Q15**, below.
- `{{Date}}`, `{{Time}}` and `{{Session}}` are in every body, so the dedupe hash differs from day to day and between the morning and evening runs.
- `{{Shadow Ref?}}` is **optional and on its own last line**. In `shadow_gcm` the feeder fills it with a counter and the event ID (for example `shadow 00007 2026-11-19|T1|SCH|bus_reached_school`), so 40 shadow rows for one event give 40 different bodies. In `live` the feeder leaves it out, and the library drops the empty line (`tidyBody_` in `06_Template.gs`). It never holds an admission number.
- No `{{Student Name?}}` line. It is not needed, and in shadow ROSTER fields are empty anyway.

## Placeholders, and what the feeder puts in them

Every value comes from an allow-list; free text cannot reach a template (R43).

| Placeholder | Source | Form |
|---|---|---|
| `{{Bus}}` | `Vehicle_Master.vehicle_id` of the trip's vehicle | up to 24 letters, digits, space, `.`, `/`, `-`; no link |
| `{{Session}}` | the three session names | `Morning pickup`, `Afternoon drop`, `Evening drop` |
| `{{Time}}` | the time the event row was created, Asia/Kolkata | `HH:mm` |
| `{{Date}}` | the service date | `dd MMM yyyy`, for example `19 Nov 2026` |
| `{{Shadow Ref?}}` | feeder counter and event ID, shadow only | `shadow NNNNN <event id>` |

## Row 1: `cw-bus-reached-school`

| Header | Value |
|---|---|
| Template ID | `cw-bus-reached-school` |
| Format | `TEXT` |
| Title | *(blank)* |
| Item Body | *(blank)* |
| Footer | *(blank: the 🎨 BRANDING `MESSAGE_FOOTER` applies. Maintainer to confirm it is right for a bus message and that it does not promise a reply route that bus messages do not have)* |
| Image URL, Button Text, Button URL | *(blank)* |
| Notes | `Transport feeder. School event. Sent only for the morning pickup run.` |

Body (paste exactly, two lines):

```
Bus {{Bus}} reached school at {{Time}} on {{Date}} ({{Session}}).
{{Shadow Ref?}}
```

## Row 2: `cw-bus-left-school`

| Header | Value |
|---|---|
| Template ID | `cw-bus-left-school` |
| Format | `TEXT` |
| Title | *(blank)* |
| Item Body | *(blank)* |
| Footer | *(as row 1)* |
| Image URL, Button Text, Button URL | *(blank)* |
| Notes | `Transport feeder. School event. Sent only for the afternoon and evening drop runs.` |

Body (paste exactly, two lines):

```
Bus {{Bus}} left school at {{Time}} on {{Date}} ({{Session}}).
{{Shadow Ref?}}
```

## Open question Q15: language (not decided here)

**Rows 1 and 2 above stay English-only. They are the only active rows.** GCM at Christwood is English-only (Q8). Nothing below is to be applied until the school decides Q15.

The PRD (§6.3f) lists three options: English only (an exception to the estate rule, recorded in the GCM RFC); one bilingual message; or a per-family language preference (a library change). The PRD recommends the bilingual message, subject to native-speaker review.

### DRAFT, NOT FOR APPLYING: bilingual body variants (Q15 option 2)

**Status: DRAFT. NEEDS native-speaker review and safeguarding review before anyone sees it.** The Tamil and Tanglish wording is a machine-written first draft. The source of truth is the `Notify_Strings` tab in the transport workbook (seeded by `setupGpsTabs`, ticket G-K, keys `bus_reached_school` and `bus_left_school`); if the school picks option 2, generate the Body from the current cells of that tab, not from this file. The placeholders are the same four in every language, so the feeder needs no change. `{{Shadow Ref?}}` stays on its own last line.

Row 1 variant, `cw-bus-reached-school`, English plus Tamil (script):

```
Bus {{Bus}} reached school at {{Time}} on {{Date}} ({{Session}}).
பஸ் {{Bus}} {{Date}} அன்று {{Time}} மணிக்கு பள்ளிக்கு வந்து சேர்ந்தது ({{Session}}).
{{Shadow Ref?}}
```

Row 1 variant, English plus Tanglish:

```
Bus {{Bus}} reached school at {{Time}} on {{Date}} ({{Session}}).
Bus {{Bus}}, {{Time}}-ku school-ku vandhuduchu. {{Date}} ({{Session}}).
{{Shadow Ref?}}
```

Row 2 variant, `cw-bus-left-school`, English plus Tamil (script):

```
Bus {{Bus}} left school at {{Time}} on {{Date}} ({{Session}}).
பஸ் {{Bus}} {{Date}} அன்று {{Time}} மணிக்கு பள்ளியிலிருந்து புறப்பட்டது ({{Session}}).
{{Shadow Ref?}}
```

Row 2 variant, English plus Tanglish:

```
Bus {{Bus}} left school at {{Time}} on {{Date}} ({{Session}}).
Bus {{Bus}}, {{Time}}-ku school-la irundhu kelambiduchu. {{Date}} ({{Session}}).
{{Shadow Ref?}}
```

Notes for whoever decides Q15: `{{Session}}` is always the English label (`Morning pickup`, `Afternoon drop`, `Evening drop`), because the feeder's allow-list gives only that form, so it appears in English inside the Tamil line. A second line makes the message longer. Per-family language choice (option 3) needs a GCM library change and is not drafted.

### Stop-level templates: not drafted

`cw-bus-approaching` and `cw-bus-previous-stop` have no template rows, in any language, because Gate L has not passed (PRD §6.3c). Their `Notify_Strings` rows exist in the transport workbook only so the strings are reviewed early; nothing sends them.
