# Test files for the Anki import

Everything here is made up for the tests. Nothing comes from a real deck or a real student.

| File | What it is |
| --- | --- |
| `latest.apkg` | Exported by Anki 26.11 itself, the default way: `collection.anki21b` (zstd), note types and decks in tables. |
| `legacy.apkg` | The same notes, exported with "Support older Anki versions": `collection.anki21`, note types and decks as JSON. |
| `notes-full.txt`, `notes-deck.txt`, `notes-plain.txt` | "Export > Notes in Plain Text" from the same collection, with and without the extra columns and HTML. |
| `sqlite/*.db.gz` | Databases made by SQLite itself: page sizes 512, 4096 and 65536, rows that spill into overflow pages, tables with and without a row id, a b-tree three levels deep. |
| `sqlite/expected.json` | A fingerprint of every table, as SQLite reads it. The reader in `../sqlite.ts` has to arrive at the same ones. The `anki` part holds the same for the two collections inside the packages. |

The collection has 23 notes and 29 cards in seven decks with sub-decks: Basic, "and reversed", "optional reversed", "type in
the answer", Cloze (with a hint, a "Back Extra" and two gaps with the same number) and a note type of a teacher's own
("Vocabulary", two templates with conditions and a hint). It also has a picture, a sound, an empty answer, a repeated
note, a 700-character answer and text in Tajik.

## Where they come from

The packages and the text files were made with Anki's own Python library (`pip install anki`), which is AGPL-3.0 licensed.
It was used only to produce these files; none of its code is part of this project. The note texts are invented.
The SQLite files and `expected.json` come from Python's `sqlite3`.

To make them again (rarely needed):

1. `python -m venv v && v/bin/pip install anki && v/bin/python generate/make_anki_fixtures.py` writes `generate/out/`.
   Copy `latest-all.apkg` to `latest.apkg`, `legacy-all.apkg` to `legacy.apkg` and the three `notes-*.txt` here.
2. Unpack the two collections: `collection.anki21b` from `latest.apkg` (then through zstd; Node's
   `zlib.zstdDecompressSync` will do) and `collection.anki21` from `legacy.apkg` (as it is), as `latest.db` and `legacy.db`.
3. `python3 generate/make_sqlite_fixtures.py sqlite latest.db legacy.db` rewrites `sqlite/`.

New files get new ids and times. The tests that read the packages follow the content, and step 3 renews the fingerprints
of the collections, so nothing else needs to change.
