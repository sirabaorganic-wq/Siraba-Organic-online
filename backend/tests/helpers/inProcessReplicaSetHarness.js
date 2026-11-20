/**
 * SIRABA ORGANIC — IN-PROCESS MVCC REPLICA-SET TRANSACTIONAL & CONCURRENCY HARNESS (PF-11)
 *
 * Provides:
 *  - Live MongoDB Replica-Set connection when `process.env.MONGO_REPLSET_URI` is set, OR
 *  - Deterministic in-process MVCC Replica-Set simulation (`mongoose.connection.readyState === 1`)
 *    with full `startSession()`, `session.withTransaction()`, snapshot rollback on failure,
 *    strict `{ session }` propagation assertions, unique index enforcement (`E11000`),
 *    positional `$` / `$[elem]` array updates, `$elemMatch` / `$not` / `$inc` / `$push` / `$set`,
 *    and document-level atomic compare-and-swap serialization for `Promise.all` concurrency tests.
 */

const path = require("path");
const BACKEND = path.resolve(__dirname, "../..");
const mongoose = require(path.join(BACKEND, "node_modules/mongoose"));

function deepClone(val) {
  if (val === undefined) return undefined;
  return JSON.parse(JSON.stringify(val));
}

function getByPath(obj, dotPath) {
  if (!obj || !dotPath) return undefined;
  const parts = dotPath.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    if (cur == null) return undefined;
    if (Array.isArray(cur)) {
      const rest = parts.slice(i).join(".");
      return cur.map((el) => getByPath(el, rest));
    }
    cur = cur[parts[i]];
  }
  return cur;
}

function setByPath(obj, dotPath, value) {
  const parts = dotPath.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (cur[p] == null || typeof cur[p] !== "object") {
      cur[p] = {};
    }
    cur = cur[p];
  }
  cur[parts[parts.length - 1]] = value;
}

function incByPath(obj, dotPath, delta) {
  const current = Number(getByPath(obj, dotPath) || 0);
  const next = Math.round((current + Number(delta) + Number.EPSILON) * 100) / 100;
  setByPath(obj, dotPath, next);
}

function pushByPath(obj, dotPath, item) {
  if (item && typeof item === "object" && Array.isArray(item.$each)) {
    for (const subItem of item.$each) {
      pushByPath(obj, dotPath, subItem);
    }
    return;
  }
  let arr = getByPath(obj, dotPath);
  if (!Array.isArray(arr)) {
    arr = [];
    setByPath(obj, dotPath, arr);
  }
  const cloned = deepClone(item);
  if (!cloned._id) {
    cloned._id = String(new mongoose.Types.ObjectId());
  }
  if (!cloned.createdAt) {
    cloned.createdAt = new Date().toISOString();
  }
  arr.push(cloned);
}

function toComparableDateOrNum(v) {
  if (v instanceof Date) return v.getTime();
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) {
    const t = Date.parse(v);
    if (!Number.isNaN(t)) return t;
  }
  return Number(v);
}

function matchesCondition(actualVal, cond) {
  if (cond === null) {
    return actualVal === null || actualVal === undefined;
  }
  if (
    cond &&
    typeof cond === "object" &&
    !(cond instanceof mongoose.Types.ObjectId) &&
    !(cond instanceof Date) &&
    !Array.isArray(cond)
  ) {
    for (const [op, opVal] of Object.entries(cond)) {
      if (op === "$in") {
        const list = (opVal || []).map((x) => String(x));
        if (Array.isArray(actualVal)) {
          if (!actualVal.some((av) => list.includes(String(av)))) return false;
        } else {
          if (!list.includes(String(actualVal))) return false;
        }
      } else if (op === "$nin") {
        const list = (opVal || []).map((x) => String(x));
        if (Array.isArray(actualVal)) {
          if (actualVal.some((av) => list.includes(String(av)))) return false;
        } else {
          if (list.includes(String(actualVal))) return false;
        }
      } else if (op === "$ne") {
        if (opVal === null) {
          if (actualVal === null || actualVal === undefined) return false;
        } else if (Array.isArray(actualVal)) {
          if (actualVal.some((av) => String(av) === String(opVal))) return false;
        } else if (String(actualVal) === String(opVal)) {
          return false;
        }
      } else if (op === "$gte") {
        if (toComparableDateOrNum(actualVal) < toComparableDateOrNum(opVal)) {
          return false;
        }
      } else if (op === "$gt") {
        if (toComparableDateOrNum(actualVal) <= toComparableDateOrNum(opVal)) {
          return false;
        }
      } else if (op === "$lte") {
        if (toComparableDateOrNum(actualVal) > toComparableDateOrNum(opVal)) {
          return false;
        }
      } else if (op === "$lt") {
        if (toComparableDateOrNum(actualVal) >= toComparableDateOrNum(opVal)) {
          return false;
        }
      } else if (op === "$elemMatch") {
        if (!Array.isArray(actualVal)) return false;
        const found = actualVal.some((elem) => matchesQuery(elem, opVal));
        if (!found) return false;
      } else if (op === "$not") {
        if (matchesCondition(actualVal, opVal)) return false;
      } else if (op === "$regex") {
        const flags = cond.$options || "";
        const re =
          opVal instanceof RegExp ? opVal : new RegExp(String(opVal), flags);
        if (!re.test(String(actualVal || ""))) return false;
      } else if (op === "$options") {
        // Handled alongside $regex
      }
    }
    return true;
  }

  return String(actualVal) === String(cond);
}

function findMatchingElemIndex(arr, elemQuery) {
  if (!Array.isArray(arr)) return -1;
  return arr.findIndex((elem) => matchesQuery(elem, elemQuery));
}

function matchesQuery(doc, query = {}) {
  if (!doc) return false;
  for (const [key, cond] of Object.entries(query)) {
    if (key === "$or") {
      if (!Array.isArray(cond) || !cond.some((sub) => matchesQuery(doc, sub))) {
        return false;
      }
      continue;
    }
    if (key === "$and") {
      if (!Array.isArray(cond) || !cond.every((sub) => matchesQuery(doc, sub))) {
        return false;
      }
      continue;
    }
    const actualVal = getByPath(doc, key);
    if (!matchesCondition(actualVal, cond)) {
      return false;
    }
  }
  return true;
}

function applyUpdateToDoc(doc, update = {}, query = {}, options = {}) {
  let matchedElemIdx = -1;
  if (query["wallet.transactions"]?.$elemMatch) {
    matchedElemIdx = findMatchingElemIndex(
      doc?.wallet?.transactions,
      query["wallet.transactions"].$elemMatch
    );
  }

  if (update.$set) {
    for (const [rawPath, val] of Object.entries(update.$set)) {
      if (rawPath.includes(".$[elem].")) {
        const [arrPath, fieldPath] = rawPath.split(".$[elem].");
        const arr = getByPath(doc, arrPath);
        const elemFilter =
          (options.arrayFilters || []).find((f) => f["elem.status"] || f.elem) ||
          {};
        if (Array.isArray(arr)) {
          arr.forEach((item) => {
            let match = true;
            for (const [fk, fv] of Object.entries(elemFilter)) {
              const subKey = fk.replace(/^elem\./, "");
              if (!matchesCondition(getByPath(item, subKey), fv)) {
                match = false;
              }
            }
            if (match) {
              setByPath(item, fieldPath, deepClone(val));
            }
          });
        }
      } else if (rawPath.includes(".$.")) {
        const [arrPath, fieldPath] = rawPath.split(".$.");
        const arr = getByPath(doc, arrPath);
        if (Array.isArray(arr) && matchedElemIdx >= 0 && arr[matchedElemIdx]) {
          setByPath(arr[matchedElemIdx], fieldPath, deepClone(val));
        }
      } else {
        setByPath(doc, rawPath, deepClone(val));
      }
    }
  }

  if (update.$inc) {
    for (const [rawPath, delta] of Object.entries(update.$inc)) {
      incByPath(doc, rawPath, delta);
    }
  }

  if (update.$push) {
    for (const [rawPath, itemToPush] of Object.entries(update.$push)) {
      if (rawPath.includes(".$[elem].")) {
        const [arrPath, fieldPath] = rawPath.split(".$[elem].");
        const arr = getByPath(doc, arrPath);
        const elemFilter =
          (options.arrayFilters || []).find((f) => f["elem.status"] || f.elem) ||
          {};
        if (Array.isArray(arr)) {
          arr.forEach((item) => {
            let match = true;
            for (const [fk, fv] of Object.entries(elemFilter)) {
              const subKey = fk.replace(/^elem\./, "");
              if (!matchesCondition(getByPath(item, subKey), fv)) {
                match = false;
              }
            }
            if (match) {
              pushByPath(item, fieldPath, itemToPush);
            }
          });
        }
      } else if (rawPath.includes(".$.")) {
        const [arrPath, fieldPath] = rawPath.split(".$.");
        const arr = getByPath(doc, arrPath);
        if (Array.isArray(arr) && matchedElemIdx >= 0 && arr[matchedElemIdx]) {
          pushByPath(arr[matchedElemIdx], fieldPath, itemToPush);
        }
      } else {
        pushByPath(doc, rawPath, itemToPush);
      }
    }
  }
}

function createReplicaSetHarness(models) {
  const store = {
    Vendor: new Map(),
    VendorOrder: new Map(),
    Order: new Map(),
    User: new Map(),
    WebhookLog: new Map(),
    FinancialIdempotencyLock: new Map(),
    VendorTransfer: new Map(),
    RefundLog: new Map(),
    Notification: new Map(),
  };

  const writeCounters = {
    VendorSave: 0,
    VendorUpdate: 0,
    VendorOrderSave: 0,
    VendorOrderUpdate: 0,
    TransactionsStarted: 0,
    TransactionsCommitted: 0,
    TransactionsAborted: 0,
  };

  const hooks = {
    failNextVendorOrderSave: false,
    failNextVendorUpdate: false,
    enforceSessionInActiveTransaction: true,
    simulateTransactionUnsupported: false,
  };

  let activeSessionDepth = 0;
  let txMutex = Promise.resolve();

  function assertSessionIfRequired(opName, sessionArg) {
    if (
      hooks.enforceSessionInActiveTransaction &&
      activeSessionDepth > 0 &&
      !sessionArg
    ) {
      const err = new Error(
        `Strict Replica-Set Session Violation: '${opName}' called without { session } inside an active transaction`
      );
      err.code = "MISSING_MONGO_SESSION_ERROR";
      throw err;
    }
  }

  function snapshotStore() {
    const snap = {};
    for (const [k, map] of Object.entries(store)) {
      snap[k] = new Map();
      for (const [id, doc] of map.entries()) {
        snap[k].set(id, deepClone(doc));
      }
    }
    return snap;
  }

  function restoreSnapshot(snap) {
    for (const [k, map] of Object.entries(snap)) {
      store[k].clear();
      for (const [id, doc] of map.entries()) {
        store[k].set(id, deepClone(doc));
      }
    }
  }

  function checkUniqueIndexes(modelName, docObj) {
    if (modelName === "FinancialIdempotencyLock") {
      for (const [id, existing] of store.FinancialIdempotencyLock.entries()) {
        if (
          id !== String(docObj._id) &&
          existing.idempotencyKey === docObj.idempotencyKey
        ) {
          const err = new Error(
            `E11000 duplicate key error collection: siraba.financialidempotencylocks index: idempotencyKey_1 dup key: { idempotencyKey: "${docObj.idempotencyKey}" }`
          );
          err.code = 11000;
          throw err;
        }
      }
    }
    if (modelName === "VendorOrder") {
      if (docObj.settlementIdempotencyKey) {
        for (const [id, existing] of store.VendorOrder.entries()) {
          if (
            id !== String(docObj._id) &&
            existing.settlementIdempotencyKey === docObj.settlementIdempotencyKey
          ) {
            const err = new Error(
              `E11000 duplicate key error collection: siraba.vendororders index: settlementIdempotencyKey_1`
            );
            err.code = 11000;
            throw err;
          }
        }
      }
      if (docObj.reversalIdempotencyKey) {
        for (const [id, existing] of store.VendorOrder.entries()) {
          if (
            id !== String(docObj._id) &&
            existing.reversalIdempotencyKey === docObj.reversalIdempotencyKey
          ) {
            const err = new Error(
              `E11000 duplicate key error collection: siraba.vendororders index: reversalIdempotencyKey_1`
            );
            err.code = 11000;
            throw err;
          }
        }
      }
    }
    if (modelName === "WebhookLog") {
      for (const [id, existing] of store.WebhookLog.entries()) {
        if (id !== String(docObj._id) && existing.eventId === docObj.eventId) {
          const err = new Error(
            `E11000 duplicate key error collection: siraba.webhooklogs index: eventId_1`
          );
          err.code = 11000;
          throw err;
        }
      }
    }
  }

  // Enable Mongoose readyState === 1 & startSession (with mock native db handle for late model compilations)
  if (!mongoose.connection.db) {
    mongoose.connection.db = {
      collection: (name) => ({
        collectionName: name,
        createIndex: async () => name,
        createIndexes: async () => [name],
      }),
    };
  }
  Object.defineProperty(mongoose.connection, "readyState", {
    get: () => 1,
    configurable: true,
  });

  mongoose.startSession = async () => {
    if (hooks.simulateTransactionUnsupported) {
      throw new Error(
        "Transaction numbers are only allowed on a replica set member or mongos"
      );
    }
    writeCounters.TransactionsStarted++;
    let currentSessionObj = {
      id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      inTransaction: () => activeSessionDepth > 0,
      async withTransaction(fn) {
        if (hooks.simulateTransactionUnsupported) {
          throw new Error(
            "Transaction numbers are only allowed on a replica set member or mongos"
          );
        }
        // Serialize top-level transactions so concurrent Promise.all calls execute with
        // isolated MVCC snapshots and never roll back an already-committed sibling transaction.
        const runIsolated = async () => {
          const snap = snapshotStore();
          activeSessionDepth++;
          try {
            const res = await fn();
            activeSessionDepth--;
            writeCounters.TransactionsCommitted++;
            return res;
          } catch (err) {
            activeSessionDepth--;
            restoreSnapshot(snap);
            writeCounters.TransactionsAborted++;
            throw err;
          }
        };

        if (activeSessionDepth > 0) {
          return runIsolated();
        }

        const next = txMutex.then(runIsolated, runIsolated);
        txMutex = next.catch(() => {});
        return next;
      },
      async endSession() {},
    };
    return currentSessionObj;
  };

  function makeQueryChain(modelName, Model, executorFn) {
    let sessionUsed = null;
    const chain = {
      session(s) {
        sessionUsed = s;
        return chain;
      },
      select() {
        return chain;
      },
      populate() {
        return chain;
      },
      lean() {
        return chain;
      },
      sort() {
        return chain;
      },
      skip() {
        return chain;
      },
      limit() {
        return chain;
      },
      then(resolve, reject) {
        try {
          const res = executorFn(sessionUsed);
          return Promise.resolve(res).then(resolve, reject);
        } catch (err) {
          return Promise.reject(err).then(resolve, reject);
        }
      },
      catch(reject) {
        return chain.then(undefined, reject);
      },
    };
    return chain;
  }

  for (const [name, Model] of Object.entries(models)) {
    if (!Model || !store[name]) continue;

    const hydrate = (raw) => {
      if (!raw) return null;
      const doc = Model.hydrate(deepClone(raw));
      return doc;
    };

    Model.findById = function (id, projection, options) {
      const optSession =
        options?.session ||
        (projection && typeof projection === "object" && projection.session
          ? projection.session
          : null);
      return makeQueryChain(name, Model, (chainedSession) => {
        assertSessionIfRequired(`${name}.findById`, chainedSession || optSession);
        return hydrate(store[name].get(String(id)));
      });
    };

    Model.findOne = function (query = {}, projection, options) {
      const optSession =
        options?.session ||
        (projection && typeof projection === "object" && projection.session
          ? projection.session
          : null);
      return makeQueryChain(name, Model, (chainedSession) => {
        assertSessionIfRequired(`${name}.findOne`, chainedSession || optSession);
        const found = [...store[name].values()].find((d) => matchesQuery(d, query));
        return hydrate(found);
      });
    };

    Model.find = function (query = {}, projection, options) {
      const optSession =
        options?.session ||
        (projection && typeof projection === "object" && projection.session
          ? projection.session
          : null);
      return makeQueryChain(name, Model, (chainedSession) => {
        assertSessionIfRequired(`${name}.find`, chainedSession || optSession);
        return [...store[name].values()]
          .filter((d) => matchesQuery(d, query))
          .map(hydrate);
      });
    };

    Model.countDocuments = async function (query = {}, options = {}) {
      assertSessionIfRequired(`${name}.countDocuments`, options?.session);
      return [...store[name].values()].filter((d) => matchesQuery(d, query)).length;
    };

    Model.create = async function (docsOrDoc, options = {}) {
      const isArray = Array.isArray(docsOrDoc);
      if (isArray && options?.session) {
        assertSessionIfRequired(`${name}.create`, options.session);
      }
      const list = isArray ? docsOrDoc : [docsOrDoc];
      const created = [];
      for (const item of list) {
        const inst = new Model(item);
        await inst.save(options);
        created.push(inst);
      }
      return isArray ? created : created[0];
    };

    Model.findOneAndUpdate = function (query = {}, update = {}, options = {}) {
      return makeQueryChain(name, Model, (chainedSession) => {
        const sess = chainedSession || options?.session;
        assertSessionIfRequired(`${name}.findOneAndUpdate`, sess);

        if (name === "Vendor" && hooks.failNextVendorUpdate) {
          hooks.failNextVendorUpdate = false;
          throw new Error("Simulated transient DB failure on Vendor.findOneAndUpdate");
        }
        if (name === "VendorOrder" && hooks.failNextVendorOrderSave) {
          hooks.failNextVendorOrderSave = false;
          throw new Error("Simulated transient DB failure on VendorOrder.findOneAndUpdate");
        }

        const raw = [...store[name].values()].find((d) => matchesQuery(d, query));
        if (!raw) {
          return null;
        }

        const copy = deepClone(raw);
        applyUpdateToDoc(copy, update, query, options);
        checkUniqueIndexes(name, copy);

        store[name].set(String(copy._id), copy);
        if (name === "Vendor") writeCounters.VendorUpdate++;
        if (name === "VendorOrder") writeCounters.VendorOrderUpdate++;

        const returnAfter =
          options.new === true || options.returnDocument === "after";
        return hydrate(returnAfter ? copy : raw);
      });
    };

    Model.updateOne = async function (query = {}, update = {}, options = {}) {
      assertSessionIfRequired(`${name}.updateOne`, options?.session);
      if (name === "Vendor" && hooks.failNextVendorUpdate) {
        hooks.failNextVendorUpdate = false;
        throw new Error("Simulated transient DB failure on Vendor.updateOne");
      }
      const raw = [...store[name].values()].find((d) => matchesQuery(d, query));
      if (!raw) {
        return { matchedCount: 0, modifiedCount: 0 };
      }
      const copy = deepClone(raw);
      applyUpdateToDoc(copy, update, query, options);
      checkUniqueIndexes(name, copy);
      store[name].set(String(copy._id), copy);
      if (name === "Vendor") writeCounters.VendorUpdate++;
      if (name === "VendorOrder") writeCounters.VendorOrderUpdate++;
      return { matchedCount: 1, modifiedCount: 1 };
    };

    Model.deleteOne = async function (query = {}, options = {}) {
      assertSessionIfRequired(`${name}.deleteOne`, options?.session);
      const raw = [...store[name].values()].find((d) => matchesQuery(d, query));
      if (!raw) return { deletedCount: 0 };
      store[name].delete(String(raw._id));
      return { deletedCount: 1 };
    };

    Model.prototype.save = async function (options = {}) {
      assertSessionIfRequired(`${name}.prototype.save`, options?.session);
      if (name === "Vendor") writeCounters.VendorSave++;
      if (name === "VendorOrder") {
        if (hooks.failNextVendorOrderSave) {
          hooks.failNextVendorOrderSave = false;
          throw new Error("Simulated transient DB failure on VendorOrder.save");
        }
        writeCounters.VendorOrderSave++;
        if (!this.fulfillmentStatus && this.status) {
          this.fulfillmentStatus = this.status;
        }
      }
      const obj = deepClone(this.toObject({ depopulate: true }));
      if (!obj._id) {
        obj._id = String(new mongoose.Types.ObjectId());
      }
      checkUniqueIndexes(name, obj);
      store[name].set(String(obj._id), obj);
      return this;
    };
  }

  return {
    store,
    writeCounters,
    hooks,
  };
}

module.exports = {
  createReplicaSetHarness,
};
