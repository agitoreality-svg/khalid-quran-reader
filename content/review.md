# Review record for Alif to Ayah

The course is open for practice. Qualified review of the displayed text, teaching adaptations and pronunciation is pending. A machine status describes the recording pipeline. Human review has its own columns.

## Source and adaptations

The reference is the 74-page green scan of **قاعدة بغدادية مع زيادات مهمة** by Ḥāmid ibn ʿAbd al-Ḥamīd, Maktabat al-Sahaba. See [the scan](https://turath.io/book/1000714?page=1). The printing labels differ between the cover, foreword and catalog. The PDF used for comparison has SHA-256 `9da62a9261951fa0a87a66b37a64a8d53d93c2266a270e6d5a6a7a70913e7ad3`.

| Source | How to review it |
| --- | --- |
| pp. 13–53 | Compare [all lesson cards](card_review.csv) with the scan, using the Page column. Keep existing IDs to preserve progress. |
| p. 13 | The alphabet starts with ا in the app and أ in the printed row. Check the treatment of alif, hamzah and لا. |
| pp. 19, 23, 37 | The review charts reflow to fit. The first cell of chart 37 shows أً and shares the sound with ءًا. Inspect both forms. |
| pp. 24, 30, 40, 45 and teaching notes | Check demonstrations of short and long vowels, tanwīn, glides and doubled consonants against the instructions. |
| p. 29 | Eight practice cards are recombined for four sentence rereads. The last joins parts from two lessons. |
| pp. 35–36, 43–44, 51–52 | The page column follows the passage across page breaks. The lesson label uses its opening page. The transcription omits printed honorific symbols in the general practice passage. |
| Additional exercises | New letter orders, Arabic examples and paper references supplement the book. Five early Qur’an tokens have verse references checked against the repository text. The separate companion booklet remains outside this comparison. |
| Qur’an extension | Chapters 19–34 add 130 cards after the 1,279 core cards. A Ḥafṣ teacher should review the extension separately, including joining and stopping. |

All 32 verse cards pass the documented normalized comparison in `tests/check_app.py`. Five differ beyond Unicode composition. Check 6:115, 103:2–3, 113:4 and 114:5 in the rendered font against an approved muṣḥaf, including stop signs, tanwīn, yāʾ and silent letters. Ask a second teacher to resolve disagreements.

## Listening priorities

Open **Baba → Teacher listening list** on the learner’s device. The initial list has 55 recordings marked REVIEW and four marked UNCHECKED. The latter are p38a_06, p38a_18, p38a_19 and p38a_27. Listen to the original track and its quiz excerpt where available. Check vowel length, articulation, double consonants, final sounds and consistency between slow and connected forms. In particular compare p41a_07 with p41a_08 and hear the final dāl at a stop in 112:4.

Nine edits use trimmed or joined sections of the existing synthetic recordings from revision `b364ba8`. Every edit remains in the listening list. The sources below identify the original clips, including any same-key source before editing.

| Edited clip | Source clips | Review focus |
| --- | --- | --- |
| p38a_01 | p14a_01, p24a_26__darj | Restored أَئْوَا, hear both hamzahs |
| p49a_15 | p34a_15__darj, p49a_02 | Restored ضُنُّو, check ḍād, doubled nūn and length |
| p41a_08 | p26a_02__darj, p41a_08, c7_bii, p41a_13 | Long ī versus glide |
| p48a_03 | p48a_03, p48a_15 | Vowel on doubled mīm |
| p17a_15 | p26a_15__darj | Short ضِ |
| p20a_15 | p28a_15__darj | Short ضُ |
| p28b_03__darj | p14a_01, p28a_05__darj, p20a_08 | Connected أَجُودُ |
| p50a_12 | p50a_12, p14a_08, p38a_18, p29a_07__darj | Whole word only |
| p50a_15 | p50a_15, p50a_02 | Whole word only |

For the following eleven disputed breakdowns, learner playback uses the complete spoken word while the raw track is marked REVIEW. The teacher can still hear the raw track.

`p22a_19 p39b_01 p39b_08 p39b_17 p39b_24 p46a_17 p46b_16 p48a_01 p48b_01 p48b_07 p48b_16`

## Recording decisions

The in-app listening list stores decisions with the child’s profile, tied to the audio and text. A decision alone never replaces a clip. Use **Redo** to flag one for replacement. Until a disputed reading is settled, mute the model in Read with Baba and have a teacher demonstrate it.

For release review use [card_review.csv](card_review.csv) and [audio_review.csv](audio_review.csv). The latter covers all 1,594 embedded recordings, including the 1,535 carrying a historical machine PASS. Enter only the reviewer’s public identifier and decision in the final two columns. Keep child data out of the repository. After changing source or audio, run `python3 tools/review_register.py`. Decisions carry over for the same ID and version. Changes to a card, its reference, a clip, its display text, script or slice boundaries reopen the corresponding review. Check sequences assembled from multiple clips in the app as well.

The app’s projection of retention is a practice aid. Independent reading and pronunciation still require observation by an adult. Calendar spacing and the sample sizes should be checked against real learner outcomes.
