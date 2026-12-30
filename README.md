# TurnCheck

TurnCheck compares an apartment at move-in and at move-out. By hand that is slow, and ordinary wear is easily mistaken for damage. A property manager walks the rooms with a phone, then finishes the report at a desk. The app lists every item whose rating changed and flags notes that may describe something new. For each problem it suggests one label: normal wear, damage or maintenance. A person confirms or changes every label.

Suggested labels are not final until a person confirms them. This tool does not decide who pays.

## Start it

You need a Java JDK 21 or newer, Maven 3.9 and Node.js 22 or newer. To see which versions you have:

```sh
java -version
mvn -version
node --version
```

On Windows, in PowerShell:

```powershell
.\start.cmd
```

On macOS or Linux:

```sh
mvn -DskipTests package && java -jar target/turncheck.jar
```

The first start builds the app, which takes a minute and needs internet. When the app is ready, it prints its address. That is http://localhost:8080, unless you add another port such as `--server.port=8081`. After a code change, use `.\start.cmd rebuild`.

### The AI

Set the environment variable `ANTHROPIC_API_KEY` to a Claude API key, then start the app from a new terminal. Never put the key in a file in this folder.

Without a key everything else works, and the app says that suggestions and photo checks are unavailable. The model is `claude-sonnet-5-6`. Change it in `src/main/resources/application.yml` or with `--turncheck.ai.model=...`.

### Using a real phone

The app has no sign-in, so normally only the computer it runs on can open it. The next command lets every device on your network open and change the inspection. Use it only on a network you trust:

```powershell
.\start.cmd --server.address=0.0.0.0
```

Then open `http://<this computer's address>:8080` on the phone.

## The four steps

1. **Move-in record.** Choose an Excel workbook with a Move-in tab. The record appears by room, missing ratings are flagged, and photos can be added.
2. **Move-out entry.** One room at a time on a phone: a rating from 1 to 5, a note, a photo, or "Couldn't check". Each entry is saved as it is made. While still in the room, the AI can check a photo and say where to look more closely.
3. **Review.** What changed, unsafe items first, one item at a time: both ratings, both notes, both photos, the suggestion and the decision on one screen. The words a suggestion relies on are underlined in the original note. A list on the left goes room by room and shows how each rating changed, or the label once a person has chosen it.
4. **Report.** Ready to print, with photos from both dates. It holds only labels a person chose. It can't be finalized while an item isn't entered or still needs a decision.

## What it finds in the sample apartment

The organizer's workbook has 26 items. TurnCheck accounts for every one:

| Items | What the app does |
| --- | --- |
| 18 got worse | Lists all 18, the two unsafe ones first. The AI suggests a label for each, or says that its two readings differ. |
| 1 got better (Dishwasher) | Shows the change and asks for no label. |
| 5 kept their rating | Two of them have a move-out note, so the AI reads it for something new. It finds the new chip in the sink. On the countertop it finds only the old light scratches. A person confirms both. |
| 2 can't be compared (Bedroom walls, Balcony floor) | One of the two ratings is missing. The app says why and never guesses it. |

The finished report, with photos from both dates and the labels a person chose: [demo/report/move-out-report.pdf](demo/report/move-out-report.pdf).

## Who decides what

| Question | Decided by |
| --- | --- |
| Did the rating go down, go up or stay the same? | Code. A missing rating means the item can't be compared. |
| Which label might fit an item that got worse? | AI suggests, a person decides. |
| Same rating and a new note: is there something new? | AI suggests, a person decides. |
| Is there something in a photo that deserves a closer look? | AI points to it, a person looks and decides. |
| What goes in the report? | A person. |

### Why the label needs AI

Comparing two ratings needs no AI, so code does it. Choosing the label does. The answer is in how two short notes and the age fit together, not in single words. Three of the 30 new test cases show it:

| The record | Keyword rules | AI, the same as the person |
| --- | --- | --- |
| Fridge handle, 11 years old. Move-in: "White except for chip at bottom screw". Move-out: "Chip same. Inside grip smooth grey, palm wide" | Damage, because of the word "chip" | Normal wear. The chip was there before, and the grey part fits everyday handling. |
| Double glazing, 9 years old. Move-in: "Lower pane replaced after crack. Both clear". Move-out: "Fog on upper glass won't wipe off either side" | Normal wear, because no keyword fits | Maintenance. The seal between the panes has probably failed. |
| Linen cupboard, same rating. Move-in: "Left door rubs. Right latches fine". Move-out: "Left still catches. Right springs back open" | No change | A new problem: the right door |

On the 30 cases the AI matched the person 26 times and the keyword rules 15 times. In 12 cases only the AI matched, in 1 only the rules did. [Results](#results) has all the numbers, also those where the AI was no better.

### How a suggestion is made

Each item that needs a label is read twice, in two separate requests. The second reading has its own wording, lists the options in the opposite order and never sees the first answer.

| The two readings | What the review page shows |
| --- | --- |
| Both pass the checks and agree | One suggestion, marked "Two readings agree" |
| They differ, or only one passes the checks | "Readings differ: your call", with each valid reading and its evidence |
| Neither passes the checks | "No suggestion: needs your judgment" |
| The service fails | "The reading failed: no suggestion" |

Every AI answer is checked on the server before anyone sees it:

- The label is one of the allowed values.
- Every quoted phrase appears word for word in that item's own notes or age, and at least one comes from the move-out note.
- The reason has no number that is missing from the record, and nothing about cost, who pays or legal responsibility.

The checks on the reason look for digits and for certain words, so they can't catch every mistake. A person still decides.

An answer that fails is sent back once. If the new answer fails too, that reading has no result. Every rejected answer stays in the AI check log with the reason.

This has caught a real mistake. For official item 17 the AI quoted "5 (excellent)", which is not in the notes. The server rejected the answer, and the next one quoted only words from the record.

## Photo check

Every item with a move-out photo has a button "Check photo with AI", on the phone and in Review. Review also has one button for all photos. The AI looks at the photos and says where to look more closely in person. It never suggests a label, changes a rating or says who caused something.

It reads each item twice, in two separate requests. The app draws numbered outlines over the move-out photo and never changes the photo file. For each place it shows what is visible, what to check, and whether the note already mentions it. It shows at most three places. What both readings saw comes first, and the rest is marked "Only one reading saw this".

A finding is not part of the record. "Add to note" puts its words into the move-out note, where the person can edit them before saving. "Nothing to add" closes it. The report never shows a finding that nobody added. The report page says how many are still open, but that doesn't block the final report.

Each reading is checked on the server before anyone sees it:

- Every outlined place is inside the photo and covers no more than half of it.
- Words quoted from the move-out note are in that note, word for word.
- The text uses none of the three labels and says nothing about cost, who pays or who caused it.
- Nothing is called new unless the AI also says that the move-in and move-out photos show the same spot.
- What the AI says about the photos fits the record. For example, it can't claim the same spot when there is no move-in photo.

An answer that fails is sent back once, as with the labels. Every rejected answer stays in the AI check log. If one reading fails, the app shows the other one and says so. Words added to the note keep the other findings of that item. When its old words or a photo change, the findings are cleared.

### How well it works

A person marked 18 photos before the photo check saw them. Then the finished check ran once on each photo.

- It found 25 of 29 marked places.
- It pointed to 39 places. 21 of them matched a mark and 18 did not.
- On the 4 photos with nothing marked, it still pointed to something every time.

So it misses little and points to too much. It only says where to look, and a person decides.

Limits: one person made the marks, all 18 photos are from one apartment, and they are single photos, so this does not measure how well it compares two dates.

In 10 demo pairs, the two photos show different places. The check called 0 of them the same spot. In 13 other pairs, both photos show the same place, though some show different parts of it. The check called 3 of them the same spot, so it often can't match two photos that belong together. This is a small test, and the lists of pairs come from the photo sources. The one run on all demo pairs is in [evals/photo-pairs](evals/photo-pairs).

The 18 photos, their marks, the answers and the scorer are in [evals/photos](evals/photos). The prompt was written with nine other photos, before this test.

## Results

These results are for the label suggestions, not for the photo check.

An AI assistant (Codex) wrote 30 new cases. One person labelled them before the AI had answered any of them. The prompt and checks were then frozen, and the AI answered the cases in a single run.

| 30 new cases | Cases | AI matched the person | Keyword rules matched the person |
|---|---|---|---|
| Rating went down, ordinary | 10 | 10 | 7 |
| Rating went down, hard | 12 | 9 | 4 |
| Same rating: is there a new problem? | 8 | 7 | 4 |
| Total | 30 | 26 | 15 |

The AI disagreed with the person on 3 cases (C03, C24 and C27).

In 4 of the 8 cases with the same rating there was a new problem. The AI found three of them. For the fourth, C01, both readings saw a new problem but gave it different labels, so the app left it to the person. There were no false alarms. The keyword rules always answer "no change" there, so they found none. These 8 cases test only whether something is new, not which label fits.

On the 20 official items the AI was no better than the keyword rules. Both matched the person on 17. That is not a blind test: the keyword rules were written with these items in view, and we used them while building the tool. Still, the rules missed the new chip in the sink, because the rating there stayed the same. The AI found it.

The checks rejected 2 answers. On item 17 they were right, as described above. On item 8 our own number check was wrong and rejected a correct answer. We fixed it before the new cases were run.

Limits: the cases are made up, only one person labelled them, and 30 is a small number. The same assistant wrote the keyword rules and the cases, which could bias the comparison.

### Run your own cases

`.\start.cmd evaluate path\to\cases.csv path\to\new-folder` sends your own cases through the same service, prompts and checks as the app and writes the answers to that folder. The Evaluation page keeps showing our results from `evals`. The file formats are in [evals/README.md](evals/README.md).

### Test the photo check on your own photos

`.\start.cmd check-photos path\to\photos [results folder]` runs the photo check once on every photo named P01.jpg, P02.jpg and so on. The AI gets only the photo: no file name, item name, note or move-in photo. The results go to `photo-predictions.json` in the results folder, or in `evals` if you name none. The file beside it, `photo-predictions.meta.json`, says which model, prompts, code and photos were used.

The file is saved after every photo. If the run stops, start the same command again. It continues with the photos that have no answer yet and never repeats a rejected one. A box is given in fractions of the upright photo, measured from the top left corner.

## Demo

This prepares a new inspection from a workbook, adds the demo photos and starts the app on it:

```powershell
node scripts/demo-setup.mjs "path\to\workbook.xlsx"
```

On macOS or Linux, build the app first with the command under "Start it". The workbook needs a Move-in and a Move-out tab. The script uses the same HTTP endpoints as the screens. It leaves the move-out of the Entrance empty, photos included, and decides no label. Each run gets its own folder in `demo-data`. Stop a running TurnCheck first, or add `--port 8081`.

To import the workbook yourself, start the app on a new folder and choose the workbook on the first page. Then let the script add the rest to the running app:

```powershell
.\start.cmd --turncheck.data-dir=./demo-data/my-demo
```

```powershell
node scripts/demo-setup.mjs "path\to\workbook.xlsx" --after-import
```

The script changes nothing if the rooms and items of the record don't match the workbook, or if the record already has entries or photos.

There are demo photos of both dates for every item, except item 22 (Bedroom, Walls). It has no move-in photo, because its move-in record says "Not checked, boxes in the way".

The photos are stand-ins. They are real photographs by 20 photographers and organizations, but they show other places, not the made-up apartment in the sample data. For 10 items the two photos even show different places. [demo/photos/SOURCES.md](demo/photos/SOURCES.md) says what each pair really shows. The report lists the photographers and licences of the photos in it, from `demo/photos/credits.json`.

## Data

The record and the photos stay in `./data` on this computer. Photos are re-encoded when they are added, which removes their metadata, including location.

Nothing is sent to the AI until someone presses a button. What is sent to the Claude API then depends on the button:

| Button | Sent for each item |
| --- | --- |
| Suggest a label | Room, item name, age, both ratings and both notes. No photos. |
| Check photo with AI | Room, item name, both notes and up to two photos per date. No ratings and no age. |

## Tests

```sh
mvn test
```

This runs the server tests and the screen tests. They don't call the Claude API.

## What doesn't work well

- It only knows what people rate, write down or photograph.
- The photo check points to too much. 18 of its 39 findings matched no mark.
- Two photos can be compared only if they show the same spot, and the check often doesn't recognize that: only in 3 of 13 demo pairs from the same place.
- The label test is small: 30 made-up cases, labelled by one person.
- One apartment at a time and no sign-in, which the brief allows. One user at a time, English only.
- Without internet or an API key there are no label suggestions and no photo checks. Everything else works once the app is built.

## What is made up, and what is real

The apartment, the tenant and the ratings are the organizer's made-up sample data. The 30 test cases are made up too. The photos are real but show other places.

No AI answer in the app is mocked: every suggestion and every photo finding comes from a live call to Claude. Only the automated tests use prepared answers.

## How it was built

One person led the project: chose the problem and the scope, made the final decisions on architecture, features and design, directed the AI tools, tested the app and sent back what wasn't good enough. The same person labelled the 30 cases, marked the 18 photos and speaks in the video.

Claude Code wrote the code. Codex wrote the test cases, the keyword rules and both scorers, and tested the app as an independent reviewer. Claude also helped to plan, designed the look of the screens and wrote its code, and found and cropped the photos. Codex made a second design; the final one took two ideas from it: both photos at the same height and page numbers in the printed report.

OpenAI's GPT wrote most of the words of the video and Claude the rest. The pictures come from a script that clicks through the running app, with live AI answers. Waiting time is cut, and what was entered off camera is marked. Claude wrote the script, cut the pictures, reduced the noise in the voice and added the subtitles.

### Third-party libraries

| Used directly | Its licence |
| --- | --- |
| Spring Boot, Apache POI, Apache Commons CSV, metadata-extractor, Anthropic Java SDK, TypeScript | Apache License 2.0 |
| H2 Database | Mozilla Public License 2.0 or Eclipse Public License 1.0 |
| React, Vite, Tailwind CSS | MIT License |
| Instrument Sans, the font, from Fontsource | SIL Open Font License 1.1 |
| For tests: JUnit | Eclipse Public License 2.0 |
| For tests: Vitest, Testing Library, jsdom | MIT License |

The versions are in `pom.xml` and `frontend/package-lock.json`. The lock file also names the licence of every frontend package. The photos have their own licences, listed in [demo/photos/SOURCES.md](demo/photos/SOURCES.md) and [evals/photos/SOURCES.md](evals/photos/SOURCES.md).
