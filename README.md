# Alif to Ayah

[Open Solo](https://agitoreality-svg.github.io/khalid-quran-reader/) · [Read with Baba](https://agitoreality-svg.github.io/khalid-quran-reader/read.html) · [Lesson index](content/lesson_index.md) · [Text and audio review](content/review.md)

The course starts with Arabic letters, follows the green **Qaida Baghdadiyya** through its reading passages, and adds a Qur’an stage. All 1,409 cards in 321 lessons are available in sequence. Adult listening is part of the course. The app never needs the child’s microphone.

## A first lesson

1. Open Solo on the child’s usual phone and browser. Tap the large green play button. For a new reader the first set is ا ب ت ث.
2. Listen and repeat a new sound. When an item comes back on its own, let the child try it aloud before tapping **Hear it**. Replay or try again whenever useful.
3. When you can listen, choose **Read with Baba**. Tap **Start with Baba** and answer the grown-up question. Over FaceTime, share this screen: one phone runs the app and Baba marks on it.
4. Select **Hear Solo practice** for a short check when offered. **Start reading** runs the full oral course. Give the child time to read before helping. Choose **Got it** for an independent first response, **Needs practice** for a slip or help, or **Didn’t hear** to repeat without scoring.
5. Tap **Baba** on the child’s home screen for reading counts, review needs and backups. Lock the console before returning the phone.

### Family update · v6

The alphabet card لا models the two names, Lām and Alif. The later long-vowel exercise retains the sound lā. Existing card identifiers and saved scores are unchanged. To refresh an older installation, close previous lesson tabs, then use [the shared-screen launcher](https://agitoreality-svg.github.io/khalid-quran-reader/family.html?read) or [the Solo launcher](https://agitoreality-svg.github.io/khalid-quran-reader/family.html) in the same browser. For an installed home-screen app, reopen that installation online.

- **Protect both records.** On each device use **Baba → Progress & recovery → Save backup file**. Keep the files separately in Files or a private drive. A shared-screen lesson also offers a backup at the end. Confirm the file exists. Backups contain learning records for every regular profile on that device. They never hold the sync code.
- **Recover an existing record.** Preview **Recovery copies** or **Restore file**. Keeping both adds new profiles. Replacing changes every profile on this device and saves a local undo copy first. The latest local copy and rotating weekday snapshots use browser storage. Erasing site data can remove them. For one record on several phones see **Phones in sync**.
- **Estimate a starting point.** If no backup is available, choose **Baba → Solo level check → Find a starting lesson**. Listen without modeling the answer, or let the learner match recordings with print. The check samples each letter family, then advances through the book. It follows a miss with a different example and stops after two misses in a skill band. Matching alone stops at the Al-Fatihah practice chapter at the latest. A grown-up can accept the suggestion or cancel. Starting later opens lessons for practice. It confers no oral credit, stars, chapter passes or graduation. Outstanding reviews still apply. Within the selected chapter, unfinished earlier lessons return before its check.

See the [release review prompt](TEACHING-REVIEW.md).

### Solo and Read together: two places, one memory

Solo follows the child. Read together follows the parent. Neither moves or limits the other.

- A card read well to a parent gets one quick check in Solo instead of a full lesson.
- Solo opens with up to four cards that were missed with the parent in the last week.
- The parent’s page shows where the child is in plain words and offers **Tonight, hear these**: up to six cards worth hearing. A paused lesson waits behind them.
- **Baba → Together and Solo** shows both chapters, and says so when Solo is more than two chapters ahead of what the parent has heard.

### How a Solo lesson is chosen

`coach.js` picks each step.

- **Sounds, not cards.** A word made of sounds the child knows is read first and heard afterwards. It is only taught when that fails, or when two or more of its joined shapes are new.
- **Memory.** Each card has its own forgetting curve, adjusted to the child. What has faded most comes back first, inside words that carry several faded sounds where possible. New cards wait while there is much to bring back.
- **Difficulty.** Four choices normally, three or two while a lesson goes badly. A card that was hard has to be right two or three times without cues.
- **Hard cards.** After three misses it is taught another way. After five it rests until the next day. After two such days the parent is asked to hear it and the path goes on.
- **Length.** A lesson is eight and a half minutes of work with a resting place halfway. The lantern fills with time, not with right answers.
- **End of a chapter.** Eight quick words, mostly ones the child has never been shown (chapters 2 to 4). It opens the next chapter at six of eight, or gives a day of practice first. The third try always opens it, and the missed cards go on the parent’s list.

In simulation, 30 days with the same children, the engine before this one against this one (cards known, minutes a day): quick 255 in 9.4 against 316 in 7.9; typical 181 in 9.7 against 232 in 8.2; struggling 124 in 11.5 against 148 in 9.0. A typical simulated child needs about 5 lessons for chapter 1 and 10 for chapter 2. These are models of children, not children.

### Phones in sync

Optional, off until `cloud.js` names a Firebase project. Each phone saves on itself first, then puts an encrypted copy of its record on its own page in the family's Firestore. Phones read each other's pages and combine them card by card, newest mark first. Lessons work offline and catch up later. News from another phone waits until no lesson is open.

Setup: create a Firebase project, create a Firestore database (production mode), publish `firestore.rules`, put the project ID in `cloud.js`, and raise the cache number in `sw.js`. Turn on Anonymous and Email/Password sign-in, add the owner’s account by hand, and put the web key in `cloud.js` too. No billing is used.

A line at the top of the home screen always says where things stand; tap it to set up. On the first phone tap **Start with this phone**, then **Copy link**. On the other open the link, or tap **Set up** and paste it. Both phones say when they are linked. An iPhone home-screen app keeps its data apart from Safari, so use the code there.

The 26-character code (130 random bits) gives both the address of the pages and the key, and is kept on the family’s phones and in the family’s own encrypted page. The owner of the app can open that page to help a family. The rules allow nobody else to list families, or to read a family they are not in. Google sees encrypted data, its size, times and network addresses. No voice is stored. The code is not in backup files: with every phone lost, restore a backup file.

## Updates

The app opens from the copy on the phone, then `sw.js` fetches a new version in the background and `update.js` says so. The page refreshes by itself when no lesson is open. Large files that did not change are reused, so an update is a few megabytes. For each release raise the number in `sw.js` and `update.js`, and refresh the fingerprints in `sw.js` if a large file changed. `python3 tests/check_update.py` checks all of it, including upgrades from older versions.

## Families

One family has one link. It is opened once on each phone and tells the phone which family it belongs to. After that every person has a 4-digit code that opens their own page. There is no email or password.

- **First open:** set up a family, or open a family link. Then a code pad, then the person's own page. The phone remembers who it belongs to and opens there next time.
- **The parent's page** has one card per child: teach, progress, lessons, edit. Name, code and what they learn are changed under Edit. Everything rarely used is under More.
- **One phone for the family:** each child's card has **Solo** and **Read together**. Solo hands the phone to that child. The parent's page then needs the parent's code again, and a brother or sister can take over with their own code.
- A child's phone stays the child's. The parent's code opens the parent's page there for 15 minutes, or until Done.
- **Why a link:** 4 digits have only 10,000 combinations, so a code alone could be guessed. Codes only work on a phone that holds the family's key, and five wrong ones make it wait.
- An iPhone keeps a Home Screen app apart from Safari. The address keeps the family link while in Safari, so an icon added from there carries it. The link can also be pasted into the app.
- Progress from before families is joined to the child of the same name, after a safety copy.

**Letting families in.** Everyone gets the same link. A parent asks to join, the owner approves on `admin.html`, and the parent’s phone opens by itself. A new phone shows six digits for ten minutes and a parent types them. Each phone has an account of its own without a name. `firestore.rules` lets a phone reach only the shelves of an approved family that is not paused. The owner’s page also resets a parent’s code, moves a family to a new phone, saves and puts back a copy, pauses, removes, and shows versions and faults. The owner can open any family’s record: `privacy.html` says so.

Until the new rules are published the app works the old way, and it switches by itself afterwards. A family from before approvals asks by itself and keeps working until 1 March 2027. Check with `python3 tests/check_join.py`: `tests/cloud.mjs` reads and runs the real rules file. It is not Google’s emulator.

`account.js` is the family, the link and the codes, `door.js` the pages in front, `vault.js` the encryption and Firestore calls. The family's page in the cloud is encrypted with a key made from the link. Anyone who has the link can reach the code pad, so treat it like a key. Check with `python3 tests/check_accounts.py`.

## Memorizing

Memorizing is its own page (`memorize.html`) with its own record on the phone (`alif.hifz.v1`). It never touches the reading record. `memorize/share.js` keeps it the same on every phone of the family.

One surah is in front. Any other can be put there at any time, and each keeps its own place and its half-done lesson.

A lesson runs from one tap: hear the ayah, read it 3 times (or cover it sooner), recite it from memory, next ayah the same way, join 1–2, join 1–3. The last join ends the lesson. A slip in a join repairs only the ayah that slipped. The next day the same button starts with the last lesson from memory, then goes on. The phone never passes a lesson: the parent marks it as heard.

| File | What it does |
|---|---|
| `memorize/lesson.js` | The method. No screen, no sound. `node tests/check_lesson.mjs` |
| `memorize/judge.js` | Decides what was said, word by word: Tilawa's rulings plus our own comparison of the sounds it heard. Doubt means "say it again", never "wrong" |
| `memorize/ear.js`, `memorize/ear-worker.js` | Microphone and the listener. The worker is built from `tools/memorize/worker.js` |
| `memorize/quran.json` | Tanzil's Uthmani text, all 77,433 words, built by `tools/memorize/build.mjs` |
| `memorize/v6/` | Tilawa v6 model files (MIT), kept here so the app depends on no other site. Downloaded once, when listening is set up |

Rebuild after changing `judge.js`, `worker.js` or the model: `npm i --no-save @tilawa/core@3.0.0 onnxruntime-web@1.30.0 esbuild && node tools/memorize/build.mjs`.

Measured by an adult reciter: 219 of 228 ayahs accepted as they should be, half of them played 30% faster and higher; another ayah said in its place accepted 6 times in 336, mostly where the wording is nearly the same. Caught 85 of 85 unfinished ayahs, 84 of 85 dropped words, 79 of 85 swapped words, 34 of 34 skipped ayahs, 17 of 22 wrong harakat. Tilawa has not been evaluated on children's voices. The reciter's audio streams from everyayah.com and needs the internet.

`RECITATIONS=/folder python3 tests/check_memorize.py` plays recordings into the microphone and takes a whole lesson by voice.

### Review (murajaa)

`memorize/review.js` holds the rules. Any surah, from the start or from an ayah the app picks. Missed words, lost ayahs and hints are kept per word and shown circled. A mark heals after three later days right. A clean recitation moves the surah to its next wait: 1, 3, 7, 14, 30, 60 days. A mistake brings it back the next day. Long surahs are heard in parts, and what is said between parts is carried over. `python3 tests/check_review.py` checks it.

Memorizing can also be tried without a family code (`memorize.html?try`). That record joins the family by name when the family link is opened.

## Course map

| Chapters | Material | Printed pages |
| --- | --- | --- |
| 1 | Letter names including لا | 13 |
| 2–5 | Fatḥah, kasrah, ḍammah, first two-word sentences | 14–23 |
| 6–8 | Long vowels with alif, yāʾ and wāw, four sentences | 24–29 |
| 9–11 | Three forms of tanwīn, short passages | 30–37 |
| 12–14 | Sukūn, long vowels and glides, reading passages | 38–44 |
| 15–18 | Shaddah with vowels and tanwīn, closing passages, verses and abjad | 45–53 |
| 19–34 | Qur’anic spelling, joining, stopping, tajwīd practice, al-Fātiḥah and five short surahs | Extension |

The 70 periods in the book’s timetable are divided into 286 short lessons with 1,279 cards. The extension has 35 lessons and 130 cards. The app introduces a mark with a demonstration, models sounds and words, and offers tap-to-hear review charts for pages 13, 19, 23 and 37.

### Understanding the results

- **Practice** covers listening, matching, tracing, blending, and trying a card before hearing it. Solo stars record practice. A child can keep learning between listening sessions. An explicitly missed chapter check sends the learner to targeted practice and an adult recheck.
- **Oral progress** begins at alif for new readers. Existing Solo achievements and existing oral lessons are preserved separately. The short listening check selects practiced items within oral reach and can add a new combination. A repeat after help cannot establish independent reading.
- **Retention** needs correct independent first responses on two different days. A miss or help clears that item’s retained status. Successful reviews move out by approximately 1, 3, 7 and 14 days. The parent report counts first responses over 14 days. Chapter coverage samples at least one retained item per lesson, with every letter required in Chapter 1. The applied label also requires a fresh example and a passed check. These are teaching rules to evaluate with a teacher.
- **Reading from paper** requires a completed final chapter check, any outstanding repairs, and two independent readings of different unfamiliar printed passages on separate days. Use appropriate starts and stops and check a second starting point. Skip a memorized passage. The five familiar passages remain available as practice. Earlier paper awards are archived when upgrading.

Synthetic models and automatic comparisons have limits. Review [the listening priorities and editorial decisions](content/review.md) with a qualified teacher. Check pronunciation and tajwīd in person or on a call.

## Installation and data

Serve the repository root over HTTPS or use `python3 -m http.server 8000` locally. Keep all app scripts, styles, icons and manifests together. On a phone open the site and add it to the home screen. After the first successful online installation, Solo and shared-screen reading work offline. Only **Phones in sync** uses the internet. Close old tabs and reopen after an update.

Progress lives in the browser. Use the parent backup before clearing storage or changing browsers or phones. The app never uses the microphone.

## Maintenance

- Edit `content/baghdadi_book.txt` and `content/quran_stage.json` at the source. Preserve card IDs. Use `python3 tools/build_book.py --check` for validation and `python3 tools/build_book.py` to regenerate the lesson data, index and audio job.
- Use `python3 tools/voice_job.py --status` for availability. See [recording instructions](audio-job/README.md) before changing audio. Regenerate the review registers with `python3 tools/review_register.py` and review the changed entries.
- `coach.js` chooses each step of a Solo lesson. `practice.js` keeps the practice record, tracks exposure and adult evidence, and handles paper checks. `reading.js` manages parent-led reading. `index.html` contains the Solo UI, lessons and font. The three `lesson-audio-*.js` files contain the recordings. `read.html` opens the same app in reading mode.
- Bump the cache version in `sw.js` when updating the app shell or lesson bundle. Publish the whole repository through GitHub Pages from the root of main.

Removed on 24 December 2026, all recoverable from commit `20b414a`: listening by speech recognition, live pairing of two phones, the QR code, and the voice studio in Baba's page.

### Release checks

```sh
pip install playwright fonttools brotli
playwright install chromium
python3 tests/check_app.py
python3 tests/check_solo.py
python3 tests/check_sync.py     # the handoff and two phones in sync; Firestore is played by the test
python3 tests/check_join.py     # asking to join, approval, new phones, the owner’s page; runs the real firestore.rules
python3 tests/check_family.py
python3 tests/playthrough.py
```

Use `CHROME` for an alternate Chromium executable. The general suite includes a fixture for testing layout. The Solo release check decodes the actual audio, verifies all quiz paths, simulates lesson progression and calendar days, and checks repairs, offline use and paper marks. The playthrough intentionally makes mistakes during a full first lesson. These tests establish software behavior. A teacher and learner must assess pronunciation and educational outcomes.
