"""Builds small Anki collections with Anki's own library and exports them in every package format.

Run with the venv that has `anki` installed. Output goes to ./out. The notes are made up for the tests of the
importer (nothing here comes from a real deck).
"""
import os
import shutil
import sys

from anki.collection import Collection, DeckIdLimit, ExportAnkiPackageOptions

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(OUT)

path = os.path.join(HERE, "work", "collection.anki2")
shutil.rmtree(os.path.dirname(path), ignore_errors=True)
os.makedirs(os.path.dirname(path))
col = Collection(path)

# Two tiny media files, so that packages have something to carry.
col.media.write_data("heart.jpg", b"\xff\xd8\xff\xe0not really a picture")
col.media.write_data("hello.mp3", b"ID3not really a sound")


def add(notetype, deck, **fields):
    nt = col.models.by_name(notetype)
    note = col.new_note(nt)
    for name, value in fields.items():
        note[name.replace("_", " ")] = value
    col.add_note(note, col.decks.id(deck))
    return note


# --- Basic ---------------------------------------------------------------------------------------------------
add("Basic", "English::Verbs", Front="go", Back="went, gone")
add("Basic", "English::Verbs", Front="<b>see</b>", Back="saw<br>seen")
add("Basic", "English::Verbs", Front="take &amp; bring", Back="took &lt; brought &nbsp;(irregular)")
add("Basic", "English::Verbs", Front="<div>give</div>", Back='<div>gave</div><div>given</div>')
add("Basic", "English::Verbs", Front="heart", Back='<img src="heart.jpg"> the organ')
add("Basic", "English::Verbs", Front="hello", Back="a greeting [sound:hello.mp3]")
add("Basic", "English::Verbs", Front="only an image", Back='<img src="heart.jpg">')
add("Basic", "English::Verbs", Front="go", Back="went, gone")  # an exact repeat
add("Basic", "English::Verbs", Front="empty back", Back="")
add("Basic", "English::Verbs", Front="long one", Back="x" * 700)
add("Basic", "English::Verbs", Front="list", Back="<ul><li>one</li><li>two</li></ul>")
add("Basic", "English::Verbs", Front="tajik: салом", Back="привет — hello")

# --- Basic (and reversed card): every note makes two cards ---------------------------------------------------------
add("Basic (and reversed card)", "English::Nouns", Front="dog", Back="a pet that barks")
add("Basic (and reversed card)", "English::Nouns", Front="cat", Back="a pet that purrs")

# --- Basic (optional reversed card): the second card exists only when "Add Reverse" is filled ------------------
add("Basic (optional reversed card)", "English::Nouns", Front="house", Back="a building to live in", Add_Reverse="y")
add("Basic (optional reversed card)", "English::Nouns", Front="tree", Back="a tall plant", Add_Reverse="")

# --- Basic (type in the answer) -----------------------------------------------------------------------------------
add("Basic (type in the answer)", "English::Spelling", Front="Spell the colour of grass", Back="green")

# --- Cloze ---------------------------------------------------------------------------------------------------------
add("Cloze", "Biology", Text="The {{c1::mitochondrion}} is the powerhouse of the {{c2::cell::part of an organism}}.", Back_Extra="Textbook p. 12")
add("Cloze", "Biology", Text="{{c1::DNA}} is copied before {{c1::mitosis}}.", Back_Extra="")
add("Cloze", "Biology", Text="Water boils at {{c1::100}} degrees.", Back_Extra="")

# --- A note type made by a teacher: three fields, two templates with conditions --------------------------------------
models = col.models
nt = models.new("Vocabulary")
for name in ("Word", "Meaning", "Example", "Audio"):
    models.add_field(nt, models.new_field(name))
t1 = models.new_template("Word to meaning")
t1["qfmt"] = "<h1>{{Word}}</h1>{{#Example}}<div class=ex>{{hint:Example}}</div>{{/Example}}"
t1["afmt"] = "{{FrontSide}}<hr id=answer>{{Meaning}}<br>{{#Example}}<i>{{Example}}</i>{{/Example}}"
models.add_template(nt, t1)
t2 = models.new_template("Meaning to word")
t2["qfmt"] = "{{^Audio}}{{Meaning}}{{/Audio}}{{#Audio}}{{Audio}}{{/Audio}}"
t2["afmt"] = "{{FrontSide}}<hr id=answer>{{Word}}"
models.add_template(nt, t2)
models.add(nt)
add("Vocabulary", "English::Words", Word="ubiquitous", Meaning="found everywhere", Example="Phones are ubiquitous.", Audio="")
add("Vocabulary", "English::Words", Word="brief", Meaning="short", Example="", Audio="[sound:hello.mp3]")

# --- A deck left empty and a deck nested two levels deep ---------------------------------------------------------
col.decks.id("Empty deck")
add("Basic", "English::Verbs::Phrasal", Front="give up", Back="stop trying")

col.save()


def export(name, limit, legacy, media=True):
    opts = ExportAnkiPackageOptions(with_scheduling=False, with_deck_configs=False, with_media=media, legacy=legacy)
    count = col.export_anki_package(out_path=os.path.join(OUT, name), options=opts, limit=limit)
    print(name, "notes:", count)


english = col.decks.id("English")
export("latest-all.apkg", None, False)
export("latest-english.apkg", DeckIdLimit(english), False)
export("latest-nomedia.apkg", None, False, media=False)
export("legacy-all.apkg", None, True)
export("legacy-english.apkg", DeckIdLimit(english), True)

# Plain-text exports of notes, the way Anki's "Export → Notes in Plain Text" writes them.
for name, html, tags, deck, notetype, guid in [
    ("notes-full.txt", True, True, True, True, True),
    ("notes-plain.txt", False, False, False, False, False),
    ("notes-deck.txt", True, False, True, False, False),
]:
    n = col.export_note_csv(
        out_path=os.path.join(OUT, name), limit=DeckIdLimit(english), with_html=html, with_tags=tags, with_deck=deck, with_notetype=notetype, with_guid=guid
    )
    print(name, "notes:", n)

col.close()
print("done")
