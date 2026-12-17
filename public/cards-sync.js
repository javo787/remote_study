/*
 * Anvil Academy: sending the answers a student gave without a connection, from the service worker.
 * Loaded by /pwa-sw.js and run on a Background Sync event ("anvil-cards-outbox"), so the answers reach the server even
 * if the study page has been closed by the time the phone finds a signal. The page does the same job itself while it is
 * open. Both take one lock per student and the server counts every answer once, so it does not matter who gets there first.
 *
 * The database, its stores and the shape of an outbox row are a contract with src/features/cards/offline/idb-store.ts
 * (a test runs this file against that store, so a change on one side that is not made on the other is caught).
 * Plain JavaScript on purpose: no build step stands between this file and the worker.
 */
(function (scope) {
  "use strict";

  var DB_NAME = "anvil-cards";
  var ENDPOINT = "/api/cards";
  var CHUNK = 50;

  /** The database, or null when nobody ever studied on this device: it must not be created from here. */
  function openDb() {
    return new Promise(function (resolve) {
      var request;
      try {
        request = scope.indexedDB.open(DB_NAME);
      } catch (error) {
        resolve(null);
        return;
      }
      var existed = true;
      request.onupgradeneeded = function (event) {
        if (event.oldVersion === 0) {
          existed = false;
          request.transaction.abort();
        }
      };
      request.onsuccess = function () {
        resolve(existed ? request.result : null);
      };
      request.onerror = function () {
        resolve(null);
      };
      request.onblocked = function () {
        resolve(null);
      };
    });
  }

  /** Every answer waiting, oldest first, grouped by student. */
  function waiting(db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction("outbox", "readonly");
      var all = tx.objectStore("outbox").getAll();
      all.onsuccess = function () {
        var order = [];
        var byUid = {};
        all.result.forEach(function (row) {
          if (!byUid[row.uid]) {
            byUid[row.uid] = [];
            order.push(row.uid);
          }
          byUid[row.uid].push(row);
        });
        resolve(order.map(function (uid) { return { uid: uid, rows: byUid[uid] }; }));
      };
      tx.onerror = tx.onabort = function () {
        reject(tx.error);
      };
    });
  }

  /** The server has these: they leave the outbox. */
  function forget(db, keys) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction("outbox", "readwrite");
      var store = tx.objectStore("outbox");
      var byKey = store.index("key");
      keys.forEach(function (key) {
        var found = byKey.getKey(key);
        found.onsuccess = function () {
          if (found.result !== undefined) store.delete(found.result);
        };
      });
      tx.oncomplete = function () {
        resolve();
      };
      tx.onerror = tx.onabort = function () {
        reject(tx.error);
      };
    });
  }

  /** Only what the server expects of an answer: no row number, no owner. */
  function answer(row) {
    var a = { key: row.key, cardId: row.cardId, rating: row.rating, durationMs: row.durationMs, at: row.at };
    if (row.last) a.last = true;
    return a;
  }

  /**
   * Sends up to CHUNK answers of one student. Resolves "stop" when the server will not take them from this session
   * (no session, or somebody else's): they stay for the page, which knows how to tell the student. Throws when trying
   * again later may help, so the browser schedules the sync again.
   */
  async function post(db, uid, chunk, counter) {
    var response = await scope.fetch(ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: "sync", uid: uid, answers: chunk.map(answer) }),
    });
    if (response.status === 401 || response.status === 403 || response.status === 409) return "stop";
    if (response.status === 400) {
      // Something in the list can never be accepted. Find it among the others and let go of it.
      if (chunk.length === 1) {
        await forget(db, [chunk[0].key]);
        return "ok";
      }
      for (var i = 0; i < chunk.length; i++) {
        if ((await post(db, uid, [chunk[i]], counter)) === "stop") return "stop";
      }
      return "ok";
    }
    if (!response.ok) throw new Error("cards sync: " + response.status);
    var body = await response.json();
    var fine =
      body &&
      Array.isArray(body.results) &&
      body.results.length === chunk.length &&
      body.results.every(function (r, i) {
        return r && r.key === chunk[i].key;
      });
    if (!fine) throw new Error("cards sync: unexpected reply");
    await forget(db, chunk.map(function (row) { return row.key; }));
    counter.sent += chunk.length;
    return "ok";
  }

  async function sendAll(db, uid, rows, counter) {
    for (var i = 0; i < rows.length; i += CHUNK) {
      if ((await post(db, uid, rows.slice(i, i + CHUNK), counter)) === "stop") return;
    }
  }

  /** One student's answers are sent by one party at a time: this worker or the page. */
  function withLock(uid, work) {
    var locks = scope.navigator && scope.navigator.locks;
    if (!locks) return work();
    return locks.request("anvil-cards-sync:" + uid, { ifAvailable: true }, function (lock) {
      return lock ? work() : undefined;
    });
  }

  function tellPages() {
    if (!scope.clients) return;
    return scope.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (pages) {
      pages.forEach(function (page) {
        page.postMessage({ type: "cards-synced" });
      });
    });
  }

  /** Sends everything the device is holding. Resolves with how many answers the server confirmed. */
  scope.flushCardsOutbox = async function () {
    var db = await openDb();
    if (!db) return 0;
    var counter = { sent: 0 };
    try {
      var owners = await waiting(db);
      for (var i = 0; i < owners.length; i++) {
        var owner = owners[i];
        await withLock(owner.uid, function () {
          return sendAll(db, owner.uid, owner.rows, counter);
        });
      }
    } finally {
      db.close();
    }
    if (counter.sent) await tellPages();
    return counter.sent;
  };
})(self);
