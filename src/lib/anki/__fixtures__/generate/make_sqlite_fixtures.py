"""Synthetic SQLite files for the tests of the reader (sqlite.ts), and a digest of every table of them, made with Python's own
sqlite3, which is the reference the reader must agree with.

    python3 make_sqlite_fixtures.py OUT_DIR [LATEST.db LEGACY.db]

Writes OUT_DIR/s512.db.gz, s4096.db.gz, s65536.db.gz and OUT_DIR/expected.json. With the two collections that were
unpacked from latest.apkg (collection.anki21b, after zstd) and legacy.apkg (collection.anki21), their digests are written
too. Everything is seeded: the same script gives the same files.
"""
import gzip, hashlib, json, os, random, sqlite3, struct, sys

OUT = sys.argv[1]
REAL = {"latest.db": sys.argv[2], "legacy.db": sys.argv[3]} if len(sys.argv) > 3 else {}
os.makedirs(OUT, exist_ok=True)
rnd = random.Random(20261220)

INTS = [0, 1, -1, 127, -128, 128, -129, 32767, -32768, 32768, 8388607, -8388608, 8388608, 2147483647, -2147483648, 2147483648,
        2**47 - 1, -2**47, 2**47, 2**53 - 1, 2**53, -2**53, 2**62, 2**63 - 1, -2**63, None]
ALPHABET = "abcdefghijklmnopqrstuvwxyz ABCDEFG0123456789ғӣқӯҳҷ абвгдежзийклмн 漢字かな ☃ 😀🙂 \n\t,;|\"'"

def text(n):
    return "".join(rnd.choice(ALPHABET) for _ in range(n))

PATTERNS = ["".join(rnd.choice(ALPHABET) for _ in range(53)) for _ in range(7)]

def ptext(n, row):
    """Long, repetitive (so the file compresses), different in every row, and not a multiple of any page size."""
    if n == 0: return ""
    return ((str(row) + "|" + PATTERNS[row % 7] * (n // 53 + 1)))[:n]

def pbytes(n, row):
    return bytes((i * 31 + row) % 251 for i in range(n))

def canonical(v):
    """The same text the test makes from what the reader returns. JavaScript has one number type, so a whole number is
    "n<digits>" whether it was stored as an integer or as a real; integers past 2^53 are "i<digits>"; any other real is
    "f" and its eight bytes."""
    if v is None: return "N"
    if isinstance(v, int):
        return "n%d" % v if abs(v) < 2**53 else "i%d" % v
    if isinstance(v, float):
        if v == 0 and struct.pack(">d", v)[0] & 0x80: return "nz"
        if v.is_integer() and abs(v) < 2**53: return "n%d" % int(v)
        return "f" + struct.pack(">d", v).hex()
    if isinstance(v, str): return "t%d:%s" % (len(v.encode("utf-8")), v)
    if isinstance(v, (bytes, bytearray)): return "b%d:%s" % (len(v), bytes(v).hex())
    raise TypeError(v)

def digest(rows):
    row_digests = sorted(hashlib.sha256("|".join(canonical(v) for v in r).encode("utf-8")).hexdigest() for r in rows)
    return {"count": len(rows), "digest": hashlib.sha256("\n".join(row_digests).encode()).hexdigest()}

def tables_of(db):
    return [r[0] for r in db.execute("select name from sqlite_master where type='table' and name not like 'sqlite_sequence' order by name")]

def dump(path):
    db = sqlite3.connect("file:%s?mode=ro" % path, uri=True)
    db.create_collation("unicase", lambda a, b: (a.casefold() > b.casefold()) - (a.casefold() < b.casefold()))
    out = {}
    for t in tables_of(db):
        cur = db.execute('select * from "%s"' % t)
        cols = [d[0].lower() for d in cur.description]
        out[t] = {"columns": cols, **digest(cur.fetchall())}
    return out

def build(name, page_size, rows_t, long_lengths, rows_w, rows_big, auto_vacuum=False):
    path = os.path.join(OUT, name)
    if os.path.exists(path): os.remove(path)
    db = sqlite3.connect(path)
    db.execute("pragma page_size=%d" % page_size)
    if auto_vacuum: db.execute("pragma auto_vacuum=1")
    db.executescript("""
    create table t (id integer primary key, i integer, f real, s text, b blob, n);
    create index t_s on t(s);
    create table w (a integer, b text, c text, d blob, primary key (b, a)) without rowid;
    create table k (k text primary key collate nocase, v integer) without rowid;
    create table big (id integer primary key, x integer);
    create table "odd name" ("weird col" integer primary key autoincrement, -- (a comment with a paren
        "t" text default 'a,b)' check (length("t") < 100000), unique ("t"));
    create table nokey (a, b text, c integer);
    """)
    floats = [0.0, -0.0, 1.5, -2.25, 1e308, 5e-324, 3.141592653589793, 1e-7, 123456789.125]
    for r in range(rows_t):
        n_choice = rnd.choice([None, rnd.randint(-100, 100), text(rnd.randint(0, 30)), rnd.random()])
        db.execute("insert into t values (?,?,?,?,?,?)", (
            r * 3 + 1, INTS[r % len(INTS)], rnd.choice(floats + [None]) if r % 4 else rnd.uniform(-1e6, 1e6),
            None if r % 17 == 0 else ptext(long_lengths[r % len(long_lengths)], r),
            None if r % 19 == 0 else pbytes([0, 1, 100, 600, 5000][r % 5], r), n_choice))
    db.execute("delete from t where id % 5 = 1")
    seen = set()
    for r in range(rows_w):
        key = (text(rnd.randint(1, 12)), rnd.randint(-10**6, 10**6))
        if key in seen: continue
        seen.add(key)
        db.execute("insert into w values (?,?,?,?)", (key[1], key[0], ptext(long_lengths[r % len(long_lengths)], r), pbytes([0, 3, 300][r % 3], r)))
    for r in range(120 if rows_w else 0):
        try: db.execute("insert into k values (?,?)", (text(rnd.randint(1, 20)), r))
        except sqlite3.IntegrityError: pass
    for r in range(rows_big):
        db.execute("insert into big values (?,?)", (r + 1, r * 7 - 5000))
    for r in range(40):
        db.execute('insert into "odd name" ("t") values (?)', (str(r) + text(rnd.randint(0, 50)),))
    for r in range(30):
        db.execute("insert into nokey values (?,?,?)", (rnd.choice([None, 1, "x", 2.5, b"\x00\x01"]), text(rnd.randint(0, 5)), rnd.choice(INTS)))
    db.commit()
    db.close()
    return path

files = {
    "s512.db": build("s512.db", 512, 150, [0, 1, 10, 100, 477, 478, 500, 1000, 3000], 100, 12000),
    "s4096.db": build("s4096.db", 4096, 60, [0, 5, 4000, 4061, 4062, 4100, 8000, 20000], 60, 2000, auto_vacuum=True),
    "s65536.db": build("s65536.db", 65536, 12, [0, 50, 60000, 65000, 70000], 10, 300),
}
expected = {name: dump(path) for name, path in files.items()}
real = {name: dump(path) for name, path in REAL.items()}
json.dump({"synthetic": expected, "anki": real}, open(os.path.join(OUT, "expected.json"), "w"), indent=1, sort_keys=True)
for n, p in files.items():
    # The tests read them compressed: the files are mostly empty space and repeated text.
    with open(p, "rb") as raw, open(p + ".gz", "wb") as out, gzip.GzipFile(filename="", mode="wb", fileobj=out, compresslevel=9, mtime=0) as z:
        z.write(raw.read())
    print(n, os.path.getsize(p), "->", os.path.getsize(p + ".gz"))
    os.remove(p)
print({k: {t: v["count"] for t, v in d.items()} for k, d in {**expected, **real}.items()})
