# Move-in and move-out inspection · Evaluation

50 reviewed items, including 2 marked unsure. The AI disagreed on 5 and sent 2 to a person. Checks rejected 2 attempts.

The unsure rows are a subset of all rows. Only an accepted suggestion can be correct. Referrals stay in the denominators and count as neither an explicit disagreement nor a false alarm. Rejected attempts never earn credit.

For equal ratings, found counts use the reviewer’s new problems as the denominator. False alarms use the reviewer’s no-change rows. The keyword rules always return “no change” for equal ratings. A dash means zero eligible rows.

## All rows

### Lower ratings

| Group | Rows | AI correct | Keyword rules correct | AI disagreed | Sent to a person |
|---|---:|---:|---:|---:|---:|
| Official | 18 | 15/18 | 16/18 | 2 | 1 |
| Ordinary | 10 | 10/10 | 7/10 | 0 | 0 |
| Hard | 12 | 9/12 | 4/12 | 3 | 0 |

### Equal ratings

| Group | Rows | AI found | Rules found | AI false alarms | Rules false alarms | AI correct | Rules correct | Sent to a person |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Synthetic | 8 | 3/4 | 0/4 | 0/4 | 0/4 | 7/8 | 4/8 | 1 |
| Official (O8, O16) | 2 | 1/1 | 0/1 | 0/1 | 0/1 | 2/2 | 1/2 | 0 |

## Rows marked unsure

### Lower ratings

| Group | Rows | AI correct | Keyword rules correct | AI disagreed | Sent to a person |
|---|---:|---:|---:|---:|---:|
| Official | 0 | — | — | 0 | 0 |
| Ordinary | 1 | 1/1 | 1/1 | 0 | 0 |
| Hard | 1 | 1/1 | 0/1 | 0 | 0 |

### Equal ratings

| Group | Rows | AI found | Rules found | AI false alarms | Rules false alarms | AI correct | Rules correct | Sent to a person |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Synthetic | 0 | — | — | — | — | — | — | 0 |
| Official (O8, O16) | 0 | — | — | — | — | — | — | 0 |

## Sent to a person (2)

### O11 · Kitchen · Tap

- **Move-in** — _(blank)_
- **Move-out** — Slow drip from a worn washer
- **Reviewer** — maintenance
- **AI** — No suggestion
- **AI reason** — The two readings gave different answers. Reading 1: normal wear. A worn washer causing a slow drip on a 12-year-old tap fits wear from use and age, and the note records nothing suggesting tenant damage, though the tap needs repair. Evidence: "worn washer", "Slow drip", "12 years". Reading 2: maintenance. The slow drip is an active fault needing landlord repair; the worn washer and tap age of 12 years on arrival also point to normal wear as its cause. Evidence: "Slow drip", "worn washer", "12 years".

### C01 · Laundry room · Dryer controls

- **Move-in** — Timer runs slow. Bell sounds
- **Move-out** — Timer slow. Buzzer silent even set to loud
- **Reviewer** — new problem
- **AI** — No suggestion
- **AI reason** — The two readings gave different answers. Reading 1: new problem, maintenance. The bell sounded at move-in but the buzzer is now silent; maintenance fits a fault on nine-year-old controls, though the notes do not say why it stopped. Evidence: "Bell sounds", "Buzzer silent even set to loud". Reading 2: new problem, normal wear. The bell sounded at arrival but the buzzer is now silent; on controls aged 9 years at arrival, wear seems likeliest, though no cause is recorded and repair may be needed. Evidence: "Buzzer silent even set to loud", "Bell sounds", "9 years".

## AI disagreements with the reviewer (5)

### O5 · Living room · Walls

- **Move-in** — Fresh paint
- **Move-out** — Six small nail holes from pictures
- **Reviewer** — damage
- **AI** — normal wear
- **AI reason** — Six small nail holes from hanging pictures are consistent with everyday living, although the walls were freshly painted at move-in and the rating dropped only from excellent to good.

### O23 · Bedroom · Window

- **Move-in** — _(blank)_
- **Move-out** — Wet frame, black spots on the sill
- **Reviewer** — normal wear
- **AI** — maintenance
- **AI reason** — A wet frame and black spots suggest a moisture or possible mould problem for the landlord to check, though the source of the water is not recorded.

### C03 · Hallway · Pocket door

- **Move-in** — Slides right into wall. Faces clean
- **Move-out** — Stops short. Groove meets screw tip inside pocket
- **Reviewer** — damage
- **AI** — maintenance
- **AI reason** — A screw tip inside the pocket needs fixing and the door groove should be checked; the notes do not say who placed the screw or how it got there.

### C24 · Bedroom · Wall behind shelving

- **Move-in** — Old damp area at base sealed. Dry now
- **Move-out** — Base dry. Speckled rectangle matches dots on back of shelf
- **Reviewer** — maintenance
- **AI** — damage
- **AI reason** — The marks appear linked to the shelving while the old damp base stays dry, but check what the dots are, whether mould or transfer, and who placed the shelving.

### C27 · Kitchen · Sheet vinyl

- **Move-in** — Bubble at pantry. Rest flat
- **Move-out** — Bubble same. Twin grooves out from fridge, ridges at ends
- **Reviewer** — normal wear
- **AI** — damage
- **AI reason** — The bubble is unchanged, while new paired grooves with end ridges near the fridge suggest dragging beyond everyday use, though the notes do not record what made them or who.

## Rejected AI outputs (2)

### O8 · Rejection 1 · number: The reason uses the number 3, which is not in this item's record.

~~~
{"quotes":["Light scratches","Older, light scratches"],"finding":"repeats_existing","reason":"The move-out note records light scratches on the kitchen countertop, which the arrival note already described, with the same score of 3 and nothing new reported.","label":"none"}
~~~

### O17 · Rejection 1 · quote: The quoted words "5 (excellent)" do not appear in this item's notes or age.

~~~
{"quotes":["Pulled out of the wall","two large holes left","5 (excellent)"],"reason":"A towel bar rated excellent at move-in was pulled from the wall leaving two large holes, which suggests damage, though the note does not say how it came loose.","label":"damage"}
~~~

## Limits

- The inspections are made up. They do not establish performance on real tenancies.
- One human reviewer supplied all reference answers. Other reviewers may disagree.
- The sample is small, especially the two official equal-rating items and the unsure subsets.
- An AI assistant wrote the synthetic cases after writing the keyword rules. This design can bias the comparison.
- The official workbook informed the keyword rules, so the official rows are development examples.

**Verified keyword rules (SHA-256)** — f37a12cc810916d853acc388a31c0c739ccb6fc6d7a8157243b5aa2d1d03e0cd
