var __defProp = Object.defineProperty;
var __defProps = Object.defineProperties;
var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __spreadValues = (a, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp.call(b, prop))
      __defNormalProp(a, prop, b[prop]);
  if (__getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(b)) {
      if (__propIsEnum.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    }
  return a;
};
var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
const { useState, useMemo, useEffect, useRef } = React;
const ScrxStorage = (() => {
  const DB_NAME = "scorexolution";
  const DB_VER = 1;
  const STORE = "kv";
  const IDB_KEYS = [
    "golf_rounds",
    "golf_rounds_backups",
    "golf_rounds_daily_backup",
    "golf_rounds_trash",
    "golf_current_round",
    "golf_current_round_last",
    "golf_rounds_broken_backup",
    "golf_test_data"
  ];
  const isIdbKey = (k) => IDB_KEYS.indexOf(k) >= 0;
  const LS = () => {
    try {
      return window.localStorage;
    } catch (_) {
      return null;
    }
  };
  const cache = /* @__PURE__ */ new Map();
  let db = null;
  let ready = false;
  let queue = Promise.resolve();
  let failedNotified = false;
  const openDB = () => new Promise((resolve) => {
    try {
      if (!window.indexedDB) return resolve(null);
      const req = window.indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        try {
          const d = req.result;
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
        } catch (_) {
        }
      };
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
      setTimeout(() => resolve(req.result || null), 3e3);
    } catch (_) {
      resolve(null);
    }
  });
  const idbGetAll = (d) => new Promise((resolve) => {
    const out = {};
    try {
      const tx = d.transaction(STORE, "readonly");
      const st = tx.objectStore(STORE);
      const req = st.openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c) {
          out[c.key] = c.value;
          c.continue();
        } else resolve(out);
      };
      req.onerror = () => resolve(out);
      tx.onerror = () => resolve(out);
    } catch (_) {
      resolve(out);
    }
  });
  const idbPut = (d, key, value) => new Promise((resolve, reject) => {
    try {
      const tx = d.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error("idb put failed"));
      tx.onabort = () => reject(tx.error || new Error("idb put aborted"));
    } catch (e) {
      reject(e);
    }
  });
  const idbDel = (d, key) => new Promise((resolve) => {
    try {
      const tx = d.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
  const init = async () => {
    if (ready) return true;
    db = await openDB();
    const ls = LS();
    if (db) {
      const all = await idbGetAll(db);
      Object.keys(all).forEach((k) => {
        if (typeof all[k] === "string") cache.set(k, all[k]);
      });
      if (ls) {
        for (const k of IDB_KEYS) {
          if (cache.has(k)) continue;
          let v = null;
          try {
            v = ls.getItem(k);
          } catch (_) {
          }
          if (v == null) continue;
          try {
            await idbPut(db, k, v);
            cache.set(k, v);
            try {
              ls.removeItem(k);
            } catch (_) {
            }
          } catch (_) {
            cache.set(k, v);
          }
        }
      }
    } else if (ls) {
      for (const k of IDB_KEYS) {
        try {
          const v = ls.getItem(k);
          if (v != null) cache.set(k, v);
        } catch (_) {
        }
      }
    }
    ready = true;
    return true;
  };
  const flush = (key, value) => {
    queue = queue.then(async () => {
      if (db) {
        try {
          if (value == null) await idbDel(db, key);
          else await idbPut(db, key, value);
          return;
        } catch (_) {
        }
      }
      const ls = LS();
      if (!ls) return;
      try {
        if (value == null) ls.removeItem(key);
        else ls.setItem(key, value);
      } catch (_) {
        if (!failedNotified) {
          failedNotified = true;
          try {
            if (typeof window.__scrxStorageWarn === "function") window.__scrxStorageWarn();
          } catch (__) {
          }
        }
      }
    }).catch(() => {
    });
    return queue;
  };
  return {
    init,
    isReady() {
      return ready;
    },
    usingIDB() {
      return !!db;
    },
    flushed() {
      return queue;
    },
    getItem(key) {
      if (isIdbKey(key)) {
        const v = cache.get(key);
        return v == null ? null : v;
      }
      try {
        const s = LS();
        return s ? s.getItem(key) : null;
      } catch (_) {
        return null;
      }
    },
    setItem(key, value) {
      const v = String(value);
      if (isIdbKey(key)) {
        cache.set(key, v);
        flush(key, v);
        return;
      }
      const s = LS();
      if (!s) throw new Error("storage unavailable");
      s.setItem(key, v);
    },
    removeItem(key) {
      if (isIdbKey(key)) {
        cache.delete(key);
        flush(key, null);
        return;
      }
      try {
        const s = LS();
        if (s) s.removeItem(key);
      } catch (_) {
      }
    },
    key(i) {
      const ks = Array.from(cache.keys());
      if (i < ks.length) return ks[i];
      try {
        const s = LS();
        return s ? s.key(i - ks.length) : null;
      } catch (_) {
        return null;
      }
    },
    get length() {
      let n = cache.size;
      try {
        const s = LS();
        if (s) n += s.length;
      } catch (_) {
      }
      return n;
    },
    // 使用量（KB）: IndexedDB 側はキャッシュ実体、localStorage 側は従来どおり
    usageKB() {
      let bytes = 0;
      cache.forEach((v, k) => {
        bytes += (k.length + (v ? v.length : 0)) * 2;
      });
      try {
        const s = LS();
        if (s) for (let i = 0; i < s.length; i++) {
          const k = s.key(i);
          const v = s.getItem(k) || "";
          bytes += (k.length + v.length) * 2;
        }
      } catch (_) {
      }
      return Math.round(bytes / 1024);
    },
    // 上限の目安（KB）。IndexedDB 利用時は実質上限が大きいので大きめの値を返す
    quotaKB() {
      return db ? 512e3 : 5120;
    },
    getJSON(key, fallback = null) {
      try {
        const raw = this.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (_) {
        return fallback;
      }
    },
    setJSON(key, obj) {
      this.setItem(key, JSON.stringify(obj));
    }
  };
})();
const REXY_IMAGES = typeof window !== "undefined" && window.REXY_IMAGES || {};
const LOGO_SRC = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAvgAAADICAYAAACdx5VnAAEAAElEQVR4nOz9d7wl1XXmjX/33lUn3dw550CTockZCQSSkBUbyZIsjyUb2ZbDjMc2+J135h3/PLZh7HfGfsfjEViyZUuyJFCWkBA5x26gydA555vDOadq7/X7Y++qc8GE2933djdwHj5Sd99wTlWdqr3XetaznqVEhCaaaKKJJppoookmmmjinQF9tA+giSaaaKKJJppoookmmhg/NAP8JppoookmmmiiiSaaeAehGeA30UQTTTTRRBNNNNHEOwjNAL+JJppoookmmmiiiSbeQWgG+E0cMpoN2k000UQTTRwLaO5HTTTxajQD/CaaaKKJJppo4m0NpdTRPoQmmjim0AzwmzhkNBfUJppoookmmmiiiWMP0dE+ABFBRLDOYm16WWrtSnFuUVZsU0r1ACj/jx6t9UajzRpjzEajDUopRKQZbDZx1NG8D5toookmmmiiiWMB6sjr1oR6vb6op69nQ19/HyPVKtValeHhIQYGBxgY6idNUqxzKBQmMiitAIVWinKpTKXcQltrK5VyhUJcoFgs0tHeSUdb++I4LmxsBllNHLsQQrraRBNNNNFEE000MSE4YgF+tVZduWPXjtX7D+xj/4F9PPPis6zbtI6BwX5GqjXq9Tr1eo3E1hEB5xxKewWR1iCiQCCOY2ITUyqVKBVjoqhIZ0cnyxYuYdmi5UyZNIWW1lamT51GV8ckFcfxETm/JpoYC8bC8mdVLRGHC8+niHQBaKV6QPkcQUAQtNYoFFq/cxV32To1luR9IiopgqCaiVkTTTTRRBNvE0x4gL91+xbZsHkj+w7s49E1j7Bu83qGh4foHeplqDaI04K1DpxCRwoTG7+RKoVSCicWnAOlEesQARHQCgSLIqIQFSibIm0tnbRVWuls6+CE5SewbPEypkyeyoK585k+bYaKzFFXJDXxLsBrA0whBOlOSNJkUbVWvb6nt3vV4NAgAwMDWOfQWuOsxVpLkiZYm2JtSppaRIG1FhFHZCKU0iitECcIQmQijDHEUYzRBqU1LS0VSqUSWmmmTZ1OR2v7pDgu9BytazJWJGmCc27R8MjQHfsP7F90oHs/aZoiAnEcUSwWERGcdVjnwrUVEIiiKJf7KVRIkgD855F/Jsp/FkopnHNopVFG5QmTgrDOCCiIjPG/pnT+GiIuyAP9Z+NfSzBak9qU2bNnMWfGfNWsJjbRRBNNNHE0MGEB/s49O+X5F5/j7nvv5PG1q0lI6RvppepqaBUCeQ3ixfUgGoWP3JWEbVspFM6rGlAgghPBIRjlKUytDUppXGKxLrBsVqhEZdpbOmivtHHK8ady6kmncsoJpzBv9jxlwobdRBMTBWstw9WhGw/0HLhmx84dDA0PUR2p0j/YT09fD1t3bOVA9wF6e3tIncVEBmsd1iUkSYK/y8Fahyif2CoEhQal/CPhBJf64FIb7QNVQETT1dFBe3s7GsPyJcuZN2ceHW3tTOqaxPx5C5jcNeWYSHhTm9LT1y0Heg6w/8B+9h3YR3Wkxp59e1i38RW279xGai0mjigWChQLRRSQ2BSbpkj4D8EnNwpS5xBxZEubApwIRulQFfQJgokMzlpPGBiNUuBcYBAgf904LvgqiTEoEZxzvoiiFM5a0iRFK41NLUorevf38fGPf5jf+OxvqyhqVhCbaKKJJpo48hj3HX5waOD6NWufvPaue+/i4SceZm/fboalSrGliC5qCsozcOIs4jyDpoxBK3DWIU7ygF5plUsUcA5C2CMKnxkoXzQX5UApjPFMnIhjxFapjtTYP7iX7Xu3c9cDd3HWKWdy9pnnyKUXXMLUydOa1FoT4wrrLNt3bpPnXnqOoZEh9uzdzZZtW1m/aR39g4NehuZqiEAtrYbb3OG01+UH1Q0iPmhHeSmOE4c2Bk0IQMPP4cQHqA5A4bCIddjUER0waBNRMBHPb3qOYlwgUhGTOyZz0oqTWDh/kUydMpVTTzqNqZOmHTWmecOm9fKT237Exi0b2bpzO70D/WCgbuuM1IaxLkUZRVSMPXOfgjEKJw5EUEr7VUEEa33ib8XlrQ5a+/OyTlCi8fG9/3kdR2Cdfy18kuScBHbeEw7+ZbQP8JXB2RSHwygDSJAOOYw2fu1SsHntNt7//iuOyvVsookmmmiiCRjHAF9E2Lhlg/zi7l9w2523sWnnZhJTp9BWoKLLfiN0npEE5zdZz9mjHDjlN8uMvSf7uricScuZNYUvpItDtA6/FwKk1IIGZTRaK6KixjrLgcED3PnEXTz29KM8/8KzLFt2nLzngkuZOX1WM9BvYlxQrVWvuev+u7jpn26CoqJWr5K6lFSlpM4H7cpAIS5AER+0a+3v8XD/IplIROUSEedAa+0DT+3DTqUArYiKBTQacYLDgcuCWkHQRAVDTapU0yFs4tg3uJdNuzaiUkWl2MqF517A0iXL5JwzzmHpwuVH9FkQEdasWcPX/uVfqMoIiUqJK0WKrQWUUkQVQ2xKeb9Baq2X7ClC8qNABYkOChUpvw7YcH2ys1GgxDfp+7XH9yygfU1EaeOvtVZoAVEmfAL+PazzxIJWDmX8e/hf1/61I0MUR2jRIEKltcRZp5+NblYKm2iiiSaaOEoYlwA/SROeevYp+efv/DOPPfUo/bV+onJMXIhxCMqBTaz/YaXACSi/4YqSID0A0QTXHIMEVs04H9g4N6r5MLyMxoQyuQuifOcTBOc3cptVCJSi0OIZwAMjB/j+3T9Afgb7Duzlml/54qpKuXLLeFyHJt7dGBwcuPGeh+9l854ttE1pI4oNuqiJoggjEeJcHogrgaTuQgN5kHuIgBJ09kSIIM7hEKzOEmD8zY8Pa7U4LF5H7oN7QpMKGOWfTax4CUrBa8gTSajZhO7+Hm657XsYpTn7tHO45MJL5IqLr2TaEapuKaXYt28/+wf20zqjlYIpUCjF/vTEYa2QhuqEv3Y+4XdZj4PSXsKH18eLV+f5igcEHX7gBggJkAKFQSOIdXlFBMA563MCp/Lf0UYHll5wQXevlK+ySGDxPV/h+yhGhmu0lFuYM3O+/0yaaKKJJppo4ijgsAP8aq268sHHHlz9d1/9O57d/BzF1gIminA4XOo3RqNi38wW9K8ZJaeU8u4fxm/OWgwoH8SIkG/A4rxeluzXQ/SiRQKjZkgB7bdwlGQsp/gN3ILVPhAwxQhTjBjurfLt732bT3/00zdXypUmi9/EYWNkZIT1G16h2FWiUCnkLjiSpL7q5AAnKK1RqSBKsFYjWhq3tuAtYpXK5Sdae9kZQTZCkKnp7EVFIUZA+2fKOod2GtGWNHU+9w3PYt7AbhRxa4zShjSxPPjsQzy29jHWPvU0H7nqo3LB2RcekWeiXq9DDKWOEtY6nLNgQbTC2Lxoh0OhEUykUOL/rZygtG+eFULyo0GTMfsNiU6WFChCxQ9fFVFavMSPUYS/CkkXGqVBa0GjQUAp8Q3/obqiQnKGFaxLqA2OcMnFF9HR3n7MNzQ30UQTTTTx1ni7zrg5rAA/SRIeWf3w6r/4n3/Bup3raZvaCijEOr9JBtZMYYniyDe2aYMu+M0yTVJGBqvUh+qk9RRJvHbWKIMxvnk2sQkm0qR16zXGCKYQUe4sU2opEkXGM6VK+VjHOpRTeYnexz8uMJ8a5xzOOkodRXY8s4PW1rarx+VKNvGuhzhIEos2CmU0kvhMNUs682g1t7c03r1FhWATICi//f0PiGG4mhApBdqAOLTxjbYaQKmsIIYTR5p4B5ms2TZ/z8Bm+6BUQnVAwDniOCZq1dRHEr575/dZ+8Kz/NYXflM+9L5fUvFEN4n6bnqyHgQbmok1Xrrkz8MgYnFaMOJdggz+fJXxVQmxvolWNIF193M0lA6D8MSnUEYbrLO5zMkoHSSBKr/+YbHAaO3/nhCCe434iN73+0hYc5ygIp969XcPcdUVH6KtrX3SxF64JppoookmjgTejsE9HEaA75zj2Zeelb/8m+t5ZfsrtE1t88FMcJjISuOgsC5FExHFBmUM1b4q1d4qhajA4rmLWH7echbMXcDkSVMolUoUogIm9ht3mloioxkaGqJ/cIDevl527tzBpk2bWbd5Pb0DfeiSwpQMxbYyxUrB65ZT5x1IEFyoCuggjdACAz2DHH/cCprynCbGC1prSoUSMix5gktglTMnF6V84GiDTaNYL71xQTICQmp9cEqwe7TW4ZQP2K34e1hpUMa7UQWtDnEc+wpVbFCpf804NK/jfOMoo/IMhcY5i9QsYg2mENE2vZVXdq/jL/72eurVunzilz4x4U4wPhn3rkFKe427s34dQXsdu1YK0ZCZjiqt/fmIyiVO6Cyx8Yy8iEOsD+yV9io+8JVEJV4pKISAPTIIzidiIRlyoWnWv5c/1iiOw7VUeT+ErVnvCCZQVEXmzlxAFB19h6Im3jk4mDkQTTTxbsbblW2fCBzyLrR522b507/8rzz3yrNMmjc59+RG+0ZZgvzGOkdUiIhURHVwBDvkmDl5NpeuuoTTTzmdWbNmMW3yNDrbO++slCtXRybqGe1ZnX1YqU2pJ/VVtXrt2oHBgZXdPQfYs2839SRh3/593HbX7Tz3wnNUB6skOqXSVcHEBptYdJDsICEgUtC3d4A/uek/jduFbKIJpRXFQhHXH/pNcjVaw39dhf+qw1Vai620lzsoRkVKURGjI5x4f/fIaApxTLnUwvz5c72jVJgDMTA4wODgAINDg5jYMDQwxK7du0kHE1JJSYyXvcRtRWxqiWLj+1KcIEp5AyoJ1S0AtLforNaJ4ojWSWX2HtjD3/7D/0epVJIPXP7BSYUJ8tAXvPVtxoRn3jUSgnUngsZL7dywRaUmeNdLXqnImP5I+yDdhn8jKgT13lnHy/mDFa8NfQ84jDH4ToegyQ8uXhJceozx18yJQ4xFnO8PUkYwJgKrqUuKE+E9F76HGdOn5/WAJpoYDwwND14fRdGdzrlFItLlRLrEuUVOpAuRLhHp0lpvrJQrV78d5l000cREoRncN3BIAf7A0MD1f3rD/4+HHn+ImcfN8JpU5a3nEJUb3igFhZJ3xOjb3seMzplc+oFLuer9V7Fk4RKmTJqiTGDo3ijryr4WmYjIRLdUSpVbutq7mDdrXv47w9XhVeecec7N23du5+V1L/ODn/yA7sEeaqpGVDYoFXlWz0GhFLN/ZzcnLj6J8844r1lGb2Lc0JgmO5pJ9pp338wpeYA5vG+Yz/3qr3D+uRdQKbdQiAt+oFJwjNFaY4whiiLaWtsbz4YI9aROPalTq9dQKOpJncGhQdI0pa+/j63btnL3A3dzoLfb++8nw9R1QrmlSFSKfUAtvvkd8VKfFMGIxqa+Yb1zWjvdffu48V9uZNrUad3nrDxXTcik3Mx2Xnh1SCyCVl6SpCKFJHD60tP4wq98IchlfJN+NmBK6TDoyjWa8LNPBXzFsdEH5KGVCpaYvvcnG4rl5fUq+BB5OY5XWL1aYuUlPxGCn3sAwuwZc5g2dXpzXWliXPHdH3/72vbOzmv37dtLkqSMVEcYGRlmZGQEax1RwdDW2rbog5d/qPv4ZSceEzMujjSazG0TTbwaB70KCMItP7rl2p/+/KdMXzqVqBhTr44aOOO1CYAQFQw2teia5rg5K/ijP/gjjlt2HLOnz/43T+HhPJiVUuWW45ecoFYsPp4zTzlr9cpTz1j57PPPcMd9d7Jt7zYG6gOghagQYYoxw/uH+b0/+RITxUo28e6EUoo4ikOwGho6VQgxlQLxbLCJNFES85lVn2XR/MXK6+/VGz4Dozeut9rEkjRhcGhgwyUXXrJoYGCA7t5uHnn8ER554hH2HNhDdXiIcnsZZTRO2WAdCcHV3SfoVpAIWqe0sW7rK/z4Zz9i8YLFMn3qjHHfPRW+aTZztVQSpDjiQLvghuktb+fPXMhlF7wv9+wf6zXJMJEBQFNC0cR4Y/Q99ff/58vogmG4PozSirpNSdOEpF4HoNhSwFWFpQuXc9ziFYsw0cajeexNNNHE0cdBB/g7d++Uv/27v6VrTieF1hJJPc0ExoF89KVzUzAkIwlJT8Ivf+RqPvGhqzn5hFNyxn488NrNVClFV0fXGeeefi7HLz3+jnPOOPeyx558jAcff5CXNr3IwNAAiiqnnXgql1142U3jdiBNNBGQ6cKzYQ75M6E1yoGOvQVsbCKmTZl+Z2Sitww8R3/vrQLIOIrp6pi0uKvDk8j1pN51+smnd1952ZXcec+d3HXfXezr2U/cGqGM1+Q7sRilSZ0j85V3qUKCu80v7v0FF593Ce97zxWM+xRo7V20smZbFyh9FXTyorwrjhKhGCbKvhZjDaonMvhuBvZNjDdGJ7CbN2/DFRztM9soxgUoKgwR2ip0pCm3lNj10h6Gh4cRpOsoH/pRQfMZbKKJV+OgAnxB+Pq3vs7uwT3MXDKDJE3DhNmgK8A7YJiCwVlH98ZuPvbBj/HFf/fbzJs174g9fUopOts7L+88vpP5s+ffceE5F152+z2/4Ce3/ZRt27fye3/xu7S3tn/xSB1PE+8OiAi1atUPUFJejpNv0sEWVgCjNSO1KmmaXAYTuzEV4kLP3Jnz1IypM1myYKmctOJEfn7XbTzxzOMMM0JrVwtJ6hoGP8FCUpwjqdUptBTZt3cvt99zO6efulKmT50+rgerFBijg8zP+s5X/DUJvbIhCfFBfxNNvNsgIiRpyqzjpmO1xURRo2JuIu/CFUfNuQvvAmSzgEZXMZvSpCbeCAcV4Hf3dnd/55abmbZwWm43SbC18wOoBGU0Joro3bmfU1acwpeu+RJzZs45andfZ0fn5R0dHUyZNEXmzprL2mfWcu7K85vlyybGHRJcpHKLVsiZ/EyHkklxkjQ5oscWRzFzZs5RH7j8qutXLD/+2m9+5xt864ffIWlJMXGEJDafqosoRClc6nDG0Ta1ldvuvo2PfPCjTJ089XVZ9ENGZt2psn+M0rmH6yVhMIa88as00cQ7F8GRq9BaYGRoJN9rM0mdcw5r0zC/QWg+KO881JN61+atm7u37djqrcO1twsuxDHnnnHexNsZN/G2xEEF+Lf+4tauvf17mblwBtW+qi+hM6r5DD9YJq0n1PsSvnDtFzhu6XGTjrqjhMCUrinqfZdece25Z557fUd7x+Jm1tvEREAplQ8/agxMUmGqqh/apiQK9otH/v5ra2277oTlJ17365/7DRkYHOJnD9xK26w2JAT3kjW7hk7VNE0ptVXYvnU7t997O6ecdModne2dl4/bAQWXm3wNUZnjVRjKpUO2FGwpm2ji3QatdBje5i1bG8SBCn373iHLD3Jr4p2Gvfv3ygOP3c/9j9zPS+tfDM5fXmIZRxGf3vXLctyy4zn1hFObH38Tr8KYqThrLT/4/g8odRWwSeKHu4gKQb7fgLXyesCh7kHOOvVMzl55NnEU9xztQDp7/9ZK6w0zps4c1z6AJprIMNobPdPhZ3e+99bxEKeChaM+KpUkrTWLFixWv/nrv0lX3MHw4DBRIQJRuYwoc6pBfIDRPrWdH9/6I/bv33fZuB6MeHtMyBptM0mTZy3FNY7FNCUITbxboUDrKFSy/IRs/3VB54Uv5WVszTDvHYPevp7V3/vpLfzNTX/DPavvZlvvNnb07WBr91a27t/K+p0b+Lt//jv+9st/y5btm5u1myZehTHvmMMjQzdu276dcmcFm9iGFZ2S4HSh/EAfpRnpGeaDV3yQGdNnXH20g/sMr3XeOFaOq4l3FnQIU0U1umyzYNUL3f0GrH3QelRcnJRSGGM4funx6pc/9WmG9g6jCjqfXaFUsP4RQcSR2pS2ya3s2LGDrdu3Yp0dt2MRJB9M5d8yyHEUYeKuzZlJ3Xxmm3iXQpRvRhf8ILhskJ5IYxhbZt36bsVoJcE7ASLChk0bVn716//Iju4dSBHiUowpROhYoyOFKRpGZJjHn3mUb3znm++4a9DE4WHMAX5PX881NVtHRxFivUu0Dwgy1xCFUhpnHbYuLJyzkHKp3JwS28S7ClkjqMr+X4HSgkgu1MET0Rrnjq7bRRRFfGbVZ2EAkiT106PDBiGS+ckrxPphdSpW3H7PL6jVaqvG8zgkC00kk+N4Bx209iJCBX50bzPAb+LdiUxbLzj/LEjQ/wFOg1Pi+2f8w/KutH9+p5F2qU3ZsGkDGzZspNhWRCmFtYJzvgrsBCQVSi0lKl1F7rjzjmaA38SrMOYAf+uOrTiSwOoBKGzo6NaB7VNosIqWcoVKufKOe+CaaOLNEWarSoO9Vzkr7qUxmTDfKcE5t+joHi/MnDZLHb/8OHr29oLWiNF40V1DNiPObyqVzjI/v+0XVEeq14/X+yut0cpbiKIcoiT0ADQSJRVMuprrSRPvVqi8opYx1Y1ATkk2Pf6oHV4T4wwRYaQ6cuO6zev8mqj8EELfx5XNH9fe7EQJURzR3dtDtVYdV/Klibc3xhzgb9m6hYQUlJDaxA92d14LKGFCpyhhZHCEjo5OSpXSRB53E00ccxBx1JO670/xX0Gs4Jx/RhyAkjD11DJcHTqahwv4pOOqj3yI7u29mEijRHnn25CoWBGsdVhnKXWW2L5tJ6lNxy0x8dNkwYnDhsDFN8BngX4IaLQQRe++6ZxNNOGDOgvKT1W21vnVZJS1rS+3CbV6FTkGiIN3IjI5oXctsoxUh1cNDg1cn6TJuDPnSil6enquuf2uO2iZ3IJYFySLzhNIznnDBg3Dw8PU0pSR2hDPv/zczeN6IE28rTHmHbNWrWLxY+zFCWZUldAFnaxRCpekFIvF5mbcxLsS1lkfzEvmoJP/Bb8LayQ0r6Z2/LTsh4Mr3nslf/x/XYcCjFE4C845z+iHANs4oVgpURvZQ5KMn8WnBJ2/E/Fe9z6WD+45XtqUSYtdbozfRBPvLogDIi9j0yY08UNYa8QPiFOKer2OyLtz0NV4QkSwzpKmyWVpaldWa9XrD/Qe4MVXnmfTlk1093TTN9DH9CnT+dVP/btrZ8+Yo8bbma9WrbFt81aiNo2OdBii6IKk0bueaVHUqjUKcZF6tcbeA3vG7f2bePtj7FH4KAeLMLh29DfDyHmFiSKGqyMkSTpuB9lEE28bBO92rb2rlGfzRznDqMBaA7E5NryLl8xfsljqdkN1pEahEJOkNgQQ3iUrRNdEhQjrLIPDg+N8BKphLwqhQVlw3ggfcd5NR9z4smRNNPF2gFLKy9iCdC7nC5Tfc8H56fFaB51+E4eL3r6eDS+uf3HRsy+uZeOWTfQN9DM4MsDWrVvYs28v9TSlWq0xb+pcPvC+DzJ7xpxxP4aOzg4uvvAifn7/z+ma2RXWQd8n5QAsiHIUC0XEKlrb2li6aNm4H0cTb1+MOcCPIoMShdaeSYvQGYngWfwgltUFQ393P/VabYIOuYkmjk3krhYi4EISrDyLr5RpNMqJ/4Yxx4btY7FQ3BhHRWojCYVSMZ9L3Qi2fXCtQpI/NDKOAf6oSb/e5i/828oo8X2zv7aJdze8/a7/07kwYDJbW7Lql1JorZtS/HHAo088tujLX/syO/Zvo2+oD4kUpqCJIkM8qUA5rlAaqaMlMOsTcNEndU5SH/ulj8tDqx+iPlKn0l7GWUeaWLQoVBRqwkqzf+sBLj3vEubPXrB4/I+kibcrxhxhTJk8hUhHoD07mbXg6Xz39VraqGCo1kcYHB7EOdfs6m7iXYPMYjK3xQyynNGPgLeU1WGDPjYCfIBIG5zLLG9HLQxKjRra5c9pXKVFInnio7LeQafy4D5LhlRYd5po4t0Iv4ZobxWbZd/hocmeWQmBfnPHPXyse2U9jz3+GAPpIIX2AuX2CsWWMsWWInEhJoojCqWYKPKfSfbfeCKOY85ceRafWfUZSmmZan8NsT7JM8aTrWk9oX/7AKcsPZn/8Dt/QLFQPCqzVZo4NjHmCGPh/IUUC0VsalE6TOLE+QUGr50V5zCRQUeKlze+xHB1+NqJPPgmmjimoEAbk1FreTCvlAKXC9lCqT3o3I8RuNTlZf/M3rMxqcv/21p/vMW4MG7vK+G/fJYG/v2yBCnbNHN//iaaeBdCwh7rwuA5lWnwxa8mKjiqeDe7dyfGk0xM0xSLQ8d+crBz3jDBpo6knmBTT3I4yUwTJgZTJ09Vv3L15/jkVZ9kenkGrl8Y2T/C0P4hhg9UmVqawpUXXcGf/T//jVNWNCfZNvFqvKVER8LyMWvGrDsLUXzZYLWGiSPSahIoN8Ji45vlNBHtk9v4xd238aErfun6xQsW3zDRJ9FEE8cCFIpIx6/qqc2lLkgY1JSx/HJMVbfq9XpgyDOLTxUaYCUfMlWrJSitaCm3jNv7Zjai2VUi/7v/dybZQRTH0OVqookjCwlB5ijnnLy3RzXcpwLB0PTBP2z4xmWHH16o8G5oGeGRJVPWuXEd/PdaGGOYP2+B+pVPfU6OX3E8zzy3ll17dlG3CW2tbZyz8hzOOPUMFsxZqJoESBOvxVtr8MOe21JpvXzu7Hny/I5nKZQL+BZa3/ChwmhOQbBJStvkNp5/8Tl+cddtfP6zX1hZKpbWTPB5NNHEMQLJ9eKvCvKD41Q+bfIYcoXZtmurOOcolGJc4vISf0hHghYfXGrRkaZcrozfm2fyvmA7lF2rvOAdptiKOD9HoIkm3mUQ8ZbUYoPkVVxOrok0mm7FSTMJHicIYCLtG5eV8o6BzmHQZIJ7cQ6b2All8AGMNsycNlO996LLVp112lk3j9RGSK2lGBfo6px0XWultUmiNvG6eMsAP8sKjTF86MoP8vTfPknb1DbqqkoWAohuBC1BKkjUWeBr3/xnTjjhxNUXnX1RM7ts4lUYb0uxYwXiXEOvjg9URfwAJxHtg9iwOafpseE0dfs9d2AqEaWWArWRJHgthx6BoL9X2jP6cRyPr/uPZNphB0GG4N9cB+Gx9o2FCPoYaUpuookjC0ESF54Rlye94Vt5IixWcNYC706bzPHaUwTBWUcUxZhChHM2JE8OZxU4B3Hs+x2SI9NnqJSiUqrcUilVPG806lwnai99p+7R7yaMecdUKN73nitgWJHWUj+6PhtwRaNRDlHUayktkyrsq+7l7/7h73hw9YOS2mMjmHmn4+3SYvVOXDiyKYNKgYQGWsHlm7EaxY3LMXL6IsKtP7mV9pmtaGMQ59BBD5/LY1BoE1EbrDFz1kxMZMZPApC5DkFOEGR2mILvXZBsuMsxUvFo4t/CuZTdW1fLzvX3y66ta+RYkp+9/aGCi45trJuiQFRmc+F/SgVhybv00o/XniJOSNMUbTTGNK6vFoULPvSexAmfwVEwSxh9rhO1l74T9+hjCUdijTyoO3PmtJnqA1e+n32b91IoFvziknnx5hpZzyLYRGiZ1MJTrzzF9X/zl3zlGzfJvu5979Kl5wiieYWPCvKHVWUtb6GsC4Fx04BPAHToWTkWXGG6+7q7n1z9JJNmdZHWEy8dQoFuNLVmOvmh3mGufN8VlEql68btAPwF8u+lFcqEP/OBLmAdXutqmwH+ayGSWQ8dPdRrA9fv3viAjGy/n6GtdzO45S52brhXnB2/gWjvZqhMppar7v1zICiy4RES5G3v1uB+PCEiWJuitJ+3Jy4jabxzgmgh4zONMcTRsTHPpImJw0QE469NoCaiL++gxs1qrfmdL/4O//KNf6FrdkKhXKJeqwb7PEGjvRQB8XZOxlDoLPDC1hfYdONGXlr3Mpecd7H80pUfUU097RtDRKin9UV9/b0b9uzfw559e+ju6SaOYupJnXq9TlJPSV1CIS4QxzGlYonZM2czZfJUpnZNubNSbrk8iqJjOgt34hgeGb52195d1z/74jN093QzPDREkiSY2OQDofxUdiGOC5RKJebMnM2yxcuZMXXm5eVS+U44+uVEldlJau0lOeKyanreEKeCG40L/zb66E97/uZ3vtHVl/Qxr3NuHuBnSQoIGogiTZokJCMpH7z8g5RKpZvG6/0lJD1eEuTJgiywR5SXM4mXCKljICE6VjDYv0v27XgWsTUKhVamzj39lmK54+ojfRy1av+N+zY+eE1tz2MYW8WlKXE6xNDWu9mRVGXaogtuKBbbxi8hPAwMDA1cv3PP9mu37tzCvn17SRMLSkjSlKRex4ofGtRSLtPS2kZbpZW5c+Yxa9qcLxYLpZu01kdtjcmLV+H9nYgPPkPVMNS+xsVBR8SR6cyP5f1jPDE6sMr2EhMH/X1gapRRKAM2bfRSGaWJTNSQZL7O9Xq9vWn0+x3MNX5tADj6tY/kZ/V65zRSHbls0/aNd+zeu5udu3cyMDBArVYlTa0f/Kg1xWKJttY2Jk+ewuwZs5k+ZTqTOyerKDr6e2GG136WThz6Dao0bxZ31JN614HeA93bd2xjf89++vr7kWAd39HWweJFi2lvbWfalOkqMlFo5T6KAT7AcUtWqP/rT/6T/NX//isWn7YQ6yJcLUEpnW/MKjAL2aGWO1qhnvL923/AQ488zIYtG+Syiy/n5BWnvCu1+Zmf+Gjf3MHhwWuffenZ61985QV27dpJ/8AAB7oPsK97H/u79zM4NAQCaZIEr2Pfva+NIVIRkTFM6ZjClKlTmDp12mWtlRZpb2/j5BNO5rQTT2Pm9NnjnlQdSlBtreWRJx+RJ558nJ7eHvr7+tl7YDevbFjHSFKlntZJrUOJABZlDFqUl7ooQ2wKdHV1MW/aXGZMn3lHZ6d/UC485yLmzJirjDHjeo4HAx+sOkQ1bCazCa1AkOWoUY/w0aXbdu7dIf/0T1+jZUarlwCkDq0NTvxkTEKwbQoRfXv7mDppCnNnzcPocbzGDk87KpVHMSKC0jrX4yscWkUcS5vA0cS29Q9KeuAFRnrWYTDYKGb30K5VXfMvkPZJ847YgprUh1ft3/TwNcmuRzFuiFotpS6QoiAZgW33sQ+5dsbS994URUfen1tE2Ne9V+564HY2b9nM3v372bZjC9t37aRvoJ96rU5aT1DGz3Zw4ojjAuVikXK5QiUqM2vmbObMmX1je1v7jbNmzeKcleeyYsnxiwtH2m9cgc588J3C4QMPJfh+FTQSKl3j8majcLTJk7HgzQLssWD07wmCjjRRHPthhU7lWgcJ19f/KahY+8t/kG+rgktZduxjPe7XY32PxGeTHWP2p1LeSWj7rm1y78P3snnLJnr7+ti2cyt7u/fR29/L4NAQNrWkLsXbt2riKKZUKNLR3sG0qdOZOmkKk7smS1dXBycefxLnn3nhmq6OrjMm/ITeBK+9nm823+C1P7t+yzp5fM3jbNq8iYHBAfYd2M+OnTvoG+ilWq8CDidCpdzC7BlzaClWmDVjtsyZO5uLzruIpQuXnTGepjSHtGP+1q/91i3f+va3Vu3esJepi6bibKN8rlENCy9vf4G1lnJbicmtRQYGB/nKt77KA488yHsueq9cfsnlLJiz4PJCXLjzaAZnRxIi4m/8NFn1/LoXbr7ngbvZvGUjr2zawNYdW6mlNYgUWilMrIgKMbqiSdIECgqF8YymGBxCQkqqUrZXd7Jz+y5ki+DqFkkdM6fOYt6s+cydNUeWLFrCle99P1O6piyO43jj4Qb8Y1lYnHMkSbJo/eZ1G+6+/y42btnE2ufXsmnLRhJliQrGy70iha5ElKIyynhPZ2dTXxUSQbRDo7FW2Duyhz0bduFeFpKRlK7WTn52x89ZOH+hXHzexZx16llr2lrbzzjS95NCYUIm7tm+oMNXwUo207aHykSaTqz7wpshSRNu/OqX2dW7i0nLpuBSB0rjfMSAQzC6UZUYPDDMNZ/5daZPm3bnuB5IaODVmZwJHSQHnjVRWiFKoTl67OmxA2H31qdkZPPdmHoPZaNxSqFcFbv3afZXB6jNOUumzDlFTbQuOE2qKw9se+zm2q5HUekQdesrVpEWnNKkFgzD1HY8wt5C24ZZiy9QBx0FHSREhNSmDAz2yd0P3MEzz61lx55dPP70avqGeomKEVEhwhRjoikG6jE68UFzMbeHBZRiKB1ksDbI7o17WbNuDa6eUo5LLF20nKWLlm04ccUJvOeiy5k+ZfoZhbiwZqIq0nnwF9YOl43HRsLCEsi00c5dh4B1m16WvoF+unu6QQmlQonUWWr1GqVCkbbWNgYGB5g3ex7zZi9QEy1LGamOXLbmmdV3FAtFrKS5Lj516av6DloqLRy35PjrKuXKDWNZH+pJvWvX3p3d3T0HqCV16kkdpRS1Wo1qtUotqZOkddZtXef7GazzlWQNuFCJFRDryZzuajc/+NkPeWnDSxJHMXEU5YMAlVLeLz+QPIVi7AkU6xgaHqRSbuHk409h9szZ6o2CyCRN2LZjm+zcvQNBqCd1wBs0VGtVavU6pUKRWq3K8qUrOHnFyRP2kIkItXptZW9fz+r7HrmPx598nF17d/HC+hfoHepFaUWhFCNKYTVEHREFXfDNyfhJ6OIEi6OfXnr29PLithf89UxhcnsXJy4/eeWi+Yvksksu44TlJ15dKBRuiczEEDvOOTZs3iCvbHiJSqUFbXSY8+Sr7dZZRmojtFbaOPWEU+/sbO+8PLsO2b1Wq9cWDQ0Nrv753T/veuqZp9iydRPrN29kOBlAjEbHChNHqEijYk9wKgz9eoj9m9ciqaCeFQqqxF333MWK5StWX3bJZZxzxrmXl4qlOw93zzukK9fR1nH19X9+vfzm7/82vbt7aJvUgSL13eYiDcbSWh/sKEVqHUYJlbYiScny0o6X2PSvm3nwkQdZsWzFHZecfwnHLz+ero7OI8+OHCE4cYyMjFzT3dt94wOP3s9TzzzJi6+8xOYdG6lSo1guodqgrdiK1sYHidm+IYK2vgnSWgGriDQQ+YUk0gZtIpTy7Cd4W8P+tJ8nXn6Cex6+m85SF3fffzdLFi3d8KErr+K4pSuuaym3jGlhPFhki8FL615c/bO7fsbjTz7Ocy89T+LqFDuKtM5tRxREWueubxY/dh0XSqTaBAs45Y1dtMYYISpUMAUFTkhTR72WsPrl1Ty+djUPr36M0044aeUvXflhOWHZCUyePEW9UXltvKGUwijz6rJ5OJeGD35mNUXupnOkMTwyvOrHt/3o5m9/72aKk4qYSGFrNtfwKhwaAwhRFFHtH6ESlbnk3Etpa22/fLyOwzP1PkhxToIdZxbmNz4z1dBpvatRHerZMLLzcQq1vVQtKKtJJcFEETGCGdhA7+ZhtDHSNX2F0uPpdjQK1ta7+nY9s3p428OQDJBaF3o3vDbZKIfo4BhV7WV4z3PU55x2baE4cXZ+9Xpt0d4Dezbc//A9PPTYwzzy2GPs7t5LeXKBUluZjo52othLFp3PINFaUSwVsWJRzoVNW6OM9paIxg90JLjTpKnlpR0v89QLa7n7gbu576H7WDB/4eqPvv+jzJszf2NnR9fi8V5LM9bUOZdr7YN+LUgYA7HmSfxDbt7/H//7b9i6fROD1RGMhkKxgLWOepJglKGlXGagf4Bf+eTn+NTHfvnaOIon1Jpxz77dd/zZX/4Zxc4CynlJUpKk3utfa2ySUB+pMblzCv/tP//l9cctW/6W+5iIsL9nf/c/fetrPPn0ahKb4nDYxJHahHrdkto6SkHV1tAFTRreU0nDGEFc7lbEUG2If/3uv9LW0U4cRRilcVlBEoLzjt8LypUikTJY6+jr7cM4wx/+/h/zsQ99DB29/h7VP9Df/cOf/ZCf/vwnmIIJTkqKNE1IE0stqVMwMdXBES6/9DJO/rO/mpCKy3B1+Jpde3bd+J0ffZt169fxwvoX2dO/h7gUExUMlcmVYGMsiFNo5xoruCgMfiCbjhTGGIxRRKKg7Gc32JqlL+nlvifv5c4H7uC+h+/jpBUn3Xzx+Rdz7pnn9XS2d04ab8LOOsv9D97Pjf/4ZVo72iiUIlLnZalWQCmhVqsxpWsKf/Lvr7vsrNPOzn83SepdPX093T+67cc88dQTPLV2DT31HkxkiNsKtBbb/b5mXd6vgfWJuBaNUmBaK5iCBick1ZQXtr/ES5tf5Mln1vDRqz52xyUXXMq82fMOi9E/5NTovRe8d9Kf/d9/2n3D//xL6v0jlLsq1OouMIGNpiBxDlOIsEkdJ5CSooym0F4gqdVZs341T730NA89/hDLFy/lqis/tGHF0uNpa23r6ezonKSUekP9U4a3QwmxWquu3Lxt8+oHHn2Ah598mJc3vsTeA3uxSihXYopxBaMNBo1zvsnHOtUoiwFJmvobxnn2xpdrfbnQRQZjvGzHGK9fR/lx1y1dFUwBatUadz9yF/c9/ADPvPAsV1x2+fUfvuLD18+cNmtcL16apmzftV2efGYN3/zBN3lly8sMVgdRFU2l0uL19ZHGJRabulGl5lC29JR3vpj5UqZCwkARheCq/r2UVhTLRSgJtULClv2b2Xr3Jl545UUWz1vEl379d2XWjFl59j2R8AyiDRp8Ce4vYaFXvkTprCUq+MBrov2TXw+DQwPXf+8n37v272/6P/QlfXRMaselKSLglKBDOTpj8F3qGNw9yGc//llOOuGkcX3Ocu1oKHE7Kyg9SnYQEiVBiI0hjt+NzWwZYwsHtj25SPq3kKSC54EEHYK/FJA0RYZ20bvpPrTW0jntOKXGuc/D2XpX3+7nuge23ovUuj1bKWEomvLBj9IKLV6frBRYm5AmtQkJ8J1zDAz13/HI4w9f9sOff4+nXniG3d17MAVD68xWSpUItA/Y60mKcr4ilLs3iW30eYCf55KkaA3iUi86DX0pOjaUOiJMKWaoPsQDzzzEA2seZu2zTzN3zrxFX/r878ismbNvaK20XPfaCsrh7FHWpt4CM/XDJb1KJJNMZAGn83KSQ+DwRRz33vMA9dZBTGx8V7s23nvfQZqkRJGhZ0cvB3q6cTLxNpy79u3i0UcfZ96ZMxnsGQ4RswoElg+c0pGELVu3MzgwMCYnGx9LKB5f/QQvbHseExuctTirQoXYIMoRKY0pRD6gtp740NbgcmktoaKiKVYKVJMRRoZrPoSVRoWWbDBWkLMU6gW0ZD12lp6tvWzdupUkTS6Louh1K6POua7de3fz3MYX6JjWhliH0toz4gKpFTTC0P4R1jyxJj/P8YCIkKZJ1979+7pvu+dn3P/YAzy+9lGqNkHFmmJHiSgyECb8OrH+lIPe3g8GEy9xUtn1UFixpGnDEjmTY0alAqYIVlue3/YiL25+mUefepwr3/O+rivec6Ucv/T4q8ul8i3juQft27uPDTs20qk6UUMq9M0pUnFEQKFSpH/nAIMjQ/laMDQ8dO3aF9Ze/7O7b+WuR+5m5+6dxMWIclfFf/5GU0ssBGtVsVmPjH9eU0nRAioypFWfUBBpih3eenVjzyb+8bv/xF0P3sVnP/7Z1ZdecOkNLS2t172ZVOiNcMirfyEu9Hz0Ax+9YXho6Np/+tY/0t8/gIpBG4NzftFXAqL8By0uO0FBxKJCKaTUUUIcbO7dwqZHNvHi5peZNWUWxy9b0fW+S94nHe0ddHVOYlLnpDfUkB/Lwb1zju6eA/LY6sf41ve/xcvb19FTPUBciCh2FnEO/2CkKU4nKBVlawKNSaIqUy54yYRpkJn+e8ZrNLUK0ZLf9J3zQRMKTCmmpVyk0lGiNpSw5sUn2bJrK2KFL3zm17sKcaFnPM63b6Dv5udeeHbVV7/5VTbs2Mi23u0UyjHlUiX3Ek7rDpskXmoEiPYBvcr20lzTqMN49rAZO/ESMOflJIKAdfkcBhVBsa0AImzcv5FXtr7Mnu69XHL+pZd96PIPybzZ8ya850NyhwvJ1/esAc6K8+Xl7LOcYMnCq45LhJ7e7u5b7/hZ143/eCM7+7fTOqUCRuNS59vzAlM+Wms5uH+QxbMWcdX7PsSUSVPG/YCzSodnvBrJHcpfSc+p+nsiTd9driyv9bqu9e/GjQyEQMffQVorrPjPzzpBXB0GtjKw4wkKpQ6pdMweN7mOuJTB/Ru6+zffhwzv9bp1F5o9ySowvtqGgDEKG7UQT1pKodQ67rraNE1Yv2md3PfofXznB7ewfvt6Sp0l2qa3BeYU0tR7xysRL6VWhsxqxs92AK00Tnz1WYNPNp3NG83Br0EiNm++VCYiKvtzXbvlOR5Z8xh79+3nyvdece1lF19+7ewZs1+11hzOupMF1EmaNopYypBNmZdQOcHxlmTYGyGt1qnM8zKFdKTug8hAJEUuplSJGTgweMT2WmstLnG0TWv3FaKQ8GdtiEYbpF1I9iR54/FYkqhyqXJLsVBY1TWjg9Ra0jTxUtdAwPj6TiDOMpJGZXQlaKMQ692+RMAUfcKXrfGoICUUCTSwTwRcqIaKOIzRRE4YPjCMiQzqTSYPG2M2lkvlRaX2Ei2TKtRHklcVMo0T4ijCJc43jY8j+gf7b37m+bWrvvH9b/L0C0/SW+sjbo1oMQWsTUmT1H82o54TUJiwNikTPhcV1ned/Vh2rRq7oCjJyb6oFBOXCgiwvX8b3/7pd3j8qSf43NWfu/ns085m5vSZ49JrZ7TB6IhCpUC5s+TlOU6BURjnUA5aJ7UwvLvGgZ79iAh9/X2rb7v7tpU/uO0HvLz9FaxJaZlURkT5tcY5VBKqPcpLT7OM0J91+P9Q7bA2xTNqgiiHaIhaY/qSPh5a+xC7du9ipFq99qr3XbWmUq7ccrDneFj0TmtL63Wf+PCqa3Vk+Ob3v8Hunp1QcMTlGHEKrA2BjgvafH+y2UburPe3jkxEqaWIalVs79vJlt1bWPviWh5/8nG6Ojo5+fhTOHvlOdLV1cXMaTPWtLd1nPF2cOFxzvHMC2vl7vvu5ie3/4TNuzZTmlSkWCmgRIXEB1/xUIIo/3BI0EGr0HyYaTC11pleIdt2UKJRURYPB5YDCClzvvEq8XIXrTWV1jKFUpG+nl6ee+556kn9mkJcOGx2bcv2LXLnfXdwy49v4bn1z1PsKlIox+AkZz8aGxRoFYYogd+wJFQnrMO6wOyjPYMSeS241orU+q78rHGHwB5mi7vWmqg9ptJaYs26p9i0dROvrHuZ3/iV35AVS4+fsI59X0r3iYoKD3gmWWtsmOT9KfERahqt1+tdW3ds6f75nT/nX7/7r+wa2EnHrHZfKcqVL2GRDo9VFEekIwklKfOJj1zNicefeN2ESLlGSZb8zaAa92w4LidCzdbp7n39ffCtG+wam88b/f4buV8QtKOj4UKFJuu1mCi8NkCMW6ZQj0rEaRWLD6b99zLNl2++15Li+jbSv2M1UVzpLlYmTeIwPzsRx1Dfdunf/ggytMtvxkHW8iqyQXkmOY40YkpEk09k+oKzN453k21qUx5Z/bD887f/iadfeo4D/ftpm9aCibzG2UsofPU3C96M9muIglAJdXmV2ff8CEYL2igcjsiAhGRKiUP5i07QI/k+EWOodFYoliMeXvswGzdv4JX1L/OFz/y6LFywaFzkgVrrHpUlTmFdVxlFoDI5iJfs6EOuElhEorxRV0tmxumRrb3OHRmpnNEGwQW5aVbJ9ucO+KF3SkjVwfXmGGPWlEulVWrY4CTJ91cTFj4V2CUnNl+r/VPlBxgqbQIjG+57FeRRfjXI5TmgEeXyx07pkFC6EOg6MEZTKBQxxry5BCOTaQlhDwl6dgALUdn4pHPMV+GtsWP3Drnr/jv53k+/x3ObnqfUXqLYUsBZ8SoNGv7/mY1y5nSmxK/ZLvGfVUbQqUiHviqNDvJMAVR+XwfJZgoZs19sLVFNaqx+cTUHbjrARWdcyCc+vEpOO+m0wybrlPLrtwhY6/zQMrQP0sWvAb5X0tLX18/Q8ND1t91928qv/OtX2Nm3i0JrAaNCZcdlclMfxyilG3JTrUMRULCjiG5/q4XAP/BaYj3jb2JNx/QONuzZyP/43/+DUly8+YNXXHXQic1hRRhKKSZ3TVYfv+rj3ZMnTer6+d0/54mnn2CwZ5ByR4WoWKBer4cHwrObKjw0IYYNDLYg+KCtUIhQhRjnHC/ueBG32fHs+ue46+G7mDZ5OmeecubK5UuWy4J585k9c87i4jGq17fOcv/D98mX/+nLvLJ5HYOun9aZLf57iWskskrQSiO+6IY2fsVwqcVarw90qcWloQzrvLWbUgYdZA0SIspYRzgcpmCI4shPFI4MSmuMMdjQIwFCFBkKhZj2tnaKheJhB/fPv/y8/NO3vsZ9D93DnuG9tMxoxRgvwwkZBtmK6Dcl4wcr4agP1UirFmctWhm0U8RRgYKOsTZluFrFSuqb40oGUzQYwbMfTnA2I+UkrwBIYhGtaOuqMFQd4vYHb6O3t5ff+vxvy1mnn6XG1QlmFERcHjDnvE/mja+ynwnB2wSzYbVadeWufbtXP/fCs9z9wF3c+9C9HBjupnVaK1EckVTrvqys/NG6LNDViqSWwLBw5SVX8MErPkBry8Top1UmwXJZ+YaGw4QDX9NWWJeyZe9W7n/0vlc7xUl2zSV398kkXY2fcY1EGV5FOGUyKtXo8s1eNgSAnnnLNnqFIk1TCoWYpUuWMnXSjCNWhumafRI9w7tI9zyDEYsNVb6sgTtjGZ1zSDJCbe9aek2xq2vB+TcXSu1Xv1GC89YQRgb3SvfmB5DeDV4+GJJv/11ClOnX90KkMHEMnSuYuuQSKi2TFo/LBRiF+x66R/7f//1XvLxjHaYc0T61xTOuaTYULVsN/DrhGX1HOpQgdUu9VgeBcqVCsVBCgW+wrNWp12tY4ygVS5hSgbjk18/srsqeE8EnClg/+LFlcoX9Q/v5/s++T3VohC/86m/I8qXHqcNtEtRKh2fDX3ELoZqgQxBK/uwQSJODhU1TlCqHHhydPwq5M14oO472AJtIWNvYI8WGfgNxeX7lk0mNUG9UZMZw4hlbLiIoowPbrPP7N0QnYLPluUGYCRZx/jpk1dns2ugwbVsJYYH366rD+aoRjfXHpn5fB++j/5bI17Osoi+hiq0Q5XzMACTjNEx0y/Yt8vVv/wu/uP929o3so6WrgihI65lE1jPUmW2s0SGgTx1J1dspS+KIVES5UiGOfRw4MjhM6vzxaq2Iioa4FIek21cis+sMhODQJ3Mtk1vZ1r2dH/7ih2zeuoXf/eLvyLlnnHf4a69kqZnCZrbM4RsK/1kJwuDgIPc+dO+1t9x6C7sGdlFqK/hUMzxvuqBzqZxNU2zdP1OIj7WUUehI+z9VZr+aVcvJyQb/kgpJvZNT54wOtmzdwl/81V8wbdp0OeeMcw7qnA+bQgxB/qQrLrny2mWLl13/i7tv5/Z7bmPjzk2Ylphia4xLwSUpymVyE5U/Nrm1dThJ63zAqw1ElQIKYcQOs27XOtZvX88L65+js62Lk487iZWnnLFh8cLFrFh6/BdbKi3j5s19uHDO8bPbb5W//v/+mi37t1LqKlJpqQS3Ic/UZwUbT0/70nG2NtT7ayTVhFJcYu7U2UybPI1KoSUEIeI19sZ4NjtJvRuLgmKhyEh1mOHqEN393ezev5vhoSrKaCqtJaJilDOmaTWhpdjC8uXLD3tQx/MvPSf/8+//hgeefAhXTGmf0ubZhtS+iuEDITIaUZDUUtJ6gqSW+TMXMGPKDCrlCpVyhUKhQHtbO6VimWq9Rm9PDwMD/QxXR9i+exubd26l6kaIKhGllgJxHGFQpGGkOHjph1MKrCMuRKhYeGTtI9h/cPzBb/+BnH7y6RMi18kC9yy4aMSUjWqM97DWueXaeMI5x77uffLiSy+wc/dOnnnpGR5/+nH29e6lRpXWqT7xktQznCqLDMShtcYYRa1aZ2jvMGeeeAZXf/STzJ45Z8KCWF8Gz5bTjEmXUUFjSEBizYtbnufP/7//lrOXMjqQU3j9YwjUG4PHstcLJXbtmRXlGixYLg3Lq0A5DZc39RGeWaMNSTWhUmjlT/74j5k6acZEXZp/g0r7DOUWXSw9aR3Tvx7SxK8nOtOzqpCoQZJaYhlgZOcTYKJVkxdcsCqKD77EC1Cv9t/cs+kBkv3PgU1CNS5cJ8kiHV+NjOOIOAbpWMbkJe+htWP8E6B7HrxT/ttf/xmb922mZWqrd7+w4dkP+vQsoDKFiHqtxkh/laRqmdI2mRXHHUdLqYVSsUhHZwftbR0YEzEyMsTQ4BB9/X2M1HyTz/Y9O9i+ext1XUMXDcVyEWMMaWAVlCKwlRaloNRWJB1Jue2BX1BN61zzuWvkxONPUsaYfM87JEggLtzoL0n26L7qtQ8+BG8w8yrMsdEqMLH5Snaor32IUD6xaUiQXKY+zSsLGQN7MBId8Izx0IFhnCRYaSQwgm8M1aIRA3HR20/72CRbc8KxeXaNpFoncZ6wTFMbbr/QFB3YdgK7XSgWSdPEM8aJRep+7sJbVwFDZUaNXiOzYDBLdvI857Cwe+8u+fq3/oXv3vpdqnGdYmvJSyM9r+j3tjAALHMASWopI/1V7EjKovmLmbNkNpO7JtPa0kpHewflcoWRkWH2dx+gf6Cf1KaM1IbZ172Pzds347DELQXiYhzW2VEkjWda0FpRbiujlebx5x7nv/3VX/Cnf/Jf5YxTzzis9UWN/lsI1t2ofchZ7wDy0rqXeHD1g2zct4lia+zXGl86Q2tI6wmDPSPERHS1dzB5+lTaKu1opRgaGaK75wD7evdRS2qY2FBoKVFsKebEQy5V1eHzFLCpRUeGztmdbFy/kev/+nq+/c/fXnkwTbfjphFobWm94filJ9wwY+pMWbH0OO575D5uu/sXDO0ZpNhZxhRjSIIsJ1uEVXaJQ/NMzggJzvpGskiBMpqo6B/1AdtP7/5edj28i4dWP8z8mfO59PxLb5wzZ+6N5599/k3tre1fHK9zOhQ4cfz0Fz+VP//r/8bO/p20T2/3wzESlwckYT8ka/qJIkM9SRncN0ipUGLxrAUsWbSMOTNncdyyFcyfM5/21vY821ehLOk3F5dLP7TR1GpV+vr72LZjK69sfIWde3bxxNOr6R3qpTZcIyoadBRRG6kxd/pczlx51mGd79adW+X/fPXLPLDmQWhXlAoFL1Px0tegj88WYr+wjQxUaS92cMbJK5k+dTpnnX4WSxYtpbWllTiKvMQmirylmHOkaUKSJAwND/HS+pd4cu2TDA4Nsn33Dta+9DS1qE65rYSODOB7D3yjawjeUsEUNYXJBZ54YTV//5X/ze998ffklBNPHdfgI28IfxU7r/L7PBSbAcEUVG6ndqhwzjdV12rV63fs3nntth1b6e7uZv2m9Tz21CP0DfXTM9hD3dWJKjElXfJH5EICBDmDkZWQa0N10kHHRWddxCc/fDWnnnTq5RNpN5rdxypUeRRhkq7y9nSZ3lyhGBwZpLe/z1du8OXqjGWTEHRqpUJTpfUrS2AQUpfJAU3YPByRiTNeLLh8hc9OO4yOsvzCB1bKuzpFWpPWalQ3OUaqIxN2XV4PWhtau+YpWfweGdhWoLb/BZRLSHwE0titQmCWWqGQDDK07WHQhZunLjj/oJ11nE3Yv/H+Vcmep9BplbpkNqZ5Qc5fQydobShEGtu6gMmL3ktr52zVOKjxwUOP3y//9S//lB0DO+iY2emlfKkLpe+wSaLQRuOsY/DAEP37+jl5xcmceuIpLF6whHPOOIfO9k6iKMr/l9niWWtJ05R6vU49rfPK+pd56tmn2bhlA2tfWMvA0ADljnIjyHIOtMLmzKomLsXoEtz/xH2IE77061+S45efoLLq1CFB+RXESRqC3izwbeyj2RU42HfIK2ahApBXlxt/BHlMI7CcaBils8Mhu+Hy+DUk8AqHMSa/pmO5tpExay487wJaO9uxpGEddIFB9n0XRhs2bN/Arp5dqFih0kAaKS+bdSiM8mFMUYqcs/IcJndOplr1Q538upERTS6v4hYKxZwwcNZSiIocv2LFW/ZN5BIPgqwVNepzUkEWpA9bLlitVVf+4q5f8OM7fsKQGqZUKWMT32iu1CjpsPb3g01TRnqruKGU0048jaWLlnL2GeewYtkKujo6McYQmci75FhLktRJkoTUpvQP9rN1x1aefOYpduzazkNPPERfXz/ljgo6Vr4ZPmNfEC+VE0fcWiKaZnh+47P81d/+NX/+//yZLFmw9JBuyixBHC1ry+9wAXSQUSvLy1tfpmekB11UnlQRz8wmIzWG+0aQEcvZp57NkoVLmDtnLvPnLmDK5CkYbejr72Xn7p1s2b6FPfv2sH3XdtY88yTJUJ2WKV5WmFWMM8IkbztMLCY2TFk0hYfXPMRPb/vJ6k98eNWYz3dcRcDGGKZOnqrec+F7Vp184ik3L120hGdffJ7b77mNerFGub1AFMfY1C+kPstVmFDqyTbTbGPVEJgFlQfGCoWJDQkpB6oH6FnXzbb92yibMi++9MI1SxYvueaM085g5rRZR3yIlohw1/13yn//mxvYNbyX9pntnrG1XtOoMgYgLMwm8uzAwIFB0mHL5RdcxqIFi1h58umsWLqC1tY2KuXKF0uF4k1amzEtYE4c1lpOWH7CtRedd8n1A0MDPPLEw+zYt4Ndu3dx1wN30b2nF3GOacdPZ/7seYc8ZTJJE7734+9x35r7KE0pkuIlRN72Miy6YTNSSlEdrmEHUi488wLOXnkOl5x3KVMnTaGtrf2LpWLppjeTzWQNx/PnLrj2grMuvL6W1Ni2Yyv3PHwPT659kqdeeApTMRQqJe/kkWX/ymvpUicYrZE2eGjNA8T/EPMHv/8fZdmiZeN7k4TsTQXrT8k3qHAsTpDU4rRw1wN3sWHjeilXyrS3deTJTGpTr/2zfnEtFUpedhE2jVq9zvDwEEPDgwwNDdPf38+GLRvYvH0Tg9VB6lKnrmoIDld2FFXRJ4JBKpddm4yRQSuMUd6tYlj42FWf4OqPrOL4pSdcl00KnjDkVz9Lfn0i5PJavM4ZHT90y+RaY5U1oEsQz8Q63/xeq0VWTiFOfEleaRCDihTK+c3DGB1K6X7hzpkU8F7GUewTTwWlljbc4CC1Wm1CL83rQeuItskLVRRFsj+pYnvW5eXxVxF4ytvOJk4wyQCDW+5H66JMXXDOmDUc4iz7Nj0gtZ2PotJhUusXZT/Z0+UySyWhf0gr6sUZTFn8PtomLRh3L/4tOzbK9X9zA9t6tzN1bhcj9XpDk5wVQz2lSVJPGe4ZYlbnbD716au54LwLOfWEUymXK2taK21nvFUfjguDjBbMWXDtuWeef/2O3dt58LEHuPX2W3lh3YtErTGl1lJjswrRaLA4IK4UkILwwFMPUPlWhd/9jd+T+XPmH2Igkv8tn4Ld6F1RoZKQReRy0ExutraKAxVl7zlachJqZqpB1Ew4FGBUnmH4oDJUQTPXLSdoc3Aa/DgqrPnIVR/jkove46sTrlHds+Ezt9by9Vu+wa0P3hq80QUdKazNlnFfhdYmorPSyRd++QssnLuIJKn/m0FjmZQGXD4jxU8799XAro6uL77Z8StUDzlflOn+M9tOX85o6PIP4vq+BiLCk2ufXP29W79PX9pHsa3oe1MyGUnYx3WYB1AbrtO/r5950+dxyeUX86ErrmLpoqV0tHdeVy6Vb/AW143hWPn5hH+nNuW4JSuuOf+M82/c33OAU+47haefX8vP77qNytQKhUIEKruXVS7NSm1KXIjomN3OU+ue5stf/TL/5Y//nxvb2w6N2FU6+zwI27Tk0bXydnKoCPpsL8SeeHbWNzQnIwlaFOefej7HLVrOle+5kjmz51IuldeUiqXroii6U6FIbbqyntSvqdVr1wwND7F95zbufuBufvLzn7Bzz25aOyvErUXSWgouVNYDeYtAWksplwu0TC/zP/7mf/DBK6+6rFwc2748IV1+5VLlljkzyupTH/309ZddvP/aE5Yez/d+9j2ef+VZCi0lWie1UqjEpJnto3jNHUFPqoJ7imTZm7N4XaDKZSwKISpGuIJjSA/SN9zH13/wL5TjCuefdT7nnX2+XHjOhRPi/PFGuP+R++W//8+/YmvvVlqnt5NbJIlXlWUd1UqgWI5JhhN6d/dzzslnc+7Z5/LByz/IjGkzN1bKlauLheKaQ0lQtNLoSBNH8Q0tldYbpnRNYfrk6dckaf2anr6elScuP4G777+HO35xF5ViC5VS5ZC01cPV4VW33/OLm39854+pmhotUQVbdd7vNuhDtdZoDXEpZrh/hPqBOh+58pf4tc98nkXzF9/Z1tI2ZnY4GxDVWmm9obXSeoOIMGPqjK7lS5Z3v/jKS3ztG//I7ffdiZ4Exc6yb1YR5wM5UeG58VZ30mq587G7mfHdWXzp878lU6dMG5d7RJwjqdXDPTraGabBrFlxYKE8qcS//uibtLW2Ui5XaG/twDrv6mCtJanV/b9xVIol3zRoPNuQJAlDQ0MMDg9RG6mSpAmppIh2mGKELvprnzGb1iaNghngsF5/WtDEkaY6knBgSzflqJXf/Pw1fOSDH2P+7PkTPswGMh2nRiRsIkGDkAXx4gTRofwcmpgdfqCewgchXukKKphH+r4W3wQmwarNBgmCVYLCoDW4qiPMSEZnDV9hI80MAJRWpE6InQ/cnIqICoIV78t9NKBNRKVznupa/B7Z/Xwvhfp+UueTIs+2hSBcie+7QaNrffRtuodCS6d0TFvxlve7OMu+zQ/K4KZ7IBkJTJYK7jLZD5EnrgUDrtBB58JL6ZiyWOlx7nGxNuUf/vkfePqlp5m8aDL1xFf1tGifuKugn9aa4YERenf3cen5l3L1h1Zx6QXvobWl7aD8pDM2tKXSmq+jC+cu7F6xZEXXV/75qzy0+mGctXRO68QmqQ84wxqDEpLEEscG1er48S9+zNxZc/m1z3z+5o62jqsP9txD25QniXQWNIahkk5G/ZyjVq8hh2BjqY3GJSna+CQ3V7hJ5rUveSJwJGDDDB0X5C5C1m8w6nydP04n7k1e6dXQWjN96gw1dcq08CKv/QmhVq+vaiu231wfqVNq9SPQVJYEKY1yDqx/1iIiZk2fxazps9TrXZvcXYoGYTD6e42fef1H0olblLuHBXsqweSv62Ulfjpq6g69Irxp2yb5+i1f57mNz1LqKvtgHsl7CyCsyVqR1hw9O3tZPncpv/3F3+aicy9i5tQZ/2Z+0ZtVViITEUfxTS3llpsmT5rC7Bmzb96+a/uqGVNm8KM7fkR/3wDtk3xfja+OheTAOlKXIhpKU4r87L7bWDRv0TVf/PxvftGYRlIxFmTzarJKUdbLlRETjobtuLUJ4AdwpvWUgf2DxC5i1Sc+xaqrrmb+nPk97W3tk15vz4yiaE2pWPoi8MUpXVOYNX1W14qlx29YsXxF190P3MX3fvw9Wqd30D65jdpINVd3jOYO0sTRPrWDl559iR/+9Id3/PLHf3lMJzlhNh5KKdpa2q5rqbRc9yuf/Nyq5cuW3/zM82tZ+9yz3PvwPaQ6odRepFgpIlqjrcYmadiIgyOAHlUixAfJgVPzXe6pF0DVawkqglQ7Dox088M7f8wDjzzIg+c8yCUXXCIXnn3Bms6OrjMm0i9/87ZN8vc3/h/W7XqFUmcJyfTnWa1FeaYQrShVCtQHavRv7edTH/skn/r4p1ix9PgbKpXKdePd/KmUwvcntNzU3tbBpz786WtOXnHKjcsXHccJy0/IJQwHi/seuPfm//m//wc7hnZRaCmQVBOUs1ilRzEtQqEc4+qC7bV87AMf5be/8CUWL1h82I1nSikKcaFnStdUdc7KTjrbO2Ry12R+fvdPGdjXR9vUTpxN/YZove2dN2FwqEKEak/40e0/5qxTz+TKy6/04eJh3hsijem0Tvyi64816PrET6KxiaXc0cq+oX10V/eHypXJpSrO+cRQKYVT1n9PBExwSgiLnjjBaYcqgM8ctU8KRuooHXknDAmOG2GjVhpUFKGMIjKK3p19DO0f5sMf+AgXX3gxV1121Z1tre2XHzGXKkXjHtTglEOL+A0dFSzWDCL+83utxt43/xm8aaoL1zo4juSsZsOJSkLw7iUZLgRyCmWMtypDGsczKm6waeqTJS0YHPV6GIR0lKC0oW3yElVfeqXsf/5mKpFQT4NcD2g0tfu+H4fC1Lvp33AH2hSlbfKiN77ZRTiw5REZ2nIP1Aeoh+EvDgHncseqTAIXxwYbFWhfdCmTZp20WI+z9z7AD2/7gdzyg+8Rtxd8ZSuRwGa74MrhhcH1akrvjj6u/vAqfu0zn+eEZSdefSj2cq9FFEV0dUyadPF5ly7q6py04ZT7buNf/vUbJMN1iu0lasN10JI7C1krOEmJixFSdnz7e9/hnJXnrDpr5dkHLaXwSjUhJQS9KmvHC/tKuM+tdd7UgoML8CUw2YhDiEJQn+Vvwcs7VBDTND2kBOJg4ae9h34ARk3wdf5aZBW9NLX5WjBmDb7yAwnfCFHk7sQKSS1BQheCdeGKB/tUpfzwztQl1Ov1/HX/zXuRVbJf5zjGWArJ0oBMAaC8d7RnDFU4ZwepOzTCoVavLXrg4fu565E7iVq9OQdig/pM5VUToyPEWvp2DXDq8lP4o9//j1x49kXXVSqVGw7GLeq118loQ0dbx9WtLa383m/8nkydMoWbvnYTI70jVCaX8+orzmGtwikghSgWbNnyla9/hfnz58sH33dVUNf824Tp9e6NTOKmTbA/xYWJ6SG+DFN3I62xqcMYRX24zuC+QaZ1TmfVRz/BZz/xWWbPmK3GuhdkccvkrsmTful9H1506gmnbJjSOYX/dePfU6wUKZQL1Efq4ad1HhOkaUqhUqZ1Rgtf/l9f5lMf+9TYJGljOqrDgFaaSrlyy4XnXKTOWXnuym27tq1+z8WX8uTaJ7n3vnvYtX4XEgmV9gqlzjKRibz+PrHhoZYw2MGX5LObHeXZOC0Ol4YPNFLElQKqBH1JLz+6+wc8vvZRHn3i4pW/8snPybLFy9RhNTq9AZI04Vs3f5s1L62mZUaLb6Bx4UHMykv4G6zYUqQ+VKd7cy+f/eSv8vu/9fvMmDbjDT3+xxNaaVrKLTedduLpNy2av7g7juJbMheTgwlut2zfLN+6+dts2ruF1hmtOAs6sEpGK6zzDUtRHOMsDO4a5qr3fojf/63fZ8GcBeMunYqjmBOOO1H97m/+nhRKRb729a9Ra6lTbi0hzvrEyqqcrRXrKFUK7N+9j3/9wbc4btlxsmjBmwQ8Y4S3hM0YAZ3LdTyZ6jWemsizU6JIU/FSFK19ExPB6TQEs1p8Q6h1FlILNkIkDSXzzG8/lIsZxQiJZ/l00I3758Vg4hilFfWROgO7+0kH68zsmsUfXvfHvP/yDzB35tzDTrwO/qKpnJnLrlOI4IOrQgg+lNegZyVVlQ9C016vKw507BMCbQjTgEJPRGiEFEKw4AP8KHj+I4KKMn901Zg5QZac+c8lFkOqLJI6dKSI3mD65JGC0obJs05RaXVAel/+CeUYkkRIw1qDZOGR38isTan3b2bfyz+jcMovdxdbJk96vdfdv221DG65D6r91G2YoJqJjgMfmckpC9rgTETL/IuZPPfMq80422EC9PX3rP6Hf/wqAwzT2d5GWrfEOkKF+6LBkAp9e/q44pIr+P0v/geWLFgyLn7ZGZRSFAvFjStPPkMtmr9IDDE3/tONFFqLmEgj1mJ1Vqvz+jyXCG3T2tj0wia+8vWvsGjBIpk2dfpBrTUqVGUbbH1gGTNlUKhu6XAt/i0r/RYQTyo4cdlkkjD8K3shHdYmFWbcTHyAH0XeYY2gWc9mEJB7qTekS3kQPU77ila6RxGud4ijrWRuY9rbfjv/uaTWkSQTN59DKdVjtO4KHA2ZvHK0VCdvBD6ISsZorNuwbsPNP7qZRCW0VlqxqfUMvgoVQfHnrY2ie0c/S2cv4c//y59x5qlnjet+YbRhxtQZ6nNX/6pUh6r8r6/+nW9sbykihDkVTuOUD7rTNKXQEtHd38PX/vlrnHf2eRs6O7oWv16M90bJl68g432jRIU5HpZsCIuyAsZX3m3dMdQ7xLwZ87jmV6/hQ1d8iMldUw45nikWihuXLFimfuvXviTbtm/n1nt+zqwVM301OciuxHmCy4mlVk/pmNrJ5mc2c6D3gEzpemt1yhHbzY02mKJZs3j+YrV43mLee+Fl8qErPsRLr7zIS+te5oFH7mf31t3ooqHcGlNsa8VoHRqfvBWZUpDNi86ajFRo/hHlUC7CuQRtDIXWAoXWAvsG9/PNH36Tl9e/zK9/7tflonMuHhdGZzTuffBe+cGt30e146fjJX46YtaN7clXb5NUG6zTv6WPT6/6LP/hS/+eGdNmTkxJ4Q0g4ucOTO6cPCn38z6IkhbAvfffx8NPPkxliu9qd86XqCXIGDI4B4N7B7ng1PP4/d/+fRbOXThh56qVZu6seeo3P/+bYpTh69/9OrQUUUahrJ/Kmi3WonwjbufUNu69/26evvIjzJs7j/FYrLykPZu+rML4+BBmScYSAAayKCnzl/ZyFIMTHeRFNjDZEsgr349iCPITAGnMRsCJZ6IViFU4ozAFnTep1qtelzzSM8KJx53AB9/3QVaetpLzz7jgiMhx3uh6jbagVAacVUF+AEQKsdYP4Kmm1HpHsM4XjTMrvUj75F9HkWfcRMiMhbNAKKQQXuaD5NMVlRNvXRYWet886lOlbO6E1hGKIHcRb623cM4iZkw5cg46bwSlNNMWnqecrcvQpl8Qx5Jb8IlSOZOvEcQqEhzRwGb2vnJb14wVV90cl0ZJRkTo3vmMDGy6B1XroWa91ayGEFT4qpwKcqrIaJwuUJ57AVMXXHTdobr0vDmE7/zwOyvXb91A+9QWQKFEY60L2v/gcKSE4b4RZnbO4FdWfZYlCxaPa3A/GlprJndNUb/+uV+XV15+mdsevIPpx02lNpR6/3bXkIi51KGMZtL8Sfz41p/w8V/6OJdf+r6DXmt0ZqzgXN4cn8sAJVRXNPl9fLAIdzyeIg9fk1wIgmgVmPPX9HpMIJRR+X7vh5JJPoBKQbZ4jP/7Zj0+4BstCTadZKmbl0+YTFZ4GO/1lvuvSFdmzpGzDmE/8LMRwt6haFTvDgK9fT2rv3/r91nz3JNMWTA5VGrCN5WvFmlRxNrQt7+f9riTG/78Lznn9HMnZC9XSjGla4r6d5/5d7Jr/25uufW7RHGMjv0wKJUlHd7Bw1fDJ1d4ZuNzfP+nP1j0hc98YewxjWr8RcIemZsVKH//+R4NhUaTJillXeKjH/goH//QJ8bF0EUpxfRp09VnV31Wbrv9dob2+yZ+6/zsKGf8fqaVwdVSim1lqqbGvQ/dwyeuWvWWr3/Ea8y+yUQxY+oMNWPqDM487axrevp6bvzYhz/Ozl07WfP0Gm77xa1Uh6qYgqBbYlTkG2vF+gdcodAStN6RAhumXoYhQ8463IhDGUVcijEzDGteeoK9/+8envvAczf/2qc+3zN50uuzVweLoeGha277+W3s7t1F16IunM2aoPxUMqxnILTxrHa1u8ZHrvgIv/vF3z3iwT28OpM9WFmKUoqt27fIfQ/eywgjTCp3IS7Tq4onosUHsyYy1IfqnLTwBP7w3//hhAb3ozFnxlz1xS/8pjzx2Gqe2/4sM5ZOZyQZQYF32hDlh5U48TZo7TE3//QWVp5+hsyfe2hNcBky+0YXytqZREuROUIEnt1pH5CGIRm+oS/U4siYs6B3db7BS8TkLFoWsGYOA0p0zt5ba4kiQyqWJIGhvhH/vDhFZCNOXHAC7/3cezjvrPM5YdkJN7W2tL1pk9dEIxsOJoG5V04HGYIf4iai0Npbwx63/Djed/b7kOAcpcK18I3lCe3tnaGHweVNyZnkTYcGGOvS0POT5r+rlaKjs8u/brBbdEECYF1KqVjGGEOS1NHaUIxj2tramT1z3gQEtAcPrSOmLTz/8n22ekd12/0UopTEBvu/LDjAM+5OtLf3O/As+9aXV00/7gMrTVRaI+Lo3/eK9G+5F1XbR5L6iZk+D1Vhk8HLzBDiSIMpUpx5JlMXXnRnXJyYOQm79+6Un932c2pmhELUBjZLXsDvxA6FoV5PqffW+fAnP8y5Z59355GQT03pmqr+5I/+RNY8+TT7Nu9n6vxJ1KtJEJf5wXYKwdYtLR0V+tr7+fuv/D3nnHHOhq7Og5wNIISmU1+tysLKzD1bhUTOjQ7QxgoV1vBspgqZU0sYChYcA7JrfkRWCyE4XoV/ZMf0KsGKClW88U05sn4vbYIzTRbIB9tOpSSvAho1Ri/7N3mvt/iBHqNNl1/rPFmo82n1wXhAGzQHP+RMRNi8ZcvKW35wM63TWohiQ72WhOKTQ8T4nj7tLRtdn/Bf//y/cM7p56qJlDsDzJw2S33h05+XrVu2snbjU7ROb8mHRGWDtBCFWKFQMvRFw9x/3wN86qOfumaslunZneyFIioQBSHpClOus8biCMPQ4BDnnHQuqz6yivF0azTacNIJJ/OJD3+M7976XcqdLf44rEVpycfBZJygboHbfv6LYzTAf81N0VJuuaml3HLTnBlzSG3KBWdfIB+8/P3s3b+fu+67k6effZqBviHqqo4paKKiaQROzjfkOuVZB4eACrrdkAQgfjJh67Q29gzs5qvf+Cp79+3t+sMv/ZFMG4fmyseefPzGx555jGJnyXe0hylvhFIagclR2lDrH+GM48/gt675bebOnnf0oqqAg31ARYSnnn6Kh594iNauFs/Yi4AWJHQRK/GSKgEqVPjlT/wyJ684+Yie66xps9Qf/fEfya/+u1+lPlwjLkTUq8moLmcvYUmdo2VKC/fefw8vvvwCc2bNPixdtSD5wCaVMy2q4VEuLmyY/mva+ECfbKKd+HtWaQdK5/7WOtLgQrOT2LDZ5KcS4Mesi/hpeUqDUQY9orjk/Is58YQTWb5oGbNnzWHh3IVrOto6zhhvl5NDQTYOPttUUVmlSIHWaFyQJyjmT1vAZz/xKzcpVI8gXQo/tMYhXeLcokJcuEmQLvGsVxeonuxnsls90w87cYtAurJgqFgo3tD4vcbPOnGLjDZrlFI9TtwipVSPVnqjc25RsVA6JgJ8gCgu3zl5wYW3HHDJqvrux4lUnXqSDY4JimqlUc7bZ8Yqobr7afaZ8urJiy68Lhnpvb5vy8PY/u04bEjUfeLoJ+YqUKkPJLRCRUWKU09h0sKLKJQ7L5+IcxIR7rznLtZtXUdLVwWjtNehK3DiG6oVPjitDtRYeeKZfPyjq+hom5jjeT0sXbhc/fe//Eu5+lOfomtGO1ExJh2ue+ZPNQYfJbWEyfMn8cCDD7Jpy+ZFXZ0Hxy8p7aet2pD4qkyykQU9YaK3PYRGSxX+E628LBB8H0zYv7Kgajz6lMYKrX2zPCrIHp2/j7MVq8GoN2aOjBdyY4TRmVJYa51yiLM4bdDhsz34jGrsUEr1ZH1C5P8fBvcRHIW0Z5t98j12VGvVyx564iH29u1l+rQZWBvIAI2PrUKVQEeanp29nLDkRK66/KozwnGN52n+Wyg4btmKMy6/8LLVz697lqSaEhUKIRp3iAskKp7QbZ1UYduBrTy5ds2NF5570UHNRAo8WUhiQ8UmxG8aRRQb7HBKwRW44JwLmD9nwbif/JRJk9XF514i3/7ud7CJ9RO5U4u48BkHuaUTS6mjxIZ1Y1NCHr0usddBZCJmT5+t5syYQ5LUu04/+bTubTu3s279K9x7/71s3raZ/uE+EpOgCxH556IVYrPJYIRysgQPWnKWudheIo0tt9x6C8NDI/zpn/xp9+SuQ2fy60m964nVj7Nt71Y65nb4YRi564BqTO01ijSxFOpFLr/gMpYvWX7ELTzHA339fXc89ezT9FX7mTJrCjY0lEpge3CCRoiKhpHuKkunL+Gyiy87YpvCaJx/5vmTzjh1ZfdDzz/MgpPnkdRTdGDVCCV0F4ZgUVL84NYfcvYZ56zu6uw647DeOJOcBAaYnHEnLy9KCGILJg4/63LteKaBdfj71iUppFCMC364WckwMDzotfhB2uM330z/75ucxTqK5QKljg4+9fFPcsYpZ/V0tXdNOmLNswcDhd9UMhmIyp7loLtF4RKHcYbWyhtXHEazSm/099f/2Wz0+hu/LvybTW3MjixHCoVS+9Vd8y+QXnEk+58BhkhSm8trkFBdVN4SMHYjDO14jDQduV5sner+V1Au8QPiwn2klA66Zx9kaa3RcYlo8nF0LbiIUsvUCXu4a/XqZU88sZq+kT4mTe4I27mE5vWQdGiFdaBtxLlnns/S8ba9HQPec+Fl6orL3yf3PHk3806aR6J8qT9rbkcJaS2h1FbCVCL+6Vv/xKknnXpQzbaZ1DMbsJMx25IRFsp35RxKrCnhvyxoFgUuMPY5iRMScE8K+KR5IhFFEdlog2AtED59IbusBGcs76YzfoyyyqL50ddSBc+uXJev8lkiE+kslJ3R6P4qXy3XXqoVhoMqfXB2oQB79+294xu3fJP2Ge1oY6gn9VfZOotyGK2pV1OG9g7zh//vH3AwTlSHA4WiVCitef+V7+fBxx7g4ZcepW1KIeRT4VzFD9uxqSIuGnYc2M79DzzAuWeex1vZ4ELjvs9ZexUmFAc3Mt/74feG4YEqS2Yv5b2XvPew5w28HrQ2TJs6jc62TmoDVdqmtJHkBX0HGBx+5kexrcxw99hmsBxTAf5oxHGhZ8mCpWrx/CWcftLpN59/9vmrtu/czoOPPsgTa59g+74dVEdGcEVLXCpgjMI5HyWowD6IOHDBY98G+ULZUKTA92/9HksXLen6wud+/drWyqGVl3fu3tH90voX0CWNjgxpPaXR4C6+C12DiTTD3YOcseAMrrjiynHReh8NbN66+bJ7H7qXUkcZpYM9TU5tuMACaSKt0XXN+9935RG1KR2NQlzo+Y9/9Ifc8f73Ux2qERUi0rrNYhW/SQabtc7p7fz8Fz/nD3/nD1d2dXa91Uu/IZTy0iQJUjGVbcLhCngdPphIMdJTZ8XxxzNz6gwQqNVrxHEBY8LioUDjB5dpbZjcOYWO9nbiYoF7H7uXtc89TUtnGaNN0Pk2LPN0FDb7JCUVy8OPPsp7L7j82AzuA3JPfvLbiWz4nYJc6vSmrzFafvYGf3/9rx05ZnJCoRTFlsmqc9550ispbt8z4EZIXSPAF608+y2GJE0xaoCRXatxonDJiA/itIRkALwErNGIr6OYqGMRHfPOp9w+c0KJio1bNtyxYfsGTMnknuUquKgo33GIUorqYJU5U+ZwwXnnHfZU7kNBHMX85//7v/Dzi2+jPlj1FcNaveFGE9YBW0/onNnGD77/A/7qT//7ZaUxellLkPFlcras5Wb0XqckszE8+Gc8k81KNn1VZdUe/0jawGjjMk/zI+Cik993Lq/Ih1pCuKaSB79uAgJsX60I/ui+5OuZ3cyzN3xdJGv2nxg4J11pmoT3DHIkvyDm5IeEaat6jI54gr+fnnvpOdZvWsecU2aTJpZsqrhvyvc/G8cRvbu7mT19NuefecHBycrGAQvmLlTnnnWerHnhSVxi0bGBNA/N/fmIt0GuJTWefeE5tu3YJgvnNyTBb5j8hQTSZQlikIn6Wjh5D4qzDurCqSefxuL5i8dF2v16mDJtCkuXLuHZzc/RNtWvw2IJTcA+oXNJiilGwNj6J4+5SPO1B6yUoqOt4+qO5R0sW7ycE487US7fcjl333cXzzz/DJt3bWH/gQNUOsvExdgTyakLcgZyNj9oeLBiiYox5SlF/vFbX2Pu7LnXf/gDH7nhUHR0Gzdt5IUNL1FoKfj3TMMDGBqRlNZBtqIo2AKXXHgJc2bMedtGEgf2d7Nh43rKM8u4xGs9RXlWw5e0NCYypHVHZ9zBh6/6yFENnM469Sy1ZOEiObD7ANOXTiOppvliQLZ5JSmltjLbe3exYcsGFi9cfMgZulJ+aJv3S24sEJ4U8ayjNpq4GLN//35WvX8Vp590GlqbwFjrRuk5XLZM61kqligUioAwb8Zc/nbHAfYN7aE8uUjV1sksIvPNR2vQQo0a9z5wD1d/+Go5fvmKcR8+NB6QMNAjG+yRewAHKZWJMh39xBz7W92jb6fgXylNsW2aapl5uiQjveA2I0kNrxwM1UXXeG4FQbuRUAIOcgP3arWzBLljHBvizjm0zj2blq75k9Q4W/q+Fo89/jgvbX2FuLXgjzUL7kN1AbEYFTM8UGX27Nkct3TFUauqnLDsBLVi+XLZvWMnU5ZOQareBcrfOt6RJammtE6usPvlTWzdseWOZYuOG+ONJdjUolQW1uRl6lcrRERRLpXQ+uAZdqMNor2dsB8i12Av89KAtSRJksvcJhLWpmC9PaCX3RKSunD+2dA15wc7jieygN0rBsVfdydBuhGqjOEzmIj3f9WxOLuoVq0hqZd3KuXjCnGNz12cw6VjPwYRIUmSlT/42feJWwt+1kc9IZc7hMTUCUSFiNrgCB/9lV+jWBh/h6y3gjGGC8+/kB/8+Afsqm7HFEyQSYUeI4IldV3QBcNz655l9ZrVLJy/MH+NN6zM4oeapdbmLmv+62H/CTbK1joqcQvnnXMuhbgwIdUrpRSdHR3MmzeftZvW4gN48sF2hDkfDsGI5FLWt9qbjr3d/k0QRzGzZ85R551xvrrmV7/I//1H/5lf+9SvceHKC7B9lqGeIS/HibS301ONbN9LI3x516aWUluZ7toB/s9X/p7VTz1x0BSAiLBz5252791NXCqQDUkIXJk/jqBfqw3VmNE1k/df+f4JC1ImGtZa+gd6qdk6cbkQGCUXxisTZBZ+Om+tv8qKpccx/SDt4MYbcRzza1/4NQ5s787lXNlcgmxoi0293s2UDA88+gBpmh7y5uXZnCwsUjlr6oMn8rJfFEekwyknrziZ4xavUMsXLVfZn0sXLlPLFi5TSxf4/y1fdJxaunCZmjd7vpoxdYaaPnWGuuzCy+/8wqd/ncmVKaEZ3QDBCcaoUccAcUuBA9V93Pi1G9mweePE1ZIPEblDhP9XPrjKb+pBhgHeo/4QXCLejVDKUOmct7h19tlQmY42MTovDGXGmVku2Ggo1ooGK0jj70ogNhpTmUrLnPNom7L8DGMmZqPLkKYJWzZvoW+on7hgwmefLSeZS5V3UtJWMWf2HNpbOw5PXncY0FrziU98gr69AzhrPSMePNSzP1PrUJGh1FHkJz//yZhfu7GJSy5XCVKZ/E8J0Z9Phg8uwM8YXa0z7UtYt1T4rkDGGFprJ1JynsM7xASWUuuQnGZJqJdmNDwJJuCAGrJ3MoqwId1Rwa5XhWs3cRdEaFiYBlE8SOPOErxXe5bsjQVaaWq12rV33HEHlY4SaS31Rg+SyST9CyklOGup9lX55McOej7buOG4ZSuuXjxvCbX+KmmS+vVKZdcAf5GsUKwU6B48wLr166jXa4vG8tqNCozkn/JrB7qJOEqmxIJ58yfi9HK0tLTeOWPq9JyU9haZIbfOynSSp5b55/RmeFtGm1EUMWvGbHXqCaepT3/s0/yn//Cf+MzHPsMpi0+lZ3sP9ZG6D/IjHeRk2d0fblzn14iWjgqvbH+Ff/jaTfT09aw+mGOo1qqX7dm3m8QmGKPzjva8ESjUUZVWDPcOMXvGTA51VPmxgKGRoRtf2bQOVfQBala5VCo0fIWHwze81bn8fZdn3PVRxcc+/HHSIUt1sIqOsrJ+gyHPhhuVO0rce//9pGl62aG8z6vHcb+WNWgMKSE0L2YWqgfDDkvI5tvb2i9///s+wIcu/zBRtYBY8Y24qhEAKQFrxev2Ww13PXwn3//x9+gb6Lv5UM5vQhGaa7O/5lWPjEkKQaiTiWPK3mkwUXFj+7Tll7fMOgspdmGM8ZInjW/ayjTsYYfMWxbVq59aEcEAqthGec7ZtE078XITT7wOt2+wV/b37iMuRETGhPuhUZXNHmRbt7SXOzjr7LOOOnnyvvdcga076iN1L7XLkqVRx+2s0D65hZu/czD92SpMmM3mOmQbvWo8OkLDP/sQ0GADVSPAQBrxPr564l9/4hl8b2+bOUHR2FPD17JrO1HyHMhmZ0j2RUJryui2KpTSDVnlBMGTlRlBNbpqkyU84bkdw2Fk+9S+7n2r9u8/QLGlRFq3oz7zjFQR4iimXk0oRmWWLFz6upN6jwQqpcot5557DgUpktZS8mcqq6QoQHlyURcMG7duYO/+vRve6nWzpnElo1a87OPOmHPxq6MxMa0trRNyfhmKheINrZU2xJI/x6Of7/z6a/Xqm/BN8LYM8DNkfsTLlxynfuvzv8V//O0/4MqLrmR4zwgjvSN+wmH06uaT7Lo48ZPJil1Fnlj7OHfec/vKg3nvA90H7li/ZR1RMVgfZk1V+BKaDv9yqWBcxDlnn31YdlpHG319fdeseWYNcTkOmX4I6JWf/KbEL0KZRelZK88+2ocMwMzpM1VHaxvDfSNhQqnKNfHZ82FTR0tXhfXrNmCdPaj7IMNoa7VsJfbrTqYcDe84ai0Zq+PFa5MArTRTJ09VH/vQxzhp8ckM7hvEGC/vwYX7T6nc/ktHGlqF2++/nUcee2TVRJaUDxqBsH/1YqXCpQoBhoRN7hhIGN9OMHHpzs5Zp17dNvc80GUi459ThHwoUmNzC0NeRn0O3hpTISaiZd75dM0587ooHptu/HCxc9dONm/fTKlcIIoiGpazXqaRDT5yIkxum8qZK48aeZ9j5rRZtLW2MTxYDdOnG5uwt+sXXGoptZZ48YUXqSf1sQfKqsEgewmg1117fW5jWQls5EEH4JIx9arB4maq9/x/OTEy8U224Pd3n9oFeQqj1oCw7/jjbpB344aQRGbPhKaxjovOrH29Nnq8p8+PRtbYnFksZ71dOhykUipPfg4m0XjuxWfRkfID2kbHLv7zBaWIizEjvSOcsXIlcRSPiTGeKFx00UVMaptKWk391NmM0M56MUIOHZcLvLj+JbZu2zqm123sKaOqxRkRnL2+gkIcUyqWxvekRkFE0FpvjKPY74cuOFvhE2v/XPqNMqtljaX3420d4GfQSjN96gx11ulnT/qPv/OHfPLDnyQaiRjcP+AZUxNGU+Ysqv89K4KODYN2iJ/87Cf09o+dxd+7dw8vvvxikOd4LZ5ffBUo7YupSnCpo7XQykUXXDwh536kMDQ4xIYN6/3odWnYdKFBG3yvgVEgDuVg5vSZ1x3tYwavLV1xwgpG+ocxJhoVLAdrOaWw1ku2hoYGSZLkrc1l3wS5c0a2SGiF5FtTCPPDZp0xjmNlRrIgB/zmt2jBYvXLV/8y01tnMNw/QlQwgZEQUCpPMsUKpbYyu/t38s3vfoOX1r14zGhdMvlcNowrcyAi29icyqUjB1vxaAKiQuWWrjlnXN0y91xEldDKhKDF5QnUaNYuiyCySbhOGdoXXMSk+ed/MSpMjNf962HL1m2s37iRYqnop5pKIGfCcQk+oBEHHW0dTJ8244g3AL4WxUJhzdxFc6kN1hrPdri3s/VSnKLcWqZaG6G3v7d7rK+tIEhVyIMb8rVmFBt5CElwNkQrW1vy4F5eGyAcuWcvS2aU1r4BPM8+/Lqtw/FqnTXhj+/7j04aRPnQVoehar4PIP/2hK5JCtVjwr3UCPhorI+jGqvHUsHKjvXJp5/ExKPsN1XjPvAEgCKKDEM9Q3zw/R/0v3wUd425s+dd3tHaSVpNMJFG5wMgw3oQnodCKWLX7l3s27f/LV8zs2X2v9no+/J9Dt5uXWtPYhbieEIJ2rC39cRRHJ49f265BEmcj1dGJWNjSeTfEQF+dtMW4kLPssXL1Jd+40t88qOfRA0phnqGMJEJJb9R2tKsSUUgbi3w0qaXefCRh8bM3vb19rFz1y7iUiHP9keXerQG0RpxKeW4zMJ5i44Zz+xDQa1eo/tAN4Vi7K+bzoIt8QEDoI1BEGIdUy6Vj1gw8FY459yzqQ3UMdqM+ux9D4HD6/CjOMY6x+Dw4Ji0e2+MUYyAUmFwTGCZgnYzn2orWRlu7BvE6J+NoohLLrjkhqs/sgo9ZHDONxr55hxAeSmQc4JLU+L2mCeee4yvfv0rbN+57dgI8nOCsOG7jPJMpIhnPjPWsomDRLhkUaFyS+ecs3qcjmkMSNI5F5RFDY0Ey5NIWiuKXQuZsujS66LC2IbHjBe69/dw4EAPUSE46EimJsp6frxzmatbisUihbhwxBsAX4sojm856eQTqQ+lvoKnMwZfsoHCOOsoFGNUBN1jj+89wmwMPao3ZbSURpyEIO8gNfhZD4Y2jaAC8oCnEddnmv8jiYb0sJGANJxzjDb+Oo9zjC3SkEn4pVtABeW7qMa6lFcQJggKP5gRMmbIT131Uagf+pSpEsZg5pMd64svPo8pRGEfbDDXPpSR/JoPD9ZYsXzFv/n9I41SoXTnpK4u6qMYfF+Qlyw7AfEyneHqMMPDw2N63Zx4U42tSMJAsUbbj8pKcBN2fgBaqR4vpQzvExY9hf/o/bOoEZ1PZ3/L5/wdEeCPhtGGubPnqc9/9gt8+hOfoeTK1KtJnn35+M6GGrVnKqJCxIGB/Tz88MNjLkMlSUqtVsMU9Ci3lMYIbRfK2y5xmEJMS6Xl6HWpjAOstdTqNUwckWf9WeNeSJRMZLB1oVQoTWjZ8mCxdNlykmqKc9Z/urrBqBGOXSmIYkV3z4FDfyOVNXZL46KQsQEEiRA53TQekpO2lrbrrv7Y1ayYfxzd23sxUYQyfuS8DqSsOMFZh9KKlukVbrv3Z9zyw1vo6z/6enzvHKTzxRVofC5ZPVp07hDXDPQPAnlg5Ojf83yXkpR6Yv0AtUzyIg2XJ59n+VXMOUsUa2LjsGn1+iN96GmaeB/uSAfP1PANIcxMcKhYkdYscVzgSLLLb4Q4jm85ccWJpHWHTfyE5Fw+kDXuicUpiEuGHbu2jf3FVbbfy6tfL0QA6jADzWyWhsqDmcbr5s9lcPk6EpdaAGX81N6ctcwnyfqfcc75qsaEHFDDK0cHjbtf1jUG8yqScCJtMv2h+CqQNG6mcCze8cY5ixljdTP7mS1bNlNoKZJJSUX8HiHBzEBpSFKLSy2FYiEcxsROr32r427v7MDZbN/M7sys+uvvAh1c7NLUjul5yCvD4u/vPMgPa2TjbBuN/RMFpTRxFGGCLMzPLfNZRi7Jkuz+F941DP5roZVm3ux56pp/9xuce+q5DHePoCMTdLw6yCP8ZEAJC6TTwobNG9i9d/fYV0nlPVSd+NvNBa1g5kyhtMYGq6W3O5xz1Oo1/AMliHU4i/dGThvxbJJaSsXiUT7aV+P4447HVVMkEeJQ7s+YiowEQAQda/r6+w75fRR42YDyi5DOX1u9qnpUr9dQqaNYKIzD2cG82fPVH/z7P6CFFuojVYrlCOWcT2SVvy+tE5Jaioo0qlPzz7f8C2vWrl6V2nRcjuFQoY23kvWbS9hEXCYRCIzhKJa/iYODtfWu/RvvlcGt9+KSkSAlFLSToGEOtyd+U3POBxBGKawFN7id/S//mOrQ/iOWWXnHGYvFkqSWJLHemYZMeqax1nvAO2uptFSO1KG9KbTWG6dMmUbgUz07mlWngorbGD8vJS4WWbdh/Zhe1w+uEz+ZXXkGWTIz/FE9FEqr0NdzcBr8fJic8rItFVhR38OjMVoFOZTzQfcR0OB3tnegtSZ1FieWzCijEUv7huKkXm9IisYRfvq8ymcOKOurBhKoXWedt/I8AkFvNv8gq175uC+z7nSBrzL54MmxYOvm7VTaKmRT0SVfXz0xadDYugUrFGK/T+UE1VHC4qWLKBVKwX6cUG1sUEPWuXAuQrU68pY9bpmDjoQKgAR785w2R5A8qHfEcTyh5gJaa+I49oPmnMu3PZ1XzrSfeeCXlzHJ0t7+kefrIMvK5sycq95/+ZVMKU8iGa6FjmRvFJddIOX1AETliPVbN/DkU2P7DH1MGBadUEJ2ooLjh82kYRDGf7/dIU5I6w5JJZ+EKVj8LL8GG21T7ysLxw7bOn3KdGzd4iTFV6G901HmiiAo0tQhytHb33vY7+fX+yCBCJGTE4cTwShNal2o+o3PfSEinH/mBeq6//jH2H0JNrEo7Udd2zTcm6klTSxDgyNE5QLd1f381f/672zbvlWO7ufUkDCJkgZLlJUfXCi46Kwq0sRY4dJ614FND3YPbrkfW+v1jamRQQuIHtWwOkoyNrpEb52lVkux3S+w98WfUh85OKexQ0ZIuJ0I9XoSPOAza0+br+MIXnoWHzvjXIpx7IM+E2SLilwv7I+/4aqzd++eMb+uZ5O9F7aoUcYRo2KuzO7yUB5nl1p0ZPIkWonO5VroBqmfVSUnGuVyGZHQJ4duSB2VC9WLMM/B+jUVxm+/8XKloMkOUivfAhCGgUkmhQos/wRr8HWQZimddVXpMG1YIWKxwQkuSepjft3+/kF0qUDjI1WIDqXscN6C4KyiUmkBmHAG+60wY8Z0jDI+/h6lwMjvSSdofALm7VzHeD9ocMF0U4nKP/vGdbDeRlbpCZUBZg3VzgmpTf1QO+XjCCfO322ZiVY6tnN7+0eebwKtNRdfeAnHLzmBkYGq/2JYHPz6kC26fqDDvp59rF/3lu5K4WVcHshmuuFMvajAZ1phhDROjinJyqEgaxYTcejATovz03ozH20Co5ZVLI6VhkilvJ6YUU1E/nAzVt2zVkrUQS2Sr4esq1+bUEbMGKBQ2XZB4JwNcRoPKKWIoohVH776hrNPPZcDWw4QVwr+c3CefSILLJyQ1hLap7bz+NNP8Kd/9afsO7D36EbOKrOzDcXIYOeYJc/OyZGKK94xsGl1Zc/2x7uHtz+M1AdIE79BaMms8HRDXy1hakMeM2YzHBSpcySJI+1+gb2v3L4yrQ9dM+EHnx9XHnvg7wztmy5dxrD676fJ0a1CQfbce6ZerIxKlnQe2IOfImwig7PihziNAZk7l5+kCkq5PKzJqpEC4LzG/1COXWsdhvSFfSyb66J8hC8hqLLWIUdikm1gy1XGXrpMlkE+2ZbA1mZZznjuN5KvOZL3amVy78yTXqnAJE9kgK8Ig8cAAtMcPnHP6Wp00G3LQRxGZIxPVILUSJH1EPqF1jkha+4d9w7mQ0RmF+qc80GuAwON62HCTIiDes1ssgSIU2TD5PKHS4U96WAu7mEga/D1BxS+FhbELOEUCATYW+MdHeADTJ08VS2ctxDldL4Y+oDc5RZcgqAjQ2Lr9Pf3jynz01p7vVeY4po9Gk586VgphcMSa+P1z8dIsHuoMMZg4iif9pZB6+CDLw4XyuYqOraSmVq9hjYqzCoIyJ/qbEnwJenoMEfdNxpk8hf3i4TKsvBguebIva3HC20tbdf9yR//X8zvms9A9xBRuYzSKjQpNtw8bOoTz8nzJvPDn/yQm/7lRqq16iHZgx4u/MyaRhOy1mFMuPMBaRA7eP3vO0DqdiRgk+rK3h1PrR7Y9iBS7/UVI/EboxifTxkVeocETGAGJZAUuf9S0KAm1mJtSnXvWvZtvO/GpDZ47UQefxbUeQvALLDPElTy5uts/oM9hKB23I859N6kSeqJnXDtcp289muBU/56W+toOyhf7YxShCyk8StNI8LPJG4HK9HJjl9pE57DIDMMFbNcvqGy5/RgX/3gYa3NzzJLSSXcm6FonLOdE6GBf5X1pmTxVPiL9lX/7EvjLQ/6NwhsdcYoZwG3iOCyvYXG18f0klGMS11o2A4V7VxK6tddYzQm0vSFqvaE9xq8Ber1xJM9SoG4PCHNHgHf66YavSpjgEL5gaSZkxQSknEBrRHr/6qUQqsjYA+rNFoZQOekYOZqprNTOog+mHf8jqmV5rjjltNaasOJC1mgt96SYG0gOXvly1xuDMxqFEXEkfELes4+qlwC5CfxeV13YhNqY5ysdqwiiiJK5SJJYMskMAohZvRfwz9kzrkxP2BHAt09B0Kq32gkzB4QFUqv2eLZGsqRh4zApGQsQMPgrOESI8rfXxNR1Tlh2Qnqv/7nP0X1a1y10f8R3Fvzxj+bpJRbS0ya08XXvvk17r7/ztVH4zPLy+00biJh1AYbGuxyh50m3hTO1rsG9j6/emDL/bjh/aSpzZNyL7nI5B2C0YooKhIVK34Qlv+hwFqRBy+C80G0rVHb/QT7Nz98/UQH+dqMmq+BQuVSSIXSQjY1Oi5GpIdZdRsvOOcW7dm3G5QKz3YWggs6PHtaKSJjcNYybfqMMb+2IlQhX9uorzLNfPblQ3yGwweeOedoNEp040YIPxMmtk84g+8baENYL42VKVsBMqZTBS36uCNPalTjC6Ib61DehDzBa5JSPT75alyL7H2VZOx+w9xjrCgVi9gk9ftDNpRTjbJWFodSmqhg2Ll7l//+RJ/rW2B4ZDjsnf44XGbpy6jbVPzzEEdRSF7eGF4SE/4e9pjGgBAdZv14SbIxCo5EgE+jUpEltwQzBAklpIz2UmM4nnd8gA+wYMECKnGLH2sehgD5rJe8TJ0tIqkbm3YrKsQU4iK2boMXb2C8MgkICuVAR4q6rbNrz86xaX+OURSLBaZOnoytJUGjlgl18LZdXv2GMZpqdWTM5ecjgQ2bN6JjHSYOjypz5StDWNSco6tr0iG/j8qYgPylsw1CheSiUelRqAljRC698D2Tfu3Tv0rf1h4/0C02nn0LWs3MQtg6oW1aO7YM1//PG3juxWePfIQf2AmjMzeXsHdmsjel8smrTQb/zSHOMtyzpXtw+2PIyD5S54I+tyFrUIG1FyWUCgUqnbNpmXk6pnVa2OwDixU0zyoEe75C51D1Qaq7VtO9ffWEBfmC36CjyAQ5BHnjul9efSXMWW8LOzwyMhGHcdBI0/SyV9a/4iuY2YOeyzyCFAaN1gqbOObNmTf2F1fkPTt5D0JOo6h8rRlF8I79pUMA6ZnPhgTEYzQJpkhTCzLxAT54RtmTRvpV/W4hP/XX0zT6EcZLg9+ovvj1OdsrvFSoIQvyH23DZWgikGnwA9ec31Yg5K19QQY2lvUxu2MmTe7AJRZlsl2JPGnJ+zC0olCJ2bR507ie06Gip7sXm01FFBVKedlOG9xwnGB0RLFQ8ravb4lRCZxuuNVkJIfK96WJT27ypzmX33gLckfWn5Y5Ovn7YSw9Ee/oHTPT8XV1dVE0BSR1nsXUXgoAkFkj+U9TMobiLV+7pVJhUtck39CYBXHZ+yJk5cyoEFOXGs+98NyEnOORQktrK8uXLicdsWTMvQ43f9ZQLOIbtUZGRugb6DtmKPyHH3mYQqVEFJtco5pxa9n/nAjKKTraOw/rvbTRZEt+o8G/sRGTa0bVwe/EY0QhLvR8/rOf58KzLmCob4go9vKWoIYJG2c2PMYxeU4nW/Zt5i/++i94ZePLR/hzG5UEZV8ZtZaqUQt4M8B/Y4g4qoN7ZXD7Y7iBraTON1z6yxrueZWxQb4ip0udtM4+k84FF9E291xMeQqNGdyEIDXTG/v1NLEOlfQxvPNxenc9c32ajFw23ueiULS2VmirtJAmltBelhMo2UbnUt8AOTIyQq1+dCRmo5Gm6WXPP/8CUSF6tcSDjFTw/1lxOCfMmTVnzK/dsMfEEyshcciC7+zPQ67ChcjRjQqks40xOxWlNA2nkYmFDRaYQdnUGDIFjSTUOdA6D4jGq8KX6/4l298yJ69MNKTy2S9+BZ3AK5KRHKMrCSHwU6N+BidvyVhDIwlasmxJrj4g2Dg31Ff+eXNOKHcWeerJp/zbHMUKqoiwe9duXN5oHpLcMFsmm4WQWkccxRRLxTEer+Svnz1f2dfzfVwIk4snNrHNqwijKmYq/044KkVDJj2G03tH75jZg7Frz26GqoOYyLstSFgcdabxDKVT/5CYMd0YHR0dzJ87j7Sehg5rwghpaQS84UEZro/wyMOPTuzJTjDaWlrXHLdsBTYJojQk15T7+MFbuUXFmKqt8ujjjxzNw30VHn74UcodFVAKZ+2ogFKB8k1Ktm7RTtPW0nbI7yPiu98lXBulGtttxgJl8xHCfPHDPbU3xMzps9Qf/fs/4vRlpzHYPYiJDJExuSWoX7UsaZpibcqUBVO5+6G7uekrNzJSHf+g7Y2gtWroqyWTAGReETovUUrwfG7idSBCbWif9O94hKT7BZytZXaJeBZeQtXSR0txrNG6QGnGabTOOPm6YssU1Tnr1Bva559PXOnCaD89WDLpWr7BKKwEe8CRvfRve5SBfevvcDYZ91OaM3s2C+fOw9aSPA/Pgg9fUfAVKaM1w7UhDvQcODIOP2+Cer2+atOGTRQqcS4bySog2bwBnbloWWHq5Kljtt1zzjUkftmjEDTTKi97+cRtLKX716IhBXgNIy0h8AgRYP9APzZNJ1xu6p/3zATDJ6hZ6pkF2Bk3MN4uYN6W0jVYe/CWrF4W4Z1WFKM+44lbl0Sky4UhIN5pLBxTphLwP+QHT45hP8l+5pxzzqY2VEVe1R/oH7KsguonvJd4au1arB27BedEoFqrXrZz505MrHN70My2NEtGFQqxjtbWFlpa3lpqmxHA4gKxG2R/SJbU+iRShaL3oTxXB4vseKBhvzr6U3VhL1SoMUnT3tEBfobVT6xhX88+ShXv55qK80OPspKf0TgRXCqUisUxaaMnT5q8ZsnCpX6AkrU+aAvXW/LUyz8kTjueffZZhkaOgAPFBKFUKn9x3ux5oakpWIc5l9uG+Y3Hy0FsZPned79/6GzSOMI6y7bt2yi3F0nSNNh7+gVBGx9cmjiiOlCjtdxKuVg+5ImdIo56rQrZQsEowj4PVBshv/v/s/ffcXYd15Uv/q2qc86NHW43Gjk2mKNEgKRIiYqgJMvKEuiR5CybHIeZcZg35O/NvDe/z3sTyPF4xlEW6GzZCqQtyWNLY4lQDrQkQKLETAQSOXa88YSqen9UndtNigGhAZDQWRQEoNF9T6pTtWrvtde2Z27SFEJw1WVXjdz6/lup2xq9mR5hpJD95hkGazWZNsTtGC0s5bEyn/38Z/nc1n+670TqUBbkPPGLJX7yMra/sPdDSsalJ18MxZQvRqRJc8vkU18lOfJdsrRNkmX9hWkO7l4G0hH98tKXM7jqFVuDqH4XQFAauKOxauMdg6tvIKgMzBXe5nquXLphnHtYpjNM6wBTe++nPb3f2hfwnD5ZrFu7jkvWX0yWJH0fdCvyWOlcb4QgVMy0p3j0sUcW9PingtnmDNMz0wwsrs7VceXFkV7PLZSkM9umFEbUa/WNJ/rZTo5inj6H5IlAhM9yQCmKTomIGJ/xyQ0H+psS62Rd7tEbDh0+TJIu/IbumRDC9ZBxxDWXjNHf5Avji8PtHAFaKKJvjG5onfXlgRLrI7iu6ZYzLADOwvpmrW0YrX0DKk2eH86lOlaA1XmH3Rf+vJw03njdq+jN9shS03csyzPMeTBKa40MQw4eOkSn17nTn8+ZudAXwGM7HrvvwJFDBNXAyX+t51ku7eQd/ZwZwJo1a1mydMkJfa7pcxi3fgubZwbcfXAGKd5lSqkz6oOPz0pprR23sqZfJ5AHN5hXvH9CZjBn9oTPPay1HDl4hFQnzu/UN4yQIm9yZftRESkV1XrthHbkA7WBjSuXriTrZaRx6iYg6Y7Xj3ggMdpSHiqz5/Ae7v/2N7ec+Ss+M4iiaPuSRUsQBtIkc91SRa7nxfk+W4OwgtJgmYcffphmq3nOr/fb3/uW7SUdKoNlsiSZi/oAWIEUChVImpNNrr/xOsIovPdUj5Wn8kRfBjMv0Sfmxka/5foZnivDMJq6/prreceb3snMgVl6ndh5Xedt1i1+4YCk06M6Uqcddvj9LX/AN7799bM2k/dlXsxplRGu8Y61tu8CpE+wPuZHCUYnjWO7v3xreuS7ZHGLTNt50lRfNGcdLQiUIgoEwdiVjKx7LVF5+Ob5nxVE9bsGV1x7b3XZRmRYJVR5ZiWXJOQuKtbZJVqNnt7JsV1fodM6uqD9FBpDo2LFslVYnW/snm6NKHxrehkqplrTfOtb316wY58qvv6tr2ICy+BovS8FdPctlzRKhLAc3zfJDa+8nkCduH+/nGfnN5dTmYvgWmN9fcUpPgM71xnW4tx+3JtnfObRNbmamZo5o7ak+fl3Om2ssgQqr/fqT9qAnzNck4F+lH2hYKxtmHkkfv48PmcJzbydxYIe/oeQS4H6BaD9e/A0TUk/03EiuHDdRWAFaarnCsLziTiv5cCgIkWaxty/7Zu3w7mT6Xzxi1/k2OwxwnIw5/6T145AP5OV9lIuvfBS1qxa84LvQi7/dOtNP0VIXm+SZwX8FxFnuMFbzh+MMcx/kk+v77RzG/sTkAyd9wS/023fPjMzTRApb5PoY1LzGhoI5TppDtYHWbrsxHZ+QRCwatUqlowtIemlzk9V5O+bj3AL4xqIlCQT8SSf+cxnn9NN58VOXKSQjC0eY+WKlXRne/kM2y9CcaldiU4zqkNVjswc40vf+NI5z1j8wR/+PgNjVYTyqXHmuXJY77cOxNM93vbjbyMMwq2nfDAhXCGcU/70tasu9e3TyviviTnf8TOJ4aGG+Il3v4/X3vgapg/NukIiKfuTm0T0O+dZbagvqvPEgSfY8md3s/fA3rMyKPubHr/ACASuGjpvbuT/70X+jpxtWKs5uONzk9nh+9FphyTTntzPK5bFLViBdJZ3dmA1o+vfSFQdfdbRF5YHbxlafQPlxVcRBRFKiX42SnqJSJ4aMMYibYqefISDj28l6c3es1DXFgQh69atZbg+7ORzSvQ3zbiyAC+DE9jA8MSuHUzPTp5TI4M/+dM/YXBZvZ/d9IyQ3I4UAAmtoy3+5W2/xMlI9IScp7vPvbqZ+5L1EVhxiku6DNz6KGUevcy78OLnBwjLAVNT02eU4OcE8qFHHkSVVZ93Cb+xy7su94mombsXC0U+LbYxV4PgvpIXNLrffRabefLeMwW/hszVudGXkrh50wUmpZfPnSgG6wN3Dw0O0ml2kcE8Y4h5pFYgkEpRHorYcve5i9X14t6GBx98EC1TojD0NuQgMf0XQEhccXsmWTG2gsZw4wUfyvwSdfDyt3yJ9qqE3Fr6bC89Tjqu5qSSfhz80ObyBT/nPMcDD33/zsd3P05QDTwRBSGUJ/qy7yCg44xVS1Zy6SWXnvBnX3nFldyw4RX0WrFP37mJOE9pusYgznM8Goz41ve+xf3b7n/WRejFbgForWXd2nW84abX05vpIiwoP7n5dcxdb2ooVSJ6QY9Pf+rTL9gu+kzi0NED9vNbv8jI6kWkceocbqzop72wFhUI2jMdlFZcc+UG1Gl40wsBqt8N0m8k/D84zjWXWu8Xcp1hKKW4aP1F4ud+8udYt2Qt3akeKgwctbfSTx5O02cyR0rqS2psf3g7n/r7T55xe1cXmZ+LDCOsd3zx6WcjvBZ/XhSjANZqDjz+OasPfhXb6/Y3r3nx31xw0aKEIFSSLGzQWP9myoPLxPPtLkuVUdFY+2rE4DrKUYCSvviSfEPsU0BYMm0QNiM79n0OPvbZzUYnLxhVOlFct/FaLhm/BJ24uhmD9TW/PjruX6fKQIVHnniQr9//9XNmRbxrzw67ffsDLFo9ShInz3DT8haZUjpXKxHw+ps2nVxXTGshUOSdLecIfW6/6WU8uevHSUIFAVmsXWY212j0fwHGEtYiJqcmSM6wLam1li9+48tUR8pkie9Y681T5uQJfiN7itf7fJDI3Tmxy++ByNe6PGps+v80F7g5U8g31j6Dlkuv86CI9JH9kwkSRqXSXT+x+Rbax9oIJd26lW+g+3JSF/gZXd3ga1/5+jmTGH97+7e37di3g6juAg6WvBgctyZYQArSJGXZouVcesklJySznr8+583c8k2yQCCMJ/x58OksIM8euJiW6f/u6qfytu5z2YYXwgkzjBd7hPnZYIzhm9+8nycPPUVpsOJ3v8ZFT6XCWNfcSCBJ2ymrlq7mwvGL7jrRz1++dLm4ZP2l6E7iohrS7bz6KT3jXjxlBeWBiL3H9/LRj36MA4cPvORuphCC0caoeNmlVyO1IEt1f7A5kwHfThv3vlRHKnz3ge/yzW9/85xd6+99+PcxUUq5Xkanvk6iL0wWIAVBGDBzeJbrXnEdy5YsOz0CafHdafOIEgjltcyGfp2GIdeUnx0r0TAIufG6G7e+7eYfJ57okiYZQRT0I4wCRzwkErRFRRJb1nzyM3/Hl7/+5TMbFfVRCSHl3IJqc5cIr/8VjrgE6ryPR5wQHLm/z6YHvwxZQk/rp0k2XLTPjTWFoBQqTFBj+II3MjB2sXj+jaWbs8oDi8XwBTejgxGqlRAJc648fd7novtaa0pSIw5t56kH/9fkQl3nmlXjYnzlekySK8wFUjiCo63r5mq0oVSNONY8yle++hWa7dlzEmr8z3f+Z2Q1oDZYJYszL3HJ9cy+cVApoH28zStf9UoGB4bWn9QBhC/WVaJfbOtSGbZfsJ8TlFMhI0GgSHpdF+AQfeoDuGipNoZSpUSr3SKOe5xJXcrBowft97//AwbHBuj14jn5kJdNSESf8M5tRhaQo/j7a3wHW+tD6K4BkfeU8GQ/yzLiOF6Y4z7HubgHPtcTQorcOShv0OTnzhPsbgoQhdHu97/n/djY0G52CcoRfYtvwVzXWG0YWDxE1/T4m3s+ctbfrTRLue/z93F4+hBhNXASa+lVGEL40I8gLAXErZgrLriC6zZe7374BG5Hvt73g70IrNBuGcJ6itMfXwsWvHh2+MyEkvMkq34O8XVoc83ITmysn8SKael2O5tfTP7mL4TtD263n/vy51ADAaVyyd8sXzTm05BKue59OtasWbuGerV+x4l+fqACXvnKG7l0/WV0ZntuFyxzT9q5KK7JDFJJSsMRW7+ylc/d9znS7MwXKi00lFRc/fKXsfGa6+g0e3PeydKnLb13tjWGSr3MoYnDfPxjHz+rriw5vvvQdvvxj3+M0fUN5/frJ8Vc7SGEIAgkWZLSnezwM+//aRrDp2GC7+F07X6ifGaHaz955n7jZ7NodGhw+Ob3/cQHeM2Nr2X28Azg7cV8ut+AI0/GojNLtVHmaPswv/+h3+M73/3OguqrnwYxN8nmb0wehTbWIAI/ARedbAEXoDi048s23f9lpE7pptbNOXPJIf88netKGAZoWWJgfBONZS97AXKfw73X9ZFx0bjkHaS2RL0cuDnT4FLkPqKfN33MMk0kwB78Jrt+8Gl7Mnrg50KgQt7y5jezYvFK18PEy4WstwQ0vnYqjBS1Rpmv3v9lvnH/1289m8Eoay1f+uYX7Mc+8glWXr6UNEnQqbe5sbIfgZNSYLWlebjNr/3yr5/wWJ6r17EY7bX2SIzN1X9zZbG5NJRT0AqXaxWyxDdFy6OW1s9fwjmXhKUQAtjx1A7SM8QDrLV89J6PMjF7nCBSzoZa5j7w+WkZwLtEnQFnLSnklEBiMzuXaZW5SsL10rGAUIo0S2k2Zzkti9LngfA++MLO6cKdvFP261CsMfPNbU/sc4Vg/boLdr/7He9g9sCMq81SYt6+TaAt2Mzp4RavX8QffXgLzVbzrBXbWmv5xj9/w37l219B1hQycJ2LBa5mwGV5DYQuEy0SwaUXXcbY6JgQT9ukPg/8ZsbOa1zWz85I4d8HH2w6wy46OTfJs1P92hPwjSrnmlY6e9AX/swTXjGb7daW//6Hv33P7/3x79gjxw7b2ebslhcr2bfWMj07te3zWz/Hw7sfYXCs7nZkmbt7AoGQFmkEYRiQdlPWLlvLW9/y4ycdwb3m6g23XH/NDaQzKSYxyEDOTbxWIw1YNDa1VAYrpEHMX/7NX/DFr37BJi+x7rbWWi5Yd+HGmza8EtvWZGnmhp92g1PlGjZtCcOA2liVr33rq/zt3997XxyfPZ/qYxPH7O/8we+QlTS1oTpJN0NKRd74XngdulSKmaOzjK9ex8sufxlhGJ7WC2yh7wJj6K/A/YhPHiUIRO5McnaxdtU68au3/iqXr7uC6UNT6CzrF08qvL+uP2dtLQPLBnh0zyP8yV/ezc4nd9gz5awjYC4SZ+fETdLrjXNXA3EGFvOXEoxOOfrU/TbZ/3VE1iXON67kvtD48L1Egst4yJDamlfTWLHxZqnCEzzSnDHm8JLLxNDF7yaTVUpR6NL2wn0HxrdPF06j3YljIikxB77BwZ1fsTo7fbnODdfdeMel45eSNGN3XkIgAsC4DSnSbQQrg2UOTx/io/f8DY/teMSeLWngU/uftP/vf/5PDK0dYnhsgLSbuq7APsvhiIEL+EwdmuYNr30d177suu0nus70N79Seuc37+KCI/p5JFv4mp5T1YNfccVlxLMuMu9cGK3vGeObKxmnyR9cOsjH//YTtFqtBbcl1Uaz/fvfsX/7yb+lvrSGzSyBUCDzc+JpEes8UJNjwXzwhUD5mgcXWMhFG278OYchi1SCOEuYnJzoz1kLDYttWKsh79rqCyMsc5qlXEZyMse31jI4MLj+PW99D7pt6Mx0CKOwr0rPj+5ktxljqxdxYPIgv/0H//32sxWwe2rfU/YjH/8Ieyf2EdZKvl4sD565pmMGSVCKiFsxV11wJW99y4+f3EH6kXIvU/XyP+OTY64hqnHZHGvOgj1svomfc8vJJTlzvTXy+r0F7GT7tW9+9daPfOIjfOhPPsT/+V/+Pf/Pb/3HW7/27a/Zo8eP2jOt0z0ZGGuYnJ6c/MznP7Phs1/4LJXhCCEtWZIxt+tzaT5VEmAN8fEer7zulVx1+dUnlzYFqpXqve9+x7u4dM3FdKZaWJwURGuNwGKle2V0orGJprZ4gMf3Pc5/+53/xlfv/+qucxHdzuG0jCdO2oQQlKLS9te8+jVcsf4y0lbsCpStxUpnNyUEZCYjTTJKQyUmzSR/8Kd/yD9+7h+3nY1rnZqZ2vbhj3yYbTu2UVtcJUu0d1rwfrf5xCghSzPSmYyf/6mfY82atSecuXluzOmUZT7p5j7VvjDKGL8JzAvazjDmR1qEEFxz1YaRd7z5HYRJRNyOkUqhlEJKhcFZcxljSHopSZZRWlTmi/d/iT/+yz/m4OEDCx7Jz9PCefTe+OyaS4bL/GVFW3dOP6rQWTx+fN8229n3NWQ2S6zdJszmftDzMh9YQygsYVSmtupGGqtuuFeFlZMoHhfM1+iPrHiZqI6/mZ6NCAM5J0P0RN+ZFwgyIegmKeVAM7P7yxzY9Y3JLIvHT2fMVCv1u37553+RlUPL6Uy2KVdCSlGIUMIX/UI3TsgsDCwe4Jvbv8kf3v2HPL7jMXumvbuPThy1//33fpvvPfIASy4Zo9dNSFPtg8oWiUUpQVSO6LV6yFjywff/AgMDAydsjwkuA5BlGTrTGB9dFNKReuycP/rpJE1+/Vf+Da0jHUyaEoQKmWeEPL8w2pL2MiqNCl//5td4YtcTGxYyYp1lGY/vfMz+0Z98iCPdI0QDJaxwVsKZtwzMiZjzqXdr/ZmQOUopiaLIkyqXfRdSuEaB2qAxGJOBsDS7szz++I4FP4cc/aym/3v/XfKR3n7VcSDQJxFwFUIQqID1a9dzycUX0zraJAgkYaAgl4Zoi9GaLDWkWUpltMxff/xv+PRnP31fnMRnLGBnrKHT7Wz+wpe28pX7v0xQlyCMq/eBvmRTSIEKlMtutOGmV7ya9WvWn/Ci6saP7mdebP+m5uTaOUcZozHaYM2Zb3QllSQIJFJJv/lwMiyXxfHRfVyA8rRddPLBlKRJ45N//0mSUka0pMxXH/wa9279FHf+zn/lzt/9r3zp61/cdfDwQZukSeNcep9rrdmxe4f9xKc+0fjwX36Yg9MHKFVLmMxitQHh25779u2qJJk9OsvaRWv52Z/6WUpR6eQKnzxedtXLN9782puxLUHSjpEq3/VLjPcStsKSZhqUZXjVMA/vepjf+v3/zhe+9oX7JqaOnzkJxDzMfzbdXmfzk3t32+OTx0/qwEIILr/0iltef9MbUIkk7ibuevPiI/89znIN6mM19k3u4w//9ENs/crW+1rtM9Te3lqOTR6zf/GxP9tw7/++FyoW5TvXCuk8lY3V4LW7Apg93OTll7+c1930emrV2l2nGwESCJRUeTpv3te9nAHrjt9vOX/mCf4zjxGF0dS73/5u3vz6N5G13LkI6SibUMJvhtzPJN0UWVYwAJ/8x0/y+S9+nk63s6CFVq5ozHsxC99TAebuWN4gCNG3HvzRgQ8OZPH4xIHv72rt/ToynnDN1IyP5vmgTv6UJYIokISlKuWlGxla/crdYXnwltM5CyEkoys3bBy54I3IqE6g5FwhmN9YGCxWQgZ044wgnWF27zeYOPjQLqPT01oYr75io7j5pjcQTyTEvYQgVK6ng/LSQG3QmXE64kHFZ7b+b+7+8y08tuPRM0byDx05ZD/0px/i05/5e0bWDYOApJf1JTNSOk208g4lvamY97/7/Wx82bW7T8Ye00GAsWSe5OZvxFzCzdNAeepF6Buu3CjKQYXWTMdJccA/Yyf3ssJgUkNQCqBm+a3f/S0OHzm8IItWnMTjDz32oN3yV1v42gNfp7q4QpLEPmpqUf145rwGRH4uN1r33U4Wag0VQlAqlVyEWBsvz/EzkpcuGev90yN46qmnyE5ho3Ei5yuE3C1V0Nf8Q57xtLiRZbxtrDyl+XHlilW3fPCnfo6KrNCZ7TrnIuHIrdYWkxmEgaSXMjAyQFpK+JOP/Clf+NrWbZNTC+9aZa2l2Wrec9+X77vnrz/518RBTFAOMd4bnrlRjwgEQaToTna5ev1VvOtt7zwlk4z8fuY21lI47X2/q7POm3qeaQ1+LlF1UrC834LLmvpzk94pS3D6BD8fUA8++uDk408+jookYSmgNlylsWyIvTN7+czX/je//aHf5vf/5Pf4yje/MvmDh79v9x7ca3tnUZIBLnL7re3fsnf9zzv5s7/5Uw7NHqS2qI6Vot9KOlfJGWsJI0U8m6InLZvfcwsXrb/4lNlWOSpv/4lb/gU3bLiBztEOOnVpWut3mSbXT/mnFZRDhlc1eHDHQ/y33/1vfPTv/oYHH33QJunCOVA8G6y1JGnSeHTHo/a+L3/+nt/6/f/GN779jZP+nGqleu+73/luXrXhJuIp5yCklMRVohtHyiw+Si0ZGBtg16Fd/M4f/U/+4XP/687Dxw4/Te5xspvCZ35/nMTjO5/aaf/iY3/GX97zl7TTJv2ezsa6dK6wGM/spZR0p7s0Sg3e9973M75u/c3PfqSThBD9zd0cAfIe3j5SbZF9D197lppJPRNLx5aJX/uVX2PDJdeQNtM+CXH2mZJc8SqswGaGeqNKVsq4+y//mPu/c/+CSvPyKFT+boo8KkweSfEpSyEoRdGCHfdMY2ECHQKjM2aP79rV2v/PyN5RjM76utD8e/oLv+OUBFGZaMnVDKy6kajcWH9C1WYvABWUt4+uuvbe6rJrUaUBokD1M1D5lQovFXER1wwVTzC9+2tMH9s5qU+j222gQn7+pz7IKzfeyNT+GV9o56J3MLfRsdZSHSyjhuAfPv+P/O6Hf4fv/mCbTdKFyzD34t6GnU/ttB/+yw/z0U99nPKiEpWBClknndfZ1G+ahbMZnD3a4pLxS3jP297N8ODwSWeJnXOLv9Z8++tiBcwfCn13sFNAoAI2vfH1TB6cdvUC/YZ4vrxZeFKRGYZXNPjy/V/mQ3/6IQ4dPXhKAz1v1DM9O33f17/9tV1b/urDfP6bn4eaazzo9O/4TYuccxzzkhThC0+NMf0BuJABk8GhQQJC576Wfz5A7pKHs+gMqgF7Du1h957dp3YfXmie8FkqkUfVxZxUw/ouirnt8anMOZVy5d6bX/tG3vamtxJPJa5eMHBrlBK5HAhMZhHSUhutsefYU/z2H/4P/vqevx7fe2CvXah6QmMMe/bvsZ/+zKc3//aHfpudh3ZRHam545t549B3OA8iRTwTMyAG+JkP/DRrVqw9qQHgpNp9sky/7mSeo5sXqOUGLWdeouPXvb5cVVjffT7/2lwGhxPYcLxgKCFJk8an/v6TzHSnCCNFlmRI6dIIUS3CVmH/7H4Of/kQ2x/aTr1a56L1F/OKl1+/bfHYEgbqAyxbuoyh+pDwbbTnLiYvHDmVG2EtcRJvmJya2LZ3/16+94Pv8dkvfpYfPPJ9SkMlNzCM1yrNszmyQBAGaGOY3DXFu37sXbzrHe/u+9yeKtatXid+8YO/aJ/a+yT7ju+jsWLEpfe0xeQeur7w1mpLWA4YWjHIzkM7+LOP/hlf+fpX+Nn3/+zkksVLWbtqLSPDo+J0LBvnw1rLdHN62979ezYcOHSQez79Cfbsf5Indz7FxRddfEqft3bVOvGBn/hJu2P3Lg5MHmRgSc1Ff7VPZ5q80EwQhJLaWIWdB5/g9+7+Pfbs38NNr7jJXnHpFVuHBoZv7o/pEz4BvO7XcGziqN3+/e3c95XP8+X7v0SHNuVK2btsWIR1Ub6+j3EgSTsJJV3iJze/nze94U1UyicjX3huCOH6I7hzFHPnidfGuv+Ry83PVrfYZ8MF6y4Sv/DzH7T/v//7/6QXdKgO1iDJsDKfTF1UyBpLlmiGlg6x/8m9/MGWP2D9uvV23ep1C7Ka5lrl/Kb0C7dNXg7vI6JKUq6U+1GvF5Nd5lxUdQ4Locc1RtOeOWBn938H2z7gOjX6ztFzTG5ONRsIiQwi5PCFDKy8gXJ98akzvmdBUBq4ZWjlddbqmPjYDwhth9ga11MCXJQRPPGyCDJscy8Tu74MYIfG1q8PglPLkq5Ytlb8u9/4t/b4fzjGnkN7GFw+5AxkpKurmWvxDtXhCh26fO6rn+f4xFE++NO/uOviCy5mzap1IgxOtA7h6euT1prDxw7Z7z34XbZ+fStf+MaXoG6olEvOXjZP7du5jZYIFJ3ZLqOVET74gQ9y2cWX33I6heKO6M7rkj33L94j/vS2lb/yy7/KP77rf7uaJaWcc4cU/r764JgBFSoGVw7wN3/3N0Qlxbt//L32gvEL159MBjzN0sahIwcnP//lz/MP9/0Duw/txJaNj5z3t/s+Mu9tUfNr9lm+3HZUG/2s7+DpYPXa1SweW8JUMkkY4Yu6pYvsat0nnaocsOvgTv7u0/dy68/9y8nRxujzGjXMn7+sl2wqqZ5zPrPWNpxNYv4F/PsmmNcmHbxBwslCCMGSsSXive94j92xawcP7X2I2lgNETiNuyu4cZkCrUGpgLBu2XVoJ3/+iT/j8NFDvPH1b7RXXnbVVGOoMXIy4zt/v4w1HJ84Zh/b8Tifue8zfPEbX+Rw8zD1RVXwmdt8fnF8PHfNSeke6fL+n3wfr3nla+86lXdrLicyL/tlc0cq3/TNb6bOtIuOzYNZ5OubyIn83MZe4J611Sd0Pi9I8B9+/OHJ7Q99F1ULAOVTB4YkdelCJRVBOUAbzZ7JPZgjhh37dvCtB/6ZemWAkaEG11y9gZVLVtiB2gDlUolavc7o6CKGB4e3VivVW5RSrlL8WQZ5rhPXxtBqt7ZNTB3fMDk9SbPZZGJygkcff5TvfP87HJ85zvHWBNXFVYIodNENm9+oObcH5/dqOb53ktfe+Dr+7W/8WxaPLj7tmUEIySuuveGWn/mpn7nnj//yj5k8Pkl9rO52/z6KnHvFYy0ms8hAMrh0kFa3xf3f/2cOHzvM0mVLecXLX8GlF11mxxaNsXTxUsYWLb65HJW3Pj+pmXvZtdZ04+7tR48fvfPo0SM0W012PLmDb3zrGxyZPsaeA3tIdQ8TmlPyqRfCRQ1ecd2Nd3zgJz5w52//wf+keazN0JJBTOYt7Gxe+OcYbhAo6mN1Ds8c4qOf/ihf+eZXeccb37bp4gsvsUuXLmX50uVb67WBm1/Iv7YX9zZMTk9ua3WaPLnnKR548Ht87ov/xNHpw6RBRnmwgtEWaaDfESdPvQWQ9TJsy/Lm172Jze+6hdHGszf8ORWInKDmBVHuTZ2TUPiMjvteTmlCXki87lWvv+s9b3/P7X/4lx+ifHkVqaQrLsonFO8skBcOj6xq8MCO7/HX93yE3/jl37i9Vq2fsKXsc6HfcluIvuOf6b+v0kdU3Jibak+x86kdtlatEgRhHt93nf+8jd7Txo9/540nCIEK+l/La7W01t7lRPWdTQQiL6rqT7jzN9v9xbnftt5rJIXTErfas9SrdZYsXn6CrjXPfl967Qk7tfefMTNPgE6c5j7P2ZIXRzuJjBKuUy31ldRX3kBlaKUQYmECBHPXLSnVxsTAiuusSTsw+TjaxmSZ34aJ/jLk9eEgycimdnJkp0UG0a7G2AWn/L69/KprR37tV//15L/793fQnGjRGBtCo0G7rKyYR3gqQxVkmPC9Jx7gt/7ot7jiwit40+vfZJctXc7qlasZHmyMBCqY6jezeQby59tut7fsPfDUrfsP7Oc7D3yHr33naxybPYIuZ0QydNJPX1TvzTCdNjhUdDsxFV3m/Zvfz82ve+NUtVI95S7ZQoBUCoGZIyUS33Nl7hpOR8b2ig033LJ29Zp7Zo7M0lgxjE41yoIWuv8eAJjUUq6XaKdtPvrJj7Njxy7e+ua37lqzejWrV65hbGRMBM/YSGmjieN480xz+p49e/dw6PAhHnjkAT7/jc8z1Z4krAdEstTfLCadmCgs9ZuG9eOavojcvXNz7/9JB4leABdecCFrV65lYvcxF7U33sp3foDBWoJQkYiEv/+nv2doaLix6bU321UrVt1cLpe3zt9w5MRea027277n0JGDm48cPcyK5StZu3LtD92v+RByXgajv5UR/QCmAG9RffI3wFpLEARcffnVt/3M+356y+98+Hc5OHGQ+qI61lhMpuekIsZ9v4oC6ovqzLZn+futf89Djz3Epldvalx6yWV21YpVjC0amxoeGB55vgClMYbZ1sy2Pfv2bDh6/Cjf/f53+dLXv8T+4wdoZ23qIzWMdpN//pwRLtATRAFJO2HyqUk2v/U9fPCnf4F6deCka+jm3n3xtOyXIS+q9u9avl6caZvMeZmo/H2ey47i51eR/wVOwNXneQm+MYYvfGkrR6YPEw2V6PUSt5DiHGKczMA9dCkVQSVAVN2O62j7CIebRxGHLY/v30FVRSgREAjF0MAwq1asYsWylZvGFo1NVioVoigkCCICv9CmOsMYTZIkWGvoJQlHjhxm91O72H9oP61uizjtMdOapW06hKWI8kCFfqsGn27JJ0OL6Hdsm9g/ydUXXs0d/8cdXLD21BecZ6Jart67+Z23EEQh//m3/jMzssXw2BAyzdC5/1jOLACr3QYpGghRpZB9UweYFTPs/d97qX6xzkitwcUXXMQlF116X2NomHKlQikqIyV9V5hu3CFJEow2RKWINE1pdzpMT0/y2I7HeHLvkzS7Taabs3SSFrYkiYYjZCzRIkWdIgkQQlCv1u/a/K5b7jw+Ocndf343TdlkaPEgGFdgrLV25DonuUpSG6nS63Z55MmHmfnUFPVSnXWrxrnq8is3LVu63FarNSqVMuVSmTAMkUKSZRmdTodur8fho4fY/dSTTM5M8NCjDzLbazLTmaJUjyhFpTyf6V8QibEueh9EAWmSEE+l3HjVDbxv8/tZvWK1WMhIsM0ty4QXuXgpTj4mJXkk303W59oqtV4duOO2D/7L2x9+/GG+8cDXGVs3hlR+MrVzmQYhJSbTqEAxsKzGx//+46xavurOn3nfz5523UIunuvbgVncBim3Ksu/Q1ke2PFdPvQXH2KoPkgUlfyiY0l1ik4zgiAkCsM5RxnmSDwWojDqk3Mp3YIVxz200UTlMoFS/QnUGF/Y6DcO5Siiv4RKV3SY6YxMZ0ihfBTOPdP9e/Yzvm4Nv/GrdxCGp0bwjcloTz1FNvUIMuv5+QM3doT1QQNvb4pwksDyCAMrX0F9ZP16KU88Un0yEFJRGVwu9Irr7XQySzC9x8kgtQDjN7fM1VEIAYFN6U3vpjtzgMbYBad87CAIp974urfcsecX99z5W3/0P2nKNpXhypzlhb9FxpPeqBpSG6hwcOYAR791jId3PcLoQINrXraRtavWTtarNUpRRBBEKOkK25I0JU1SenEPYw1Hjh9m2/e3s+/QPqbak3R1l6gSEBjleoFA37Yuj3Jba139SjfgLW94K+94y7sYGR45LQveXO4DqSd7tl/kjHSbTJM3jDtFVMvVe2/74G38x//y/6c+UiMsh06DTT5n2b5CAAO1oRq9Vsw3Hvg6O/fuYKwxxjVXXcOll1xmBwYGUUpiMrf5juOYmZlp9h/Zz/cefICJmUla8Sw90aE8XMYa444VCHrthCVDS5huzXh9uQKjmWt2l+/T7dM28AuJJYuWbFy6aMm27OHMES7lNxo+6zpHtKAyWOLYzHH+8hN/weM7HuO6jdfft3L5Smq1qlcaJPR6PZIkodfrcmzyGA8+8gOeeOwJfuYDP8eq5avHA3jW7IcUcncQBBtcYDDPeM6lPfNcjjGnltXMf6ZSrt598+veuKHT7dz6+3/6h0xNTVIbqoIS6Cw/in+3hUAEkspQiayX8diBxzj86cMMDwxz4boLGF+zvrF+3QV2aGCAcrlCGIYYY+j2usRxgs4yunGP/Qf3s+2BbRyZPMTxmUmavVkq9TJVXSHLtF+782ty16wCRdJJOLTjCLe8fTO/9qu/wYqlK09jERJ9SW0+v4ucOOZrEQKMxZgzLNHJH+szYOf9ybkoyf63vxBeIIJvWTK2hICAmeMzhLWI/CWXwumg+hXIeSTOek2YxNsBQkvP0smk048mBo7v5ZG9j1IKS4QqRApFGAQoFRAFASpQnuBbkjhG4x52L+7SS3pkJkVGvjFBJCmpEibzd0LYOR/T/CqE0/VlSUbz6CwbL9vAv77t33DlpVeKE7tNJ47RxiKx+e2b75uemdn0Ox/+XabNLANDZRcdxWfVyKPKroBDWwhCxcBoHVVSxFmPZrvFoeMH2bl/J1/6568QSoWUAaWwhNEWJSRKStq9Nmnmiu5KpQgrDKlJ0Tajm/bIyLDKEoQRlYEqmdGYzLqva0uSnF5XwkWNReK2n7vVRlHAlj+/m0k9zeCimouwzIt4GOOKtaSUVGolwiikW+owNTvBwe8f4AdPPEApKrsxEUREQUQUlVBCkiQprXaTxCS0kzZxmpDoHolOKFVKVIYq/ec+5yzhXlQpJUq6SSGZTXjNdTfx0z/xs1x52dXr1UkXu70QLJlP387F6T36kfy5XbixniCchlTtdLF8yXLxf/zav7U7/9UTTB2bZXjxkIuaZfNT3v4ZWotUkrjU43/87v9g1cqV9g2vvvm0TtzNqz8cncq7puXP01jL/uMHOHjsqJOi5OlYm3v3G1SkCLysyN1uH+m2lizNXCMvr9+WPgKusxSDICiFfftSVyTuZzcfNXfSDvfe9QUD1hJnCSbVhCpEBRIVKvY9cYC33Pzm3FbtlCQpOktu7c4eIKJH7K9f5tH7/gCTGCylQGHDGrVVr2RoyeU3q1OUwZwopAqpj46PZMkNk7Nxi7BzjNS6eyaEiyrnTjIIZ69dCstEUfm0jisQVCv1u37mAz9/e6fXbnzoI39KkmkGh6ouiu2zTsIK8m6nsgS1kSomMxzpHmL/sT3sPLCbSEZIBJWoTOADCYFUxFlCkmb0uh2CaoAWmm7SwUqDCCWlSgie6PUjp35hdsX1Fp1qylmZt77xbfyLd7+f1StPL5CQr63WGwUIK/vrri9i6QcRjDGnFWl879vfy2f/6TM8vOdhv+F375NztMldTFygwgoo1UuIuuBY7xiHnjrC7kNPMfTN+4jCMjrToC2BklgBmUnpmh7tbhtREiglnKRRW7Q2ZJlG9zQXrbqYt73+rfzxx/6YrkmRCozJgyX4jU0/teezcAs7h5ai0vYrLr+cL3xrKzrRlCoROnVSICWEtz52z1xKSWkwYqo3yZe2fZHvPf49RoZGqERlrLG0Oh2as0200Ugl0CJjpjnN0f3HeNfsLFLKE3hf7bwx5mdmH8mwEnSaIUTplK41v3eD9cHb3v5j72gkOt384T/fwkxzispAGSmt30AwL0DpxkRQDlAVSSdr0Zppcui7B/nmA/9MLaoyUB+gWqlSCktoq2l12nQ7XbTRaDJ6aUwn7kDJZUKq1So21Wid9bO2c0/UBY6bx1u0jrZ533vex2/+8m+yZuWaU37obm7P6bN9muIpz8wK5rK15ow3upp37HyPkcd1yGM6vtDYzv3b8+F5GY6Ukje8bhOHjh7krz7xV0zPTBFVIwbG6gQyIE4S3OTiJhyjDcaCEq76XaBdukMJtLXIQBCELrJksfRMj7buuLRiz01iUkgfqXDXkZnU6dR8hz1ZkQQidC+4dhuKpOf82GWgUNZpvy2gAklQCrDa0prukswmvGPT2/gX734f1778uo0n72ZwYhgaGL75gz/5wW1REG74x/v+gQcffpDGqiGqw1Wy1JDEbjcihAs+SePIqQwEvW6KkoKwHEJJYDPNTDJNlvpshsFHib1uz2ZYPxBlS6BKChUppBKoiiKSIUjXijxNUy+HcIUlSZbQi7uui+lp1CAsHl0sbv2Z27YNDQ5t2PJnf8SRJ4/QWDlCVIlIksxFUEUubYAscy2XtYWoVsJaaGUtZjqzYCBLNDrTXl8rfBW5IYgUIlREpQBrLWXlJlCtfYdNTP+FtPl4U4rje6eoqBK//HO/xOte9Touu+iKjafqmPR8MNaSJilZqrG+0ZDb8/poi3ZZDeUnsHz8nWs9+TVXbhR3/OYd9ld+81eJwoCBJQMkJp2TEOl88jNYA6VamX079/Fff/culi1bbi+78PKTvoB8UVGBIiwpEBbtU/F5liPfJGVa+yInS2Z6JH6RyUkGAqxyumdp8/bizEVhgIzMd8XFdaS0AqzG+D8Km/T9rfs5F+HmQG0NiUkw1hBINw9ZXHOZTGpMkEFgMFLRNUAkeP3rXkeg1CmPMSnVdhXW6cba9SgwzpNa9G0xQRhNqRxgVMTA6lfTWLHxFhWWF6Se5AXPT0VTQ0uu2GjS7rbJXfehaELmNqy5rlYJSYBFC0U4vJ7ayLoFOfbw0OjIL/7ML9lSpcxHP/0JF20crqIiSZpqL1lxZChJ9dPkFHIwIjEJrU4Tk2qCMJi3kAp/7hadZYQiIKqEyIpEotxckxofQJgX3BIWFQboWDNzZJrlS1fwC+//IJte80ZWr1gjTned0UYjAle7ZR2Bd/KcPCtsnVxDKpDq9Mouli1ZJm77+Vvtr/zmrzB7dJahscF+ckT4cS+E7GcPJM5KMKpFhGVLZlKOd4+jm4akl6GkoFQKXUBOOcmdKOEi4kK4YJUUhELRbXUpqzIfePsHeNV1r+KP/+pP+h23rZT9aK6V1tfqWFCQ6uS0MhfPBiEEr3vt6/ns1s/w/d3fJ1rZcNbXxrjGcsbPJb7+QypJVI+wVjMZH+f4wQlM6gJvcZySphlRGFGuhK5TeMlSrldI0oQsSzeHQfis8i0hxFSgXGMnN5c58wNyno0n9zlnOMVrzTE0MHTLe378PfdVy9VNf/N3H+GJA09QGqwQhXONGQW+zZjGh3gdn5Elic40CV1mZ2Y42jwC0skXXVbU1RBJJV0wJgwIasq5FGnjGq3pzNVceMkjwtV8JO2U2eNNypT44E9+kH/5s7exctmq08zAe/974ZxprHDN0/L5X3rpnQwUgQgIVHBG5tZ8LXQOPu6dQObvy5wmX7omQ57qWE6k8dYLzDyCpWNLxQdu+Sm7fNlyvvPAt/lfn/0HjrUnaCwepDxQxpKnqzXa5cvI3DLkZwWJa5tuMb4yP/cFzy9K5B3ULM6SC9FfjIUU/QJFhLNuAr8oG7eZyHeW1mSuoFV4rVYpxCYpM4dnGYiG+Kn3fYAPbP4pVi1fNRKF0QvenNNBY7Cx8efe/3NbLr/ssls/9omP8Y/3/S90ogmHSojQRRK11n0yYnHEHQtGgzV6rsAocJEOVXYdK11jPxeFNGhyrbLw1mxSuOi19ZE/jMBmKZkBN2Yy0rhHKENGR0Y96T/N6x1qbPypW3761iVji7b8+Uf+nG9/fzvDKweRlYigFJJlTsdpjXGZDGGxcdZvOZ0/a4NBliXSunHhXracsQFSkOkMbee6aQq/2Gjj3HxkpJDG0p7u0Jvq0aiN8Jv/6td4949v3lqr1W8+Uxs7cC3dTeLeBYv1i6G38jMaaQRJEoMvWHoxIAxC3v7md93yyGOP3PP7d3+IyognSx2X3clrOqV277K1GdFoxEM7H+YPt/wBv/X//vdbq5Xq3XM1Ly+M/PtU4CZ7g9feO82JtylzB7d5+MI33nFPfR7B8u+DkPTdS4TNxT95sDvwE6VvYANkVhB6yY4Vfj7qK2F8ylZA4J2PlG9nKZVEa/dsAyGxKJRyxZ692S4rV63k2g2vQL5APcnzQQWl7UNLLiee3I2cfgxpQWsvLfKRnEoImdHUxt/A6JpXblRBefv8hO6ZhgrL24dXXHNbu3V8S3LoW0hStHGSCgVUAkWqDaa+hpG1r6RcW7RgO9nRkcXiZ9/3C3bNqtX87T/+LV/99jcYWjpIZaCCyYyLHgNpOm8etXMhOhkFhOWwH13OLfLy7I0kItUarS3aOAIl7FwnbKwB5bpha23pznRpH+2wbtVafuOXf503veYtd9ertdtOZwz04cec8AXwUs6T6PhMk9aOqDgt96l33AyDkNe+6nX83E/+LH/yV38KFuqjVTcBmHnzrVfFWIs/9pzblVCuUVQ5KDkiGkjviuXWKmssVmeoQFIqRaAtrYk2Q9Eg73vP+9j0qjcQBuHu5mRrvL627LrZ5qmSeZFdp1W2c0W41nCqNS/PhnWr1on3vvO9dsf/3EFzokNY9fMf1tv6MrfRM/Zp48so6zcChjCKCIgIlUIFikA695aompGalExnm4BnJfhSiqkgCPv3W6i57JTx2by4mxufLMx6Mjw4fPM7f+ydm5YtWXLfp/7pU3z6f/8jtdEy9UYNrX0AK3NZU2fr6K8fgzXOgSmsR54g04+MS5vXKjlnJGsMmV9cLN6UA1ytGqBCx3G6zR4zh2e57uXX8rY3vpX3/Ph7GRtdfNryWp+I6HeWz2dOiast1tptooOSJJQhYXBmCD7My+Jbgcl0nolz/Bm3HikryHxDLl93c7oE31388iXLxS3v+Inxm2589a5XvuJVPPCD73Hvp/+O2cNHieohtUWDztpKAAp0pvtFH9JHL91v0jUgy/ts96v+59IkTv5jMWgUypHfvMii74rjd7DGYgM36eSWbUEUIQNF1k2YOTCN7RledcNreNuPvZXX3vA6Fo2MLaju+vkwUB+87dXXv+aO1StWT46vX8en/+FT7HrsKSrDNYbHhihVSmSpRicZQkkyY1BC9W24TM6srPVBd+WLnTxxn+t84O6BUv3UuM1NbPyAENZlT9I4pnlslt50l9fc8Bre8OpNp+0glKNWrd394298x70rVqyavPfT9/DXn/goJrAMLx+iPFgBC2mSunYExrj5UDoLLind7kNIOVdoafHZGBct1dag8uJdNbepyV+OqBQhgbiT0DzWIp6K+en3f4CbN93M62+4+aRcHk4VQgiskFgjcHOW355o45uzWDdzIM6pi84zUSlX7v2XP//LPLnnKbZ++4ssvXBxX+vrfhNYK/oEszJYQUjF5792H1fc81dbbvup2+4+2ffKRSIFSkmCQGG0k+I5RxCB9e4JQjE3zqVE+khW/twlefGpGzcSsFa4ZkD+WI6USP86GT+iXEG4W6vdhVkvcbf5nCX8BXuS5TbNwvd9yK/DfZ8MAuJ2zMbrXsbiRUt2n848I4SgNrhEjIy/1k490aHS3k/qdalgKUUSIyylVW9gbN2rR5TKAxZnNxsURLW7F6971ZYD3UnU1COUfApZIEmRZAPrGLv4TQyNXXDKBcfPBiEEjeFR8Zab37n5gvUX37P8Y3/Bpz77D3RmY4aXDFCul0h6KcI4f3AlA5D5nOIaUAnchtwvKgD9NcxkBpQj0XkmMbdbFgKkDLBYOjNdmseaZD3Db/7Kv+FVN97EDdfcJMJw4WogpHQBIeF7aFjhMt35GiDBpYKtmOuiexpYNDImfumDv2xnZmb5+Cc/gbWGgUVDSCVdDwYg3/waXDAKKebJ4vDvqu2TcacwyYMwAiul0+hry/TBaVaMrOBn3v/TvOst72FsZLFotZtbtNa3ZqkmDAOMdUEdcJkhIZ0yoO+ghF9MFhBKKX7s5rdMfes79zf+9h8/zcCyKpQDQm82krsZ5VOTy/74i7Xeu1zNNYYT+dqs/CZTSeq1Gs8VvXf3UUwJ4aLnWvuu6Nb0sycI9/mZsQvaJ6RSrmx91fWvFmtXr7WXXngZv/UH/4Pe9HEGlg1QrlZIkxTdMVid+fnQSyPlnGzJycm8dM6lXN1zEnM9C6yPUEvrxgbKKTgCpcjilKljLUjgvW99Nz91y09x9WUvu6tWqd+xEBxO4EwZXCzHon3zSSstVrtgc2QVIq9tOQFCfUrn8YxrsRavhrG+i7MPkgvAOKlSoIKFIfj5CURRafeaFWvFmhVrecOrNtlXveImHt/5OB+956/Z9/hBZFkhS5LqUJVKvYqSEp1q0ixFW+/2YOg3aHFuPLhF2EJmXQxPiaA/GVgfpVBSeFug3L7I1TmryO2IEc4dx2pL0o1pT7TJWhlXXn4l733ne3ntja9l3erx006VngrCMJq6cN3F4ld/4V/f86pXvHLzt7a7LMgTO54gGigzuHSQSr2CtoYsk0jjCuxsXjRj/eZF+CIf4XIcysr+Dh5PiPCx7v4GSEhE4CZAEQQ0j84ye2SGseEx/sO///dcf811XDR+8YJueKIwmrr26uvFmpVr7fXXvoIvfOkLfOozn6JZmqU6UqMyXKUUhq7tembdZtA/2zy746Jl1i0c2L60R+bt2qUkxL2IUimkCjFA3Mo3Lz1edvlV/MK//3le/6pNLB1bfnZYj3WEQUgIpCIL3AJsrHEdY3ETmNVuYuv2umfltE4US8eWiX9167+23//BA0zsm6C2aBCg31zD+j9bBMPRIJnVtHWXP/zTD7Fi+TL79pvfKU5GC2uxlMISNrbYNKNUjkgz4wqacLIxGSh33NBtkvrBACH7G0T8xKwCR+acb7jsBxCc65N3hMAiQoWSATpLPCmSfmx58uLlQbnMQ0rpI/sWodx8I4RyX5PuPMIoQAhF2kzY9KpN1Gv1jfPyB6cEIRUDi8ZFr/tK23pqK+V0EmE1QgRoacnqF7L0ojfdPEfuzw0q9TGx9KI32c7BETqHthHHMZWRC6iOXU5paBXDi9aekfdPIKiUqvdedcnLxb/7V0vta195E3/xsb/mm9u/RXk4otqoooKIMAJhnNQrT0cp5TLPeFc4vKyI1I3fzGpCFWB9xNllj0Ao1zyvPd2mNdkm62a87z2becsb38JN179262B9eGF6asy/TiFI08zN+6HykUfrakr8+2bE3PeeTgQ//4zVK9aKf/frt1sZSO755L1kXUN1UZXyQOT2u3pOOqCQ3r51zv1DCifQ7W+Efd2MCA2BksRxwtSRWXTLcNN1N/JLH/wlrrny2nuHBoZuAahWareNLR67dXLmKJWVQ6hShUxnGO3IvFIBVmvSLGO21cQY01BSLfh7MDI0OvKvf+nf2Gq1xl9/4q+xdUFj+QgykOjYulSGwQ8Onzn084L0HEdJF5SSQvlxFJL0EtLYFUwL8dwafIGz9Q5LITKQBDrwhNT9u7VQCiJ0aoi7p1dP90wEKmDtynHxwX/xwcaaVasmv/KNr/FXH/8IUTWk0qgSlBWyrMhSg0ltX4bjgi45PxFz3v0+6+D6dnlLWR+oU6FAGolBYm1G63iT3nSPGzbeyHvf9V5uuv4mVixZKRYiIzZ/jbK+yWIQBgSZdqucUAhl0UaCkG5zJQzyWQj1Qtd+WOE2FkhX9yW8kQJ5Fll4+WEo8lqb5x3zp8R4RxuLxFve8FZuesVr7rxu4/W373pyF/d/65t8Z9s2jh85TjqRIkJBUAkIaxGlcoROEsIwwHqyI/yOLzMpAkHkJ16nL8ojAd6uzhikDBDBPCtNa0l0Aj3nWJD2UkQmqUVl3nTjJl7/mk1cctGlXLz+kluq5VO3J1soDNaHbrnp+tdx9eXX3Pe6m16/6Xs/+C73furv2PXkTuKoi6xKVDXCCkEURd5ExEubrO0XsOVd/STSpbXyjR3eg124l8hkBpsZep0YnRlM21ARJf7Tf/h/uPSiy7n2qmtvqZSr956JDrpCCBaPLhHv/rH3ct01r7BveN0b+PzWz/GVb3yVmclpZFVQHqkTKEUY5q3nveOCdZEI6W0mhQAlJJq8sNvF0cJAYg1kcUK72SZta0QKr3j5tbz1x97KNVe9nMsvuvqkfK9PF9po2p0WSTdmdqLlUplWk2lNqRQhXc93bOo2JwcOHwAWfpI4FeTWXFdedtXNv/4rv37ff/gv/zdt1fFSMRfJx7gsBAgiFWBw13Z89jAfvvvDXDx+sb1w/GKRp9GfD3m9zfUbr+PGl9/IP2+/n5QuNsT7eVtvKesmdKncQJcid/KwPooPrpujoBSETsIncpvWuXMQLqft5hUJFonNLBbt3bXy3g34TsN+k4wlDJT35HduYSLII1DWbQ6ERCcpWVdTkhHrVl5IGIQLQjaUChlZdvltUgVbZvfej27uQeuM0pLLWHLBGwnChenhcLqoD68UUam2TQ2t3VDKEupDK6gPLhd51+YzCiFYPLZc/Ngb3sUlF15uH3niIT72yY+x7YEHSEwXGQhKg2WCckAQOT2zNQYl8vyxxVqXN5Re7ggQhKEPRjkrxribkHQ6mFgTpIqfeMt72fSGTWy4+lpWLll9xl7gNEsb1hgO7DxMpVbNz5ic5Qnr5pO4l9Jqt3K3j+2nc0wpJetWjYvbf+0Ou3HDBj79D3/PDx59kN50h6geUR6suOinVOg4I/DvUP+0BCjr7EKV3xRbC92ZLtNTXWwMY6NjvPcn3sV737qZi8YvEfMtbpVSvPcd7+b3/vj3ONQ9AjiJUr7BDgP3vd1Ob16W7sw8ggvWXix+7Zd/3V591dX8X//p/6Z1qIktCaoDZaQKUEHgAznWjalcgqLnXI2MNpTKZZI4oTPVpTfTZag6wGB94AWPL4CkkzB73JD0UpTASz99pLyU0W12kPqFP+tk4Ww0w6k3v+bHxTVXbLDXXXMtX/7qV/inL95HO56FkiCsR0SlkCBUGBsgJURKIVI5j6C6YieDdVkm/F5bQppmJJ2MpBVjEqhEES+/6OW87c1v4/oNr+CCtReuj8KFy77PkXv3XnfbMcFMh7gT97NBvoGxzyRnLGksIUmTWyvP4JILNeby9URnGZ3ZDsFESFR2taZGpxgkKs8iGlgsxkjT5NYojJ7Xqvq0QtoDtYE7XrnhVXdsvPLa8Ve/4tW7Dh05SLPVZGp6ikefeIxt39vG8cnjtGY7WA0JibO0M05XrgKFDKXvVpdHrI2PFmpyHw8RSsgEWS9DxxkYgfL/RSqiGpS5bMPlvPLGV3PR+AWsXrmGVctWn3Gd/clCCMHQwPDNG6+6jssuvPzW6zZcv+XAof08sfMJPvelz3Po8GFSo+npmMxmrji2FCACAVJg0szLBYR3ytPozKCzjCAMiKolslgjtUQZSSgUi4YX88obb+SaKzayeGyMa6+67o5qpXbX/HM6VTwfMc0J4+plq8WyNy1j49Ub7fs2v4+HH32Yz33xczy1Zx820PSyhExniJIgCANnuSHdODBa+yIm40aDlKRZBpklAZRWKAJWj6zmtW9/Dddes5F1q8dZs3L8nGzqSuUSl1x0ETxuqZVriIrraiulIstS0iQBY5BhQHVVheHBof69erGgUq5sfduPvZNmt8U//NM/MDU15XXvFuGKJ1whRwa9tAfSwLClPdPi4UcfYv3aC3mhXgYwd82XXHTp+v/r3/2HXY/vfJQfPPwg/7zt20xMThDHsStwTd1MK4Rrrid9lH5+8xvjtb9Kyn4ERPpMEHZONmC11y8Ln+KOFFpnrtZDuQyjFO555f0qrIBAuWykDGRfHqD9ZsFoTbcTY7SGFN7+Y29h2bJlLKRUJirV7h5dfsW9perIZNyZxGjDwMgKqgNLXjwDB4gqjY2jKxoLroV+IeTZ3iAIuXD8crFu9UVcdvGV9ql9u3lsxw4+/nf3MD0zg+lqOrpHhkGGEumalLhVRkpf2yTRmSHLUnSYkaUGaRWhCImIWLZoKddtuJbX3PBqXnbFNSxbvFKcyHg/HRirN1x11VVMzkxSL9cQwroxK6WzT7UQRSG6mjHSGDmh1P2JQAjBmhVrxb945wc2X3fN9ffsfHInf/epv+OhRx+ie6xHz8YYafwa7ombzAsqHbkNYk0302SdjCgoodKANSOrueW9t7DxZRu5eP3FjI08+zi+5e230Go1+erXv0IcJy7Sq1w1fS/ukdmM4bXDrFi6kkAFU2cqUGKtZenYcvGet24eX75s+a77t93Px+69h2Q6JjYxWnQhcPUAeYNAwGcWJUaDMoK0rQiV4sK1l/CaG1/NxRdcwhWXXEkYBM9JXqVU24fqQyyuLCLNMl/fIHytnUSECmxGKQpZOrp8wYNFua0wwJJFy8Tbb34n1159rX3XW9/Bjt07ue/LX2DH7h0kMzEpCalJsYEgiSR5sbv1c7BxVpMEgZNe69g1+ZJWIq1i2cBS3viGN/KKa69n9YrVjK+64LZqpXb3gl3MM2CxDA4PsXRkKSUREqvUB58NQjjJqLYWazUrVyxHn2GbTAs0RhpcuPYCSvUSKlDEcQ/CudrTOEuRSjC+al3u0va8EAsVwZ0/sNIsZWpm0h46eohms8nUzBRCSCYnj/PIjkd5cvdTzExPE8ex0+QFjkBorfu7XqHASjeYtbaOzktJozHMBevXc/FFl7Jy+UpCFVAqlxhbNMbyxSvvqC9A852zCWMMs+2ZbXv2P7lhemaGVqfNgYP7ePDRh3nyySdptVpkVjsnGj+Z60yjhMIKV8BTqVYZHKzTbDYZGhzmogsu4tILL2bR6CKGhxusXLaKsZHFT9vwnKuo8Wxr5p69B/dsPn78ODOtafYd2M/2723n4KGDJEnqbDyNwaIdkTMuFS2VJAwjoiii0WhQKZe4/prrGB9fz9joGKuWrWa0sWhBUniniiSNx3fu2bGr2ZpFKTWvoEg4T3XtCv+kL766+ILLXCffFxlc5+OpXfsP7RmP4zgXj+ZKUr+AQ6ZTcq8bJRXLlqxg2eIV4mQ7ClprybK0MT07NXl04gi9uEeaJc6Ssj8/zQUBnjZnzdPLC6+XN9hnqSvJrVPz2L/w+nrf6E32DUz99c7psnOpHF6yM/8cjDGkaUqmNUkas2blWtasWP+8jWsKnB0Yo2l1Zrc9uW/Xhla7yZGjR9n23e088vhjzMzMugyotKRJhjVO15rXPZXLIQhBtVLjgvFxNlx9DcuWLGd4eJjFi5ayeGTpWQsgaaN58JHv2TiJncOcyIPkXsZqXWbJGsPK5atZPLr0pN/BE0GapTy1f7c9fPQw+/bt5dsPfIfdO3fR7HRIfN8A4ec86+VE0gpCFbBodBGveuVNXHzhxTSGG1yw5oLdQwON9c+3BmmjOT51zB4+erCvSRZeipokztUqDEIuXn/pvYP1oVvOJMHP33khBBPTx+3jux9jemqKx3c9wUOPPMz+gwfp9Tq+ONJLa5SiVq+xZu06Lhq/gOVLlrFk8VIabk3eXa8OrPda6ue+B1pz5Phhu/fAHmzegmmeHMuCb8hnKEVlNlx57VlZ1K21tLutO/cd3nv7xMQEs81Z9h/cyw8efpAndu3EaGdxbrRbx4WXGee1cqUoZKA+yEUXXMTFF17E8mUrqNcGWLNyDYtHlpyR8fts17B3/x6799AewiD068hcAbcxtq8gGawPcckFl57xd/7o8SN2995dfddIrbP++mPBBUOFoF4Z4PKLLn/BdWbBCP7zIbdJjOPerdPN6S3NdpMkiUmzjCz1FyBwDivG9ltPW2sJVECWZURhiJKKcrnM0OAQw4ONu6uV2m1CiAUrEn0xINMZnV77nqmZyc2zLX+f0pRer0fg74HW2vk2BxIVBIRBSBiE9OIe5bKLDA8NDN9WCkt3y7x5z4sM1lrSLG10uq1tx2eOj3c6HXSWkWXaRc+8pRbWaQGDMEAp1y+hXK4ghWTx6JKt9Wr95heLG82J4JmLxYsJJ3NueVS836Cqn287vWPP//xT/bwX+tnTPddn/UxrMcZbu55H89H5AoslSeIN07MT22aaM8Rx7MiYcA401hhfGOjmnHKpjDGaKCpRrw3QGBq9o1Kq3JVHZ8/WnPpinSe6cefWienjW2abM8Sxy8Iao/s6a2stYRD03V2qlSqLR5duH6gPblyIjEfOW87GvXmueTHTGc327K6pmcnxVqvpajyYmxullAQqYGBgiKH64O5KqXJbuTQnqVuoZzufw53J+/F855vpjE63dd/UzNSm6ea0k19rZxNqTB7YUr4eSqICRSkqMTQwxGB9+LZquXr3uVgX827keTAux9N1+vY5/+3FjrNC8E8G/epqF5pz0c6X0A09E8gbLeS2ojnOz3ti+zZguaAzj4IXKFCgwJnCXPOo83VuPTvIdczPXK8KnDm8mDnS2dqAnCpezPfudPGiI/gFChQoUKBAgQIFChQ4dRS55AIFChQoUKBAgQIFziMUBL9AgQIFChQoUKBAgfMIBcEvUKBAgQIFChQoUOA8QkHwCxQoUKBAgQIFChQ4j1AQ/AIFChQoUKBAgQIFziMUBL9AgQIFChQoUKBAgfMIBcEvUKBAgQIFChQoUOA8QkHwCxQoUKBAgQIFChQ4j1AQ/AIFChQoUKBAgQIFziMUBL9AgQIFChQoUKBAgfMIBcEvcMqw2HN9CgUKFChQoECxHhUo8AwIa4uXokCBAgUKFChQoECB8wVFBL9AgQIFChQoUKBAgfMIBcEvUKBAgQIFChQoUOA8QkHwCxQoUOBHFhZjMoxOGtZoKCSbBQoUKHBeIDjXJ1CgQIECBc4u0rh558zxx2/XcQtMCtYiVYAIq9RH1lOqjgohivhPgQIFCrxUURTZFihQoMCPCqzl6FNftqZzjPbxxyHtOXIvwQqJiCoEtdWEw2sZW3XdehWUdp/rUy5QoECBAiePguAXOGVYLAJxrk+jQIEXASw867vwXF8/1c87PRx47HO2ve8LlJXFaIs1ubmgQAiQQoCU9ExAeekGVl/+DiGkWvDzOFPXV+BHGcWYKlBgPoocbIFTRkHuCxTI8eJ/FyYPfM+2d/0TwiQYDam1aBwtsgishUSDMZaySGjv/zoHd2w9QxGgF//9KvBSQzGmChSYj0KDX6BAgZcAHM90CUfrmtpY39zGWiy24f/emPsR2zDWNsA2LLYhAGvn/t1YM25MtskYPa6NBgvGaozJyDOb2v/ZWoMxGqMzhAxQSrnjWgNC+j9rjDEoFfTPOFCBP2mLEAopFSCwVmOtcZtkAdZohJAIBEoFBEGEEAprLcYkAASqhAqi3UqF94Zh5Q4hJCeqk9dZPD6x83PUI03PBpgsQ0iLQPooT4YVCmEtRhuskFQCyeSu+xheermtDa18Hvbk75XOMDrdnGW9O7XR40LKKQBrbMOYFGP7zwoAIaS/f6J/z9M0xmiNkBIpFRZLlqXu+wGlQqRQKBXgMgvWPx8Lwn2mEIL83kRBeauQcjcWhBBTQsrdQsjd7mLEFNY2EGIKxJQQ7lKEFFMCOZW3ThIIhPCXL/Kwhsj/R0EsCxQo8GJEIdEpUKDAScNaO0d65n+9L/iYb8jivmqNxlgzrk22CWsbjqs78u0/tIEnWcbahhCOkFtrG8bocYshyxKSrEuWJWRZQpz1SJIu3bhFpjOyLMXoDCsEeFIuBCAsxhp33jjSZjFkRmONIdWZO0/jv0fk12nIdIY1FmO116srlJTgThArQDAnd5FSIKVCCEmmM4Tx5BOBkgFI6Y5uspwbgzWEKgRpCWToCD7CEVerkVISBiWUlNQrDRaNriGK6oyOXiie7Tk8E4efut92nvgU0iQkFoS1IAUWicw3S0L074+1wl0LBjt8KRfe8IvPW3RrTMrk1D677/DDTM8cIU57SCn6GxBrDMYasMZdshVzI0MIjHYbgDRL0NqghEIId9/iLMMaN6iEdRsgFSgQEuk3CdZ/rhDKkXBP8kMVIqzACreZUTIkCMJ8u4gxxp2jEEgUlXIdFYSUwgqCDGMNYVgiCqtEQZkwLBGogEBFbpMhFIEKtwu/SXC/3KZSIKbmNg9iSiCmhJC7pd9kSH+ObtNQbBIKFCiwsCgi+AUK/MjixDSr1losBmsM2mSb0iy5FWwj09mmPCJrrQHAGA24SKoxGotF6wxrNb24RSduMt08itYabVK0TtE6cz9rNUI4qYixTjzior6442N8RN14cmwxwn1OmsZeamIR1uBoqsHanIdbtDVgHZVynNhRfQRYJRwR9z8ghEVYt9sQSiKsI+8GizIuYi987NuSs08f6TUWPHfPtPYaGIPxJFIIgUQglQEB0p+jJABtAYWMAWGQ1pNVKfsbk1bvGJoOkRpgdPSCE3qG0wcfoiIgMQAGIyTC4DY+wpF5YfymTNC/95GSzBx7AqPT8ecruLXWNg4e28kjex9kpjnhMiE2c/dZSpQQKP9M+g+F/HcohcqPRve8MaAx7nlKd+XWWrQBaSVkroZACIGSwo2JPJKPcM/fGIIwRAqBMQZtLVIopJR+M2Z8FkViBAgkoSohpEQhkFJgrEEKiVQBEoWUIUoqpJAIoRAopBQbsAIh3bPFGoQU7ueERIiAQIWEQZkoLFEq1ShHVSqlGlFUIVCRPy/lN0LWZyDy7IGcUlJtR4ipUlS5TQo1lf+7wzOf/4+qFv1H9boLFHh2FAS/QIEfMVg7F412EXW9Qet0c5rFm43RaKP7hD2XpmQ6JUl7dHozTDWPIoHZ7jTWZI7444hsnhGcL7+wxpH1LIvJbEov7fgzMWit/bngpSrWKV4MCGldlNaTayEciQ4CJ81ASJRykgwVWpSSWJRzhPGacuUlFZnWGG3I+aOU0h9PODKKJc8e2FyNYfzGJSekxhFUk3+TceTe+GyG9CQfAUpIlAiADKQilAF42YgQAoVEKumIe594BoDwBFKgs56LOqsIKQXWGMqlKiNDyxgZWkYYlDlRQmPjFsITT2slPueAxF+e+y4QrnTeCp9asFBSmizt3KOC0sbn+nwpg6mVSy6kVhmi3Zklzrp0ey16SYc46yGFJJABSRa7zZ3N+hs/6+p60Vr7+6vROkOg/f7LZV+0gSDwohgBQeg3n8YgrELlaSNPrgGiUuiyKTiyLhBIl3jBWO3Hq3TX3ZdKWUyWkVmwEjQWYf2Y1O74aZYyPxdkrUVY2d8cBUrNFS/n/4nAHV8GSBkQqoggCN04EQIlFFq7jJHwUX2lApSKGtWovkkqxfLF6zaHQYUwKCGF31D4Auk5wZBwGxIhUVJNSam2KxXeGwalu6Uff+cnET4fr6lAgVNHQfALFHjJ4NkjVDbXIbsI+4Y47W5J094GbTKUDH2kXPsop8HYjDRNMFajdUo3adHttWh3p0nSHqmJXVS9HxG1aOv055mOieMeKlQkpucJoo/iG3cuUkqkUoAjXhaDAEdIFIhQAhZpcd/niYqQAq2Ni5b7KCZC9KPn+XGEFP2/Z9r2NxC6m/h/c2Qr109LhIvaQj8aK6wjQIGKsECapv78JMJLcITT3qAz7bi/Es5lRjgSjpd+WE/Qc9mGUoooKFEKy3S7HUpRyUk/VEigApQMUCqgFDmilmu8pchlJ+7vxmgnHZGyL+FQKiCKaneHQfkOIeTUichzwMlvXB2AQOSbKcS8EWXnSD1zVNFJkgTWmvHn+3whJI3h1WJocEXDmHSzMdmmLEs3a5P554PX2rusjjF6bsxaTaoT0rRHnPaIkw7duEmSdtE6I80ykjQhyRL3s1ojPJc2GIw2fULsRojxF2CwWeZyP1aTZRbI+tp5rTO3mRX5rs5lLQIhMei+3CeXV+XXKYSY25wJgRISg8v4OBci+tIt9/pY/9MaYw2Z6WJT6KQ+W+ReMYzJhUN5xswfVyoCAoSAw9M7PLFX8+on8gcm84g/YVgmDCJCFTWisLKpUhrcVK82toRBhJRBP/uUP2cppRu70v0Kw9LdgYrullJtl/NqPeZvJOaNrmf5WoECBc41CoJfoMCLBj+8UBpffAkWbTRJ2t3S7bVuTbIeWebkLcZLVpxUpcdsZ5JWZ5o0iymFFeK0S5olrmOp1Vhh5nTL1pCaFGMzdJaB0J7XeX0yLnKen5nFghIYaV2k2UdGrXEE0eJkEUo5uQHGS26McWQscwWU1th5GnNHdCyiT/wwuQTGRTZVGBIGIYF0JNrp4ANsn0UJJ7/xBDyXwggfGS1FZWTgtNOO+JQIgpBKaQDlpRGOnIf9z5b9SKeYFyl1hE/mLNGTYHcs5YpD3Z+nlJS7tc42SKl2Kxne6wo852ux1W73bOei0meGKFlkeQCVBmiROdnT3FHduOtfyzwFjT8pawVBWLnthY4ihEIpNaVUdDdwd6l0gmfni5Wt1Q1t9AZjsk1ap5uNycZdtsn9u/YbOff97rryImvh6wdcpD9z74POaHenSbOUJOvRiztkOiHTGms02n+Pex/8hsE6iZc2GWFUwhjra0d8oTXu76nukJnUFV5jvMzMvRPaaLIsQygxL8rux7uwhKFCBYHb+AqXPcC67FVf5iUs1svJjPWZFixdPYPVBuNrRWS/6Besnydc6kD6LIZACj+uCZgj63PRfnxWoRSWXJ1BVKFaHri1HNVvDVREoEKUDNy7pNzmQElFGJQIgogoLN8bheU7AhXu/uE6jYL8FyhwrlAU2RYocI7gItDJuDbZJinU9iTr3dnpNjd1e01SnbgCzzRGqbAfbW91Z5hpH6eXtEnTmDSL8SJvRxQwLmJvszllSe72Yo0rNvRRyFzn7or8JMLOkUwhBXN8QfgCSX/eWpNq5xgDPmpvXdRe+s0AAAakDIhUQBRVKYW1vruJQHpHGXyk3P1cliZzkXahfGQ8oFyuUS0PUCnXCYOor2kWPpouhHTSByf69oTbX4uPUAohp+YKHN3vSgZbEc5NRQi5O98g9COcz6lzXrBRcIY+++mfe3DnVyxP/hOZyOhlmrkK6LmaBAt9HXteC1EOAjpUufTm/3gWOtue6r2YW8P6jjp+I5DpdLO1Zjx3TLLWjOffY33RtX3GZxjj3qFAhX2JmjYu86V1RpYlTDeP04vbpNptnNMscfdNgsm0K9oWTgom/btmrctWqACyLKGbtJ3Ux85lyzIM1mr/LuNJukRK94DCSLpNMxYknrADVrhn5zcS5NclfG8DI8h02t9EWC87mifO6melhJQEQoEIwLqMlvQvgpOdSUKpKJXrVIIqpVKdSnnQyYakQgm3AQ/DMpVSlUqptjUMSncFKtqab7oL0l+gwJlHQfALFDgjcBHwNIs3d3qte+Kk4zXJXWcJ6Av80qxHmiUoFZGkHVqdSZqdKZKs5wozTYZQgS8UdVFHY51EAa9NzqNw5HIROScnMJg+/8/Py8kCBIlO0NaiAGtdIaKwFmNBKukdVRzRDoKQSnmQWrlOGJTQxqBwC3lOwl3UW3o5j0FJhVIh5ahKtTJIrTzkCgql6rvMzI8oCgFZlnq5ipwvV5mSMtiqpNouZbBVCB8B78sGfliHXODp6LaO2f1f/x/UI00ryTAWhNOAzMlb/LP3gXwEEAaSaOUbWHnpW36kbqy1pp85628C5grKG1mWbjZGb3AbBjM+Z8c6//vyl8725XFaZ2id0Es7dHpNer1234rV2DyrkLpKD18H4zICMZnOkIElTrrEcYc462KsKzoXUmL0XD2I27RJlBIIJZFWYDBz74o/L7yTj8UgrHAZCjtXm2HINxl4GRLgZW9CSiSSLLO+fgQkqp9hK4VVKkGVSnmQKKgQhRW34fEZsjwrIH02oFKuU60MbI2C8h2BCrfnAYACBQqcGgqCX6DAD2EuuvmC32kNcdK9tZe0t8RJh6nmMZK01yfjadqj1ZmmE7fodGboxG0sWT9tn8sDpAicL7k0fUtBIUVf76ukdF+zIJX7ujaGLHPf71xBnLOINtrLCoSTDphch+6kKpVKnUppgCSNUUGJgeoAUVAhDEvzUvaybyGohIvG1avD1MqDhGHFFTnOuX/4iLizBMy95vtyFOki5VKq3XOe4s8uS7HkeuUfKT55xmGtYd+j/2Djp75AEEgyLZzbj6QfrZ+rq7W+1kCTlcdYe/2vbi9VGs9ZYFvghZBvEPyfHdlvGKM3GKM3+AxCwy3FZtxZw4K1ZtxiG1qnjSTtuQg8hl7cphe7AmatE3TffWpuU5FL69xmzaKzlHZvll4eaIhbxGmvX2jssn0CFUhUIJECV4cic12/cHUcwm3+lXA1NsZYslQDzslISjGX9rKCLNZobTDab5pQBKGzKlUqwGjr6lHCEvXqMIP1YcpRDSlDnO+SO3a5VGewNsJAtXF3oMJ7lQq3yty1qECBAs+KguAXKPA8MFaTpvHmVnfmHmOcu0ezM0kvbroFUmvirEsnbhInXWaaR9A29VIYwDqbSCmd77r2RYZCSG/nQj/ali/Kwhc/GuNcZlTgvjfNNDbNfJRVEcjA21LauSh5ZYhyWCUMKygVorPUuXV4bXkUlShHdcqlGtpowiDyspfKVBhEdzuSDgIxNU/EMeWi6Gq7K+zMC/SeXoBY4MWNJJ7dcvjxz96aHfgmSimMEWTGW3z6pygFCKtRAlpWMnblTzC28npBQaTOGfpyIvc3rDWNftZgfh+J5/x5M651urkbt8d7SZter0Uv8QTfz2nzs2hWaLI0IU47dHqztDrTdHsdMl/nY9E+Ek+//iWX5wVhgFISvDQpSbQrHrYGbTPIhOsb4aVFvrYZ8LI8OdcMDi89ktYShjUGyg3qlWGUCt0v4bIAUVSmUqpTLQ9Qqw5PlcPqLVKp7UqGJ1yEXqDA+YiC4BcogI/Ep53bO93Wncem99FsTZFmMdpkJFmPbjzbdzZpdadJsg5ZFqO1wYq5DqYW4xY+JEIKlHTRsLyIFJzvtivys07PnmVkGqzOi/1c1CpSZeq1IaJSmcHaKLVyg8i7YEihCIPQbxYEUVimHNWolOpEUZUwKN2tVLDVGDOuZLC1371TiKl8E5FjTndeLIbnO+LezD2TT31p89RTX6UsIZDKFXMK5/1vjSGJY6iOUVt9I4vX3bReqef2vy/wUsFcx9++fMg3m7NWbxBC9p9xviGI0+6t3bhJt9cmzyBkvoDZWheZtybFYImTDjOtCVqdKbq9FnHWA6Nd4W8gCSXIwNXphFJilfQN4GRfJuaaybnC/izLCJQj+nl9iLOp9dscg9sdWIjCCkFQphxWqUQ1F9wQAUpFBD6AMVBtMFBtUCnX7y5F1duULPxFCpz/KAh+gR8JGKPp9Ga3pVmyYaA2Irq95q6JmYPjx6cO0u7OOntI77Qx0z1KkvQwZAivWxDCIqQreMslDEK4wrQgVGBt3pbHpam9fbqLkGm6nS7aWP8zJQKhqFeHWTS8gkq5jpQR1XKdKIgQvhlPqCKq5QGUCqhWhihH9Y2BCrY/e7Hjs0leCgeLAj+MLO1snjz0/Xvimf20jvwA02tjTYZSCsKI6qLLGVj2MoYWXzKiVDR1rs+3wLnCnFtR321p/r96qZG1tpGkvTs7vdnN3V6TXtIhzWLSNEEISebdvZK0x/GZA0zNHibNXJO7zLhmaEGoCANFEOQOQxarrbMj9XOa6XdZdlknkcsI8Za4QiCMIcs0Wa4505JSVKUc1aiGdZQqUS5VCFVEFFa9LGiUweoI5VLtljAs3SvF2dT+F3P0QqNfaF6gIPgFXvqYi0qZ3CpvvNtr7mq1Jzk+c4jZ5nG6idOtaq0pRRV6aZdWZ5p2bxqtE1RgkSrwHtYQqMD7jxvvMCEw8xYSKSFvYIoFbQxJmriokrFY7ezpKqU6g/VFLFu0jmp5ACkDX3zq/q1eGSYMy3dLqbaHQelulaenCxQ4k7CWJJ69pzW9b7NJe440SYFUEbWhFZQqI2fBNafA+Yd5nRWsC2g4V6JsPNPp5lZ76s5Wb4bM2/Y6lyJDZhK6vRbTs8eYnD1Kp9ckIyHLUu8EZFHSFQ1bLEopwqjkjQUABCJvymf8eXgjAmGkt1M1ZNo461LrbF3LoSP/UVQlVBVvJ6qolGo0BhczPLiEgWrj3igs3yGF2p1LEnMnsgIFXswoCH6B08DZjz54zei4sXqDtbahTbq52Z7adHz6ANPNo3TjNpn3vU51l148Qy9zzjVCOvtDrVOkkgSBI9vS9RdCG9dR02S5baDAau0070ZgwBWvave9aGcbNzy0iHq1QRhWWDS0lEqp1neKiKKKI/m10Y1hUNr+3IvCXKFbgQJnB8/x/j7NCL9AgYXA889vxmhSnWzqxe37Or1Z4qTrrYG9w5BJSbOEOOkw3Tzqnca6zknIeHMCNHlfhEApjLBzdqDCNcgD6RyAhAThzAlMZsiMBqSvF7AEKqQU1hz5z4m/jBBCMFQbZdmidQzWRgiD0t2uNsk5eykZbC+Kfwu8WFAQ/AIvOsz3sU6zeHOaJbd6x4lGqzfDoaO7aHamiZM22mYkWZde2iLRXe80oZ1rjBIoITDCopAIFXi3ENO3ArTG+FpXASiMhcAotAVrXHp3eGCMkaGlzhPeWirlAaKwQqhCH4mvOR2oCndXyvWNp17cVaRrC5xNPNd4K8ZhgYXGiTuTPetPe5vRTCebe3Hnnjhpk2YJmU591D6hF7eZbh+n2ZxgpjWBNglGGN8HA0fohcWazBf6+hphC0o5u15jbF8C5JqJGW8/ClobgkASigq1yhClsOoCRDIkVM4FaGRoKYP1RZTCCnm/jTAo3RUG0VZwfRGKd6vA2UJB8AucBTw/YTBGk+l0Qxx37kl1Mp75Jk9JFnN0cj/HJ/fT6TVdsyWpafemidO2s2VTrgmM8I1gMu1cZfIoTSkoE5aqhDIk13GC9r7vlizTBCKkWh5ksDZCqVRlqLaIUlTtd2ssl2pUSvU78jclVNHdUgVTspAwFChQoMA5h+sxkI73ks49cdLeEMcd118AizHaOZy1jjHTmqCXuiaBhgxtLEpAEDrdvzauo3eaxaQmBWu8JNP9sgKUkL5jsvG9QyTWQiBCylGdIKigRIiwgjAssXzxOsYaK9DGuuyukCgVUoqqt5TC8r2FFK7AmUJB8AucUeTR+NynWRtNL27f141bm4xxHsxx2qXdneLI8T20ezNomzifd6tpd2fpdGfIvG4mikICJcl0hjUCKYTvFqkIRAkpHJGXQhEFZUaGlrB4dBW1imuyBG5DkVuxWXA+70FEFFZ2KxVsLYWV26RvwlKgQIECBV66cOtO2kjS3p1x0r0104lvLpZ357Zoq0nSHnHSIU1jJmcOM9udIktjtEmdXMjG3jHNdxoW1jsAKe8o5H6l2kX9rdYIqRiqj1Ip1cm0IVQR1grKUZWlo2tYNLyCMCj5ZmUBtfLA1kq5frMUhcynwOmjIPgFzhhcq/hkvNNt7urGLXpJmzjtMjF9iMnZg67QCouxKdrEdHpNtEmdc1qePiXfJIAvb3Ke76Vh1xwKRSBDKuUBGoNLGKqPEqjI/wqIoiqVUu3mQEVb886IRZV9gQIFChTI4XT+Gdpkm4wx43HS3ZLqHlq7LsLduM1U8wi9XpPZ9jSZSZ3u32pSk9JL2942OetbFwOoQCBlgNHau6iJftS/EtV9U6+ALEuRhCwZXcNYYyVRWEKpMHdSm6pVBkeUCvOz5elOaVDIfgo8GwqCX2ABMDfhZDpptLszk9PNCeKkQ5x2mZo9zFTzKL2kiZWaLO2hdZfMuGI+KcBKgdEaq31URUjCsEQ5rFEKawQqIpQhUgYMDy5h6ehaylENJRVCSAIVEoXlO8KwdJcQikI+U6BAgQIFThfWGrTJGkna3ZLpbFOaJg2LqwlI05hOb4aZ9nGarSl6cRuDwaCJkzbNziTaOoMHnWmUEqjANQXL+xIIBGmWYY11tV1BFWFByZBSUKUxtJjFjZVEUY0oKFOvDlEpD9wcqmjr82v6i1qaH3UUBL/AKcBNHE73mDV6cWvbxMyR8Z6P0k81jzAxfYA466ACgbYpmXW+x0KCwlmdxb0EbSBUAeVogEppkEpUJ1QRSkWUSzUGq6MM1kcoRzVC7xEfhaW7S1H1NilVEYkvUKBAgQJnAT9MmL3Tz3iaJbdmWXKrNlnDWI02Gc3WFIeOP0UvaYOwGGPRJiXTMd14lk5v1mcCBKAJlMR1U3GNEC0CYV0dWKVURaCIVIWh+hj16iilsEwgS5RKFYbqo9SrjfVBEO0WT4vuF+vjjzIKgl/ghOEkN2mj2Z6cnJg+TLs747u8Njk2vZ9uMouQLnphrUYoL7UxBqMtaZZhtEGJiHplhMFagyisUgor1CsNhgbGGKg2iMIyUqrtSqrtSob3BirYKn2kvkCBAgUKFPhhvFgIrYvMa5014rR3pzF6g8U2ALIsGe8lbWZbE8y2J4nTLmnaIzMxvbjN5MxBkiwGaXxzRdf8KwxDrLFIoZAiAJzrjzAQRlWG64sZrI0RqQphUGKwPkJjcMkdpah6V5HN/tFFQfALPCdcAWzn1l7c3TI5e4SZ5lF6cZtWd5KZ9lFS00UbjZAWbQ3GZChlMa6niLMcywLqlWEGq6O+0DUkCisM1RcxPDBGOaruVirYqmR4r/u9IPIFChQoUOB8gtt8+EaMvpeL0/trnW5Os3i802syMX2IXtJyLj46ReuE2c4E062jaB0jvJtPGAQEgdPkGwFYibAKjJP2DNRGGK4vpRQ6R596rcFYYwX16rBQMjind6LA2UNB8AvMgyVOepuOTOy97+jxffSyLmnWIUm7NLuTdNMZpLQgjEs5eo9gi8RoizWCWnmQseFVlMIqpbBKGFQZqjcYqI1SKw/eoZTanvsDn72o/IslslOgQIECBQo8vVDW2lzrrxvWmnFj9IbMZJvSNN48255gunnU9XuJO8y0jtPpzjDbPk5mMkQoUEqihAIsSihkECCQztlHC8qlOo36EqqlQaKoQimsMdZYQWNw8S1RWLm3cOw5P1EQ/B8R5HaVIJ5mv5VlSWOqeWzy0LEnmW4eI846TM0eot2dwqiMwDcAkcJ3e00z4jhBENKoL2XJorXUq8M+dSiplgcZHV5OKazeFgaluxHueOIZxy1QoECBAgUKPDesdd14naWnJc3i29vd5p3t7jSzrUkyk2JMRpL1mJo9ysT0AVrdGZS0qEASlkLCIHCFv5khzTRShkSqxkBthGo0RCAjpFCMDC1l1dKLtterwxufa6221hbr+EsIBcH/kYF1TZ6spdNr3XPo+JObDxzZRSeeJc5atONJMtNBhQJhLVYoskwTd2NMZhFW0RhcysrFFzJQG6FcqjJYG2V4YPEd5VL1rkJWU6BAgQIFCpxdWGtIs2RDuzu9rdmepNNrkemEbtzi6OQ+jkzspZd1UAqCwHV4D6MyQoGyijRJSTNNpOoM15dSiQaoRHXGRpazZNGa3QPV4fUIV7rr+KLAcfyC6L/YURD88wz5Dts198gwRm+I096dSdLZtGPv95mePUai27TjaeJ0Fis0pSggCAOyzKAzwAREQZUVYxcxUB0hDCICGVKvDtMYXOIJff5yFy95gQIFChQocG4xJ/uxLtq/YbY9uW22NUGa9UjSHjPNSfYefpxm+zhCWirlEkEgCUoBUkoyo0mTDGECSkGFamkYFVQYrI6yaunFDNZHtpfC0l1Khfe6ejlBwQFevCgI/nkEYzRJGm/OdLq5l7Q37z+yk8MTe+jGLaQ0THWOgO2hAtfFVdgArLPiqpSGGGusYXRoGaWwQimq0Bhaelclqt3hvHZhbgJ55u8FChQoUKBAgRcnXBf5OOneOTV75PZOt+W7+WpmWsc5NrWXTjxLZhOEMASRwmhn4ZlpjbAh5WCIKKgSyDKLGstZsXgd9crwbimDrWFQuisMot3uSPac96Epmlk6FAT/JQxrLWkab2j3mtuM1XR7TQ4ee5KJmYPEWZtWPE2cNLFoSkGEFBFKKpQsU4kGWDS0iuHBJURBiXJUZbA+em+1MnDLc7+cz+yaVxD8AgUKFChQ4MWNZ1+rjdH0ks6dzfbk7b2kQ5LGdHqzHJveT7M9gSHFmBQRWJI0Js1SrIEwKFMrDaEICVSZlYsvYMnoGoIgIgrL91bL9VvyzvEFzh0Kgv8Sg7GGJOltnm1P3ZOmPaaaR3jy4ENkJiYzKb2kSZz1CFVIGFQIRIiSAfVyg6WLxqmU6pSjKuVSlVpl6O5KuX6bI/Qn3/LayYFO7mcKFChQoECBhUcRcDp1zNl4plm8od2d2daLO2Q6JU679OI2E7MHmWoexgqDNgna9OjFbayV1MqDlII6WMXo0ApWLrmAanmQUljdXqsMbFSqsOY8FygI/ksAxmo63eZ9s62pTb2kw0zrGHsPP0aatclIaPWmvL98nXJQQxExMrCURY0VVMuDBCqgFFUYqDduDlS0VfXbWxdSmwIFChQoUKDAs8MYTabTDZ1uc1u718SYlHZ3lsnmIaZbR9AmoZc06fSaGDShrFAtDVEu1RmuL2Hp6Bqq0SCV8sBUtTKwPlDhVOHEc3ZQEPwXKTKd0mxP2dnWBKlOmJg+yIGju2j1ZtA2wdqYxsBiKuUBQFEtDbFoaCXDA2MoGVIp1XZXyrWbAxXtLl6mAgUKFChQoMCpYS7D76L8yXg3bm3rxe1GL+5wfOoAx6f3Y2SGxdBsHic1PYSQVMIapbDGyNAKRoaWEQVVQlWiXh2mXhsSgQrP6ZWdzygI/osI1loOHdtjm51JUt3j+NQBjk3vxdiMJOnR63UZrI9RqwxRq9RYueRiGoNLEEISqGiqXKrdHAWl7QWhL/DSR5FVKlCgQIEXO5yOv3t7L27faaxG64yDR3cx3TpKknXQOqHZnSLTMUEQEQQlykGdwdpiBqtjhKrM4tEVNAYXCaUCXyALxfx/+igI/jmGNpojx/fZ6eZRkqTHoYmdzHSPkqYJmTZUy3UGqw2ioEaoyqxaeiFDA4tQKpiqlGo3R2F5+7m+hpcGCsJYoECBAgUKnElYa+nF7duTLL7dGN2Iky5HJvYwMXOITMd04hna3SkQIGSAEiHLRtcwWFtCICPCoMzi0ZUMDYyK+YYfhTPOyaMg+OcA1hpmWpP20LE9zLYmODz5JNOzR+nFXcJAMTa6kmppkEppkNHhZYwMLqZcqu6WMthaiiq3FSmtAgUKFChQoMCLHcYYkizelKbx7cboDZMzhxtHJveRph0S4zrwdrrTaGMRUlIKKow1VtEYWMJYYyVLF63eWAQyTw0FwT9LsNYy05qwew8+wWxrkpnWMaZaR9DGsLixgnp5CCEDoqDEqqUXMFAfuTdQ4b2BCrYqFUwVnWIL/GjgfMq0nE/Xcr6gMBYoUOBcItMpWZZuNlZvSNL49qOTB5iYOkyqY6zVGKuZnDnITGuSwdoII4PLqZTqLBldxVhjxdZ6bejmQoZ8YigI/hlGt9e6fe/BHXcenTxApzvL5OwR6lUXmQ+CEpVyleVj6xioDW8UQu4GUDKYEkLw4h/ExSJZoECBlxKKOatAgRcLrDUYYzDWNKy1DWvMeKqTW49PHdw8OX2EXtKl22tzfPowgQwYGVpMJaqxfMk6VixdL5QqvPafDwXBP0NIs6Sxe+8jkxNTh8h0RhCE1Kp1SqUaI0OLGRlaLJT0HWXF/MZRkFeqFwR/YWCtReuMOO3cY4zeoFSwVUq1PVTR3c6f98V/DWcCcdrZfOjok/dIKamU62iTMTKw5JYoqt57Jo9rXPdEe/jYbrrxLCBQMiAKK4wMLWPR8ErxUvZNbrYnJju9ZqNaHpiSMtiKNePVytDGIgt37tCL27eGYeluIdzcKoWkeB6nDmst+4/usHG3Sa02zKLGyvVhUNp9rs+rwEsNz84hcl7qC3jvnJw+evtsaxKANE0oRWXWr7l8Y1iYijwvCoJ/BmCxGK05MrHfxr0OAwMNBmrDN0dheasbjM9NjF8axP7FC2stxmp6ceu+fYce33Rs6gDt9gzWarSJ0daiZICUCiUUUoaUSlVWLr2QZYvW3RWFlTuk/NFY/A8c3WG//J2/RQhLFJTp9mJec+27WL3skjMyAK21NDsT9qGdX2Fy5hDNznHipI0UEikVUgREwQBrll/JhstuFi/FTojtzvR933rwHzfNto8hZUQYRMTdmBuveSuLR9cWL/Y5gLWGrd/4K5voDIEkUAHrV1/F+tVXix/Vzf3p4ok92+zXv/u/GBkZxCaWpWMXc91VbxFKvnQ35gVeGtBG0+21t1TKtdvcRr14h58Lxdt4hqBUwPLFz7WgP/eALMbqqcJ5807OHNq15/DDzLSOMTG9j06vSZp0kUIRhBKpBIFSZNq4Bh6pRqdweOoJRoeW3R6p+u2rl13OsrF1531hj9YaI9poYprNFGMt+4/sZPWySxbg0394Ezs5e9je//1PM9PdixBQq5ao1aokqSZJEuK4SxCk7DvwMC+/9PUNiZpagBM5i7A8svv+TUenniCzPXpZhgKyxPDwzq8yNrL6R2Lj+GKDxfLPP/gCS5ctotPuImVAGFUYX3X1eT3fWmvO0HizbH/4S9hgBgOkpsuBownTsxvs6PCK8/iOFngxQElFvTp427k+j5cCCoJ/BnB6Vk7F/HiysNbQ6c3et3Pv9zbtPfIwzc5hrDRIBbVaCV0NCIQCITE6Q0oIQ8izKZnWpHaaA5NTlGWJp/Y/yg0vf/u2C1ZffV4/jHJUo1YfpJfOIKwgKkdokyzQpz/91mU6aXzpWx+jnR4kjCLSJKNjMoQISFOJ1hFZahkYGaAcLEYgPLl/acjAADq95pZDk7uwQYq0glq5TNLuMThUZ7p9gKnZI3ZkaNlL42LOIwgk2liWLRtjYmoGIQKC6Px0IpvLyFsynY5ba8bDIM8cLxw6vRZji0fI0oRKpYJOYLY9yejwigU9ToECBU4dBcEv8JKGNhnTs0fsjr3b2XXguwjVIyoFaCuRVhGIKkYLoqBCOaohZUCrO4s1GdqmgCYKDIgMGRrq5Rr79h9m9/7HuGD11ef68s4opFQIIbHGYLBIIZizYF1YYr3n4COTR2d2sXz5EtrtLtiAZYsuY+noOGFQxlpNuztLkk4z1hjHyXNeKuTeneeuvd+/NdOzaGNc9DQTREFAmmWE5ZjHn/wWr7j67UUU/yzDGRYoLBabQVCSbsN/HmJy9rDVOkGbjHZnhjjtcPHaa9cHKtq9cO+SYOnoanrxfow2lKI65eoojcElC/T5BQoUWAgUBL/ASxQWYwzHJvfbh3d9ncOTO7CiRykKMZmkpAYYGljGskUXUqsMEYVlAhWiZECaJRibobUmzXr0kjbHp/Yz3T6IIiAIyywaPv8XKyEE0hcdYgFrzxj5/PZD97Fk8SLSVFOKIkZqy7j6ojdQrw6vVzLYbbFonW7qJe37ylHt5pcWCRZ0e807Dxx7nMx0nCuEMQxGS4jNUXSWkaQxk7NPMd08ahuDS18Ku5bzChaLse53KaTbkp1nDKUrdwAAMExJREFUT8FaywOPfYV2fBSAJO1hteSStdcvILl32HjFzTy086t0e7OMDS1jxdhlDNZGz7M7WqDASxsFwS/wEoWg1ZmefHDnVzl4/HFUaFBS0e1qhipLuGTtDSwaWclAZXijCqLt8lkJo8UYizbp+LJFF2zrdGcaze4EvW6J9asuP+tXdC7gREqe6COYu08Lt1YbqzkysYd1g0tptdvUKzUGqmMMDywWQL9ISslgaxSWX5KFj3sPPX57s3sEbQ1YAUZyzcVv4uvf/Rgy0BijSUyTnXu/y8bL33yOo/gvlczIwsFYgwR/2bnRwfkGy5GJffTMEQIZYKwmiwPOhCPV4pFVYsPlb7JZlhAFJWrV4ZdkUXyBAuczCoJf4CWJJO1teOyp7zSeOvwglWqANYY4hkZ9JVde+FpWLr5ofRi+kG2bQEqBlKXdYb00MlgfYSRdvmFkcMW2WnX4vGdA1lr3q/+V+QR/4WCMIQgVcZwggUCE1MqNZ0RQ5yxiX2rIdNI4dHw3cTYLAlKtWTq0jhWLL1q/askVu5468l2CUJHpHhMze5hpTdjhgbFzdqHWnn/R6+dHnqECQW6/Z8+/bY7w768QWIzPUpyZjaQQguH6uRvDBQoUeGG8lPLgBQoArqj28PEnt33vsS8RRI6kJ0nKQGUxV17wGlYtuXjkhcn9s0EQheXto8PLzordm7GGXty+dbY1MTndPGanZ4/YZntyV5L2NpwN+1prDeDIXk54tDEL8tnapHTj1u3d3uyWmeYxWymXSLMUpM8USImxxtuaGr/ZWJBDn3Ucm9w/Od06QBAIsIa0l3DR6usIVLj7kvEb6fVShBAYY2l1j7H/8GOciQiyNhnt7sw9cdzZrHXGM8eQtZZMp7Q7U7ta7cldzfZx2+nO3JNl8XifAZ9BeBkW3V7zzmbruJ1pHrUzs0ftbOu4TbN4/Iwd1+txskxjhfWNdexpXa7WKZ3u7JZWZ3JXqzO1rRe3bjdG/9A9fyGkaW9DuztzT6c7u6Xba96Z6fSkfj7TSaPTm90Sp91NWRZvMFZjDRh8AyEMWZY2jNGkWTyeZvF4knY3pVnSyN//U4G1hjjtbM6ypJHpFG2yU/6sFz6WJcuSRi9u39rpzW7pdGe3xMmzj/GFhDGaJO1uandntzTbk7tmWxOTvbh9a5alnMqzLlDgbKOI4Bd4ySHTWePR3d9G06ZcGiLLMgJRYXzFy1m55KKNQRCdpr2iOKMRziTpbtp7+LH72t0Z4rRNknbJsozMaEIZjdeqg9sqpRr1aoPFI6vvqpQH7jgT52GtIzsupAsG10b8dGGs4akDj9rp2f3IQNBszYAADRht6CZtDk8+QbgnsAJJLhmJwgorxi66rRzV7j7tkzhLsNZyeOIpZrtHqFYDjLGUwyEWjaxBCMnI0LL1IwMrd8X6GKUoIEk7TDUPkKTdzVG4cA3FrDVMTB+0j+/+NtVqfXOlVGPxyBpGhlcKawwHjz5hZ5rHMGhanSms1UglCVW0OQoqm4cGlrJkdN0d5VL9rtM4C54ZE0+zeHxq9vCuTm+GJOkQJ126vSZx3MEYjZASIRW16vCuWmWQxuBSFo8sfL8AiyUzmTtHa9BZ8qzne6I4dGyXPXR8J5lOAEGlVN4wVF9x59oVV4oT/dxMJ40f7PjatiRpIaQkUCVWLb309iWja074pI5N7p/cd/ghSlHlViEDtO0gpUBYi9EWazMefeqbk0JI0tRds7GGSjTA6mWXbq9XGxtP5fqnmkftvsM/IFARpVIJTMia5VcuaLOrTCeNoxP7JidnDro5UqcYkyGkIFSlWwNVIgxLDA2MsWh4xc1RWNl66n1krM9sCdIsHj86uW/X8emDdHtNeknXB0Ms5ai6pRRVt5TCErXqECNDy6eq5YH1gTrdNadAgYVHQfALvITgFs4k7W7Ze+QxBgfqGK0xxjIyuIq1y6/gxe1db9m9/yF7ZGI3B489hpAZRlokkGlHtrUxiAmLNYJyOMiysXW3L1u0/va1K64SC211Z61FWwvGBzOtQXuC/8IL5fOQGAu79z3KZPNRoqqi3e7RS7rIqIbNMoxOMWYfvb2T3nHGAhIpSwzVxraUo+rdLxXxRKfX3DLTPuJcmERImmouWnsjtfLQRoBARbuvuug1fGnbR6gvrmKsodU9wrHJffesWHLxgl2ktZbZ5jGe2PtNRsdGkda5EEVhbXLvoUcaew59j24yRViKSHSCTjKEdH0h0FCOhhg9uu7ONcuvuHPp6Bqh1OnbSKZpb8OeQw9t23P4QbrJDGnaQxtH0rAWIQVBEGCN5fC0wWjBUG0pF6y61q5dccXIwpAmN46FtbgtLAjhyL4b46d4bSZl35GHyUwHbTTVcgm9/zFWL78c9YIOPfk81rvzgcfvY2CgBlZTqy5m8cjqkzqPIxN7eWLvtxlpDJIai1QpJjUI6yQ6YWR5bM/X+kdV8v9r782a6ziyPM+fu8dyNywXGwlwB0hKJLUmmFIqt+7soqqmrLrGynpGsrZum3mkPoL4EaiHfh0z6m1s5mFMsq6qNqvqyixxupTKVC4USG3cRBIgQRIEsV4sd4nN3fsh7gWpncC9pMTK+JlJIMEb4R4RHtePHz/nfyTKVRB79JQGx4v53i0ZxCtr81y780ekVPT39rK+qhgZPPi66/gd0Se/OXvR3pmfZGn1FuuNu81wI4HrKRylsAjiOF3E5N0e+nt2vzPQO8yBPeNCbFoh6Z4nvrI6Zz+bnmBp/TbVcBEp0nGjHBeJZWHdgLZYBL5boq97pDwycGB5dOczWQ5CxveOzMDPeOxYWJ55JdI1CqKAMRaMoKswSE9pYJMz1aOLwq0Ha6eu3Dh7/MbsR0S2hnISjDFEYUSSGJTyEAKUEkglEQKCcJHJmTkWKtdZWp21zz95THQyYU604nWb85uwYhNb7V9/36QUICxCGnzPxQqPyprBGk2SJFghiGWI40oQtnkqRRhVMSZ+rGKj55dvHZ9bvo7nuoCgXo/Yue1JXMc/C6lRMjw4VvFlqRzFCUopquEyCyvTbB8YpROGdKsdqRSGCEREI9TcmD3P7MJ0eT2YRagGiQlYX1lBKIWw6ThzpQNSUA0XWbk9z9356/zkB//BDvXv3sKC8vOfrwdrE5emfovyIwwBwtFIY7HaEicJRlviJMBYTSGfJ9YxS9UbVK+tEMXh8oE9P+iAR/hen6RIK5RYKRBtVsAcHhh97YLTfSrRNRId0YgS4qTO5akz9sj+l77lxOk/X7/1yXHHMwgHdBTjqRy93ds2uaixCGHQuoHWBtBIAdoKXCWREoKoiuM6FPM5lALHkaxHDbRJtrzAkUIRJQ2EhHrgECcFEKLtBZkxCZevf2Cv3vwDa40FhLLkfYXWkMSaIDBorUFIvJyPciV1vUDl7l0mb7nsGn7yVCG32SJI6U2o1peWz13+FfNr11EueL5EJ5qgERCuJVitcVwP5UgcRxFbzexShTAK2D1yaNyT6nvsXMr4UyQz8DMeI9Iv4k+v/AEv55LECVIpCn4P/T3bkfLbU0rSpFKLQHxpgk/jwNOtWGvpmPpEGNVf+fjKr4/fWfoUVAyJoRbGNKoBRa/MjqFRSoUehIAoqbG4OkOQVCjkXJTKEQSrXLn1W2Id2x89/VeiU4lzSimkACsMAomg3SJtLQS7to8SzSxAbBCmgZQKJSVpkIQgiVy8Yn/qzSWtqutKH0d5HerDwyeMGsfml28QRKsUCh5BELNz6El6iv33jS1LPlc6enj/TyY/vvYO/f1ltE2YXfiM7X377fbB0Q5drEjHq0zvZSNsEIQ3yPl5lAPVpXWszlHuHWWwfwStY6qNZSrrM0gnjb8XTsJ6eJsPL/0zP/nB/z7RVdxa+EaLREcsVmbo7+umXg9Qyqe7axuFXBklPVzlEUY1qo1lbs9fxHFdXN8l0BXOT72L7+Unx3Y917HBIIQC2zT02zxrziu+eXjsp6cmLv9tmgOUWHI5j0+vvs+R/T/iQZaoZy68Q29/iSiMQbr4Tg+lfG/fZvqxbWAPq7UjBGGV3q4epm5fwBKDkDiOQ63RYLi8DyklOZXDGkMcxPQUSxTy3c2zbH5JLWUajiaswVhwXR8p5BYWY/fattZw/urv7KWb7xHbOoWiT6IjgiBB2Bzlrl30lAZR0kVKhSZhbukGa+ECrgNr9VXqjbXjeb/rtc0u3lLRhjPl67MfU+wqEieW9fUQT3SxbeAp8m4RgcCgCeM6UVQj1iGrwV10Ud9XmC8j4/tDZuBnPHZcnvqYbTvzxEGI7yi6i31sH9jzrcdFcTB+Y+bTidt3r6bxuF/IK0x0gu/5xDqmmOvmhWf/8mXfzZ9ux9NvsXx48d23pmYnyBclUZJQXW9gYsUPj/wVQ+Wd9HYPnXWd3AmELUdxcLKyNjdaWbvLhcn3UE5EojX5fJ5rt89Q8Er22Sd/0RGjRwoFIk2yFaJp3DcnxvYMIMveHYdPdJfKJ5MkIYgCZuf+bzzlEMuEfK7Ajt6neWLfeBqHDRgsxmhKhb6XO3Ftj4KF5Zl3rt08h+tKtNGsrFV5Zuw5SsXPKzC5jju1a/gQExf/mSRJEMqyUr/L4sotBvt2d2whmS7SFAKBI9Nna0xMuC7Zv+unjAyN0tu9jUKu60Si41fqwdr43NINbs2dZ6V2C6kUpUKJ6bmLPF1dHC8Vtha+0SLnlU6P7Xj+mHQkoztGKBV66Sr0kfdLp5Xy3lTKOR0n4euNYP31HXNP8OHVfyGKajiuIjAVbs9fYsfQ/tfbywtIMcKiDSTG4lmL6EB+5N4dh8W5C+9YJUKstCAs2taYW7plt/Xv/sYbt7RyxwamgtG9aGvIuT3sGTnCZsM8hsq7RcHvslESkvMKUwvLy6P15DZJolFKIozHS8/+Tar/j0oTVk2M7+bpKQ30bfV7zdgEIVIVLoRFpTsiW6g+fe9z125+aC9P/4ZYVxGuRGCpryY8deDn9PXuoKc0SCnfc0JK57QQopLo5Njy0Oyp1fVFKuszXI0mNn3/WtSD9YmPL/2afE+OSGtMYtk1+BQHdo8z2Dty1vfyr4GoaJ0ci5LgZBg1ymFYZ3bxRhrqJlXHcg8yMjpFZuBntMF3E0xRra0wLIrNuHGBo3xyfvFbt0ertZWJDz55h2o0jyBNLrWANalXP4pipHRQjsJVBcaPHHsFN3+6nb7euH3RXp89h1QJ2jg06iFJoPiLn/wndg0fFmnl2NZ9tPhu4e2uQpmRwbFyd3Fg+d0z/x/C0QhCCsUckzMfcnDvD1/P5zpg9GDApLsVxlqM6JSsniDnFd8YGdz/hrWQ6LgsEpYdqZBKIoWgq9DD8OCoSOPv090Ua01bBuWjRBtNZe0uK+uzlPt6CSODI/KU8mU+r8CUFhLr7Rp889Doi8dvzJ2lWMwjFFy/c55t/WN2sG9nZy5agJQyVSlSijiOqVcjxg/9Lxwae/GNQq50wpj0HueEeKOY76Gve7ispLv86eQSmjpJonE9xeziFEP9e8puGwnr+VzXy88d/nMrBBRyPZ8LL2tJdTrKO5H3Syd6u4ZwXM/++sO3kEKglGJ57Q6LlZmTO7c/0Xbir7QCIdIiV8a2FrLt3XYpFONP/Tnvnf1/UL4kCWOUK/jks/c49tJ//tqxbK3l9x/9A/29ZcIoRkmHnFNmZGhsbLN9UMqhp2twI7G34BdsIjwgShcxRtDfs0O0KkO3/36n7RitUUJiEGDFFxRlNn9f12vLk1dvniPQqwgBSaIRscOLz/wNY7uefdVz82/ffz+ttTjKe3N4cPTNkcEx1uvLy9v695Y3v+uUXk8cRyytzDM2sBsbJeRyXewdPsLe4cNfrNXxpu8V3uwqpL8b7Nv5ShgHJ7P4+4zvI5lMZkYbfDfGWJqMqrGkhqk2CUkSjX/rgUKQzxfYs3Mne/ftZe/oKKOjo4yN7WdkZDt7do/Q19/D8LYBivkcQra2nLfovbeW6TsXEE6An/Ox2rJaqfHvXnyVfTufFc6GwSO+9NNRXmXvyFPimYP/hsQaIqPRxqC8mMnbn5zcUoe+gDEaMKlMZvN3nSt01Qz4ERBG9bcSHWMEKAFGJzTC+ufaaRn6jwtr1SV77eZZukp5jDVEQcDormcYKA9/5YIwnyu9tmf4CEkk0NqiteHOwiSLKzPN59ABLKQLCpMastpyYPdRnhz94dt5v3QCWobKvf8cx6uMDB1goGcXOkmIE40QgrmF62gdHW+nO1IquksDoqs48IXckfvHe9MAl4qhvlG0FmDT+PiV6hyV9YV2uvA5rDX3mrYb/2uL3cOHRH/3GFEUoY3F2JjV2h3Wa5XJrztmrbpo7yx+hue5aXiLKrJ/1w9oL99AbPzQiUYgUuUgHWGtHhUdWNDcj7EGpMQ2z2sxGGu2LHV66+6V0fVgHiklSrnUaxHPHniZJ/e9IHyv8PaX1kobl5t+x3QX+/rGdj4vWrkvD05rx1JghSTROs0hMgnrtWVqjdV3tInLrQXMFxdtvld4u7vYN/a4hBVm/GmRGfgZjx15vwSksbQgCMI61cbatx5XzHe//PTBnzLQ/QQ9uTHK+QNs636a3YNHEaSGGtaQJK3wHVsG2KrecT1YeytI1kGBUpKgEbGtvJex3c8+0GwgBBzce3Qq0akSSJLEWDSzC9e31J8vorXGIqApq2etTRPYOsR93vmKERarDEKkiX/G3NPgF82Y6MfFe2+tZXV9gZt3L+N6HrHWCByGyrvxvfxrWsckOibRUTnRUVkbjbGGUrGPvu6RVL5QG1zXMn3nE6r1leUO9Gojf6TlodaJYahvD4Vc96utT91LLr03pkuFnr5Crg+dpIpGQgrWqstorb990byZHlqL1glxEowHUfVkrbHyznp9eXm9tmhrjcpkPVjBd73UXNQaSDCmXdnWdExJKZvhJNDKKu+EirmSiqNP/Tn1WoBSDjpJSEyNK9cnRr9u4XZh8n0KRRdtNEoIXNnD3pFDL7ffo1SJK9ZNlSIhWpr/ZejU+5WewxiTZu1Ymxr3xmy5joUxmqWVWYJ4HaUUjqNwyDO66/kT9/KqPt/3lmF/75pEc3fiy7lVD4Lr+JWB8gj1RgMpBUZETM2e4+yFXx27PnN+eXlt1q5Wl5bDuHHcPETN/4yMTpKF6GQ8duwe2Y+2d5EyVTOoNpaZW7zJru0HvvE4z82d3j18+NUw2vuWsQYpVcVR7ttgy+cu/uYVz28anY4k1hFxEh3Pw4mtTozzS7deqQXLWJt6xmMd84PDP0ZtbOd++3mL+Z6xKNB2oN+nXgvT5Mh4ZSNRuB2sTfUxRVMuUIqmZ65DtO6b6/pvCOQrrlIENsDzcjiOx+ev/4u7GN9f4iQcv7NwjULJwwqBowSlrl7ipM7tucuTQshmwnbqDZfSQUmF1pr+nmFuLS6iHElXscBCZZL55ZvlUqF3y/HDLYxN8xiEgNTWkSjhfK3B0/q1kk4FK9HagrTkci6NSrBhGLaDtYYoDl6pNlbeiqI6UVwnThpUGxXqYZUkCTFWk3P90UZUx5iYRAtcoZBCIYRsa6y35F5dpRBSIEXqGLDYjfoP7TLUv1t0F7Zb5cToBIKoxlzlGksrR+xg3w7R6gekxchmly8jHIHjSOqRZvvwfrw2QwFTBEEQNAvHQT6XQ0iFxYwCHVV4SZIkXURqDcKkijxbOpMljBqvJ6YOaIwB11GMjhzGdfw3vvkBde47o5DvGjt6+NjyxMVfYlyNchSNqML03BqLazfJ57pQIl/e1r/rVFeh/1Qh103OK1Aq9nZU+z8jo5NkBn7GY8dzh3/MHy69jeOopo56yEr1LmHUOOZ7udNf94UvhMD3Cm/7Xv7efjZpPHUYRtbzASlRUjVDf3RbBs7aeoU4boBMtZQFgv7eYR58QkorvkZBTL6QY2WlSrGQI4qCB9Cpf7DzC5HG0CJMavFtuOE6FzKjpHPWGIOzEWfvtG3MfpdU65WJqzc/oFgqkiQarCXUNW7c/Yjp+fNpvJMFi8H3HLAqTXKULvX6OnEUIqSLkeDnJZ9d/yMjg2OnCvnNyvvdT9MEtvfCy+U3SkHe9/vmGJDNQj+OozpSpTNJovL80vTy0toMc8uTJLqBRQOWWAeEcdD0MGtI0vHcqNcpduURytlI4OzEUGwVMbJIUJDeqLYvEUjv84tP/yW//vD/pVwuUa83CO0KU7c/ob88vBH2JgTcmLlkNRGIVLWqXtUc3Pd8xxRYEq0Bke4OKJWGmzyEgqvpwjV1CNiN3aOtkej4FYRGybTaszGG3u6hLeQLbH2guI5bObj3+TeMSV6fun2OMFpPdxYdQxAvEyWrGATrjRkc5aOkT97rYee2Jye3D+ylt2vw+++ZyPiTIzPwMx47dg8frPz6I8quB3Ec4/seq7U55pdvvbNr+4EH+KL9/EeklCjZ1ISnNWnR1qRF8zxCtGJhdXOi3+xsm8aGYi3WmDQsybJlj+b9SCHvi2VN+2Zs50J0Po/YMCSxshle9fihjeba9CcY6ghyGG0QwhKbEN1YbnrR0+JlCIEKLAaRPjvlkMSaRCd41iHSCcVinrmFa6zVlo7nc5uX97ufDYPIpiE4mwm7TnX05cYioZl+vuUFrtYJV6c/Wr5y43ckVNE2RClBGhWqkNLBkS5Sekjp4uRdsJI7c4upYUVnqkm37qdthXNYuxGO1sm46dFdT4/94eOeSYvGcR1QCUvrN6msztn+3u0C0rCWsxffJRYh+ZxHbb3BjqFDdBf7NiWN+U0oKdO1OrKZVCzuU7fpHFJKpJSpVCaitZjcUjtCiIqQaXiNNTZV1TLpQnCTZ9pK8xvHFnKlE4fHXpzq7R48dfvuZ6zVF2iE60TJGghQypKYKlrUsQms1O5Sqd1lYWWMZw783G6+DktGxsMlM/AzHjtyfunoSP/+yaXaNRypsMZSi5eYvnOR/p7hk4V814nNnE80k/yADW+UtXYjTnzr/SzgOB5BUieMY4QjaITVTZ3DWovrKeI4QTmqGVXQXpGeFi2DJ51GJcJa4o244c7NVRsJtK3QCAEdsd6+A+IkfOWjz96jf6iLer2BFAolfVw/hyudZvEwSWspp02SxstY0wzNkiRJjLZVEhPQCCJyBcXlyTMMlHfitF346j6z9QEt/PRxCIRMF3ydMHyXVu7Ysxd/ifIaKAlCuHTltlMqDCCli+vkUFLhuyVyfpG8VyTRmsWVJWK73PRwG6zpjPvZWNtcGNsNL3Enx7jr+FPPPvFvOXP57+nt6UIKQS2Y5+bsFfp6toOAuYVpG8YVrGdxlWBmcY1/9xfHOpt7Iprvm2gq20iJFJ0vwCRortVbO4lp0bwtGfiO8t4UOMds+sRBCJZWZ7ewi9TuVo8g5xff3D385JuD5R2T9aA6urw6y9LKDEFYpRGtsVJfIIka6bgUYONlbszWyHtdPHPwZ+Pf70rqGX9qZAZ+xmOH47hTR8Ze4r+/f55ybxdGa6S03J6/RFeh//UnR4+e9r3NxLS2JinRNChaiWTtJVP19W7DuVUEVogTjee7TN48z74dzzzwpL5er0yWujyiKMH1XHQCpXxvW/36HNaShuJrwEXrh5BAZm1Z0Iy2SLdGOt/GI2Lm7rW3NGsI+jHWkvdLjJQP0V8eRim36cmU98RaLE1jK1W2Ucoh0QnXbp1hfvUaURTT213iys0PGH/q5cmuYt+mpRI3aNrzhvSZpp78Bzy02e/WSdox8q01fPrZ+2ixRiFfJGgE9HYNcnDPT+nrGUEKdVZKdVYIUVHSOS2lnJLCmWqEtVMDvcPH71SW09Y7El2Svs8Kmot2i24u4DtnWKdt7Nv5NB9c+iWJNohEY4Rhfvk667WnJ7tL5bHz1/5IvqSwwqdWr9HXvZtWjH6naDklrDVplW/YsuH9je3YNKRPIO6901t6WALX8d7GyI1FmEVwZ2GKOA5OOsr9VmdN61l+ndLNZnGUS1exb6xY6KXcPXhs1/aDJ+M4Gq831pit3GC1Ns/s/BRBXCGxafXgm3OXGB4Yndixbezx9Fxk/KskM/AzHjukkIwMjr49NvL8KzfnP6ZUKiCkJNJrXJh6n1jH7xwZe/G1fK745oOcr6UDn0rLNadrkRYvaofersGXJfl3IPVGeq7L9ZmPWK3+uX3QmM2JT0+PdncXCRsNXMcjSSQH9j/XVr9atBQq0onRYptKPSkdlK0UomLv8wynaiqdS+Z9lPz+w39iaKCXRhiCFZRygxwafYlSsfyyQFS+FKZgbbl57c3fiwrY8vzSrcmZhWtYC2EckytKzl95f/Sl5/+6zR6mBpc16WrqwZ5gKyRGYA0IJ80f2Kp1ba3ls+sTbNtRQGtNog09XdvYMfTEmOt4U18eV+lY0yY5tlZbbkolqjS/oRVqtGVai3Uwphl4hMV2otLVFyjku/ue2PvC8oXrv6anu5tczmdx7TZ3F2+Meq5/fK1+F5RGScns4gp//fP/o+O5KKK1ysOQaN3RMKSUpg6+MffObVs/thLSZVFK4Xs9YBRSaBKjsTLkwuQfXj965OVvNfBb42OtumR9r/Bazn+w7/2v6sv9Y1Mg8Nzcac/NHQXo6eqnrzz8ehjVT04WP+Lc5f+ONukO63pjiaWVu+zYtvX1eUZGp8lkMjMeS4r5rlePHjlGX9eetHhUolFKEFHh06vv8puzf39q+s5n9kE80tokKCmJY422GqtNU72jPTw3d3r39idR5NFGE4URXb0evz3398wt3tiYFr8Kay2fXvmdXahcRWKJoxisQFFk9/ATr37lQZtEKTdd3AiLFGnCchA2mv/aOcNgIw4a21SXMW3vjnwX3F2Ytsu1W7ium4436dKVH6Lcs014jn/adf2zruNPuY43lf70p5TjnXWVd7b1O0e5FUd5UzuGDlDK9yOEIAgjenu7OXvx/0frNmQhm6tTa5ohKa28hwc6NPVutzZXTJsLsEa8jqNUmqNAuihPq31+VX8EiY6ZX5oeXVybwfNcUoM/7U97Gz7pwXESpaavFM2dJINt+w1vkV6To9zK6I5nadQioihGCIkhYKU6z5Xpc6e0rRMFAfV6DWWL7Bl+suPeXs/1SCVTm152BWHUONW5FtIui2bYWTMlqOkU2fzZbLN2w67tByh5fUipSOIEL+9x9ebvuXjt9w/wkAT1YP3kmU9+xc3ZS1u61kTHrKwv2CgOxlu5V1+sGSGlQ84rvtFdGhD93cMASCetGG1NOndkZHyfyAz8jMcSISSDfTvFj575K3oLe1iprCIFFAs5pBvy2fTvef+j/8Z7E39nz1181y5WZmwQ1o5HcTAeRo1jtcbqW8urs/bK9Dk7ceGXNohWCcKAguuR8xxcBa7jtdlHwYG9z7xR9IYRNpXpQwiu3/2I30z8HR9f+bWtNVbfuT/W1BjN8upd++Gld+3vP/5HlJdgraW7q0gSCp574hf4XuHtdu8fQM7Pn4hjjRSp6oaUBghYr1UmtEnazkFoIYXEUQohFNZIgjAmjuOOKLU8Ss5d/B8MDvVQD0OkkOTdHg7sfn5DzvGet/TzXsB7oS/NWHchGB7ce7SnOIKrXDCQJJZil8vHl3+75ZsimtaWNannVkj5wB5c26wBYZsSi0JuzfZshUsc3HuUej3AcRwMhtmFG1y//amNk3D08583rKzN2Y8/+5WdOP/PJHGIIM2rcUSa/N5eyEV6bD5XII4NNBNQXeWQJNGWCzN9ZUtC0Ns1+Pa+4aepVWvoJEY4luuzn3Lh+m8J4nWiJGFxfpGfH/0bPl/8q0N9MALfdXGkJA4SCgWXz6bPHI/jYNwYjbGaRMc0wurrUdw4tlUhgbQissRRTmv/B7sFWdXWox3q29m3f/dRXJHDVQpHSrSsM3Hxl/zm3N/bazc/ahrf95wEANX66lvnr/7OfvDpP75+c/4Trk5/sKXraQTVifc++DveP/ffJv7lj//Vvn/uH+yt2as2isPR1kLQ2lTxKQhqJydnPsHzPXI5H99zybkFSvmeLbWdkfGwyEJ0Mh5bHOWyZ/gJ4Tk5++6Zv+XWrYtsHxmg1Fsil3MIgnmm7s7BrMeNOx/ju6VTthmDa2yCNjG1xjL1sILnO+TzPkXPJ2wENOqGnFdoO2GqkOs68cMjf/b6mQsRtfgOvq8YGuxncXma1Qtz3Lxz6ZgjfWutwHV8sJq12iJL6zOonMVg8R2f5YU1fvzcf+TAngcrkvUg+G7hjSDQJ728SxAH6S6BXuW9D//ruK8KdufQEzw5Nt6R9rSONzxdcRR3tKDWo6BaX3lnduUz+vp81usBjuviyV629e/5xvvzdcap6+TODvePUaneRLBGtdqg3NfNmfO/5MmxH75eyJXe2Ez/RDMEymiNNQYlHYR98F0oo3XqbbemWWRKbCRsilZA/AP2AyRHjxzjb0//F4Z3DeK6DvVwgfOTp7l997PJnq4hlHAIozrr9QrV+iJzlas0GjFFr4iJE6SnNtRUTDN/oR1Gdx4m1As4jotNEuYq0/zx419OHhr9IX29w6JT8fiFXOnVpw7+xM798Ub6HaMT1mq3cB0Xz1MgLdLmODT24kOJ5di3+ynOXr5OvjtHWI+xNub81PvcvjM14To+nushHYFONE/ue4GRbWNN7bDNXb/WCdKSKgZpgzV6yzH4AK7jVQ7uPXpicfnOyZmlT8gVFaEB4wZcvPFrbsx+wuXrZyeUcFBSorVOHRBOTDWYx/MMXT3ullXAwqgx/snl37JrzwhBmFCvx0ze/oTe0uCkIz2kUJimgW9Ewmp9mnzex1OKWi2gJz/E9oHdWYJtxveKzMDPeKyRUjEytE8ce+lVe/7KGS7dmGClskBvbxe5fB4/lwNrSPQytXgJbWKSRCOkQipJqcehV/VjjKFaqzN9dw5pS/zsxb+hkCsd7UQftw/uES889Zf28vUPuLN0nnzJo3+gG4RgLbhBHMdIFI7jIJVCeZLBbSWkFKyvVYnqHi8c+d84uPdoxwwRSGPwD+17iWszv6VYyNOII4SMmVn4lJVKnVot5Mmx9ouZplUuLVJIPNfFdXyUUo+VkM6VGx8e6y/nQQh8P4cnchzcNd6Wd3nfrsOnJ2fOHYuTKkqlScj9Ax7nzv+Pkz89+r9uysCnuVMgpSSf9xHSJajXN6FCkxaBKng+ynXBNu5p6m/K+Es/O1DeMfbsEy9PXpn5HT3dPo5SOCpkNZpiZW4abSzaREip8T0HR/oce+lV1murXJ5+l4LroWNNZfUu9frqRKlYbutd/PEP/j3/8N7/Rf9QD1oLhK1ya/4ceT9PV6lv3HX8s514t9Lvo9E3D+9/8fiN+Q+QSqTqVwJ8z2WtWuPnL/wHHOU9lOJIB/Y8++rV6+feWqvdpKerhLUxWiesNK7iOC6+8XCtR3UlYO/I4VQNx7KJd3EjXyKNnXccHEcRC5CyPbWevF964wdH/uxk7lqRS9O/xc8pPNelp6uIsbAaTBHHSVqYjzT2veDl6OrxqNdiKssNfvDCS1to2aKkotxdppj36O4qghBEcchKYwqdJGgDUhiEglwxT6nLR9uE9WqIJwd4+sDPKBV6OzJfZGR0iszAz3jsEUKwbWC36OnqP75v16FTq9UF7sxPMrswRc1v4HkSz1V4vgN4Te8PWCOIAkMtinBknp0D4zyzbyfdpTJ7Rp4UnUuAE2wf2CtK+d53bs/tPXbl1lmq9Vl8X+G7BfzcvVi5NBYeosDgijwHdx5lqLyHvTuPPARz2PLMwR+fUFKcvHLr93hKoXKCfL4IJkcuV+hIK4lJxj0nj9USz/GRwmsmFz4uFr5levYCeA5RbMEIXLebvTsPtZULUcr3vLy9vM9+Nr2AVQk1E1MsFpie/ZQXk78Y3VyFTIuQEs/NIayDMYJvD6NveW4truuSyxVQ0kWi7isytLVn5Dr+1PjhP3sj7xVfv3rzDA2zjut55PI+0tVYbZEodGBw3D5+Nv6X7Nv5nJhfummv3DpDHBuMtdxdus7K+sJ4qbhlSX4AdmzbL1586t/byZkJ4mgVpQQ20VTra8RJ+Lrn+l94lltPMi/kul7b3rfv+OTMBL6SKCFwXTctnhcrxnY9W+moNOZ9+F7h7R+P/zVXb5zlztIFXN/HEZpSwQEhMAbiEMrdw5SKaUjJVroihURJD0cJtJHYtJhbew8JKHdvE88f+sWpwb5dx6dufcT07GeEOU2hmMdxfHzPR8o0GdwYS72mcaTDSP/z7B/uZ/fw4Zc336qgVOgd+8WP/uPk9OwFltfvohyN7+fIdxfSsCaj03YBbQS1Wowiz4GRF9m5/SAjQ/s66nzJyOgE4nGLg83I+Da0TlitLtqVtUXCuEEQ1livVUh0SJxEaB3jOD6FfDd5v4u8V6BY6KavZ/vZUqHn6OYrKG4Gy/zybbuytsB6fYVqfZk4CVK9dCsoNvtUzPdQzHcx0LfrtfyWVSG+vS8gaIS143fmJk/FSYOl9VmwFs8pMDwwxs7t+9uetbRO+PDSv1jHEYRRhNGGndsPsmv44GMzI35w/lc2jOp4bh5HOZS7h9nX5qLLWsvq+oKdmZsiCKsImXpGtU547tAvXs1tKtfCsrK+aC9d+x1SgnRcHJlj346n6e3+ZsUmi2Xm7lV7Z/5yWpBNKnJeN4f3/+hou7reUdQ4Nrc0/c5qdZGVtQWq9RWsNbiOTyHXRXepn77eYbYP7hVSKIKwdvzGnfOnllbvUG+sonB56sDPGBrY3fZYieJgfGbu2sTy2hxr1SWUdBnb9TRD/bv7XMf7gpRkeypSlbU5+8GFf+Tm3HmUkvh5n/X1Oof2/IyXnvmrsc0t3jZPvbF2am75xvFqbYV6Y40wDlDKwfeKFPM99JT66e8defmbKn9/E3OLN+3Nu5/iuj5xHJLzyhze/4JQshM+wzRJeHntrq2szlMP1qnVK6xUF4miOo7yyOe6KOV7KOR7KBV6GCjvOJ3ziy+3U0ciSWIq6/N2vbZCENaI4wZBWKUeVAmiBko5FPJF8n4Peb9EqdDNUN+uNlR7MjIeLpmBn7FlLJ2tBvkwsNaS6LgcRvW3tE6OaaOxRiOVg+fm3nQd/w1HOVOdlqt7gJ4RRuF4GDdOaR2PG6MRQuK5/mnX8d/wXP/0w11ofBljNLVgbcIaM6qU+7bv5V9rv/ASgCUI68fTNsyosXq83cn4UVNrrL5lrS0r6ZwWUlQ8J/dmZ8aMJdEJWsevCERFm+SYsWY055deVZs8v9YJQVh7y1ozKqU6q5Rz2nVzb385fr31nX/v3Y2TcDSKGqdMM1HSc3MnPDd3evNeya82jLWOCaL6W2HUeMUag5QK1/W/wihL39dGUJ2IknBUCUUx3zPmup0xiK21xHE4HkT1t4QQlWK+++hXPcd2dfITHXP24mk7cfmf6OkpYYzGMd0c+9H/yWB55yPz9sZxMB7p6LhOkmNSyinX8d50Hf/t9Jq3vohJdEwQ1t+SUk4Zo8cd5b2Z8zuT/N/C2FSKU5uEMKq/FYT1V5Ikao0dfDf3hufmTijlNNWWTMdkR40xaB2Pxkn4ehSHxxOdIIXEdb2znps74Tr+6VRm+MvvUkbG94XMwM/4E6SDGu//6ngU9+Zxu/+PYhK//3u4/XY2mxx7/3Ebhd8e+vWKb/j7d017/ak11k6dOf9Px6/NnqGQ92nUAp478Bc8c/DftL0rslU6W9zr3jmh/eJS337urxov93+W5mehc+OopZ5z//V938ZpRsbXk8XgZ/wJkn1Bfz2P4t48bve/ZWA87Da4r532DImtGjppRdCtHbvJlr7l7981W++PsYbFyu3jCyvXKeZ9dGLwnC6GB0ZxHf87U1p5GEb4w9yJ+Py5v2q83HtHHk430jY+f+7v2zjNyPh6Mh38jIyMjG/lUU3sX9bSb+88WzgySxZ8YIw1rNcqE3EcjEdJONoIa8fnlqbt1J2PifQaUgriJGFk4ADdpYGOKPVktHhUzojsmWU8nmQe/IyMjIyMjE1ijGby1qd2dnGKgt81gVWEcY31+hxza9fxPIG1Ft/tYs/wYYr57kxGMSMj45GRGfgZGRkZGRmbRJtk9OMr79GIl9E6QeCgdYiQCcoTSOWTRJadg4fYPrDv7KNP5M/IyPhTJjPwMzIyMjIyNom1tlwLVyj3uQRhQhQHuFJiUThKEUcJ5cJuDu4+SqnQk3nvMzIyHimZgZ+xZR4HmcyMjIyMh4EQcmrn4AHuLp8n1hFaa5RyUUohbRe7B/YzuvNZtvXvEY9a8jYjIyMjk8nM2DKZgZ+RkfGnicVay/LqvL1++zxh2MDYtEiY7/r09W5n+8DeN/O50muZcZ+RkfFdkBn4GRkZGRkZm+BenYH0z2kBPTMKoqKUqqRFkDLnR0ZGxndHZuBnZGRkZGRsgodRNCojIyOjk2R7hxkZGRkZGZsgM+4zMjK+72QGfkZGRkZGRkZGRsa/IjIDPyMjIyMjIyMj42vJwrkfPzIDPyMjIyMjIyMj42vJwtIePzIDP2PLZCv6jIyMjIyMjIzvH5mBn7FlshV9RkZGRkZGRsb3j/8JGAt6AMAOYCMAAAAASUVORK5CYII=";
function isWetWeather(weather) {
  return weather === "rainy" || weather === "snowy";
}
function isNightNow() {
  return (/* @__PURE__ */ new Date()).getHours() >= 17;
}
const REXY_RAIN_MAP = {
  basic3: "rain11",
  // アルバ・イーグル
  basic1: "rain9",
  // バーディ／ベスト更新
  basic4: "rain12",
  // パー
  basic9: "rain3",
  // 打数飛ばし
  rsave: "rain2",
  // ラウンド保存（晴れは basic4 を使うが雨は rain2 のため別キーで判定）
  basic6: "rain5"
  // 分析アドバイス（ラウンド別）
};
function rexyPoseWeather(basePose, weather) {
  if (isWetWeather(weather) && REXY_RAIN_MAP[basePose]) return REXY_RAIN_MAP[basePose];
  return basePose;
}
function rexyCostumeForWeather(weather) {
  return isWetWeather(weather) ? "rain5" : "basic7";
}
function greetingByTime(nick) {
  const h = (/* @__PURE__ */ new Date()).getHours();
  const g = h >= 4 && h < 11 ? "\u304A\u306F\u3088\u3046" : h >= 11 && h < 17 ? "\u3053\u3093\u306B\u3061\u306F" : "\u3053\u3093\u3070\u3093\u306F";
  return nick ? `${g}\u3001
${nick}\u3055\u3093\uFF01` : `${g}\uFF01`;
}
function rexyDayKey() {
  const d = /* @__PURE__ */ new Date();
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}
function rexyDailyIndex(key, len) {
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = h * 31 + key.charCodeAt(i) >>> 0;
  }
  return len > 0 ? h % len : 0;
}
const REXY_ANALYTICS_LINES = [
  "\u524D\u56DE\u3088\u308A\u4F38\u3073\u3066\u308B\u3068\u3053\u308D\u3001\u898B\u3064\u3051\u306B\u3044\u3053\u3046\uFF01",
  "\u6570\u5B57\u306F\u3061\u3083\u3093\u3068\u5473\u65B9\u3060\u3088\u3002\u4E00\u7DD2\u306B\u898B\u3066\u3044\u3053\u3046\uFF01",
  "\u5F31\u70B9\u304C\u5206\u304B\u308C\u3070\u3001\u3042\u3068\u306F\u4F38\u3073\u3057\u308D\u3060\u306D\uFF01",
  "\u3044\u3044\u6D41\u308C\u3060\u3088\u3001\u3053\u306E\u8ABF\u5B50\uFF01",
  "\u3053\u3053\u3092\u76F4\u305B\u3070\u3001\u3082\u3063\u3068\u826F\u304F\u306A\u308B\u3002\u4E00\u7DD2\u306B\u304C\u3093\u3070\u308D\u3046\uFF01",
  "\u7126\u3089\u305A\u4E00\u6B69\u305A\u3064\u3002\u3061\u3083\u3093\u3068\u898B\u3066\u308B\u3088\uFF01",
  "\u541B\u306A\u3089\u3067\u304D\u308B\uFF01",
  "\u4E0A\u9054\u306E\u30B5\u30A4\u30F3\u3001\u6B21\u306B\u3064\u306A\u3052\u3088\u3046\uFF01",
  "\u3075\u3080\u3075\u3080\u3002\u304D\u307F\u306E\u3044\u3044\u3068\u3053\u306F\u30FB\u30FB\u30FB\uFF01",
  "\u541B\u306E\u6210\u9577\u3001\u3061\u3083\u3093\u3068\u898B\u3066\u308B\u3088\uFF01",
  "\u3044\u3044\u767A\u898B\u3060\u306D\uFF01\u3082\u3063\u3068\u3046\u307E\u304F\u306A\u308B\u3088\uFF01",
  "\uFF08\u5927\u304D\u304F\u5909\u308F\u308B\u4E88\u611F\u30FB\u30FB\u30FB\uFF09\u5927\u4E08\u592B\uFF01"
];
function RexyIcon({ costume = "basic", size = 60, alt = "", style = {} }) {
  const src = REXY_IMAGES[costume] || REXY_IMAGES.basic7;
  if (!src) return null;
  return /* @__PURE__ */ React.createElement(
    "img",
    {
      src,
      alt,
      "aria-hidden": alt ? void 0 : true,
      style: __spreadValues({ height: size + "px", width: "auto", display: "block", flex: "none" }, style)
    }
  );
}
function RexyBubble({ costume = "basic", size = 64, children }) {
  if (!(REXY_IMAGES[costume] || REXY_IMAGES.basic7)) return null;
  return /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 0 } }, /* @__PURE__ */ React.createElement(RexyIcon, { costume, size, alt: "" }), /* @__PURE__ */ React.createElement("div", { style: { width: 0, height: 0, borderTop: "8px solid transparent", borderBottom: "8px solid transparent", borderRight: "10px solid #f0fdf4", alignSelf: "center", marginLeft: "2px" } }), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0, background: "#f0fdf4", border: "1px solid #86efac", borderRadius: "10px", padding: "10px 12px" } }, /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", color: "#15803d", fontWeight: "600", margin: 0, lineHeight: 1.5 } }, children)));
}
function AnalyticsRexyGreeting({ hasData = true }) {
  const randLine = REXY_ANALYTICS_LINES[rexyDailyIndex(rexyDayKey(), REXY_ANALYTICS_LINES.length)];
  if (!REXY_IMAGES.basic8) return null;
  const line = hasData ? randLine : "\u30DB\u30FC\u30E0\u753B\u9762\u304B\u3089\u30E9\u30A6\u30F3\u30C9\u3092\u8A18\u9332\u3057\u3066\u306D\u3002\u5F85\u3063\u3066\u308B\u3088\uFF01";
  return /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "18px" } }, /* @__PURE__ */ React.createElement(RexyBubble, { costume: "basic8", size: 64 }, line));
}
const CLUB_MASTER = [
  // ウッド
  { id: "1W", label: "1W", category: "\u30A6\u30C3\u30C9" },
  { id: "2W", label: "2W", category: "\u30A6\u30C3\u30C9" },
  { id: "3W", label: "3W", category: "\u30A6\u30C3\u30C9" },
  { id: "4W", label: "4W", category: "\u30A6\u30C3\u30C9" },
  { id: "5W", label: "5W", category: "\u30A6\u30C3\u30C9" },
  { id: "6W", label: "6W", category: "\u30A6\u30C3\u30C9" },
  { id: "7W", label: "7W", category: "\u30A6\u30C3\u30C9" },
  { id: "8W", label: "8W", category: "\u30A6\u30C3\u30C9" },
  { id: "9W", label: "9W", category: "\u30A6\u30C3\u30C9" },
  { id: "10W", label: "10W", category: "\u30A6\u30C3\u30C9" },
  { id: "11W", label: "11W", category: "\u30A6\u30C3\u30C9" },
  // ユーティリティ
  { id: "U1", label: "U1", category: "\u30E6\u30FC\u30C6\u30A3\u30EA\u30C6\u30A3" },
  { id: "U2", label: "U2", category: "\u30E6\u30FC\u30C6\u30A3\u30EA\u30C6\u30A3" },
  { id: "U3", label: "U3", category: "\u30E6\u30FC\u30C6\u30A3\u30EA\u30C6\u30A3" },
  { id: "U4", label: "U4", category: "\u30E6\u30FC\u30C6\u30A3\u30EA\u30C6\u30A3" },
  { id: "U5", label: "U5", category: "\u30E6\u30FC\u30C6\u30A3\u30EA\u30C6\u30A3" },
  { id: "U6", label: "U6", category: "\u30E6\u30FC\u30C6\u30A3\u30EA\u30C6\u30A3" },
  { id: "U7", label: "U7", category: "\u30E6\u30FC\u30C6\u30A3\u30EA\u30C6\u30A3" },
  { id: "U8", label: "U8", category: "\u30E6\u30FC\u30C6\u30A3\u30EA\u30C6\u30A3" },
  { id: "U9", label: "U9", category: "\u30E6\u30FC\u30C6\u30A3\u30EA\u30C6\u30A3" },
  // アイアン
  { id: "1I", label: "1I", category: "\u30A2\u30A4\u30A2\u30F3" },
  { id: "2I", label: "2I", category: "\u30A2\u30A4\u30A2\u30F3" },
  { id: "3I", label: "3I", category: "\u30A2\u30A4\u30A2\u30F3" },
  { id: "4I", label: "4I", category: "\u30A2\u30A4\u30A2\u30F3" },
  { id: "5I", label: "5I", category: "\u30A2\u30A4\u30A2\u30F3" },
  { id: "6I", label: "6I", category: "\u30A2\u30A4\u30A2\u30F3" },
  { id: "7I", label: "7I", category: "\u30A2\u30A4\u30A2\u30F3" },
  { id: "8I", label: "8I", category: "\u30A2\u30A4\u30A2\u30F3" },
  { id: "9I", label: "9I", category: "\u30A2\u30A4\u30A2\u30F3" },
  { id: "10I", label: "10I", category: "\u30A2\u30A4\u30A2\u30F3" },
  // ウェッジ
  { id: "PW", label: "PW", category: "\u30A6\u30A7\u30C3\u30B8" },
  { id: "W46", label: "46\xB0", category: "\u30A6\u30A7\u30C3\u30B8" },
  { id: "W48", label: "48\xB0", category: "\u30A6\u30A7\u30C3\u30B8" },
  { id: "W50", label: "50\xB0", category: "\u30A6\u30A7\u30C3\u30B8" },
  { id: "W52", label: "52\xB0", category: "\u30A6\u30A7\u30C3\u30B8" },
  { id: "W54", label: "54\xB0", category: "\u30A6\u30A7\u30C3\u30B8" },
  { id: "W56", label: "56\xB0", category: "\u30A6\u30A7\u30C3\u30B8" },
  { id: "W58", label: "58\xB0", category: "\u30A6\u30A7\u30C3\u30B8" },
  { id: "W60", label: "60\xB0", category: "\u30A6\u30A7\u30C3\u30B8" },
  { id: "W62", label: "62\xB0", category: "\u30A6\u30A7\u30C3\u30B8" },
  { id: "W64", label: "64\xB0", category: "\u30A6\u30A7\u30C3\u30B8" },
  // パター
  { id: "PT", label: "PT", category: "\u30D1\u30BF\u30FC" }
];
const CLUB_CATEGORIES = ["\u30A6\u30C3\u30C9", "\u30E6\u30FC\u30C6\u30A3\u30EA\u30C6\u30A3", "\u30A2\u30A4\u30A2\u30F3", "\u30A6\u30A7\u30C3\u30B8", "\u30D1\u30BF\u30FC"];
function normalizeClubId(id) {
  if (!id) return id;
  const m = /^(\d{2})w$/i.exec(id);
  if (m) return "W" + m[1];
  return id;
}
function clubLabel(id) {
  const norm = normalizeClubId(id);
  const c = CLUB_MASTER.find((x) => x.id === norm);
  return c ? c.label : norm;
}
const CATEGORIES = {
  // ── ティショット（全Par共通） ─────────────────────────────────────────────
  tee: {
    label: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8",
    options: [
      { id: "good", label: "\u25CB", quality: "\u25CB", score: 0, color: "green", nextState: "approach", shotCount: 1, penaltyCount: 0 },
      { id: "ok", label: "\u25B3", quality: "\u25B3", score: 0, color: "yellow", nextState: "approach", shotCount: 1, penaltyCount: 0 },
      { id: "bad", label: "\xD7", quality: "\xD7", score: 0, color: "gray", nextState: "_sub", shotCount: 1, penaltyCount: 0 },
      { id: "greenon", label: "\u30B0\u30EA\u30FC\u30F3\u30AA\u30F3", quality: "\u25CB", score: 0, color: "green", nextState: "on", shotCount: 1, penaltyCount: 0 },
      { id: "cupin", label: "\u30AB\u30C3\u30D7\u30A4\u30F3", quality: "\u25CB", score: 0, color: "green", nextState: "done", shotCount: 1, penaltyCount: 0 }
    ]
  },
  // ── アプローチ（ティ以外の全ショット） ───────────────────────────────────
  approach: {
    label: "\u30A2\u30D7\u30ED\u30FC\u30C1",
    options: [
      { id: "good", label: "\u25CB", quality: "\u25CB", score: 0, color: "green", nextState: "approach", shotCount: 1, penaltyCount: 0 },
      { id: "ok", label: "\u25B3", quality: "\u25B3", score: 0, color: "yellow", nextState: "approach", shotCount: 1, penaltyCount: 0 },
      { id: "bad", label: "\xD7", quality: "\xD7", score: 0, color: "gray", nextState: "_sub", shotCount: 1, penaltyCount: 0 },
      { id: "greenon", label: "\u30B0\u30EA\u30FC\u30F3\u30AA\u30F3", quality: "\u25CB", score: 0, color: "green", nextState: "on", shotCount: 1, penaltyCount: 0 },
      { id: "cupin", label: "\u30AB\u30C3\u30D7\u30A4\u30F3", quality: "\u25CB", score: 0, color: "green", nextState: "done", shotCount: 1, penaltyCount: 0 }
    ]
  },
  // ── パット（変更なし） ─────────────────────────────────────────────────────
  putt: {
    label: "\u30D1\u30C3\u30C8",
    options: [
      { id: "p1", label: "1\u30D1\u30C3\u30C8", quality: "\u25CB", score: 2, color: "green", nextState: "done", shotCount: 1, penaltyCount: 0 },
      { id: "p2", label: "2\u30D1\u30C3\u30C8", quality: "\u25B3", score: 1, color: "yellow", nextState: "done", shotCount: 2, penaltyCount: 0 },
      { id: "p3", label: "3\u30D1\u30C3\u30C8", quality: "\xD7", score: 0, color: "gray", nextState: "done", shotCount: 3, penaltyCount: 0 },
      { id: "p4", label: "4\u30D1\u30C3\u30C8", quality: "\xD7", score: -1, color: "red", nextState: "done", shotCount: 4, penaltyCount: 0 },
      { id: "p5", label: "5\u30D1\u30C3\u30C8", quality: "\xD7", score: -2, color: "darkred", nextState: "done", shotCount: 5, penaltyCount: 0 }
    ]
  }
};
const BAD_SUB_OPTIONS = {
  tee: [
    { id: "bad_bunker", label: "\u30D0\u30F3\u30AB\u30FC", quality: "\xD7", subType: "bunker", score: 0, color: "gray", nextState: "approach", shotCount: 1, penaltyCount: 0 },
    { id: "bad_1pen", label: "1\u30DA\u30CA", quality: "\xD7", subType: "1pen", score: 0, color: "red", nextState: "approach", shotCount: 1, penaltyCount: 1 },
    { id: "bad_ob", label: "OB", quality: "\xD7", subType: "ob", score: 0, color: "darkred", nextState: "approach", shotCount: 1, penaltyCount: 2 }
  ],
  approach: [
    { id: "bad_bunker", label: "\u30D0\u30F3\u30AB\u30FC", quality: "\xD7", subType: "bunker", score: 0, color: "gray", nextState: "approach", shotCount: 1, penaltyCount: 0 },
    { id: "bad_1pen", label: "1\u30DA\u30CA", quality: "\xD7", subType: "1pen", score: 0, color: "red", nextState: "approach", shotCount: 1, penaltyCount: 1 },
    { id: "bad_ob", label: "OB", quality: "\xD7", subType: "ob", score: 0, color: "darkred", nextState: "approach", shotCount: 1, penaltyCount: 1 }
  ]
};
const DIST_LABEL_MID = {
  "10Y\u4EE5\u5185": 5,
  "20Y\u4EE5\u5185": 15,
  "30Y\u4EE5\u5185": 25,
  "40Y\u4EE5\u5185": 35,
  "50Y\u4EE5\u5185": 45,
  "100Y\u4EE5\u5185": 75,
  "150Y\u4EE5\u5185": 125,
  "200Y\u4EE5\u5185": 175,
  "250Y\u4EE5\u5185": 225,
  "250Y\u8D85": 270
};
function metersToPinDistLabel(m) {
  if (m <= 1) return "1m\u4EE5\u5185";
  if (m <= 2) return "2m\u4EE5\u5185";
  if (m <= 3) return "3m\u4EE5\u5185";
  if (m <= 4) return "4m\u4EE5\u5185";
  if (m <= 5) return "5m\u4EE5\u5185";
  if (m <= 10) return "10m\u4EE5\u5185";
  if (m <= 15) return "15m\u4EE5\u5185";
  if (m <= 20) return "20m\u4EE5\u5185";
  return "20m\u8D85";
}
const SLIDER_CSS = `
  .golf-slider{-webkit-appearance:none;width:100%;height:6px;border-radius:3px;outline:none;cursor:pointer;}
  .golf-slider::-webkit-slider-thumb{-webkit-appearance:none;width:26px;height:26px;border-radius:50%;background:#60a5fa;border:2px solid #e2e8f0;box-shadow:0 0 0 3px rgba(96,165,250,.28);cursor:pointer;transition:box-shadow .15s;}
  .golf-slider::-webkit-slider-thumb:active{box-shadow:0 0 0 7px rgba(96,165,250,.2);}
  .golf-slider::-moz-range-thumb{width:26px;height:26px;border-radius:50%;background:#60a5fa;border:2px solid #e2e8f0;cursor:pointer;}
  @keyframes sfadeDown{from{opacity:0;transform:translateY(-5px)}to{opacity:1;transform:translateY(0)}}
`;
function sliderBg(val, min, max) {
  const p = (val - min) / (max - min) * 100;
  return `linear-gradient(to right,rgba(96,165,250,.65) ${p}%,rgba(255,255,255,.07) ${p}%)`;
}
function distToLabel(y) {
  if (!y) return null;
  if (y <= 10) return "10Y\u4EE5\u5185";
  if (y <= 20) return "20Y\u4EE5\u5185";
  if (y <= 30) return "30Y\u4EE5\u5185";
  if (y <= 40) return "40Y\u4EE5\u5185";
  if (y <= 50) return "50Y\u4EE5\u5185";
  if (y <= 100) return "100Y\u4EE5\u5185";
  if (y <= 150) return "150Y\u4EE5\u5185";
  if (y <= 200) return "200Y\u4EE5\u5185";
  if (y <= 250) return "250Y\u4EE5\u5185";
  return "250Y\u8D85";
}
function stripEditSnaps(hdObj) {
  if (!hdObj || typeof hdObj !== "object") return hdObj || {};
  let changed = false;
  const out = {};
  Object.keys(hdObj).forEach((k) => {
    const h = hdObj[k];
    if (h && h._edit && h._edit.snap) {
      out[k] = h._edit.snap;
      changed = true;
    } else out[k] = h;
  });
  return changed ? out : hdObj;
}
function initialCategory(par) {
  return "tee";
}
function categoryForState(state) {
  if (state === "on") return "putt";
  return "approach";
}
const PIN_DIST_OPTIONS = [
  { id: "1m", label: "1m\u4EE5\u5185" },
  { id: "2m", label: "2m\u4EE5\u5185" },
  { id: "3m", label: "3m\u4EE5\u5185" },
  { id: "4m", label: "4m\u4EE5\u5185" },
  { id: "5m", label: "5m\u4EE5\u5185" },
  { id: "10m", label: "10m\u4EE5\u5185" },
  { id: "15m", label: "15m\u4EE5\u5185" },
  { id: "20m", label: "20m\u4EE5\u5185" },
  { id: "20m+", label: "20m\u8D85" }
];
const COLOR_MAP = {
  green: { bg: "rgba(22,163,74,0.10)", border: "rgba(22,163,74,0.40)", text: "#16a34a" },
  yellow: { bg: "rgba(161,98,7,0.08)", border: "rgba(234,179,8,0.45)", text: "#a16207" },
  gray: { bg: "rgba(100,116,139,0.08)", border: "rgba(100,116,139,0.25)", text: "#64748b" },
  red: { bg: "rgba(220,38,38,0.08)", border: "rgba(220,38,38,0.35)", text: "#dc2626" },
  darkred: { bg: "rgba(185,28,28,0.10)", border: "rgba(185,28,28,0.40)", text: "#b91c1c" }
};
const GOAL_TYPES = [
  { id: "birdie", label: "\u30D0\u30FC\u30C7\u30A3\u4EE5\u4E0A" },
  { id: "par", label: "\u30D1\u30FC\u4EE5\u4E0A" },
  { id: "bogey", label: "\u30DC\u30AE\u30FC\u4EE5\u4E0A" },
  { id: "gir", label: "\u30D1\u30FC\u30AA\u30F3\u9054\u6210" },
  { id: "bogeyGir", label: "\u30DC\u30AE\u30FC\u30AA\u30F3\u9054\u6210" },
  { id: "tee", label: "Par4/5\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u6210\u529F" },
  { id: "twoPutt", label: "2\u30D1\u30C3\u30C8\u4EE5\u5185" }
];
const GOAL_DEFAULT_TARGET = {
  par: 6,
  // パー以上
  bogey: 9,
  // ボギー以上
  gir: 6,
  // パーオン達成
  bogeyGir: 9,
  // ボギーオン達成
  twoPutt: 18
  // 2パット以内
};
function calcGoalProgress(holeData, holePars, goal) {
  if (!goal || !goal.type) return 0;
  return Object.entries(holeData).filter(([, hd]) => hd.done).filter(([hKey, hd]) => {
    const h = parseInt(hKey);
    const par = holePars[h - 1] || 4;
    const shots = hd.shots || [];
    const totalStrokes = shots.reduce((a, s) => a + s.shotCount, 0) + (hd.extraPenalty || 0);
    const puttShots = shots.filter((s) => s.categoryKey === "putt");
    const putts = puttShots.reduce((a, s) => a + s.shotCount, 0);
    const hasPutt = puttShots.length > 0;
    const nonPuttStrokes = shots.filter((s) => s.categoryKey !== "putt").reduce((a, s) => a + s.shotCount, 0);
    switch (goal.type) {
      case "birdie":
        return totalStrokes - par <= -1;
      case "par":
        return totalStrokes - par <= 0;
      case "bogey":
        return totalStrokes - par <= 1;
      case "gir": {
        const onGreen = hasPutt || shots.some((s) => s.optionId === "cupin");
        return onGreen && nonPuttStrokes <= par - 2;
      }
      case "bogeyGir": {
        const onGreenB = hasPutt || shots.some((s) => s.optionId === "cupin");
        return onGreenB && nonPuttStrokes <= par - 1;
      }
      case "tee": {
        if (par < 4) return false;
        const teeShot = shots.find((s) => s.categoryKey === "tee");
        return !!(teeShot && teeShot.quality === "\u25CB");
      }
      case "twoPutt":
        return putts <= 2;
      default:
        return false;
    }
  }).length;
}
function scoreColor(s) {
  if (s >= 1) return "#16a34a";
  if (s >= 0.5) return "#65a30d";
  if (s >= 0) return "#64748b";
  if (s >= -1) return "#f59e0b";
  return "#dc2626";
}
function fmt(n) {
  return (n >= 0 ? "+" : "") + Math.round(n * 10) / 10;
}
function getRoundHoles(round) {
  var _a, _b;
  if (!round) return [];
  const venue = VENUES.find((v) => v.id === round.venueId);
  if (!venue) return [];
  const front = ((_a = venue.subCourses.find((c) => c.name === round.frontCourse)) == null ? void 0 : _a.holes) || [];
  const back = round.backCourse && round.backCourse !== round.frontCourse ? ((_b = venue.subCourses.find((c) => c.name === round.backCourse)) == null ? void 0 : _b.holes) || [] : venue.subCourses.length === 1 ? front : [];
  return back.length > 0 ? [...front, ...back] : front;
}
function getTeeLenRaw(hd) {
  if (!hd || !Array.isArray(hd.shots)) return null;
  const t = hd.shots.find((s) => s && s.categoryKey === "tee");
  return t && Number.isFinite(t.remainDistRaw) && t.remainDistRaw > 0 ? t.remainDistRaw : null;
}
function getHoleBaseLen(holeData, holeNo, masterLen) {
  const raw = getTeeLenRaw(holeData ? holeData[holeNo] : null);
  if (raw != null) return raw;
  return masterLen != null && Number.isFinite(masterLen) && masterLen > 0 ? masterLen : null;
}
function computeTargetScore(round) {
  try {
    if (!round || round.hcp == null || !round.venueId) return null;
    const venue = VENUES.find((v) => v.id === round.venueId);
    if (!venue || typeof venue.getYardage !== "function") return null;
    let holes = getRoundHoles(round);
    if (round.totalHoles && holes.length > round.totalHoles) holes = holes.slice(0, round.totalHoles);
    if (round.totalHoles && holes.length * 2 === round.totalHoles) holes = [...holes, ...holes];
    if (!holes.length) return null;
    let proExp = 0;
    for (let __i = 0; __i < holes.length; __i++) {
      const h = holes[__i];
      const y = getHoleBaseLen(round.holeData, __i + 1, h ? venue.getYardage(h, round.green, round.tee) : null);
      if (!y || y <= 0) return null;
      proExp += interpBaseline(PRO_BASELINE.tee, y);
    }
    const n = holes.length;
    const is9H = (round.totalHoles || n) <= 12;
    const hcTerm = is9H ? Math.floor(round.hcp / 2) : round.hcp;
    return Math.round(proExp + 3.1 * (n / 18) + hcTerm);
  } catch (_) {
    return null;
  }
}
function computeRoundProExp(round) {
  try {
    if (!round || !round.venueId) return null;
    const venue = VENUES.find((v) => v.id === round.venueId);
    if (!venue || typeof venue.getYardage !== "function") return null;
    let holes = getRoundHoles(round);
    if (round.totalHoles && holes.length > round.totalHoles) holes = holes.slice(0, round.totalHoles);
    if (round.totalHoles && holes.length * 2 === round.totalHoles) holes = [...holes, ...holes];
    if (holes.length !== 18) return null;
    let proExp = 0;
    for (let __i = 0; __i < holes.length; __i++) {
      const h = holes[__i];
      const y = getHoleBaseLen(round.holeData, __i + 1, h ? venue.getYardage(h, round.green, round.tee) : null);
      if (!y || y <= 0) return null;
      proExp += interpBaseline(PRO_BASELINE.tee, y);
    }
    return proExp;
  } catch (_) {
    return null;
  }
}
function applyRoundSettingsChange(round, holeData, patch) {
  if (!round || !round.venueId) return null;
  const venue = VENUES.find((v) => v.id === round.venueId);
  if (!venue) return null;
  const newFront = patch.frontCourse != null ? patch.frontCourse : round.frontCourse;
  const newBack = patch.backCourse !== void 0 ? patch.backCourse : round.backCourse || null;
  const newGreen = patch.green != null ? patch.green : round.green;
  const newTee = patch.tee != null ? patch.tee : round.tee;
  const courseChanged = newFront !== round.frontCourse || (newBack || null) !== (round.backCourse || null);
  const fSC = venue.subCourses.find((c) => c.name === newFront);
  if (!fSC) return null;
  const is9H = !newBack;
  const bSC = is9H ? null : venue.subCourses.find((c) => c.name === newBack);
  if (!is9H && !bSC) return null;
  const pars = is9H ? fSC.holes.map((h) => h.par) : [...fSC.holes, ...bSC.holes].map((h) => h.par);
  const label = is9H ? `${venue.name}\uFF08${fSC.name}\u30FB9H\uFF09` : venue.subCourses.length === 1 ? venue.name : fSC.name === bSC.name ? `${venue.name}\uFF08${fSC.name}\xD72\uFF09` : `${venue.name}\uFF08${fSC.name}\u2192${bSC.name}\uFF09`;
  const newRound = __spreadProps(__spreadValues({}, round), {
    course: label,
    frontCourse: fSC.name,
    backCourse: is9H ? null : bSC.name,
    green: newGreen,
    tee: newTee,
    frontHoleNums: fSC.holes.map((h) => h.hole),
    backHoleNums: is9H ? [] : bSC.holes.map((h) => h.hole),
    totalHoles: pars.length
  });
  if (Array.isArray(round.holePars)) newRound.holePars = [...pars];
  let newHoleData = holeData || null;
  if (holeData) {
    const oldHoles = getRoundHoles(round);
    const newHoles = getRoundHoles(newRound);
    newHoleData = {};
    Object.keys(holeData).forEach((k) => {
      const hi = parseInt(k, 10);
      const hd = holeData[k];
      if (!hd || !Array.isArray(hd.shots)) {
        newHoleData[k] = hd;
        return;
      }
      const oldY = oldHoles[hi - 1] ? venue.getYardage(oldHoles[hi - 1], round.green, round.tee) : null;
      const newY = newHoles[hi - 1] ? venue.getYardage(newHoles[hi - 1], newGreen, newTee) : null;
      const newPar = pars[hi - 1];
      const shots = hd.shots.map((s) => {
        let ns = s;
        if (courseChanged && newPar != null && s.par !== newPar) ns = __spreadProps(__spreadValues({}, ns), { par: newPar });
        if (s.categoryKey === "tee") {
          const isAuto = s.remainDistRaw == null || oldY != null && s.remainDistRaw === oldY;
          if ((courseChanged || isAuto) && newY != null && ns.remainDistRaw !== newY) {
            ns = ns === s ? __spreadValues({}, s) : ns;
            ns.remainDistRaw = newY;
            ns.remainDist = distToLabel(newY);
          }
        }
        return ns;
      });
      newHoleData[k] = __spreadProps(__spreadValues({}, hd), { shots });
    });
  }
  return { round: newRound, holePars: pars, holeData: newHoleData, courseChanged };
}
const normQuality = (v) => {
  if (!v) return v;
  if (v === "good" || v === "\u25CB" || v === "fw") return "\u25CB";
  if (v === "fair" || v === "\u25B3" || v === "rough") return "\u25B3";
  if (v === "bad" || v === "\xD7" || v === "miss" || v === "bunker" || v === "onepen" || v === "ob") return "\xD7";
  return v;
};
const calcIdealGIR = (hcp, holeCount) => {
  const h = Math.max(0, Math.min(54, hcp));
  return Math.min(holeCount, Math.max(
    0,
    (476e-5 * h * h - 0.429 * h + 10.12) * holeCount / 18
  ));
};
const rnd2 = (v) => Math.round(v * 100) / 100;
const LONG_DIST_SET = /* @__PURE__ */ new Set(["150Y\u4EE5\u5185", "200Y\u4EE5\u5185", "250Y\u4EE5\u5185", "250Y\u8D85"]);
const SHORT_DIST_SET = /* @__PURE__ */ new Set(["10Y\u4EE5\u5185", "20Y\u4EE5\u5185", "30Y\u4EE5\u5185", "40Y\u4EE5\u5185", "50Y\u4EE5\u5185", "100Y\u4EE5\u5185"]);
function calcSimpleAnalytics(simpleHoleData, holePars, hcp = null, teeRates = null) {
  var _a, _b;
  const normEval = normQuality;
  const holes = Object.entries(simpleHoleData).map(([h, d]) => __spreadProps(__spreadValues({}, d), {
    hole: parseInt(h),
    par: holePars[parseInt(h) - 1] || 4,
    teeEval: normEval(d.teeEval),
    secondEval: normEval(d.secondEval),
    thirdEval: normEval(d.thirdEval),
    approachEval: normEval(d.approachEval)
  }));
  if (!holes.length) return null;
  const r = rnd2;
  const rate = (arr, key, val) => {
    if (!arr.length) return 0;
    return arr.filter((h) => h[key] === val).length / arr.length;
  };
  const teeHoles45 = holes.filter((h) => h.par >= 4);
  const teeBadHoles = teeHoles45.filter((h) => h.teeEval === "\xD7");
  const teeFairHoles = teeHoles45.filter((h) => h.teeEval === "\u25B3");
  const teeBadOB = teeBadHoles.reduce((a, h) => a + (h.ob || 0), 0);
  const totalOB = holes.reduce((a, h) => a + (h.ob || 0), 0);
  const totalPen = holes.reduce((a, h) => a + (h.penalty || 0), 0);
  const COEF_A = 0.3, COEF_B = 0, COEF_C = 0.9;
  const bunkRate = (_a = teeRates == null ? void 0 : teeRates.bunkerFailRate) != null ? _a : 0.81;
  const bunkerCount = holes.reduce((a, h) => a + (h.bunker || 0), 0);
  const bunkerPen = bunkerCount * bunkRate;
  let tGSecG = 0, tFSecG = 0, tFSecB = 0;
  for (const h of teeHoles45) {
    const tee = h.teeEval, sec = h.secondEval;
    if (!tee || !sec) continue;
    if (tee === "\u25CB" && sec === "\u25CB") tGSecG++;
    if (tee === "\u25B3" && sec === "\u25CB") tFSecG++;
    if (tee === "\u25B3" && sec === "\xD7") tFSecB++;
  }
  const hcpBase = hcp != null ? hcp : 0;
  const teeScore = r(hcpBase * 0.3 - totalOB * 2 - totalPen - bunkerPen + tGSecG * COEF_A + tFSecG * COEF_B - tFSecB * COEF_C);
  const girCount = holes.filter((h) => (h.score || 0) - (h.putts || 0) <= h.par - 2).length;
  const penParOnCount = holes.filter((h) => {
    if (h.teeEval !== "\xD7") return false;
    const ob = h.ob || 0, pen = h.penalty || 0;
    if (ob + pen === 0) return false;
    const nonPutts = (h.score || 0) - (h.putts || 0);
    const regularGIR = nonPutts <= h.par - 2;
    return !regularGIR && nonPutts <= h.par + ob * 2 + pen - 2;
  }).length;
  const longGameOB = holes.filter((h) => h.teeEval !== "\xD7" && (h.ob || 0) > 0).reduce((a, h) => a + (h.ob || 0), 0);
  const longGamePen = holes.filter((h) => h.teeEval !== "\xD7").reduce((a, h) => a + (h.penalty || 0), 0);
  const longGameBunk = holes.filter((h) => h.teeEval !== "\xD7" && (h.bunker || 0) > 0).reduce((a, h) => a + (h.bunker || 0), 0);
  let longScore;
  if (hcp !== null && hcp !== void 0) {
    const idealGIR = calcIdealGIR(hcp, holes.length);
    const longBunkRate = (_b = teeRates == null ? void 0 : teeRates.longBunkerFailRate) != null ? _b : 0.81;
    longScore = r(girCount - idealGIR - longGameOB * 2 - longGamePen - longGameBunk * longBunkRate + penParOnCount);
  } else {
    const longShots = [
      ...holes.filter((h) => h.par === 3).map((h) => h.teeEval),
      ...holes.map((h) => h.secondEval)
    ].filter(Boolean);
    const longBadRate = longShots.filter((v) => v === "\xD7").length / Math.max(longShots.length, 1);
    const longFairRate = longShots.filter((v) => v === "\u25B3").length / Math.max(longShots.length, 1);
    longScore = r(longFairRate * -0.5 + longBadRate * -1);
  }
  const approachHoles = holes.filter((h) => h.approachEval && h.approachEval !== "\u7121" && h.approachEval !== "none");
  const approachPuttTotal = approachHoles.reduce((a, h) => a + (h.putts || 0), 0);
  const avgAfterPutts = approachHoles.length ? Math.round(approachPuttTotal / approachHoles.length * 10) / 10 : 0;
  const shortMinSample = holes.length <= 9 ? 2 : 3;
  let shortScore;
  if (approachHoles.length < shortMinSample) {
    shortScore = null;
  } else if (hcp !== null && hcp !== void 0) {
    let loss = 0, bonus = 0;
    for (const h of approachHoles) {
      if (h.approachEval === "\xD7") loss += 1;
      if (h.approachEval === "\u25B3") loss += 0.5;
      if ((h.putts || 0) >= 3) loss += 1;
      if (h.approachEval === "\u25CB" && (h.putts || 0) === 0) bonus += 1;
      if (h.approachEval === "\u25CB" && (h.putts || 0) === 1) bonus += 0.5;
    }
    const relief = Math.min(hcp, 36) * 0.15;
    shortScore = r(bonus - loss + relief);
  } else {
    const approachShots = approachHoles.map((h) => h.approachEval);
    const appBad = approachShots.filter((v) => v === "\xD7").length / Math.max(approachShots.length, 1);
    const appFair = approachShots.filter((v) => v === "\u25B3").length / Math.max(approachShots.length, 1);
    shortScore = r((appFair * -0.5 + appBad * -1) * avgAfterPutts);
  }
  const threePuttCount = holes.filter((h) => (h.putts || 0) >= 3).length;
  const puttOverSum = holes.reduce((a, h) => a + Math.max(0, (h.putts || 0) - 2), 0);
  const onePuttCount = holes.filter((h) => (h.putts || 0) === 1).length;
  const totalPutts = holes.reduce((a, h) => a + (h.putts || 0), 0);
  const totalParSum = holes.reduce((a, h) => a + h.par, 0);
  let puttScore;
  if (hcp !== null && hcp !== void 0) {
    puttScore = r(totalParSum * 0.4 + hcp * 0.15 - totalPutts - puttOverSum + onePuttCount * 0.5);
  } else {
    puttScore = r(threePuttCount / Math.max(holes.length, 1) * -1);
  }
  const bunkerHoles = holes.filter((h) => (h.bunker || 0) > 0);
  let bunkerScore = null;
  if (bunkerHoles.length > 0) {
    const bunkerParDiffSum = bunkerHoles.reduce((a, h) => a + ((h.score || 0) - h.par), 0);
    if (hcp !== null && hcp !== void 0) {
      const expectedDiff = hcp * bunkerHoles.length / 18;
      bunkerScore = r(expectedDiff - bunkerParDiffSum);
    } else {
      bunkerScore = r(-bunkerParDiffSum);
    }
  }
  const longShotQuals = [
    ...holes.filter((h) => h.par === 3 && h.teeEval).map((h) => h.teeEval),
    ...holes.map((h) => h.secondEval).filter(Boolean)
  ];
  const shortShotQuals = [
    ...holes.map((h) => h.thirdEval).filter(Boolean),
    ...holes.filter((h) => h.approachEval && h.approachEval !== "\u7121" && h.approachEval !== "none").map((h) => h.approachEval)
  ];
  return {
    teeScore,
    longScore,
    shortScore,
    puttScore,
    bunkerScore,
    bunkerHoleCount: bunkerHoles.length,
    totalScore: holes.reduce((a, h) => a + (h.score || 0), 0),
    totalPar: totalParSum,
    totalPutts,
    totalOB,
    totalPen,
    totalBunker: holes.reduce((a, h) => a + (h.bunker || 0), 0),
    holeCount: holes.length,
    avgAfterPutts: Math.round(avgAfterPutts * 10) / 10,
    idealGIR: hcp !== null && hcp !== void 0 ? calcIdealGIR(hcp, holes.length) : null,
    longShotQuals,
    shortShotQuals
  };
}
const SG_TEE_LIE = {
  fw: { lie: "fairway", use: 1 },
  rough: { lie: "rough", use: 1 },
  bunker: { lie: "sand", use: 1 },
  miss: { lie: "rough", use: 1, miss: true },
  onepen: { lie: "fairway", use: 2 },
  ob: { lie: "fairway", use: 3 }
};
function normTee6(v) {
  if (v == null) return null;
  if (["fw", "rough", "bunker", "miss", "onepen", "ob"].includes(v)) return v;
  if (v === "\u25CB" || v === "good") return "fw";
  if (v === "\u25B3" || v === "fair") return "rough";
  if (v === "\xD7" || v === "bad") return "miss";
  return null;
}
function normSGox(v) {
  if (v == null) return null;
  if (v === "\u25CB" || v === "good") return "\u25CB";
  if (v === "\u25B3" || v === "fair") return "\u25B3";
  if (v === "\xD7" || v === "bad") return "\xD7";
  if (v === "\u7121" || v === "none") return "\u7121";
  return null;
}
function calcSimpleSG(simpleHoleData, holePars, hcp, holeLengths, avgDrive) {
  const HC = hcp != null ? hcp : 0, DRIVE = avgDrive || 220, ADV = DRIVE * 0.85;
  const OFFSET = 3.1;
  let __proExp = 0;
  Object.entries(simpleHoleData).forEach(([__hk, __d]) => {
    if (__d == null || __d.score == null) return;
    const __len = holeLengths[parseInt(__hk) - 1];
    if (__len == null) return;
    __proExp += interpBaseline(PRO_BASELINE.tee, __len);
  });
  const R = __proExp > 0 ? (__proExp + OFFSET + HC) / __proExp : 1;
  const fT = R, fL = R, fS = R;
  const ip = interpBaseline;
  const expPuttOf = (approachEval, putts) => {
    if ((putts || 0) === 0) return 0;
    const a = normSGox(approachEval);
    const base = a == null || a === "\u7121" ? 2 : a === "\u25CB" ? 1.38 : a === "\u25B3" ? 1.72 : 1.9;
    return base * R;
  };
  let TS = 0, LG = 0, SG = 0, PT = 0, BK = 0, total = 0, score = 0, par = 0, n = 0;
  const rows = [];
  Object.entries(simpleHoleData).forEach(([hk, d]) => {
    if (d == null || d.score == null) return;
    const hi = parseInt(hk), pr = holePars[hi - 1] || 4, len = holeLengths[hi - 1];
    if (len == null) return;
    n++;
    const sc = d.score;
    score += sc;
    par += pr;
    const isP3 = pr <= 3;
    const hExp = ip(PRO_BASELINE.tee, len) * fT;
    const holeSG = hExp - sc;
    total += holeSG;
    const eP = expPuttOf(d.approachEval, d.putts);
    PT += eP - (d.putts || 0);
    const greenAim = holeSG - (eP - (d.putts || 0));
    let tSG = 0;
    if (!isP3) {
      const c = SG_TEE_LIE[normTee6(d.teeEval) || "fw"];
      let rem2 = c.miss ? len - DRIVE * 0.5 : len - DRIVE;
      rem2 = Math.max(rem2, 5);
      tSG = hExp - c.use - ip(PRO_BASELINE[c.lie], rem2) * (rem2 > 100 ? fL : fS);
    }
    TS += tSG;
    const lsHole = greenAim - tSG;
    const teeLie = isP3 ? "fairway" : SG_TEE_LIE[normTee6(d.teeEval) || "fw"].lie;
    const rem0 = isP3 ? len : len - DRIVE;
    const longEvals = [];
    if (normSGox(d.secondEval)) longEvals.push(normSGox(d.secondEval));
    if (pr >= 5 && normSGox(d.thirdEval)) longEvals.push(normSGox(d.thirdEval));
    let lgHole = 0, hasLongEval = false, rem = rem0, lie = teeLie;
    for (const q of longEvals) {
      if (rem <= 100) break;
      hasLongEval = true;
      const adv = q === "\xD7" ? DRIVE * 0.5 : ADV;
      const endLie = q === "\u25CB" ? "fairway" : "rough";
      const remEnd = Math.max(0, rem - adv);
      lgHole += ip(PRO_BASELINE[lie], rem) * (rem > 100 ? fL : fS) - 1 - ip(PRO_BASELINE[endLie], remEnd) * (remEnd > 100 ? fL : fS);
      rem = remEnd;
      lie = endLie;
    }
    let lg, sg;
    if (hasLongEval) {
      lg = lgHole;
      sg = lsHole - lgHole;
    } else {
      let rr = rem0, nL = 0, nS = 0;
      const aims = Math.max(1, sc - (d.putts || 0) - (isP3 ? 0 : 1));
      for (let i = 0; i < aims; i++) {
        if (rr > 100) nL++;
        else nS++;
        rr = Math.max(0, rr - ADV);
      }
      const dn = nL + nS || 1;
      lg = lsHole * nL / dn;
      sg = lsHole * nS / dn;
    }
    LG += lg;
    SG += sg;
    const holeBK = 0;
    const hadBunker = false;
    rows.push({
      hole: hi,
      par: pr,
      ts: isP3 ? null : rnd2(tSG),
      lg: rnd2(lg),
      sg: rnd2(sg),
      pt: rnd2(eP - (d.putts || 0)),
      bk: hadBunker ? rnd2(holeBK) : null,
      score: sc,
      putts: d.putts || 0
    });
  });
  rows.sort((a, b) => a.hole - b.hole);
  return {
    teeScore: rnd2(TS),
    longScore: rnd2(LG),
    shortScore: rnd2(SG),
    puttScore: rnd2(PT),
    bunkerScore: null,
    totalSG: rnd2(total),
    totalScore: score,
    totalPar: par,
    holeCount: n,
    holes: rows
  };
}
function calcDetailSG(holeData, holePars, hcp, holeLengths, avgDrive) {
  const HC = hcp != null ? hcp : 0, DRIVE = avgDrive || 220, ADV = DRIVE * 0.85;
  const OFFSET = 3.1;
  let __proExp = 0;
  Object.entries(holeData || {}).forEach(([__hk, __hd]) => {
    if (!__hd || !__hd.done || !Array.isArray(__hd.shots) || __hd.shots.length === 0) return;
    if (!__hd.shots.some((s) => s.quality !== void 0)) return;
    const __len = getHoleBaseLen(holeData, parseInt(__hk), holeLengths ? holeLengths[parseInt(__hk) - 1] : null);
    if (__len == null || !(__len > 0)) return;
    __proExp += interpBaseline(PRO_BASELINE.tee, __len);
  });
  const R = __proExp > 0 ? (__proExp + OFFSET + HC) / __proExp : 1;
  const fT = R, fL = R, fS = R;
  const ip = interpBaseline;
  const num = (v) => Number.isFinite(v) ? v : 0;
  const distF = (d) => d > 100 ? fL : fS;
  const resultLie = (s) => {
    if (!s) return "fairway";
    if (s.subType === "bunker") return "sand";
    if (s.subType === "1pen" || s.subType === "ob") return "fairway";
    if (s.quality === "\u25CB") return "fairway";
    if (s.quality === "\u25B3" || s.quality === "\xD7") return "rough";
    return "fairway";
  };
  const shotDist = (s) => {
    if (!s) return null;
    if (s.remainDistRaw != null && Number.isFinite(s.remainDistRaw) && s.remainDistRaw > 0) return s.remainDistRaw;
    if (s.remainDist != null && DIST_LABEL_MID[s.remainDist] != null) return DIST_LABEL_MID[s.remainDist];
    return null;
  };
  let TS = 0, LG = 0, SGS = 0, PT = 0, BK = 0, total = 0, score = 0, par = 0, n = 0;
  const rows = [];
  const oldFmtHoles = {};
  Object.entries(holeData || {}).forEach(([hk, hd]) => {
    const hi = parseInt(hk);
    if (!hd || !hd.done || !Array.isArray(hd.shots) || hd.shots.length === 0) return;
    const pr = holePars && holePars[hi - 1] || 4;
    const len = getHoleBaseLen(holeData, hi, holeLengths ? holeLengths[hi - 1] : null);
    if (len == null || !(len > 0)) return;
    const shots = hd.shots;
    if (!shots.some((s) => s.quality !== void 0)) {
      oldFmtHoles[hk] = hd;
      return;
    }
    const extraPen = 0;
    const sc = shots.reduce((a, s) => a + (s.shotCount || 1), 0) + extraPen;
    const scDisp = shots.reduce((a, s) => a + (s.shotCount || 1), 0) + (hd.extraPenalty || 0);
    if (!(sc > 0)) return;
    const putts = shots.filter((s) => s.categoryKey === "putt").reduce((a, s) => a + (s.shotCount || 1), 0);
    n++;
    score += scDisp;
    par += pr;
    const isP3 = pr <= 3;
    const hExp = ip(PRO_BASELINE.tee, len) * fT;
    const holeSG = hExp - sc;
    total += holeSG;
    let eP;
    const apprShots = shots.filter((s) => s.categoryKey === "approach");
    const pinM = hd.pinDistM != null ? hd.pinDistM : hd.pinDist != null && PUTT_LABEL_M[hd.pinDist] != null ? PUTT_LABEL_M[hd.pinDist] : null;
    if (putts === 0) eP = 0;
    else if (pinM != null) {
      eP = ip(PRO_BASELINE.green, pinM * 3.281) * R;
      if (putts === 2 && pinM <= 9 && eP > 2) eP = 2;
    } else {
      const lastQ = apprShots.length > 0 ? apprShots[apprShots.length - 1].quality : null;
      eP = (lastQ === "\u25CB" ? 1.38 : lastQ === "\u25B3" ? 1.72 : lastQ === "\xD7" ? 1.9 : 2) * R;
    }
    const pt = num(eP - putts);
    PT += pt;
    const greenAim = holeSG - pt;
    const teeShot = shots.find((s) => s.categoryKey === "tee");
    const afterTee = teeShot ? shots[shots.indexOf(teeShot) + 1] : null;
    let tSG = 0;
    if (!isP3) {
      let afterExp = null;
      if (afterTee && afterTee.categoryKey === "putt") afterExp = eP;
      else {
        const d1 = shotDist(afterTee);
        if (d1 != null) afterExp = ip(PRO_BASELINE[resultLie(teeShot)], d1) * distF(d1);
      }
      if (afterExp != null) {
        const use = teeShot ? Math.max(1, teeShot.shotCount || 1) : 1;
        tSG = hExp - use - afterExp;
      } else {
        const key = !teeShot ? "fw" : teeShot.subType === "bunker" ? "bunker" : teeShot.subType === "1pen" ? "onepen" : teeShot.subType === "ob" ? "ob" : teeShot.quality === "\u25CB" ? "fw" : teeShot.quality === "\u25B3" ? "rough" : "miss";
        const c = SG_TEE_LIE[key];
        let rem = c.miss ? len - DRIVE * 0.5 : len - DRIVE;
        rem = Math.max(rem, 5);
        tSG = hExp - c.use - ip(PRO_BASELINE[c.lie], rem) * distF(rem);
      }
      tSG = num(tSG);
    }
    TS += tSG;
    const lsHole = greenAim - tSG;
    const lsShots = [];
    shots.forEach((s) => {
      if (s.categoryKey === "approach") lsShots.push({ s, isTee: false });
      else if (isP3 && s.categoryKey === "tee") lsShots.push({ s, isTee: true });
    });
    let est = isP3 ? len : Math.max(len - DRIVE, 5);
    const items = lsShots.map((it) => {
      const d = it.isTee ? len : shotDist(it.s) != null ? shotDist(it.s) : est;
      est = Math.max(d - ADV, 5);
      return { s: it.s, isTee: it.isTee, d };
    });
    let lg = 0, sgS = 0, hasL = false, hasS = false;
    if (items.length === 0) {
      const rr = isP3 ? len : Math.max(len - DRIVE, 5);
      if (rr > 100) {
        lg = lsHole;
        hasL = true;
      } else {
        sgS = lsHole;
        hasS = true;
      }
    } else {
      let sumL = 0, sumS = 0, nL = 0, nS = 0;
      items.forEach((it, k) => {
        const cost = Math.max(1, it.s.shotCount || 1);
        const before = it.isTee ? hExp : ip(PRO_BASELINE[k === 0 ? resultLie(isP3 ? null : teeShot) : resultLie(items[k - 1].s)], it.d) * distF(it.d);
        const after = k === items.length - 1 ? eP : ip(PRO_BASELINE[resultLie(it.s)], items[k + 1].d) * distF(items[k + 1].d);
        const v = num(before - cost - after);
        if (it.d > 100) {
          sumL += v;
          nL++;
        } else {
          sumS += v;
          nS++;
        }
      });
      const resid = lsHole - (sumL + sumS), dn = nL + nS;
      lg = num(sumL + resid * nL / dn);
      sgS = num(sumS + resid * nS / dn);
      hasL = nL > 0;
      hasS = nS > 0;
    }
    LG += lg;
    SGS += sgS;
    let holeBK = 0;
    const __bunkers = [];
    for (let bi = 0; bi < shots.length; bi++) {
      if (shots[bi].subType !== "bunker") continue;
      const __escD = shotDist(shots[bi + 1]);
      if (__escD != null) __bunkers.push({ bi, d: __escD });
    }
    const kBunk = __bunkers.length;
    if (kBunk > 0) {
      const { bi, d } = __bunkers[0];
      let __act = 0;
      for (let bj = bi + 1; bj < shots.length; bj++) __act += shots[bj].shotCount || 1;
      holeBK += ip(PRO_BASELINE.fairway, d) * R - __act;
    }
    holeBK = num(holeBK);
    BK += holeBK;
    const hadBunker = kBunk > 0;
    rows.push({
      hole: hi,
      par: pr,
      ts: isP3 ? null : rnd2(tSG),
      lg: hasL ? rnd2(lg) : null,
      sg: hasS ? rnd2(sgS) : null,
      pt: putts > 0 ? rnd2(pt) : null,
      bk: hadBunker ? rnd2(holeBK) : null,
      score: scDisp,
      putts
    });
  });
  if (Object.keys(oldFmtHoles).length > 0) {
    try {
      const sd = deriveSimpleHoleData(oldFmtHoles, holePars);
      const fb = calcSimpleSG(sd, holePars || Array(18).fill(4), hcp, holeLengths, avgDrive);
      TS += fb.teeScore;
      LG += fb.longScore;
      SGS += fb.shortScore;
      PT += fb.puttScore;
      BK += fb.bunkerScore || 0;
      total += fb.totalSG;
      score += fb.totalScore;
      par += fb.totalPar;
      n += fb.holeCount;
      rows.push(...fb.holes);
    } catch (e) {
    }
  }
  rows.sort((a, b) => a.hole - b.hole);
  return {
    teeScore: rnd2(TS),
    longScore: rnd2(LG),
    shortScore: rnd2(SGS),
    puttScore: rnd2(PT),
    bunkerScore: rnd2(BK),
    totalSG: rnd2(total),
    totalScore: score,
    totalPar: par,
    holeCount: n,
    holes: rows
  };
}
function calcDetailAnalytics(holeData, holePars, hcp = null, teeRates = null) {
  var _a, _b, _c, _d, _e, _f, _g;
  const pars = holePars || Array(18).fill(4);
  const r = rnd2;
  const normQ = normQuality;
  const isLongDist = (d) => !d || LONG_DIST_SET.has(d);
  const isShortDist = (d) => d && SHORT_DIST_SET.has(d);
  const holes = Object.entries(holeData).filter(([, hi]) => hi == null ? void 0 : hi.done).map(([hStr, hi]) => {
    const h = parseInt(hStr);
    const par = pars[h - 1] || 4;
    const shots = hi.shots || [];
    const extraPen = hi.extraPenalty || 0;
    const score = shots.reduce((a, s) => a + s.shotCount, 0) + extraPen;
    const putts = shots.filter((s) => s.categoryKey === "putt").reduce((a, s) => a + s.shotCount, 0);
    const ob = shots.filter((s) => s.subType === "ob").length;
    const penalty = shots.filter((s) => s.subType === "1pen").reduce((a, s) => a + (s.penaltyCount || 0), 0) + extraPen;
    const bunker = shots.filter((s) => s.subType === "bunker").length;
    const teeShots = shots.filter((s) => s.categoryKey === "tee");
    const teeQuality = par >= 4 && teeShots[0] ? normQ(teeShots[0].quality) : null;
    const longShotQuals = [
      // Par3ティ: 100Y超(isLongDist, null→long扱い)のみlong
      ...par === 3 ? teeShots.filter((s) => isLongDist(s.remainDist)).map((s) => normQ(s.quality)) : [],
      ...shots.filter((s) => s.categoryKey !== "tee" && s.categoryKey !== "putt").filter((s) => isLongDist(s.remainDist)).map((s) => normQ(s.quality))
    ].filter(Boolean);
    const shortShotQuals = [
      // Par3ティ: 100Y以内(isShortDist)のみshort
      ...par === 3 ? teeShots.filter((s) => isShortDist(s.remainDist)).map((s) => normQ(s.quality)) : [],
      ...shots.filter((s) => s.categoryKey !== "tee" && s.categoryKey !== "putt").filter((s) => isShortDist(s.remainDist)).map((s) => normQ(s.quality))
    ].filter(Boolean);
    const hasShortShot = shortShotQuals.length > 0;
    const firstShortIdx = shots.findIndex(
      (s) => s.categoryKey !== "tee" && s.categoryKey !== "putt" && isShortDist(s.remainDist) || par === 3 && s.categoryKey === "tee" && isShortDist(s.remainDist)
    );
    const afterShortStrokes = firstShortIdx >= 0 ? shots.slice(firstShortIdx).reduce((a, s) => a + s.shotCount, 0) : null;
    return { h, par, score, putts, ob, penalty, bunker, teeQuality, longShotQuals, shortShotQuals, hasShortShot, afterShortStrokes };
  });
  if (!holes.length) return null;
  const totalOB = holes.reduce((a, h) => a + h.ob, 0);
  const totalPen = holes.reduce((a, h) => a + h.penalty, 0);
  const totalPutts = holes.reduce((a, h) => a + h.putts, 0);
  const totalParSum = holes.reduce((a, h) => a + h.par, 0);
  const totalScore = holes.reduce((a, h) => a + (Number.isFinite(h.score) ? h.score : 0), 0);
  const threePuttCount = holes.filter((h) => h.putts >= 3).length;
  const puttOverSum = holes.reduce((a, h) => a + Math.max(0, (h.putts || 0) - 2), 0);
  const onePuttCount = holes.filter((h) => (h.putts || 0) === 1).length;
  const teeHoles = holes.filter((h) => h.par >= 4);
  const teeBadHoles = teeHoles.filter((h) => h.teeQuality === "\xD7");
  const teeFairHoles = teeHoles.filter((h) => h.teeQuality === "\u25B3");
  const teeBadOB = teeBadHoles.reduce((a, h) => a + h.ob, 0);
  const COEF_A = 0.3, COEF_B = 0, COEF_C = 0.9;
  const bunkerPenalty = holes.reduce((a, h) => a + h.bunker, 0) * ((_a = teeRates == null ? void 0 : teeRates.bunkerFailRate) != null ? _a : 0.81);
  const hcpBase = hcp != null ? hcp : 0;
  let teeScore;
  if (hcp !== null && (teeRates == null ? void 0 : teeRates.hasData)) {
    let bonus = 0;
    for (const hole of holes) {
      if (hole.par < 4) continue;
      const teeQ = hole.teeQuality;
      if (teeQ !== "\u25CB" && teeQ !== "\u25B3") continue;
      const nShot = (((_b = holeData[hole.h]) == null ? void 0 : _b.shots) || []).find((s) => s.categoryKey !== "tee" && s.categoryKey !== "putt");
      const dist = nShot == null ? void 0 : nShot.remainDist;
      if (!dist || !teeRates.byDist[dist]) continue;
      const dr = teeRates.byDist[dist];
      if (teeQ === "\u25CB" && dr.goodRate !== null) bonus += dr.goodRate;
      if (teeQ === "\u25B3" && dr.fairGoodRate !== null) bonus += dr.fairGoodRate;
      if (teeQ === "\u25B3" && dr.fairBadRate !== null) bonus -= dr.fairBadRate;
    }
    teeScore = r(hcpBase * 0.3 - totalOB * 2 - totalPen - bunkerPenalty + bonus);
  } else {
    let tGSecG = 0, tFSecG = 0, tFSecB = 0;
    for (const hole of holes) {
      if (hole.par < 4) continue;
      const teeQ = hole.teeQuality;
      if (teeQ !== "\u25CB" && teeQ !== "\u25B3") continue;
      const nShot = (((_c = holeData[hole.h]) == null ? void 0 : _c.shots) || []).find((s) => s.categoryKey !== "tee" && s.categoryKey !== "putt");
      const nextQ = nShot == null ? void 0 : nShot.quality;
      if (!nextQ) continue;
      if (teeQ === "\u25CB" && nextQ === "\u25CB") tGSecG++;
      if (teeQ === "\u25B3" && nextQ === "\u25CB") tFSecG++;
      if (teeQ === "\u25B3" && nextQ === "\xD7") tFSecB++;
    }
    teeScore = r(hcpBase * 0.3 - totalOB * 2 - totalPen - bunkerPenalty + tGSecG * COEF_A + tFSecG * COEF_B - tFSecB * COEF_C);
  }
  const girCount = holes.filter((h) => h.score - h.putts <= h.par - 2).length;
  let longGameOB = 0, longGamePen = 0, longGameBunk = 0;
  for (const hole of holes) {
    const hiShots = ((_d = holeData[hole.h]) == null ? void 0 : _d.shots) || [];
    for (let i = 0; i < hiShots.length; i++) {
      const s = hiShots[i];
      const isLong = hole.par === 3 && s.categoryKey === "tee" && isLongDist(s.remainDist) || s.categoryKey !== "tee" && s.categoryKey !== "putt" && LONG_DIST_SET.has(s.remainDist);
      if (!isLong) continue;
      if (s.subType === "ob") longGameOB++;
      if (s.subType === "1pen") longGamePen += s.penaltyCount || 1;
      if (s.subType === "bunker") longGameBunk++;
    }
  }
  const penParOnCount = holes.filter((hole) => {
    var _a2;
    if (hole.teeQuality !== "\xD7") return false;
    const teeShots = (((_a2 = holeData[hole.h]) == null ? void 0 : _a2.shots) || []).filter((s) => s.categoryKey === "tee");
    const teeOB = teeShots.filter((s) => s.subType === "ob").length;
    const teePen = teeShots.filter((s) => s.subType === "1pen").reduce((a, s) => a + (s.penaltyCount || 1), 0);
    if (teeOB + teePen === 0) return false;
    const nonPutts = hole.score - hole.putts;
    const regularGIR = nonPutts <= hole.par - 2;
    return !regularGIR && nonPutts <= hole.par + teeOB * 2 + teePen - 2;
  }).length;
  let longScore;
  if (hcp !== null && hcp !== void 0) {
    const idealGIR = calcIdealGIR(hcp, holes.length);
    const longBunkRate = (_e = teeRates == null ? void 0 : teeRates.longBunkerFailRate) != null ? _e : 0.81;
    longScore = r(girCount - idealGIR - longGameOB * 2 - longGamePen - longGameBunk * longBunkRate + penParOnCount);
  } else {
    const allLong = holes.flatMap((h) => h.longShotQuals);
    const longBadR = allLong.filter((q) => q === "\xD7").length / Math.max(allLong.length, 1);
    const longFairR = allLong.filter((q) => q === "\u25B3").length / Math.max(allLong.length, 1);
    longScore = r(longFairR * -0.5 + longBadR * -1);
  }
  const allShort = holes.flatMap((h) => h.shortShotQuals);
  const shortFairCnt = allShort.filter((q) => q === "\u25B3").length;
  const shortBadCnt = allShort.filter((q) => q === "\xD7").length;
  const shortHoles = holes.filter((h) => h.hasShortShot);
  const shortPuttSum = shortHoles.reduce((a, h) => a + h.putts, 0);
  const avgAfterPutts = shortHoles.length ? Math.round(shortPuttSum / shortHoles.length * 10) / 10 : 0;
  const SHORT_STRICT_SET = /* @__PURE__ */ new Set(["10Y\u4EE5\u5185", "20Y\u4EE5\u5185"]);
  const WITHIN_3M_SET = /* @__PURE__ */ new Set(["1m\u4EE5\u5185", "2m\u4EE5\u5185", "3m\u4EE5\u5185"]);
  const CUP_SUCCESS_THRESH = {
    "10Y\u4EE5\u5185": /* @__PURE__ */ new Set(["1m\u4EE5\u5185"]),
    "20Y\u4EE5\u5185": /* @__PURE__ */ new Set(["1m\u4EE5\u5185", "2m\u4EE5\u5185"]),
    "30Y\u4EE5\u5185": /* @__PURE__ */ new Set(["1m\u4EE5\u5185", "2m\u4EE5\u5185", "3m\u4EE5\u5185"]),
    "40Y\u4EE5\u5185": /* @__PURE__ */ new Set(["1m\u4EE5\u5185", "2m\u4EE5\u5185", "3m\u4EE5\u5185", "4m\u4EE5\u5185"]),
    "50Y\u4EE5\u5185": /* @__PURE__ */ new Set(["1m\u4EE5\u5185", "2m\u4EE5\u5185", "3m\u4EE5\u5185", "4m\u4EE5\u5185", "5m\u4EE5\u5185"]),
    "100Y\u4EE5\u5185": /* @__PURE__ */ new Set(["1m\u4EE5\u5185", "2m\u4EE5\u5185", "3m\u4EE5\u5185", "4m\u4EE5\u5185", "5m\u4EE5\u5185", "10m\u4EE5\u5185", "10Y\u4EE5\u5185"])
  };
  const isShortSuccess = (shotDist, pinDist) => {
    var _a2;
    return !!((_a2 = CUP_SUCCESS_THRESH[shotDist]) == null ? void 0 : _a2.has(pinDist));
  };
  let shortScore;
  if (hcp !== null && hcp !== void 0) {
    const idealGIR = calcIdealGIR(hcp, holes.length);
    if (shortHoles.length > 0) {
      let successPts = 0, failureCount = 0;
      for (const hole of shortHoles) {
        const shots = ((_f = holeData[hole.h]) == null ? void 0 : _f.shots) || [];
        const pinDist = (_g = holeData[hole.h]) == null ? void 0 : _g.pinDist;
        let lastSGIdx = -1;
        for (let i = shots.length - 1; i >= 0; i--) {
          const s = shots[i];
          if (s.categoryKey !== "tee" && s.categoryKey !== "putt" && isShortDist(s.remainDist)) {
            lastSGIdx = i;
            break;
          }
        }
        if (lastSGIdx < 0) continue;
        const lastSG = shots[lastSGIdx];
        const putt = shots.slice(lastSGIdx + 1).find((s) => s.categoryKey === "putt");
        if (pinDist && isShortSuccess(lastSG.remainDist, pinDist)) {
          successPts += 1;
        } else if (pinDist && WITHIN_3M_SET.has(pinDist) && (putt == null ? void 0 : putt.shotCount) === 1) {
          successPts += 1;
        } else if ((putt == null ? void 0 : putt.shotCount) === 2 && SHORT_STRICT_SET.has(lastSG.remainDist)) {
          failureCount++;
        } else if ((putt == null ? void 0 : putt.shotCount) === 2) {
        } else if (putt && putt.shotCount >= 3) {
          failureCount++;
        }
      }
      shortScore = r(hcp * 0.15 + successPts * 0.3 - failureCount);
    } else {
      const afterShortHoles = shortHoles.filter((h) => h.afterShortStrokes !== null);
      const avgAfterShort = afterShortHoles.length > 0 ? afterShortHoles.reduce((a, h) => a + h.afterShortStrokes, 0) / afterShortHoles.length : 0;
      shortScore = r(holes.length * 2 - idealGIR - avgAfterShort * holes.length);
    }
  } else {
    const shortBadR = shortBadCnt / Math.max(allShort.length, 1);
    const shortFairR = shortFairCnt / Math.max(allShort.length, 1);
    shortScore = r((shortFairR * -0.5 + shortBadR * -1) * Math.max(avgAfterPutts, 1));
  }
  let puttScore;
  if (hcp !== null && hcp !== void 0) {
    puttScore = r(totalParSum * 0.4 + hcp * 0.15 - totalPutts - puttOverSum + onePuttCount * 0.5);
  } else {
    puttScore = r(threePuttCount / Math.max(holes.length, 1) * -1);
  }
  const bunkerHoles = holes.filter((h) => h.bunker > 0);
  let bunkerScore = null;
  if (bunkerHoles.length > 0) {
    const bunkerParDiffSum = bunkerHoles.reduce((a, h) => a + (h.score - h.par), 0);
    if (hcp !== null && hcp !== void 0) {
      const expectedDiff = hcp * bunkerHoles.length / 18;
      bunkerScore = r(expectedDiff - bunkerParDiffSum);
    } else {
      bunkerScore = r(-bunkerParDiffSum);
    }
  }
  return {
    teeScore,
    longScore,
    shortScore: r(shortScore),
    puttScore,
    bunkerScore,
    bunkerHoleCount: bunkerHoles.length,
    totalScore,
    totalPar: totalParSum,
    totalPutts,
    totalOB,
    totalPen,
    totalBunker: holes.reduce((a, h) => a + h.bunker, 0),
    holeCount: holes.length,
    avgAfterPutts,
    idealGIR: hcp !== null && hcp !== void 0 ? calcIdealGIR(hcp, holes.length) : null,
    // AIインサイト用：ロング/ショート品質配列（正確な集計）
    longShotQuals: holes.flatMap((h) => h.longShotQuals || []),
    shortShotQuals: holes.flatMap((h) => h.shortShotQuals || [])
  };
}
function calcDriverDistStats(rounds, maxRounds = 5) {
  const detailRounds = [...rounds].filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData).sort((a, b) => dateToNum(b.date) - dateToNum(a.date)).slice(0, maxRounds);
  const result = [];
  for (const r of detailRounds) {
    const venue = VENUES.find((v) => v.id === r.venueId);
    if (!venue) continue;
    const allHoles = getRoundHoles(r);
    const samples = [];
    for (const [hKey, hd] of Object.entries(r.holeData)) {
      if (!hd.done) continue;
      const h = parseInt(hKey);
      const par = (r.holePars || [])[h - 1] || 4;
      if (par < 4) continue;
      const shots = hd.shots || [];
      const teeShot = shots.find((s) => s.categoryKey === "tee");
      if (!teeShot || teeShot.club !== "1W" || teeShot.quality !== "\u25CB") continue;
      const secondShot = shots.find((s) => s.categoryKey !== "tee" && s.categoryKey !== "putt");
      if (!(secondShot == null ? void 0 : secondShot.remainDist)) continue;
      const remainVal = secondShot.remainDistRaw != null ? secondShot.remainDistRaw : DIST_LABEL_MID[secondShot.remainDist];
      if (!remainVal) continue;
      const hInfo = allHoles[h - 1];
      const yardage = hInfo ? venue.getYardage(hInfo, r.green, r.tee) : null;
      if (!yardage || yardage <= 0) continue;
      const dist = yardage - remainVal;
      if (dist > 100 && dist < 420) samples.push(dist);
    }
    if (samples.length > 0) {
      const avg = Math.round(samples.reduce((a, v) => a + v, 0) / samples.length);
      result.push({ date: r.date, avg, count: samples.length });
    }
  }
  return result;
}
function calcSegmentAnalysis(rounds, n) {
  const target = [...rounds || []].filter((r) => r.isComplete && Object.keys(r.simpleHoleData || {}).length >= 17).sort((a, b) => dateToNum(b.date) - dateToNum(a.date)).slice(0, n);
  if (target.length === 0) return null;
  const SEGMENTS = [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12], [13, 14, 15], [16, 17, 18]];
  const segments = SEGMENTS.map((holes) => {
    const roundParDiffs = [];
    const roundPutts = [];
    let girHoles = 0, totalHoles = 0;
    let recOk = 0, recTotal = 0;
    let teeBad = 0, tee45 = 0;
    target.forEach((r) => {
      const shd = r.simpleHoleData || {};
      const pars = r.holePars || Array(18).fill(4);
      let rParDiff = 0, rPutt = 0, hasData = false;
      holes.forEach((h) => {
        const hd = shd[h];
        if (!hd || hd.score == null) return;
        hasData = true;
        const par = pars[h - 1] || 4;
        const score = hd.score || 0;
        const putts = hd.putts || 0;
        rParDiff += score - par;
        rPutt += putts;
        totalHoles++;
        const isGir = score - putts <= par - 2;
        if (isGir) {
          girHoles++;
        } else {
          recTotal++;
          if (score <= par) recOk++;
        }
        if (par >= 4) {
          tee45++;
          if (normQuality(hd.teeEval) === "\xD7") teeBad++;
        }
      });
      if (hasData) {
        roundParDiffs.push(rParDiff);
        roundPutts.push(rPutt);
      }
    });
    const avgParDiff = roundParDiffs.length ? roundParDiffs.reduce((a, v) => a + v, 0) / roundParDiffs.length : 0;
    const avgPutt = roundPutts.length ? roundPutts.reduce((a, v) => a + v, 0) / roundPutts.length : 0;
    return {
      parDiff: Math.round(avgParDiff * 10) / 10,
      gir: totalHoles ? Math.round(girHoles / totalHoles * 100) : 0,
      rec: recTotal ? Math.round(recOk / recTotal * 100) : 0,
      putt: Math.round(avgPutt * 10) / 10,
      teeBad: tee45 ? Math.round(teeBad / tee45 * 100) : 0
    };
  });
  return { segments, count: target.length };
}
const FOCUS_ADVICE = {
  tee: { label: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8", advice: "OB\u30FB\u30DA\u30CA\u30EB\u30C6\u30A3\u3092\u907F\u3051\u3066\u3001\u5B89\u5168\u306A\u30AF\u30E9\u30D6\uFF0F\u30EB\u30FC\u30C8\u3092\u512A\u5148\u3057\u3088\u3046\u3002" },
  long: { label: "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0", advice: "\u72D9\u3044\u3059\u304E\u305A\u3001\u30B0\u30EA\u30FC\u30F3\u30BB\u30F3\u30BF\u30FC\u3067\u30D1\u30FC\u30AA\u30F3\u7387\u3092\u4E0A\u3052\u3088\u3046\u3002" },
  short: { label: "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0", advice: "\u307E\u305A\u30B0\u30EA\u30FC\u30F3\u306B\u4E57\u305B\u308B\u3053\u3068\u3002\u5BC4\u305B\u30EF\u30F3\u3092\u610F\u8B58\u3057\u3088\u3046\u3002" },
  putt: { label: "\u30D1\u30C3\u30C8", advice: "1st\u30D1\u30C3\u30C8\u306E\u8DDD\u96E2\u611F\u3092\u6700\u512A\u5148\u306B\u30023\u30D1\u30C3\u30C8\u3092\u6E1B\u3089\u305D\u3046\u3002" },
  bunker: { label: "\u30D0\u30F3\u30AB\u30FC", advice: "1\u767A\u8131\u51FA\u3092\u6700\u512A\u5148\u3002\u5165\u308C\u306A\u3044\u653B\u3081\u65B9\u3082\u610F\u8B58\u3057\u3088\u3046\u3002" }
};
function buildTodayFocus(rounds, hcp, avgDrive) {
  try {
    const completed = (rounds || []).filter((r) => r.isComplete).sort((a, b) => dateToNum(b.date) - dateToNum(a.date)).slice(0, 5);
    if (!completed.length) return null;
    const teeRates = calcHistoricalTeeRates(rounds);
    const sgs = [];
    completed.forEach((r) => {
      var _a;
      const sa = calcAnalytics(r, (_a = r.hcp) != null ? _a : null, teeRates, avgDrive);
      if (sa && sa.sgReady && sa.sg) sgs.push(sa.sg);
    });
    if (!sgs.length) return null;
    const avgN = (arr) => {
      const v = arr.filter((x) => x != null);
      return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
    };
    const cands = [
      { key: "tee", sg: avgN(sgs.map((s) => s.teeScore)) },
      { key: "long", sg: avgN(sgs.map((s) => s.longScore)) },
      { key: "short", sg: avgN(sgs.map((s) => s.shortScore)) },
      { key: "putt", sg: avgN(sgs.map((s) => s.puttScore)) },
      { key: "bunker", sg: avgN(sgs.filter((s) => s.bunkerScore != null).map((s) => s.bunkerScore)) }
    ].filter((x) => x.sg != null);
    const neg = cands.filter((x) => x.sg < 0).sort((a, b) => a.sg - b.sg);
    if (!neg.length) return null;
    const def = FOCUS_ADVICE[neg[0].key];
    return { key: neg[0].key, label: def.label, advice: def.advice, sg: neg[0].sg, count: sgs.length };
  } catch (e) {
    return null;
  }
}
function buildGrowthPoints(rounds) {
  try {
    const allCompleted = (rounds || []).filter((r) => r.isComplete && Object.keys(r.simpleHoleData || {}).length > 0).sort((a, b) => dateToNum(b.date) - dateToNum(a.date));
    if (allCompleted.length < 6) return [];
    const sc20 = allCompleted.slice(0, 20);
    const sc5 = allCompleted.slice(0, 5);
    const calc = (list) => {
      if (!list.length) return null;
      const w = list.reduce((a, r) => {
        var _a, _b;
        return a + (((_b = (_a = r.holePars) == null ? void 0 : _a.length) != null ? _b : 18) <= 12 ? 0.5 : 1);
      }, 0);
      if (!w) return null;
      const avgScore = Math.round(list.reduce((a, r) => a + Object.values(r.simpleHoleData || {}).reduce((s, h) => s + (h.score || 0), 0), 0) / w * 10) / 10;
      let gir = 0, bogeyOn = 0, holes = 0, recOk = 0, recTot = 0, pbHoles = 0, pbTot = 0, putts = 0, puttHoles = 0, ob = 0, pen = 0;
      const roundPutts = [];
      list.forEach((r) => {
        const hd = r.simpleHoleData || {};
        const pars = r.holePars || Array(18).fill(4);
        const hs = Object.values(hd);
        let rP = 0;
        Object.entries(hd).forEach(([hStr, h]) => {
          const par = pars[parseInt(hStr) - 1] || 4;
          holes++;
          pbTot++;
          const stg = (h.score || 0) - (h.putts || 0);
          const isGIR = stg <= par - 2;
          if (isGIR) gir++;
          if (stg <= par - 1) bogeyOn++;
          if (!isGIR) {
            recTot++;
            if ((h.score || 0) <= par) recOk++;
          }
          if ((h.score || 0) <= par) pbHoles++;
        });
        hs.forEach((h) => {
          rP += h.putts || 0;
          ob += h.ob || 0;
          pen += h.penalty || 0;
        });
        roundPutts.push(rP);
        putts += rP;
        puttHoles += hs.length;
      });
      return {
        avgScore,
        girRate: holes ? Math.round(gir / holes * 1e3) / 10 : null,
        bogeyOnRate: holes ? Math.round(bogeyOn / holes * 1e3) / 10 : null,
        recoveryRate: recTot ? Math.round(recOk / recTot * 1e3) / 10 : null,
        parBreakRate: pbTot ? Math.round(pbHoles / pbTot * 1e3) / 10 : null,
        avgPuttPerHole: puttHoles ? Math.round(putts / puttHoles * 10) / 10 : null,
        avgTotalPutts: Math.round(roundPutts.reduce((a, v) => a + v, 0) / w * 10) / 10,
        avgOB: Math.round(ob / w * 10) / 10,
        avgPenalty: Math.round(pen / w * 10) / 10
      };
    };
    const s20 = calc(sc20), s5 = calc(sc5);
    if (!s20 || !s5) return [];
    const M = [
      { k: "avgScore", low: true, min: 0.5, msg: "\u5E73\u5747\u30B9\u30B3\u30A2\u304C\u826F\u304F\u306A\u3063\u3066\u304D\u305F\u3088\uFF01" },
      { k: "girRate", low: false, min: 2, msg: "\u30D1\u30FC\u30AA\u30F3\u7387\u304C\u4E0A\u304C\u3063\u3066\u304D\u305F\u3088\uFF01" },
      { k: "bogeyOnRate", low: false, min: 2, msg: "\u30DC\u30AE\u30FC\u30AA\u30F3\u7387\u304C\u4E0A\u304C\u3063\u3066\u304D\u305F\u3088\uFF01" },
      { k: "recoveryRate", low: false, min: 3, msg: "\u30EA\u30AB\u30D0\u30EA\u30FC\u7387\u304C\u4E0A\u304C\u3063\u3066\u304D\u305F\u3088\uFF01" },
      { k: "parBreakRate", low: false, min: 2, msg: "\u30D1\u30FC\u30D6\u30EC\u30A4\u30AF\u7387\u304C\u4E0A\u304C\u3063\u3066\u304D\u305F\u3088\uFF01" },
      { k: "avgPuttPerHole", low: true, min: 0.1, msg: "1\u30DB\u30FC\u30EB\u3042\u305F\u308A\u306E\u30D1\u30C3\u30C8\u6570\u304C\u6E1B\u3063\u3066\u304D\u305F\u3088\uFF01" },
      { k: "avgTotalPutts", low: true, min: 0.5, msg: "\u30C8\u30FC\u30BF\u30EB\u30D1\u30C3\u30C8\u6570\u304C\u6E1B\u3063\u3066\u304D\u305F\u3088\uFF01" },
      { k: "avgOB", low: true, min: 0.3, msg: "OB\u304C\u6E1B\u3063\u3066\u304D\u305F\u3088\uFF01" },
      { k: "avgPenalty", low: true, min: 0.3, msg: "\u30DA\u30CA\u30EB\u30C6\u30A3\u304C\u6E1B\u3063\u3066\u304D\u305F\u3088\uFF01" }
    ];
    const improved = M.filter((m) => {
      const a = s5[m.k], b = s20[m.k];
      if (a == null || b == null) return false;
      const gain = Math.round((m.low ? b - a : a - b) * 10) / 10;
      return gain >= 0.1;
    });
    for (let i = improved.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [improved[i], improved[j]] = [improved[j], improved[i]];
    }
    return improved.slice(0, 3).map((m) => m.msg);
  } catch (e) {
    return [];
  }
}
const _calcAnalyticsMemo = /* @__PURE__ */ new WeakMap();
function calcAnalytics(r, hcp, teeRates = null, avgDrive = null) {
  if (!r || typeof r !== "object") return calcAnalyticsRaw(r, hcp, teeRates, avgDrive);
  let key;
  try {
    key = String(hcp) + "|" + String(avgDrive) + "|" + (teeRates == null ? "null" : JSON.stringify(teeRates));
  } catch (_) {
    return calcAnalyticsRaw(r, hcp, teeRates, avgDrive);
  }
  let inner = _calcAnalyticsMemo.get(r);
  if (!inner) {
    inner = /* @__PURE__ */ new Map();
    _calcAnalyticsMemo.set(r, inner);
  }
  if (inner.has(key)) return inner.get(key);
  const result = calcAnalyticsRaw(r, hcp, teeRates, avgDrive);
  if (inner.size >= 200) inner.clear();
  inner.set(key, result);
  return result;
}
function calcAnalyticsRaw(r, hcp, teeRates = null, avgDrive = null) {
  if (r.inputMode === "detail" && r.holeData && Object.keys(r.holeData).length > 0) {
    const sa2 = calcDetailAnalytics(r.holeData, r.holePars, hcp, teeRates);
    if (!sa2) return null;
    if (hcp != null) {
      const venue = VENUES.find((v) => v.id === r.venueId);
      if (venue) {
        const allHoles = getRoundHoles(r);
        const holeLengths = allHoles.map((h) => {
          const y = h ? venue.getYardage(h, r.green, r.tee) : null;
          return y && y > 0 ? y : null;
        });
        if (holeLengths.some((v) => v != null)) {
          try {
            const sg = calcDetailSG(r.holeData, r.holePars || Array(18).fill(4), hcp, holeLengths, avgDrive);
            return __spreadProps(__spreadValues({}, sa2), { sg, sgReady: true, isDetailMode: true });
          } catch (e) {
          }
        }
      }
    }
    return __spreadProps(__spreadValues({}, sa2), { sg: null, sgReady: false, isDetailMode: true });
  }
  const sa = calcSimpleAnalytics(r.simpleHoleData || {}, r.holePars || Array(18).fill(4), hcp, teeRates);
  if (!sa) return null;
  if (avgDrive != null && hcp != null) {
    const venue = VENUES.find((v) => v.id === r.venueId);
    if (venue) {
      const allHoles = getRoundHoles(r);
      const holeLengths = allHoles.map((h) => {
        const y = h ? venue.getYardage(h, r.green, r.tee) : null;
        return y && y > 0 ? y : null;
      });
      if (holeLengths.some((v) => v != null)) {
        try {
          const sg = calcSimpleSG(r.simpleHoleData || {}, r.holePars || Array(18).fill(4), hcp, holeLengths, avgDrive);
          return __spreadProps(__spreadValues({}, sa), { sg, sgReady: true, isDetailMode: false });
        } catch (e) {
        }
      }
    }
  }
  return __spreadProps(__spreadValues({}, sa), { sg: null, sgReady: false, isDetailMode: false });
}
function calcHistoricalTeeRates(rounds) {
  const DIST_KEYS = ["10Y\u4EE5\u5185", "20Y\u4EE5\u5185", "30Y\u4EE5\u5185", "40Y\u4EE5\u5185", "50Y\u4EE5\u5185", "100Y\u4EE5\u5185", "150Y\u4EE5\u5185", "200Y\u4EE5\u5185", "250Y\u4EE5\u5185", "250Y\u8D85"];
  const targets = [...rounds || []].filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData && Object.keys(r.holeData).length > 0).sort((a, b) => {
    return dateToNum(b.date) - dateToNum(a.date);
  }).slice(0, 20);
  let bunkTotal = 0, bunkFail = 0;
  let longBunkTotal = 0, longBunkFail = 0;
  const distMap = {};
  for (const dk of DIST_KEYS) distMap[dk] = { gNG: 0, gT: 0, fNG: 0, fNB: 0, fT: 0 };
  for (const r of targets) {
    for (const [hKey, hi] of Object.entries(r.holeData || {})) {
      if (!(hi == null ? void 0 : hi.done)) continue;
      const shots = hi.shots || [];
      const par = (r.holePars || [])[parseInt(hKey) - 1] || 4;
      const teeSh = shots.find((s) => s.categoryKey === "tee");
      if (!teeSh || par < 4) continue;
      if (teeSh.subType === "bunker") {
        bunkTotal++;
        const next2 = shots.find((s) => s.categoryKey !== "tee" && s.categoryKey !== "putt");
        if (!next2 || next2.quality !== "\u25CB") bunkFail++;
      }
      for (let i = 0; i < shots.length; i++) {
        const s = shots[i];
        const isLong = par === 3 && s.categoryKey === "tee" && (!s.remainDist || LONG_DIST_SET.has(s.remainDist)) || s.categoryKey !== "tee" && s.categoryKey !== "putt" && LONG_DIST_SET.has(s.remainDist);
        if (!isLong || s.subType !== "bunker") continue;
        longBunkTotal++;
        const next2 = shots.slice(i + 1).find((ns) => ns.categoryKey !== "putt");
        if (!next2 || next2.quality !== "\u25CB") longBunkFail++;
      }
      const teeQ = teeSh.quality;
      if (teeQ !== "\u25CB" && teeQ !== "\u25B3") continue;
      const next = shots.find((s) => s.categoryKey !== "tee" && s.categoryKey !== "putt");
      if (!next) continue;
      const dist = next.remainDist;
      if (!dist || !distMap[dist]) continue;
      const nextQ = next.quality;
      if (teeQ === "\u25CB") {
        distMap[dist].gT++;
        if (nextQ === "\u25CB") distMap[dist].gNG++;
      } else {
        distMap[dist].fT++;
        if (nextQ === "\u25CB") distMap[dist].fNG++;
        if (nextQ === "\xD7") distMap[dist].fNB++;
      }
    }
  }
  const byDist = {};
  for (const dk of DIST_KEYS) {
    const v = distMap[dk];
    byDist[dk] = {
      goodRate: v.gT > 0 ? v.gNG / v.gT : null,
      // ティ○→次打○率
      fairGoodRate: v.fT > 0 ? v.fNG / v.fT : null,
      // ティ△→次打○率
      fairBadRate: v.fT > 0 ? v.fNB / v.fT : null,
      // ティ△→次打×率
      gT: v.gT,
      fT: v.fT
    };
  }
  return {
    bunkerFailRate: bunkTotal > 0 ? bunkFail / bunkTotal : 0.81,
    longBunkerFailRate: longBunkTotal > 0 ? longBunkFail / longBunkTotal : 0.81,
    byDist,
    hasData: targets.length > 0
  };
}
function avgDrivingDistance(rounds) {
  let sum = 0, n = 0;
  for (const r of rounds || []) {
    if (r.inputMode !== "detail" || !r.holeData) continue;
    const venue = VENUES.find((v) => v.id === r.venueId);
    if (!venue) continue;
    const lens = getRoundHoles(r).map((h, __i) => getHoleBaseLen(r.holeData, __i + 1, h ? venue.getYardage(h, r.green, r.tee) : null));
    Object.entries(r.holeData).forEach(([hk, hd]) => {
      const pr = (r.holePars || [])[parseInt(hk) - 1];
      if (!pr || pr <= 3) return;
      const len = lens[parseInt(hk) - 1];
      if (!len || !(len > 0)) return;
      const t = (hd.shots || []).find((s) => s.categoryKey === "tee");
      if (!t || t.club !== "1W" || t.quality !== "\u25CB" || t.subType) return;
      const aft = hd.shots[hd.shots.indexOf(t) + 1];
      const d = aft && aft.remainDistRaw > 0 ? aft.remainDistRaw : null;
      if (d == null) return;
      sum += len - d;
      n++;
    });
  }
  return n > 0 ? sum / n : null;
}
function decomposeTeeSG(scopeRounds, hcp, avgDD) {
  const HC = hcp != null ? hcp : 0, driveRef = avgDD || 220;
  const lieOf = (s) => {
    if (s.subType === "bunker") return "sand";
    if (s.subType === "1pen" || s.subType === "ob") return "fairway";
    if (s.quality === "\u25CB") return "fairway";
    return "rough";
  };
  let penCount = 0, penLoss = 0, fwMissCount = 0, lieLoss = 0, distLoss = 0, holes = 0;
  for (const r of scopeRounds || []) {
    if (r && r.inputMode === "simple" && r.simpleHoleData) {
      Object.values(r.simpleHoleData).forEach((hd) => {
        if (!hd || hd.score == null) return;
        const ob = hd.ob || 0, pen = hd.penalty || 0, bk = hd.bunker || 0;
        if (ob + pen > 0) {
          penCount += ob + pen;
          penLoss += ob * 2 + pen;
        }
        if (bk > 0) {
          fwMissCount += bk;
          lieLoss += bk * 0.81;
        }
        holes++;
      });
      continue;
    }
    if (!r || r.inputMode !== "detail" || !r.holeData) continue;
    const venue = VENUES.find((v) => v.id === r.venueId);
    if (!venue) continue;
    const lens = getRoundHoles(r).map((h, __i) => getHoleBaseLen(r.holeData, __i + 1, h ? venue.getYardage(h, r.green, r.tee) : null));
    let pe = 0;
    Object.entries(r.holeData).forEach(([hk, hd]) => {
      if (!hd.done) return;
      const len = lens[parseInt(hk) - 1];
      if (len > 0) pe += interpBaseline(PRO_BASELINE.tee, len);
    });
    if (!(pe > 0)) continue;
    const R = (pe + 3.1 + (r.hcp != null ? r.hcp : HC)) / pe;
    Object.entries(r.holeData).forEach(([hk, hd]) => {
      const pr = (r.holePars || [])[parseInt(hk) - 1];
      if (!pr || pr <= 3) return;
      const len = lens[parseInt(hk) - 1];
      if (!len || !(len > 0)) return;
      const shots = hd.shots || [];
      const t = shots.find((s) => s.categoryKey === "tee");
      if (!t) return;
      const aft = shots[shots.indexOf(t) + 1];
      const d = aft && aft.remainDistRaw > 0 ? aft.remainDistRaw : aft && DIST_LABEL_MID[aft.remainDist] != null ? DIST_LABEL_MID[aft.remainDist] : null;
      if (d == null) return;
      holes++;
      const ob = t.subType === "ob" ? 2 : 0, p1 = t.subType === "1pen" ? 1 : 0;
      if (ob || p1) {
        penCount++;
        penLoss += ob + p1;
        return;
      }
      const lie = lieOf(t);
      if (lie !== "fairway") {
        fwMissCount++;
        lieLoss += (interpBaseline(PRO_BASELINE[lie], d) - interpBaseline(PRO_BASELINE.fairway, d)) * R;
      }
      const refRem = Math.max(len - driveRef, 5);
      distLoss += (interpBaseline(PRO_BASELINE.fairway, d) - interpBaseline(PRO_BASELINE.fairway, refRem)) * R;
    });
  }
  return { penCount, penLoss: rnd2(penLoss), fwMissCount, lieLoss: rnd2(lieLoss), distLoss: rnd2(distLoss), holes };
}
const LONG_BANDS = [
  { label: "201\u30E4\u30FC\u30C9\u4EE5\u4E0A", range: "201\u30E4\u30FC\u30C9\u4EE5\u4E0A", lo: 200, hi: 1e9 },
  { label: "171\u301C200\u30E4\u30FC\u30C9", range: "171\u301C200\u30E4\u30FC\u30C9", lo: 170, hi: 200 },
  { label: "151\u301C170\u30E4\u30FC\u30C9", range: "151\u301C170\u30E4\u30FC\u30C9", lo: 150, hi: 170 },
  { label: "141\u301C150\u30E4\u30FC\u30C9", range: "141\u301C150\u30E4\u30FC\u30C9", lo: 140, hi: 150 },
  { label: "131\u301C140\u30E4\u30FC\u30C9", range: "131\u301C140\u30E4\u30FC\u30C9", lo: 130, hi: 140 },
  { label: "121\u301C130\u30E4\u30FC\u30C9", range: "121\u301C130\u30E4\u30FC\u30C9", lo: 120, hi: 130 },
  { label: "111\u301C120\u30E4\u30FC\u30C9", range: "111\u301C120\u30E4\u30FC\u30C9", lo: 110, hi: 120 },
  { label: "101\u301C110\u30E4\u30FC\u30C9", range: "101\u301C110\u30E4\u30FC\u30C9", lo: 100, hi: 110 }
];
function decomposeLongSG(scopeRounds, hcp) {
  const HC = hcp != null ? hcp : 0, DRIVE = 220, ADV = DRIVE * 0.85;
  const lieOf = (s) => {
    if (!s) return "fairway";
    if (s.subType === "bunker") return "sand";
    if (s.subType === "1pen" || s.subType === "ob") return "fairway";
    if (s.quality === "\u25CB") return "fairway";
    if (s.quality === "\u25B3" || s.quality === "\xD7") return "rough";
    return "fairway";
  };
  const sd = (s) => s && s.remainDistRaw > 0 ? s.remainDistRaw : s && DIST_LABEL_MID[s.remainDist] != null ? DIST_LABEL_MID[s.remainDist] : null;
  const acc = LONG_BANDS.map((b) => ({ label: b.label, range: b.range, sg: 0, n: 0 }));
  for (const r of scopeRounds || []) {
    if (!r || r.inputMode !== "detail" || !r.holeData) continue;
    const venue = VENUES.find((v) => v.id === r.venueId);
    if (!venue) continue;
    const lens = getRoundHoles(r).map((h, __i) => getHoleBaseLen(r.holeData, __i + 1, h ? venue.getYardage(h, r.green, r.tee) : null));
    let pe = 0;
    Object.entries(r.holeData).forEach(([hk, hd]) => {
      if (!hd.done) return;
      const len = lens[parseInt(hk) - 1];
      if (len > 0) pe += interpBaseline(PRO_BASELINE.tee, len);
    });
    if (!(pe > 0)) continue;
    const R = (pe + 3.1 + (r.hcp != null ? r.hcp : HC)) / pe;
    Object.entries(r.holeData).forEach(([hk, hd]) => {
      const pr = (r.holePars || [])[parseInt(hk) - 1];
      const len = lens[parseInt(hk) - 1];
      if (!len || !(len > 0)) return;
      const shots = hd.shots || [];
      const isP3 = pr <= 3;
      const tee = shots.find((s) => s.categoryKey === "tee");
      const putts = shots.filter((s) => s.categoryKey === "putt").reduce((a, s) => a + (s.shotCount || 1), 0);
      const pinM = hd.pinDistM != null ? hd.pinDistM : hd.pinDist && PUTT_LABEL_M[hd.pinDist] != null ? PUTT_LABEL_M[hd.pinDist] : null;
      let eP;
      if (putts === 0) eP = 0;
      else if (pinM != null) {
        eP = interpBaseline(PRO_BASELINE.green, pinM * 3.281) * R;
        if (putts === 2 && pinM <= 9 && eP > 2) eP = 2;
      } else {
        const appr = shots.filter((s) => s.categoryKey === "approach");
        const lq = appr.length ? appr[appr.length - 1].quality : null;
        eP = (lq === "\u25CB" ? 1.38 : lq === "\u25B3" ? 1.72 : lq === "\xD7" ? 1.9 : 2) * R;
      }
      const lsh = [];
      shots.forEach((s) => {
        if (s.categoryKey === "approach") lsh.push({ s, isTee: false });
        else if (isP3 && s.categoryKey === "tee") lsh.push({ s, isTee: true });
      });
      let est = isP3 ? len : Math.max(len - DRIVE, 5);
      const items = lsh.map((it) => {
        const d = it.isTee ? len : sd(it.s) != null ? sd(it.s) : est;
        est = Math.max(d - ADV, 5);
        return { s: it.s, isTee: it.isTee, d };
      });
      items.forEach((it, k) => {
        if (!(it.d > 100)) return;
        const cost = Math.max(1, it.s.shotCount || 1);
        const before = it.isTee ? interpBaseline(PRO_BASELINE.tee, len) * R : interpBaseline(PRO_BASELINE[k === 0 ? lieOf(isP3 ? null : tee) : lieOf(items[k - 1].s)], it.d) * R;
        const after = k === items.length - 1 ? eP : interpBaseline(PRO_BASELINE[lieOf(it.s)], items[k + 1].d) * R;
        const v = before - cost - after;
        for (let bi = 0; bi < LONG_BANDS.length; bi++) {
          if (it.d > LONG_BANDS[bi].lo && it.d <= LONG_BANDS[bi].hi) {
            acc[bi].sg += v;
            acc[bi].n++;
            break;
          }
        }
      });
    });
  }
  return acc.map((b) => ({ label: b.label, range: b.range, sg: rnd2(b.sg), n: b.n }));
}
const PUTT_BANDS = [
  { label: "\u301C1m", lo: 0, hi: 1 },
  { label: "1\u301C2m", lo: 1, hi: 2 },
  { label: "2\u301C3m", lo: 2, hi: 3 },
  { label: "3\u301C4m", lo: 3, hi: 4 },
  { label: "4\u301C5m", lo: 4, hi: 5 },
  { label: "5\u301C6m", lo: 5, hi: 6 },
  { label: "6\u301C7m", lo: 6, hi: 7 },
  { label: "7\u301C8m", lo: 7, hi: 8 },
  { label: "8\u301C9m", lo: 8, hi: 9 },
  { label: "9\u301C10m", lo: 9, hi: 10 },
  { label: "10\u301C15m", lo: 10, hi: 15 },
  { label: "15\u301C20m", lo: 15, hi: 20 },
  { label: "20m\u8D85", lo: 20, hi: 1e9 }
];
function decomposePuttSG(scopeRounds, hcp) {
  const HC = hcp != null ? hcp : 0;
  const acc = PUTT_BANDS.map((b) => ({ label: b.label, sg: 0, n: 0, bad: 0 }));
  for (const r of scopeRounds || []) {
    if (!r || r.inputMode !== "detail" || !r.holeData) continue;
    const venue = VENUES.find((v) => v.id === r.venueId);
    if (!venue) continue;
    const lens = getRoundHoles(r).map((h, __i) => getHoleBaseLen(r.holeData, __i + 1, h ? venue.getYardage(h, r.green, r.tee) : null));
    let pe = 0;
    Object.entries(r.holeData).forEach(([hk, hd]) => {
      if (!hd.done) return;
      const len = lens[parseInt(hk) - 1];
      if (len > 0) pe += interpBaseline(PRO_BASELINE.tee, len);
    });
    if (!(pe > 0)) continue;
    const R = (pe + 3.1 + (r.hcp != null ? r.hcp : HC)) / pe;
    Object.values(r.holeData).forEach((hd) => {
      const shots = hd.shots || [];
      const putts = shots.filter((s) => s.categoryKey === "putt").reduce((a, s) => a + (s.shotCount || 1), 0);
      if (putts === 0) return;
      const pinM = hd.pinDistM != null ? hd.pinDistM : hd.pinDist != null && PUTT_LABEL_M[hd.pinDist] != null ? PUTT_LABEL_M[hd.pinDist] : null;
      if (pinM == null) return;
      let eP = interpBaseline(PRO_BASELINE.green, pinM * 3.281) * R;
      if (putts === 2 && pinM <= 9 && eP > 2) eP = 2;
      const pt = eP - putts;
      for (let bi = 0; bi < PUTT_BANDS.length; bi++) {
        if (pinM > PUTT_BANDS[bi].lo && pinM <= PUTT_BANDS[bi].hi) {
          acc[bi].sg += pt;
          acc[bi].n++;
          if (putts >= 3 || pt < 0) acc[bi].bad++;
          break;
        }
      }
    });
  }
  return acc.map((b) => ({ label: b.label, sg: rnd2(b.sg), n: b.n, bad: b.bad }));
}
function pickPuttWeakRange(bands) {
  const runs = [];
  let cur = null;
  (bands || []).forEach((b, i) => {
    if (b.n > 0 && b.sg < 0) {
      if (cur && cur.end === i - 1) {
        cur.end = i;
        cur.sg += b.sg;
        cur.n += b.n;
        cur.bad += b.bad || 0;
      } else {
        cur = { start: i, end: i, sg: b.sg, n: b.n, bad: b.bad || 0 };
        runs.push(cur);
      }
    } else {
      cur = null;
    }
  });
  const lab = (run) => {
    if (run.start === run.end) return PUTT_BANDS[run.start].label;
    const lo = PUTT_BANDS[run.start].lo, hi = PUTT_BANDS[run.end].hi;
    return hi >= 1e8 ? `${lo}m\u8D85` : `${lo}\u301C${hi}m`;
  };
  const cand = runs.filter((rn) => rn.bad >= 2).sort((a, b) => a.sg - b.sg)[0] || null;
  return cand ? { label: lab(cand), sg: rnd2(cand.sg), n: cand.n, bad: cand.bad } : null;
}
const SHORT_BANDS = [
  { label: "\u301C10\u30E4\u30FC\u30C9", lo: 0, hi: 10 },
  { label: "11\u301C20\u30E4\u30FC\u30C9", lo: 10, hi: 20 },
  { label: "21\u301C30\u30E4\u30FC\u30C9", lo: 20, hi: 30 },
  { label: "31\u301C40\u30E4\u30FC\u30C9", lo: 30, hi: 40 },
  { label: "41\u301C50\u30E4\u30FC\u30C9", lo: 40, hi: 50 },
  { label: "51\u301C60\u30E4\u30FC\u30C9", lo: 50, hi: 60 },
  { label: "61\u301C70\u30E4\u30FC\u30C9", lo: 60, hi: 70 },
  { label: "71\u301C80\u30E4\u30FC\u30C9", lo: 70, hi: 80 },
  { label: "81\u301C90\u30E4\u30FC\u30C9", lo: 80, hi: 90 },
  { label: "91\u301C100\u30E4\u30FC\u30C9", lo: 90, hi: 100 }
];
function decomposeShortSG(scopeRounds, hcp) {
  const HC = hcp != null ? hcp : 0, DRIVE = 220, ADV = DRIVE * 0.85;
  const lieOf = (s) => {
    if (!s) return "fairway";
    if (s.subType === "bunker") return "sand";
    if (s.subType === "1pen" || s.subType === "ob") return "fairway";
    if (s.quality === "\u25CB") return "fairway";
    if (s.quality === "\u25B3" || s.quality === "\xD7") return "rough";
    return "fairway";
  };
  const sd = (s) => s && s.remainDistRaw > 0 ? s.remainDistRaw : s && DIST_LABEL_MID[s.remainDist] != null ? DIST_LABEL_MID[s.remainDist] : null;
  const mk = () => SHORT_BANDS.map((b) => ({ label: b.label, sg: 0, n: 0 }));
  const other = mk(), bunker = mk();
  for (const r of scopeRounds || []) {
    if (!r || r.inputMode !== "detail" || !r.holeData) continue;
    const venue = VENUES.find((v) => v.id === r.venueId);
    if (!venue) continue;
    const lens = getRoundHoles(r).map((h, __i) => getHoleBaseLen(r.holeData, __i + 1, h ? venue.getYardage(h, r.green, r.tee) : null));
    let pe = 0;
    Object.entries(r.holeData).forEach(([hk, hd]) => {
      if (!hd.done) return;
      const len = lens[parseInt(hk) - 1];
      if (len > 0) pe += interpBaseline(PRO_BASELINE.tee, len);
    });
    if (!(pe > 0)) continue;
    const R = (pe + 3.1 + (r.hcp != null ? r.hcp : HC)) / pe;
    Object.entries(r.holeData).forEach(([hk, hd]) => {
      const pr = (r.holePars || [])[parseInt(hk) - 1];
      const len = lens[parseInt(hk) - 1];
      if (!len || !(len > 0)) return;
      const shots = hd.shots || [];
      const isP3 = pr <= 3;
      const tee = shots.find((s) => s.categoryKey === "tee");
      const putts = shots.filter((s) => s.categoryKey === "putt").reduce((a, s) => a + (s.shotCount || 1), 0);
      const pinM = hd.pinDistM != null ? hd.pinDistM : hd.pinDist != null && PUTT_LABEL_M[hd.pinDist] != null ? PUTT_LABEL_M[hd.pinDist] : null;
      let eP;
      if (putts === 0) eP = 0;
      else if (pinM != null) {
        eP = interpBaseline(PRO_BASELINE.green, pinM * 3.281) * R;
        if (putts === 2 && pinM <= 9 && eP > 2) eP = 2;
      } else {
        const appr = shots.filter((s) => s.categoryKey === "approach");
        const lq = appr.length ? appr[appr.length - 1].quality : null;
        eP = (lq === "\u25CB" ? 1.38 : lq === "\u25B3" ? 1.72 : lq === "\xD7" ? 1.9 : 2) * R;
      }
      const lsh = [];
      shots.forEach((s) => {
        if (s.categoryKey === "approach") lsh.push({ s, isTee: false });
        else if (isP3 && s.categoryKey === "tee") lsh.push({ s, isTee: true });
      });
      let est = isP3 ? len : Math.max(len - DRIVE, 5);
      const items = lsh.map((it) => {
        const d = it.isTee ? len : sd(it.s) != null ? sd(it.s) : est;
        est = Math.max(d - ADV, 5);
        return { s: it.s, isTee: it.isTee, d };
      });
      items.forEach((it, k) => {
        if (!(it.d > 0) || it.d > 100) return;
        const fromLie = it.isTee ? "fairway" : k === 0 ? lieOf(isP3 ? null : tee) : lieOf(items[k - 1].s);
        const cost = Math.max(1, it.s.shotCount || 1);
        const before = it.isTee ? interpBaseline(PRO_BASELINE.tee, len) * R : interpBaseline(PRO_BASELINE[fromLie], it.d) * R;
        const after = k === items.length - 1 ? eP : interpBaseline(PRO_BASELINE[lieOf(it.s)], items[k + 1].d) * R;
        const v = before - cost - after;
        const grp = fromLie === "sand" ? bunker : other;
        for (let bi = 0; bi < SHORT_BANDS.length; bi++) {
          if (it.d > SHORT_BANDS[bi].lo && it.d <= SHORT_BANDS[bi].hi) {
            grp[bi].sg += v;
            grp[bi].n++;
            break;
          }
        }
      });
    });
  }
  return { other: other.map((b) => ({ label: b.label, lie: "other", sg: rnd2(b.sg), n: b.n })), bunker: bunker.map((b) => ({ label: b.label, lie: "bunker", sg: rnd2(b.sg), n: b.n })) };
}
function decomposeBunkerSG(scopeRounds, hcp) {
  const HC = hcp != null ? hcp : 0;
  const sd = (s) => s && s.remainDistRaw > 0 ? s.remainDistRaw : s && DIST_LABEL_MID[s.remainDist] != null ? DIST_LABEL_MID[s.remainDist] : null;
  let A = 0, teeA = 0, apprA = 0, B = 0, multiHoles = 0, bunkerHoles = 0;
  for (const r of scopeRounds || []) {
    if (!r || r.inputMode !== "detail" || !r.holeData) continue;
    const venue = VENUES.find((v) => v.id === r.venueId);
    if (!venue) continue;
    const lens = getRoundHoles(r).map((h, __i) => getHoleBaseLen(r.holeData, __i + 1, h ? venue.getYardage(h, r.green, r.tee) : null));
    let pe = 0;
    Object.entries(r.holeData).forEach(([hk, hd]) => {
      if (!hd.done) return;
      const len = lens[parseInt(hk) - 1];
      if (len > 0) pe += interpBaseline(PRO_BASELINE.tee, len);
    });
    if (!(pe > 0)) continue;
    const R = (pe + 3.1 + (r.hcp != null ? r.hcp : HC)) / pe;
    Object.values(r.holeData).forEach((hd) => {
      const shots = hd.shots || [];
      const entries = [];
      shots.forEach((s, i) => {
        if (s.subType === "bunker") entries.push(i);
      });
      if (!entries.length) return;
      bunkerHoles++;
      if (entries.length >= 2) multiHoles++;
      const bi = entries[0];
      const nxt = shots[bi + 1];
      const d0 = nxt ? sd(nxt) : null;
      if (d0 == null) return;
      const aH = R * (interpBaseline(PRO_BASELINE.sand, d0) - interpBaseline(PRO_BASELINE.fairway, d0));
      A += aH;
      if (shots[bi].categoryKey === "tee") teeA += aH;
      else apprA += aH;
      let act = 0;
      for (let bj = bi + 1; bj < shots.length; bj++) act += shots[bj].shotCount || 1;
      B += act - interpBaseline(PRO_BASELINE.sand, d0) * R;
    });
  }
  return { A: rnd2(A), teeA: rnd2(teeA), apprA: rnd2(apprA), B: rnd2(B), multiHoles, bunkerHoles };
}
function rankElementAdvice(key, sg, scope, hcp, mode, avgDD) {
  const weak = sg < 0;
  const pickWB = (bands, minN) => {
    const wd = (bands || []).filter((b) => b.n > 0);
    let worst, best;
    if (mode === "round") {
      worst = wd.slice().sort((a, b) => a.sg - b.sg)[0];
      best = wd.filter((b) => b.sg > 0).slice().sort((a, b) => b.sg - a.sg)[0];
    } else {
      const el = wd.filter((b) => b.n >= minN);
      worst = el.slice().sort((a, b) => a.sg / a.n - b.sg / b.n)[0] || wd.slice().sort((a, b) => a.sg - b.sg)[0];
      best = wd.filter((b) => b.sg > 0 && b.n >= minN).slice().sort((a, b) => b.sg - a.sg)[0];
    }
    return { worst, best };
  };
  if (key === "tee") {
    const bd = decomposeTeeSG(scope, hcp, avgDD);
    const div = mode === "analysis" ? Math.max(scope.length, 1) : 1;
    const pen = bd.penLoss / div, lie = Math.abs(bd.lieLoss) / div, dist = sg + pen + lie;
    if (weak) {
      const c = [
        { loss: pen, adv: "OB\u30FB\u30DA\u30CA\u30EB\u30C6\u30A3\u306B\u306A\u3089\u306A\u3044\u6226\u7565\u3092\u7ACB\u3066\u3088\u3046\uFF01\u30C9\u30E9\u30A4\u30D0\u30FC\u3092\u77ED\u304F\u6301\u3064\u30FB\u5B89\u5168\u306A\u30EB\u30FC\u30C8\u3092\u9078\u3076\u3060\u3051\u3067\u30B9\u30B3\u30A2\u304C\u307E\u3068\u307E\u308B\u3088\u3002" },
        { loss: lie, adv: "\u30D5\u30A7\u30A2\u30A6\u30A7\u30A4\u30AD\u30FC\u30D7\u3092\u6700\u512A\u5148\u306B\uFF01\u5DE6\u53F3\u3069\u3061\u3089\u304B\u306E\u30DF\u30B9\u3092\u306A\u304F\u305B\u3070\u3001\u30D5\u30A7\u30A2\u30A6\u30A7\u30A4\u3092\u5E83\u304F\u4F7F\u3048\u308B\u3088\u3002" },
        { loss: dist < 0 ? -dist : 0, adv: "\u98DB\u8DDD\u96E2\u30A2\u30C3\u30D7\u306B\u53D6\u308A\u7D44\u3082\u3046\uFF01\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u306E\u8DDD\u96E2\u304C\u51FA\u308C\u3070\u3001\u6B8B\u308A\u304C\u77ED\u304F\u306A\u3063\u3066\u4E00\u6C17\u306B\u697D\u306B\u306A\u308B\u3088\u3002" }
      ].sort((a, b) => b.loss - a.loss);
      return c[0].loss > 0 ? c[0].adv : "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u3067\u6253\u6570\u3092\u640D\u3057\u3066\u3044\u308B\u307F\u305F\u3044\u3002\u91CD\u70B9\u7684\u306B\u7DF4\u7FD2\u3057\u3088\u3046\uFF01";
    }
    return "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u304C\u5B89\u5B9A\u3002\u3053\u306E\u6B66\u5668\u3092\u6D3B\u304B\u3057\u3066\u3044\u3053\u3046\uFF01";
  }
  if (key === "long") {
    const { worst, best } = pickWB(decomposeLongSG(scope, hcp), 5);
    if (weak) return worst ? `${worst.range}\u3067\u30DF\u30B9\u304C\u591A\u3044\u307F\u305F\u3044\u3002\u3053\u306E\u8DDD\u96E2\u3092\u7DF4\u7FD2\u3057\u3066\u5F97\u610F\u8DDD\u96E2\u306B\u5909\u3048\u3088\u3046\uFF01` : "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0\u3067\u6253\u6570\u3092\u640D\u3057\u3066\u3044\u308B\u307F\u305F\u3044\u3002\u91CD\u70B9\u7684\u306B\u7DF4\u7FD2\u3057\u3088\u3046\uFF01";
    return best ? `${best.range}\u304C\u5F97\u610F\u3002\u5F97\u610F\u8DDD\u96E2\u3092\u6D3B\u304B\u3059\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3092\u3059\u308B\u306E\u3082\u624B\u3060\u3088\uFF01` : "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0\u306F\u597D\u8ABF\u3002\u3053\u306E\u8ABF\u5B50\uFF01";
  }
  if (key === "putt") {
    const bands = decomposePuttSG(scope, hcp);
    const worst = pickPuttWeakRange(bands);
    const { best } = pickWB(bands, 3);
    if (weak) return worst ? `${worst.label}\u306E\u30D1\u30C3\u30C8\u304C\u82E6\u3057\u3044\u307F\u305F\u3044\u3002\u3053\u306E\u8DDD\u96E2\u306E\u8DDD\u96E2\u611F\u3092\u7DF4\u7FD2\u3057\u3088\u3046\uFF01` : "\u30D1\u30C3\u30C8\u3067\u6253\u6570\u3092\u640D\u3057\u3066\u3044\u308B\u307F\u305F\u3044\u3002\u91CD\u70B9\u7684\u306B\u7DF4\u7FD2\u3057\u3088\u3046\uFF01";
    return best ? `${best.label}\u306E\u30D1\u30C3\u30C8\u304C\u597D\u8ABF\u3002\u3053\u306E\u8DDD\u96E2\u306E\u81EA\u4FE1\u3092\u6D3B\u304B\u305D\u3046\uFF01` : "\u30D1\u30C3\u30C8\u306F\u597D\u8ABF\u3002\u3053\u306E\u8ABF\u5B50\uFF01";
  }
  if (key === "short") {
    const sgbd = decomposeShortSG(scope, hcp);
    const minN = mode === "analysis" ? 3 : 1;
    const cells = [...sgbd.other.filter((c) => c.n >= minN), ...sgbd.bunker.filter((c) => c.n >= minN)];
    const lbl = (c) => c.lie === "bunker" ? `${c.label}\u306E\u30D0\u30F3\u30AB\u30FC` : `${c.label}\u306E\u30A2\u30D7\u30ED\u30FC\u30C1`;
    let worst, best;
    if (mode === "round") {
      worst = cells.slice().sort((a, b) => a.sg - b.sg)[0];
      best = cells.filter((c) => c.sg > 0).slice().sort((a, b) => b.sg - a.sg)[0];
    } else {
      worst = cells.slice().sort((a, b) => a.sg / a.n - b.sg / b.n)[0];
      best = cells.filter((c) => c.sg > 0).slice().sort((a, b) => b.sg - a.sg)[0];
    }
    if (weak) return worst ? `${lbl(worst)}\u304C\u82E6\u3057\u3044\u307F\u305F\u3044\u3002\u7DF4\u7FD2\u3057\u3088\u3046\uFF01` : "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0\u3067\u6253\u6570\u3092\u640D\u3057\u3066\u3044\u308B\u307F\u305F\u3044\u3002\u91CD\u70B9\u7684\u306B\u7DF4\u7FD2\u3057\u3088\u3046\uFF01";
    return best ? `${lbl(best)}\u304C\u5F97\u610F\u3002\u6D3B\u304B\u305D\u3046\uFF01` : "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0\u306F\u597D\u8ABF\u3002\u3053\u306E\u8ABF\u5B50\uFF01";
  }
  if (key === "bunker") {
    if (!weak) return "\u30D0\u30F3\u30AB\u30FC\u3092\u82E6\u306B\u3057\u3066\u306A\u3044\u306D\uFF01\u30D0\u30F3\u30AB\u30FC\u3092\u907F\u3051\u308B\u3053\u3068\u3082\u691C\u8A0E\u3057\u3066\u307F\u3066\u306D\uFF01";
    const bk = decomposeBunkerSG(scope, hcp);
    if (bk.bunkerHoles === 0) return "\u30D0\u30F3\u30AB\u30FC\u3067\u6253\u6570\u3092\u640D\u3057\u3066\u3044\u308B\u307F\u305F\u3044\u30021\u56DE\u3067\u78BA\u5B9F\u306B\u8131\u51FA\u3057\u3088\u3046\uFF01";
    if (bk.B >= bk.A) {
      if (bk.multiHoles >= 2) return "\u30D0\u30F3\u30AB\u30FC\u304B\u3089\u306F1\u56DE\u3067\u78BA\u5B9F\u306B\u8131\u51FA\u3059\u308B\u3053\u3068\u3092\u6700\u512A\u5148\u306B\u5FC3\u304C\u3051\u3088\u3046\uFF01";
      return "\u8131\u51FA\u5F8C\u306B\u5BC4\u305B\u304D\u308C\u3066\u3044\u306A\u3044\u307F\u305F\u3044\u3002\u8131\u51FA\u5F8C\u306E\u8DDD\u96E2\u611F\u3092\u78E8\u3053\u3046\uFF01";
    }
    if (bk.apprA >= bk.teeA) return "2\u6253\u76EE3\u6253\u76EE\u306E\u7CBE\u5EA6\u3092\u4E0A\u3052\u3088\u3046\uFF01\u30D0\u30F3\u30AB\u30FC\u3092\u907F\u3051\u308B\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3082\u691C\u8A0E\u3057\u3066\u307F\u3066\uFF01";
    return "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u3067\u306F\u30D5\u30A7\u30A2\u30A6\u30A7\u30A4\u30AD\u30FC\u30D7\u3092\u6700\u512A\u5148\u306B\uFF01\u30D0\u30F3\u30AB\u30FC\u3092\u907F\u3051\u308B\u30EB\u30FC\u30C8\u3092\u691C\u8A0E\u3057\u3066\u307F\u3066\uFF01";
  }
  return "";
}
function generateDiagnosis(sa, shd, hcp, rounds, roundId, roundCount = 1, scoreOverride = null, sgOverride = null, sg5 = null, trendHcp = null) {
  var _a, _b, _c;
  const holeEntries = Object.entries(shd || {});
  const rCount = Math.max(1, roundCount || 1);
  const fmtN = (n) => Number.isInteger(Math.round(n * 10) / 10) ? String(Math.round(n)) : (Math.round(n * 10) / 10).toFixed(1);
  const is9H = sa.holeCount <= 12;
  const hcAdj = is9H ? Math.floor(hcp / 2) : hcp;
  const expectedScore = sa.totalPar + hcAdj;
  const scoreForGap = scoreOverride != null ? scoreOverride : sa.totalScore;
  const gap = Math.round((scoreForGap - expectedScore) * 10) / 10;
  const count = (key, val) => holeEntries.filter(([, h]) => normQuality(h[key]) === val).length / rCount;
  const threePutts = holeEntries.filter(([, h]) => (h.putts || 0) >= 3).length / rCount;
  const hcpBands = [
    { max: 0, id: "S", label: "\u30A8\u30AD\u30B9\u30D1\u30FC\u30C8" },
    { max: 5, id: "A+", label: "\u8D85\u4E0A\u7D1A\u8005" },
    { max: 9, id: "A", label: "\u4E0A\u7D1A\u8005" },
    { max: 17, id: "B", label: "\u4E2D\u7D1A\u8005" },
    { max: 25, id: "C", label: "\u521D\u4E2D\u7D1A" },
    { max: 36, id: "D", label: "\u521D\u7D1A\u8005" },
    { max: Infinity, id: "E", label: "\u5165\u9580\u8005" }
  ];
  const band = (_a = hcpBands.find((b) => hcp <= b.max)) != null ? _a : hcpBands[hcpBands.length - 1];
  const sdBase = Math.max(2.5, (hcp != null ? hcp : 0) * 0.25 + 2.5);
  const sd = sdBase * (is9H ? 0.707 : 1);
  const usedSG = !!(sa.sgReady && sa.sg);
  let z, sgTotalForRating;
  if (usedSG) {
    sgTotalForRating = sgOverride != null ? sgOverride : sa.sg.totalSG;
    const sdSGBase = Math.max(2, (hcp != null ? hcp : 0) * 0.2 + 2);
    const sdSG = sdSGBase * (is9H ? 0.707 : 1);
    z = -sgTotalForRating / sdSG;
  } else {
    sgTotalForRating = null;
    z = gap / sd;
  }
  const gapLevels = [
    { maxZ: -0.5, label: "\u7D76\u597D\u8ABF", color: "#f59e0b", comment: "\u5B9F\u529B\u4EE5\u4E0A\u306E\u30E9\u30A6\u30F3\u30C9\u3002\u30B3\u30F3\u30C7\u30A3\u30B7\u30E7\u30F3\u304C\u975E\u5E38\u306B\u826F\u304B\u3063\u305F\u3067\u3059\uFF01" },
    { maxZ: 0.5, label: "\u597D\u8ABF", color: "#16a34a", comment: "\u5B9F\u529B\u3092\u3057\u3063\u304B\u308A\u767A\u63EE\u3067\u304D\u305F\u30E9\u30A6\u30F3\u30C9\u3067\u3059\u3002" },
    { maxZ: 1, label: "\u6A19\u6E96", color: "#0ea5e9", comment: "\u5B9F\u529B\u76F8\u5FDC\u306E\u30B9\u30B3\u30A2\u3067\u3059\u3002\u5F31\u70B9\u306E\u6539\u5584\u3067\u6B21\u306E\u30EC\u30D9\u30EB\u3078\u3002" },
    { maxZ: 2, label: "\u3084\u3084\u4E0D\u8ABF", color: "#fbbf24", comment: "\u5B9F\u529B\u3088\u308A\u5C11\u3057\u843D\u3061\u305F\u30E9\u30A6\u30F3\u30C9\u3002\u4F55\u304C\u539F\u56E0\u304B\u632F\u308A\u8FD4\u308A\u307E\u3057\u3087\u3046\u3002" },
    { maxZ: Infinity, label: "\u4E0D\u8ABF", color: "#dc2626", comment: "\u8AB2\u984C\u304C\u91CD\u306A\u3063\u305F\u30E9\u30A6\u30F3\u30C9\u3067\u3059\u3002\u7279\u5B9A\u306E\u5F31\u70B9\u306B\u96C6\u4E2D\u3057\u3066\u5BFE\u51E6\u3092\u3002" }
  ];
  const lvl = (_b = gapLevels.find((l) => z <= l.maxZ)) != null ? _b : gapLevels[gapLevels.length - 1];
  const gradeOf = (score, hcpForTee = null, idealGIRForLong = null, isShort = false, isDetailShort = false, isPutt = false) => {
    if (score == null) return { label: "\uFF0D", color: "#475569" };
    if (isPutt) {
      if (score >= 1.5) return { label: "S", color: "#D4A017" };
      if (score >= -0.5) return { label: "A", color: "#3FA34D" };
      if (score >= -1.5) return { label: "B", color: "#4DA8DA" };
      if (score >= -3.5) return { label: "C", color: "#C2B280" };
      return { label: "D", color: "#D9534F" };
    }
    if (idealGIRForLong !== null) {
      const ig = Math.max(0.01, idealGIRForLong);
      if (score > 0) return { label: "S", color: "#D4A017" };
      if (score > -ig * 0.3) return { label: "A", color: "#3FA34D" };
      if (score > -ig * 0.5) return { label: "B", color: "#4DA8DA" };
      if (score > -ig * 0.7) return { label: "C", color: "#C2B280" };
      return { label: "D", color: "#D9534F" };
    }
    if (hcpForTee !== null) {
      const h = Math.max(0.1, hcpForTee);
      if (score > h * 0.3) return { label: "S", color: "#D4A017" };
      if (score > h * 0.1) return { label: "A", color: "#3FA34D" };
      if (score > 0) return { label: "B", color: "#4DA8DA" };
      if (score > -h * 0.15) return { label: "C", color: "#C2B280" };
      return { label: "D", color: "#D9534F" };
    }
    if (isShort) {
      if (isDetailShort) {
        if (score > 2) return { label: "S", color: "#D4A017" };
        if (score > 1) return { label: "A", color: "#3FA34D" };
        if (score > 0) return { label: "B", color: "#4DA8DA" };
        if (score > -1) return { label: "C", color: "#C2B280" };
        return { label: "D", color: "#D9534F" };
      }
      if (score > 3) return { label: "S", color: "#D4A017" };
      if (score > 1.5) return { label: "A", color: "#3FA34D" };
      if (score > 0) return { label: "B", color: "#4DA8DA" };
      if (score > -2) return { label: "C", color: "#C2B280" };
      return { label: "D", color: "#D9534F" };
    }
    if (score >= 1.5) return { label: "S", color: "#D4A017" };
    if (score >= 0.3) return { label: "A", color: "#3FA34D" };
    if (score >= -0.5) return { label: "B", color: "#4DA8DA" };
    if (score >= -1.5) return { label: "C", color: "#C2B280" };
    return { label: "D", color: "#D9534F" };
  };
  const normalizeTeeScore = (score, hcpVal) => {
    const h = Math.max(0.1, hcpVal);
    return score >= 0 ? score / (h * 0.3) * 1.5 : score / (h * 0.15) * 1.5;
  };
  const normalizeLongScore = (score, idealGIRVal) => {
    const ig = Math.max(0.01, idealGIRVal);
    return score / ig * (1.5 / 0.3);
  };
  const barW = (score) => `${Math.max(5, Math.min(93, 50 + (score || 0) * 14))}%`;
  const barC = (score) => score >= 1.5 ? "#D4A017" : score >= 0.3 ? "#3FA34D" : score >= -0.5 ? "#4DA8DA" : score >= -1.5 ? "#C2B280" : "#D9534F";
  const teeGood = count("teeEval", "\u25CB"), teeBad = count("teeEval", "\xD7"), teeFair = count("teeEval", "\u25B3");
  const longQuals = sa.longShotQuals || [];
  const longGood = longQuals.filter((v) => v === "\u25CB").length / rCount;
  const longBad = longQuals.filter((v) => v === "\xD7").length / rCount;
  const longTotal = longQuals.length / rCount;
  const shortQuals = sa.shortShotQuals || [];
  const shortGood = shortQuals.filter((v) => v === "\u25CB").length / rCount;
  const shortBad = shortQuals.filter((v) => v === "\xD7").length / rCount;
  const shortTotal = shortQuals.length / rCount;
  const diagIdealGIR = (_c = sa.idealGIR) != null ? _c : null;
  const insights = {
    tee: (() => {
      const g = gradeOf(sa.teeScore);
      if (g.label === "S" || g.label === "A") {
        return sa.totalOB + sa.totalPen > 0 ? `\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u5B89\u5B9A\u3002\u305F\u3060\u3057OB/\u30DA\u30CA\u30EB\u30C6\u30A3${fmtN(sa.totalOB + sa.totalPen)}\u56DE\u306F\u8981\u6CE8\u610F` : `\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u25CB${fmtN(teeGood)}\u56DE\u3002\u3053\u306E\u8ABF\u5B50\u3092\u7DAD\u6301\u3057\u3088\u3046`;
      }
      if (g.label === "B") {
        return teeFair >= teeGood ? "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u25B3\u304C\u591A\u3081\u3002\u30B3\u30F3\u30D1\u30AF\u30C8\u306A\u30B9\u30A4\u30F3\u30B0\u3067\u82AF\u5F53\u3066\u7387\u3092\u4E0A\u3052\u3088\u3046" : "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u306F\u6A19\u6E96\u7684\u3002\u3082\u3046\u4E00\u6BB5\u306E\u5B89\u5B9A\u611F\u3092\u76EE\u6307\u305D\u3046";
      }
      return sa.totalOB + sa.totalPen >= 4 ? `OB/\u30DA\u30CA\u30EB\u30C6\u30A3${fmtN(sa.totalOB + sa.totalPen)}\u56DE\u3002\u7F70\u6253\u304C\u30B9\u30B3\u30A2\u3092\u76F4\u6483\u3057\u3066\u3044\u307E\u3059` : teeBad >= 5 ? `\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\xD7\u304C${fmtN(teeBad)}\u56DE\u3002\u30A4\u30F3\u30D1\u30AF\u30C8\u7CBE\u5EA6\u306E\u5B89\u5B9A\u304C\u6700\u512A\u5148\u8AB2\u984C` : teeBad >= 3 ? `\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u30DF\u30B9${fmtN(teeBad)}\u56DE\u3002\u30B9\u30A4\u30F3\u30B0\u306E\u30A4\u30F3\u30D1\u30AF\u30C8\u30BE\u30FC\u30F3\u3092\u78BA\u8A8D\u3057\u3088\u3046` : band.id === "S" || band.id === "A+" || band.id === "A" ? "\u25B3\u304C\u591A\u3081\u3002\u30D5\u30A7\u30FC\u30B9\u7BA1\u7406\u3068\u30A4\u30F3\u30D1\u30AF\u30C8\u30BE\u30FC\u30F3\u306E\u7CBE\u5EA6\u5411\u4E0A\u3067\u25CB\u7387\u3092\u9AD8\u3081\u3088\u3046" : "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u25B3\u304C\u591A\u3081\u3002\u30B3\u30F3\u30D1\u30AF\u30C8\u306A\u30B9\u30A4\u30F3\u30B0\u3067\u82AF\u5F53\u3066\u7387\u3092\u4E0A\u3052\u3088\u3046";
    })(),
    long: (() => {
      const g = gradeOf(sa.longScore, null, diagIdealGIR);
      if (g.label === "S" || g.label === "A") {
        return longGood >= longTotal * 0.6 ? "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0\u304C\u5B89\u5B9A\u3002\u5927\u304D\u306A\u5F37\u307F\u3067\u3059" : "\u30D1\u30FC\u30AA\u30F3\u304C\u5B89\u5B9A\u3057\u3066\u3044\u307E\u3059\u3002\u3053\u306E\u8ABF\u5B50\u3092\u7DAD\u6301\u3057\u3088\u3046";
      }
      if (g.label === "B") {
        return longBad >= 2 ? `\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0\xD7${fmtN(longBad)}\u56DE\u3002\u756A\u624B\u9078\u3073\u3068\u65B9\u5411\u6027\u3092\u898B\u76F4\u305D\u3046` : "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0\u306F\u6A19\u6E96\u7684\u3002\u30D1\u30FC\u30AA\u30F3\u7387\u306E\u5411\u4E0A\u3067\u30B9\u30B3\u30A2\u304C\u5909\u308F\u308A\u307E\u3059";
      }
      return longBad >= 4 ? `\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0\xD7${fmtN(longBad)}\u56DE\u3002\u756A\u624B\u9078\u3073\u3068\u65B9\u5411\u6027\u3092\u898B\u76F4\u305D\u3046` : "\u30D1\u30FC\u30AA\u30F3\u304C\u671F\u5F85\u3092\u4E0B\u56DE\u3063\u3066\u3044\u307E\u3059\u3002\u30B0\u30EA\u30FC\u30F3\u3092\u6349\u3048\u308B\u7CBE\u5EA6\u5411\u4E0A\u304C\u6700\u512A\u5148\u8AB2\u984C";
    })(),
    short: (() => {
      const g = gradeOf(sa.shortScore, null, null, true, sa.isDetailMode);
      if (g.label === "D" || g.label === "C") {
        return shortBad >= 4 ? `\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0\xD7${fmtN(shortBad)}\u56DE\u3002\u30B0\u30EA\u30FC\u30F3\u5468\u308A\u306E\u7CBE\u5EA6\u304C\u6700\u91CD\u8981\u8AB2\u984C` : "\u5BC4\u305B\u5F8C\u306B1\u30D1\u30C3\u30C8\u3067\u4E0A\u304C\u308B\u305F\u3081\u306E\u30A8\u30EA\u30A2\u3092\u610F\u8B58\u3057\u307E\u3057\u3087\u3046";
      }
      return shortBad >= 4 ? `\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0\xD7${fmtN(shortBad)}\u56DE\u3002\u30B0\u30EA\u30FC\u30F3\u5468\u308A\u306E\u7CBE\u5EA6\u304C\u6700\u91CD\u8981\u8AB2\u984C` : sa.avgAfterPutts > 2.3 ? band.id === "S" || band.id === "A+" || band.id === "A" ? `\u5BC4\u305B\u5F8C\u306E\u5E73\u5747${sa.avgAfterPutts}\u30D1\u30C3\u30C8\u3002\u30D4\u30F32m\u4EE5\u5185\u306E\u5BC4\u305B\u7387\u3092\u610F\u8B58\u3057\u3088\u3046` : `\u5BC4\u305B\u5F8C\u306E\u5E73\u5747${sa.avgAfterPutts}\u30D1\u30C3\u30C8\u3002\u5BC4\u305B\u7CBE\u5EA6\u3092\u9AD8\u3081\u3066\u30D1\u30C3\u30C8\u3092\u697D\u306B\u3057\u3088\u3046` : shortGood >= shortTotal * 0.6 ? `\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0\u25CB${fmtN(shortGood)}\u56DE\u3002\u30B0\u30EA\u30FC\u30F3\u5468\u308A\u304C\u5F37\u307F\u3067\u3059` : "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0\u306E\u5B89\u5B9A\u611F\u3092\u3082\u3046\u5C11\u3057\u4E0A\u3052\u307E\u3057\u3087\u3046";
    })(),
    putt: (() => {
      const g = gradeOf(sa.puttScore, null, null, false, false, true).label;
      if (threePutts >= 4) return `3\u30D1\u30C3\u30C8${fmtN(threePutts)}\u56DE\u304C\u75DB\u3044\u3002\u30ED\u30F3\u30B0\u30D1\u30C3\u30C8\u306E\u8DDD\u96E2\u611F\u304C\u6700\u91CD\u8981\u8AB2\u984C`;
      if (threePutts >= 2) return `3\u30D1\u30C3\u30C8${fmtN(threePutts)}\u56DE\u3002\u30D5\u30A1\u30FC\u30B9\u30C8\u30D1\u30C3\u30C8\u306E\u7CBE\u5EA6\u3092\u4E0A\u3052\u308B\u3053\u3068\u304C\u5148\u6C7A`;
      if (g === "S") return `\u30D1\u30C3\u30C8${sa.totalPutts}\u56DE\u3002\u30B0\u30EA\u30FC\u30F3\u4E0A\u304C\u5927\u304D\u306A\u6B66\u5668\u3067\u3059`;
      if (g === "A") return `\u30D1\u30C3\u30C8${sa.totalPutts}\u56DE\u3002\u5B89\u5B9A\u3057\u305F\u30D1\u30C3\u30C6\u30A3\u30F3\u30B0\u3067\u3059`;
      if (g === "B") return `\u30D1\u30C3\u30C8${sa.totalPutts}\u56DE\u3002\u6A19\u6E96\u7684\u306A\u6C34\u6E96\u3067\u3059`;
      if (g === "C") return `\u30D1\u30C3\u30C8${sa.totalPutts}\u56DE\u3002\u30B0\u30EA\u30FC\u30F3\u4E0A\u306E\u5B89\u5B9A\u611F\u3092\u9AD8\u3081\u305F\u3044`;
      return `\u30D1\u30C3\u30C8${sa.totalPutts}\u56DE\u3002\u8DDD\u96E2\u611F\u3068\u30AB\u30C3\u30D7\u5468\u308A\u306E\u7CBE\u5EA6\u304C\u8AB2\u984C\u3067\u3059`;
    })(),
    bunker: (() => {
      if (!sa.bunkerHoleCount) return "\u30D0\u30F3\u30AB\u30FC\u306A\u3057\u3002\u7D20\u6674\u3089\u3057\u3044\u30B3\u30FC\u30B9\u7BA1\u7406\u3067\u3059";
      const g = gradeOf(sa.bunkerScore);
      if (g.label === "S" || g.label === "A") {
        return `\u30D0\u30F3\u30AB\u30FC${fmtN(sa.bunkerHoleCount)}\u56DE\u3002\u30B9\u30B3\u30A2\u3078\u306E\u5F71\u97FF\u306F\u6700\u5C0F\u9650\u306B\u6291\u3048\u3089\u308C\u3066\u3044\u307E\u3059`;
      }
      if (g.label === "B") {
        return `\u30D0\u30F3\u30AB\u30FC${fmtN(sa.bunkerHoleCount)}\u56DE\u3002\u307E\u305A\u307E\u305A\u306E\u5BFE\u51E6\u304C\u3067\u304D\u3066\u3044\u307E\u3059`;
      }
      return sa.bunkerHoleCount >= 4 ? `\u30D0\u30F3\u30AB\u30FC${fmtN(sa.bunkerHoleCount)}\u56DE\u3002\u56DE\u907F\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3092\u610F\u8B58\u3057\u3066` : `\u30D0\u30F3\u30AB\u30FC${fmtN(sa.bunkerHoleCount)}\u56DE\u3002\u307E\u305A\u8131\u51FA\u3092\u6700\u512A\u5148\u306B`;
    })()
  };
  const categories = [
    { key: "tee", label: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8", score: sa.teeScore, hcpForGrade: hcp, idealGIRForGrade: null },
    { key: "long", label: "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0", score: sa.longScore, hcpForGrade: null, idealGIRForGrade: diagIdealGIR },
    ...shortTotal > 0 && sa.shortScore != null ? [{ key: "short", label: "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0", score: sa.shortScore, hcpForGrade: null, idealGIRForGrade: null, isShort: true, isDetailMode: sa.isDetailMode }] : [],
    { key: "putt", label: "\u30D1\u30C3\u30C8", score: sa.puttScore, hcpForGrade: null, idealGIRForGrade: null, isPutt: true },
    ...sa.bunkerScore != null ? [{ key: "bunker", label: "\u30D0\u30F3\u30AB\u30FC", score: sa.bunkerScore, hcpForGrade: null, idealGIRForGrade: null }] : []
  ].map((c) => __spreadProps(__spreadValues({}, c), {
    insight: insights[c.key],
    displayScore: c.hcpForGrade !== null ? normalizeTeeScore(c.score, c.hcpForGrade) : c.idealGIRForGrade !== null ? normalizeLongScore(c.score, c.idealGIRForGrade) : c.score
  }));
  const sortedCats = [...categories].sort((a, b) => {
    var _a2, _b2;
    return ((_a2 = a.displayScore) != null ? _a2 : a.score) - ((_b2 = b.displayScore) != null ? _b2 : b.score);
  });
  const isWeak = (cat) => {
    const g = gradeOf(cat.score, cat.hcpForGrade, cat.idealGIRForGrade, cat.isShort, cat.isDetailMode, cat.isPutt);
    return g.label === "C" || g.label === "D";
  };
  let weaknesses, weakestCat;
  const sgRank = sa.sgReady && sa.sg ? [
    { key: "tee", label: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8", sg: sa.sg.teeScore },
    { key: "long", label: "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0", sg: sa.sg.longScore },
    ...shortTotal > 0 && sa.sg.shortScore != null ? [{ key: "short", label: "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0", sg: sa.sg.shortScore }] : [],
    { key: "putt", label: "\u30D1\u30C3\u30C8", sg: sa.sg.puttScore },
    ...sa.sg.bunkerScore != null ? [{ key: "bunker", label: "\u30D0\u30F3\u30AB\u30FC", sg: sa.sg.bunkerScore }] : []
  ].filter((c) => c.sg != null).map((c) => __spreadProps(__spreadValues({}, c), { insight: insights[c.key] })).sort((a, b) => a.sg - b.sg) : null;
  if (sgRank) {
    weakestCat = sgRank[0];
    weaknesses = sgRank.filter((c) => c.sg < -0.05).slice(0, 3);
  } else {
    weakestCat = sortedCats[0];
    const forcedKeys = /* @__PURE__ */ new Set();
    const teeGradeLbl = gradeOf(sa.teeScore, hcp, null).label;
    const puttGradeLbl = gradeOf(sa.puttScore, null, null, false, false, true).label;
    if (sa.totalOB + sa.totalPen >= 4 && (teeGradeLbl === "C" || teeGradeLbl === "D")) forcedKeys.add("tee");
    if ((band.id === "S" || band.id === "A+" || band.id === "A") && sa.totalOB + sa.totalPen >= 2 && (teeGradeLbl === "C" || teeGradeLbl === "D")) forcedKeys.add("tee");
    if (threePutts >= 4 && (puttGradeLbl === "C" || puttGradeLbl === "D")) forcedKeys.add("putt");
    const forced = [...forcedKeys].map((k) => categories.find((c) => c.key === k)).filter(Boolean);
    const rest = sortedCats.filter((c) => !forcedKeys.has(c.key) && isWeak(c));
    weaknesses = [...forced, ...rest].slice(0, 3);
  }
  const adviceMap = {
    tee: {
      S: "\u30A4\u30F3\u30D1\u30AF\u30C8\u306E\u30D5\u30A7\u30FC\u30B9\u5411\u304D\u3068\u5165\u5C04\u89D2\u3092\u30C1\u30A7\u30C3\u30AF\u3057\u3066\u307F\u3088\u3046\u3002\u5F15\u3063\u639B\u3051\uFF0F\u30D7\u30C3\u30B7\u30E5\u3001\u3069\u3063\u3061\u306E\u30DF\u30B9\u304C\u591A\u3044\u304B\u5206\u304B\u308B\u3068\u3001\u539F\u56E0\u304B\u3089\u76F4\u305B\u308B\u3088\uFF01",
      "A+": "\u30A4\u30F3\u30D1\u30AF\u30C8\u306E\u30D5\u30A7\u30FC\u30B9\u5411\u304D\u3068\u5165\u5C04\u89D2\u3092\u30C1\u30A7\u30C3\u30AF\u3057\u3066\u307F\u3088\u3046\u3002\u5F15\u3063\u639B\u3051\uFF0F\u30D7\u30C3\u30B7\u30E5\u3001\u3069\u3063\u3061\u306E\u30DF\u30B9\u304C\u591A\u3044\u304B\u5206\u304B\u308B\u3068\u3001\u539F\u56E0\u304B\u3089\u76F4\u305B\u308B\u3088\uFF01",
      A: "\u30A4\u30F3\u30D1\u30AF\u30C8\u306E\u30D5\u30A7\u30FC\u30B9\u5411\u304D\u3068\u5165\u5C04\u89D2\u3092\u30C1\u30A7\u30C3\u30AF\u3057\u3066\u307F\u3088\u3046\u3002\u5F15\u3063\u639B\u3051\uFF0F\u30D7\u30C3\u30B7\u30E5\u3001\u3069\u3063\u3061\u306E\u30DF\u30B9\u304C\u591A\u3044\u304B\u5206\u304B\u308B\u3068\u3001\u539F\u56E0\u304B\u3089\u76F4\u305B\u308B\u3088\uFF01",
      B: "\u307E\u305A\u306F\u30A4\u30F3\u30D1\u30AF\u30C8\u3092\u5B89\u5B9A\u3055\u305B\u308B\u306E\u304C\u5148\u6C7A\u3060\u306D\u3002\u30CF\u30FC\u30D5\u30B7\u30E7\u30C3\u30C8\u3067\u82AF\u306B\u5F53\u3066\u308B\u611F\u899A\u3092\u3001\u304F\u308A\u8FD4\u3057\u3064\u304B\u3093\u3067\u3044\u3053\u3046\uFF01",
      C: "\u30AF\u30E9\u30D6\u3092\u77ED\u304F\u6301\u3063\u3066\u3001\u30B3\u30F3\u30D1\u30AF\u30C8\u306B\u632F\u3063\u3066\u307F\u3088\u3046\u3002\u98DB\u8DDD\u96E2\u3088\u308A\u3001\u65B9\u5411\u6027\u3068\u82AF\u5F53\u3066\u3092\u512A\u5148\u3067\u3044\u3053\u3046\uFF01",
      D: "\u307E\u305A\u306F\u30D5\u30EB\u30B7\u30E7\u30C3\u30C8\u3092\u6E1B\u3089\u3057\u3066\u3001\u30AF\u30A9\u30FC\u30BF\u30FC\u30B9\u30A4\u30F3\u30B0\u3067\u82AF\u5F53\u3066\u7DF4\u7FD2\u3092\u3002\u30DF\u30B9\u306E\u65B9\u5411\u304C\u305D\u308D\u3063\u3066\u304D\u305F\u3089\u3001\u5C11\u3057\u305A\u3064\u5927\u304D\u304F\u632F\u308D\u3046\uFF01",
      E: "\u307E\u305A\u306F\u30D5\u30EB\u30B7\u30E7\u30C3\u30C8\u3092\u6E1B\u3089\u3057\u3066\u3001\u30AF\u30A9\u30FC\u30BF\u30FC\u30B9\u30A4\u30F3\u30B0\u3067\u82AF\u5F53\u3066\u7DF4\u7FD2\u3092\u3002\u30DF\u30B9\u306E\u65B9\u5411\u304C\u305D\u308D\u3063\u3066\u304D\u305F\u3089\u3001\u5C11\u3057\u305A\u3064\u5927\u304D\u304F\u632F\u308D\u3046\uFF01"
    },
    long: {
      S: "\u6B8B\u308A\u8DDD\u96E2\u30FB\u30E9\u30A4\u30FB\u98A8\u3092\u8AAD\u3093\u3067\u3001\u756A\u624B\u9078\u3073\u306E\u7CBE\u5EA6\u3092\u4E0A\u3052\u3066\u3044\u3053\u3046\u3002\u30B0\u30EA\u30FC\u30F3\u306E\u5B89\u5168\u306A\u30BE\u30FC\u30F3\u3092\u72D9\u3046\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3082\u3001\u3082\u3046\u4E00\u5EA6\u898B\u76F4\u3057\u3066\u307F\u3066\u306D\uFF01",
      "A+": "\u6B8B\u308A\u8DDD\u96E2\u30FB\u30E9\u30A4\u30FB\u98A8\u3092\u8AAD\u3093\u3067\u3001\u756A\u624B\u9078\u3073\u306E\u7CBE\u5EA6\u3092\u4E0A\u3052\u3066\u3044\u3053\u3046\u3002\u30B0\u30EA\u30FC\u30F3\u306E\u5B89\u5168\u306A\u30BE\u30FC\u30F3\u3092\u72D9\u3046\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3082\u3001\u3082\u3046\u4E00\u5EA6\u898B\u76F4\u3057\u3066\u307F\u3066\u306D\uFF01",
      A: "\u6B8B\u308A\u8DDD\u96E2\u30FB\u30E9\u30A4\u30FB\u98A8\u3092\u8AAD\u3093\u3067\u3001\u756A\u624B\u9078\u3073\u306E\u7CBE\u5EA6\u3092\u4E0A\u3052\u3066\u3044\u3053\u3046\u3002\u30B0\u30EA\u30FC\u30F3\u306E\u5B89\u5168\u306A\u30BE\u30FC\u30F3\u3092\u72D9\u3046\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3082\u3001\u3082\u3046\u4E00\u5EA6\u898B\u76F4\u3057\u3066\u307F\u3066\u306D\uFF01",
      B: "\u30D1\u30FC\u30AA\u30F3\u306B\u3053\u3060\u308F\u308A\u3059\u304E\u305A\u3001\u624B\u524D\u306E\u82B1\u9053\u72D9\u3044\u3082\u30A2\u30EA\u3060\u3088\u3002\u30DC\u30AE\u30FC\u30AA\u30F3\u3092\u5B89\u5B9A\u3055\u305B\u3066\u3001\u5BC4\u305B\u306B\u3064\u306A\u3052\u3066\u3044\u3053\u3046\uFF01",
      C: "\u307E\u305A\u306F\u30B0\u30EA\u30FC\u30F3\u65B9\u5411\u3078\u307E\u3063\u3059\u3050\u3002\u30DF\u30B9\u306E\u65B9\u5411\u3068\u8DDD\u96E2\u611F\u306E\u30AF\u30BB\u3092\u3064\u304B\u3093\u3067\u3001\u756A\u624B\u30921\u672C\u4E0A\u3052\u308B\u306E\u3082\u624B\u3060\u3088\uFF01",
      D: "FW\u3088\u308A\u3001UT\u3084\u30DF\u30C9\u30EB\u30A2\u30A4\u30A2\u30F3\u3067\u5B89\u5B9A\u611F\u3092\u51FA\u3057\u3066\u3044\u3053\u3046\u3002\u30B7\u30E7\u30C3\u30C8\u306E\u7CBE\u5EA6\u3088\u308A\u3001\u30DC\u30FC\u30EB\u306E\u7F6E\u304D\u5834\u6240\u3092\u8003\u3048\u308B\u306E\u304C\u8FD1\u9053\u3060\u3088\uFF01",
      E: "FW\u3088\u308A\u3001UT\u3084\u30DF\u30C9\u30EB\u30A2\u30A4\u30A2\u30F3\u3067\u5B89\u5B9A\u611F\u3092\u51FA\u3057\u3066\u3044\u3053\u3046\u3002\u30B7\u30E7\u30C3\u30C8\u306E\u7CBE\u5EA6\u3088\u308A\u3001\u30DC\u30FC\u30EB\u306E\u7F6E\u304D\u5834\u6240\u3092\u8003\u3048\u308B\u306E\u304C\u8FD1\u9053\u3060\u3088\uFF01"
    },
    short: {
      S: "60Y\u4EE5\u5185\u306E\u30ED\u30D6\u3068\u30E9\u30F3\u30CB\u30F3\u30B0\u3001\u4F7F\u3044\u5206\u3051\u3092\u78E8\u3044\u3066\u3044\u3053\u3046\u3002\u30E9\u30A4\u5225\u306E\u7403\u7B4B\u304C\u5897\u3048\u308B\u3068\u3001\u30B9\u30B3\u30A2\u306E\u58C1\u3092\u7834\u308C\u308B\u3088\uFF01",
      "A+": "60Y\u4EE5\u5185\u306E\u30ED\u30D6\u3068\u30E9\u30F3\u30CB\u30F3\u30B0\u3001\u4F7F\u3044\u5206\u3051\u3092\u78E8\u3044\u3066\u3044\u3053\u3046\u3002\u30E9\u30A4\u5225\u306E\u7403\u7B4B\u304C\u5897\u3048\u308B\u3068\u3001\u30B9\u30B3\u30A2\u306E\u58C1\u3092\u7834\u308C\u308B\u3088\uFF01",
      A: "60Y\u4EE5\u5185\u306E\u30ED\u30D6\u3068\u30E9\u30F3\u30CB\u30F3\u30B0\u3001\u4F7F\u3044\u5206\u3051\u3092\u78E8\u3044\u3066\u3044\u3053\u3046\u3002\u30E9\u30A4\u5225\u306E\u7403\u7B4B\u304C\u5897\u3048\u308B\u3068\u3001\u30B9\u30B3\u30A2\u306E\u58C1\u3092\u7834\u308C\u308B\u3088\uFF01",
      B: "10m\u4EE5\u5185\u306B\u5BC4\u305B\u308B\u7CBE\u5EA6\u304C\u30AB\u30AE\uFF01\u90312\u56DE\u306F\u30A2\u30D7\u30ED\u30FC\u30C1\u7DF4\u7FD2\u306B\u96C6\u4E2D\u3057\u3066\u3001\u91CF\u3092\u3053\u306A\u3057\u3066\u3044\u3053\u3046\uFF01",
      C: "\u307E\u305A\u306F\u30B0\u30EA\u30FC\u30F3\u306B\u78BA\u5B9F\u306B\u4E57\u305B\u308B\u3053\u3068\u3092\u6700\u512A\u5148\u306B\u3002\u30B7\u30E7\u30FC\u30C8\u306F\u7981\u7269\u3001\u5965\u3088\u308A\u624B\u524D\u30672\u30D1\u30C3\u30C8\u72D9\u3044\u3067\u3044\u3053\u3046\uFF01",
      D: "\u30C8\u30C3\u30D7\u3068\u30C0\u30D5\u30EA\u3092\u306A\u304F\u305D\u3046\u3002SW\u3088\u308A\u8EE2\u304C\u3057\uFF08PW\uFF0FAW\uFF09\u3092\u4F7F\u3046\u3068\u3001\u30DF\u30B9\u5E45\u304C\u3050\u3063\u3068\u6E1B\u308B\u3088\u3002\u305D\u3053\u304B\u3089\u59CB\u3081\u3088\u3046\uFF01",
      E: "\u30C8\u30C3\u30D7\u3068\u30C0\u30D5\u30EA\u3092\u306A\u304F\u305D\u3046\u3002SW\u3088\u308A\u8EE2\u304C\u3057\uFF08PW\uFF0FAW\uFF09\u3092\u4F7F\u3046\u3068\u3001\u30DF\u30B9\u5E45\u304C\u3050\u3063\u3068\u6E1B\u308B\u3088\u3002\u305D\u3053\u304B\u3089\u59CB\u3081\u3088\u3046\uFF01"
    },
    putt: {
      S: "5m\u8D85\u306E\u30ED\u30F3\u30B0\u30D1\u30C3\u30C8\u306E\u8DDD\u96E2\u611F\u304C\u30AB\u30AE\u3060\u3088\u30023\u30D1\u30C3\u30C8\u3092\u30BC\u30ED\u306B\u3059\u308B\u610F\u8B58\u3067\u3001\u6BCE\u56DE\u306E\u7DF4\u7FD2\u306E\u6700\u521D\u306B\u53D6\u308A\u7D44\u3082\u3046\uFF01",
      "A+": "5m\u8D85\u306E\u30ED\u30F3\u30B0\u30D1\u30C3\u30C8\u306E\u8DDD\u96E2\u611F\u304C\u30AB\u30AE\u3060\u3088\u30023\u30D1\u30C3\u30C8\u3092\u30BC\u30ED\u306B\u3059\u308B\u610F\u8B58\u3067\u3001\u6BCE\u56DE\u306E\u7DF4\u7FD2\u306E\u6700\u521D\u306B\u53D6\u308A\u7D44\u3082\u3046\uFF01",
      A: "5m\u8D85\u306E\u30ED\u30F3\u30B0\u30D1\u30C3\u30C8\u306E\u8DDD\u96E2\u611F\u304C\u30AB\u30AE\u3060\u3088\u30023\u30D1\u30C3\u30C8\u3092\u30BC\u30ED\u306B\u3059\u308B\u610F\u8B58\u3067\u3001\u6BCE\u56DE\u306E\u7DF4\u7FD2\u306E\u6700\u521D\u306B\u53D6\u308A\u7D44\u3082\u3046\uFF01",
      B: "2m\u4EE5\u5185\u306E\u30B7\u30E7\u30FC\u30C8\u30D1\u30C3\u30C8\u3092\u30EB\u30FC\u30C6\u30A3\u30F3\u5316\u3057\u3088\u3046\u3002\u6BCE\u56DE\u540C\u3058\u624B\u9806\u3067\u69CB\u3048\u308B\u3068\u3001\u5B89\u5B9A\u7387\u304C\u4E0A\u304C\u308B\u3088\uFF01",
      C: "3\u30D1\u30C3\u30C8\u64B2\u6EC5\u304C\u6700\u512A\u5148\uFF011\u6253\u76EE\u3067\u30AB\u30C3\u30D750cm\u4EE5\u5185\u306B\u5C4A\u304B\u305B\u308B\u8DDD\u96E2\u611F\u3092\u3001\u304F\u308A\u8FD4\u3057\u7DF4\u7FD2\u3057\u3066\u3044\u3053\u3046\uFF01",
      D: "\u65B9\u5411\u6027\u3088\u308A\u3001\u307E\u305A\u8DDD\u96E2\u611F\u3092\u8EAB\u306B\u3064\u3051\u3088\u3046\u3002\u30B7\u30E7\u30FC\u30C8\u3082\u30AA\u30FC\u30D0\u30FC\u3082\u3057\u306A\u3044\u3088\u3046\u306B\u3001\u632F\u308A\u5E45\u3068\u30DC\u30FC\u30EB\u306E\u8EE2\u304C\u308A\u3092\u4F53\u306B\u899A\u3048\u3055\u305B\u3066\u306D\uFF01",
      E: "\u65B9\u5411\u6027\u3088\u308A\u3001\u307E\u305A\u8DDD\u96E2\u611F\u3092\u8EAB\u306B\u3064\u3051\u3088\u3046\u3002\u30B7\u30E7\u30FC\u30C8\u3082\u30AA\u30FC\u30D0\u30FC\u3082\u3057\u306A\u3044\u3088\u3046\u306B\u3001\u632F\u308A\u5E45\u3068\u30DC\u30FC\u30EB\u306E\u8EE2\u304C\u308A\u3092\u4F53\u306B\u899A\u3048\u3055\u305B\u3066\u306D\uFF01"
    },
    bunker: {
      S: "\u305D\u3082\u305D\u3082\u30D0\u30F3\u30AB\u30FC\u306B\u5165\u308C\u306A\u3044\u30B3\u30FC\u30B9\u7BA1\u7406\u304C\u3001\u4E0A\u7D1A\u8005\u3078\u306E\u8FD1\u9053\u3060\u3088\u3002\u30D4\u30F3\u4F4D\u7F6E\u3068\u30CF\u30B6\u30FC\u30C9\u3092\u5148\u8AAD\u307F\u3057\u3066\u3001\u624B\u524D\u306B\u523B\u3080\u9078\u629E\u80A2\u3082\u6301\u3068\u3046\u3002\u5165\u3063\u305F\u3068\u304D\u306F\u30B9\u30D4\u30F3\u91CF\u3068\u8DDD\u96E2\u611F\u3092\u5B89\u5B9A\u3055\u305B\u3066\u3001\u8131\u51FA\u7387100%\u3092\u30AD\u30FC\u30D7\uFF01",
      "A+": "\u30D4\u30F3\u4F4D\u7F6E\u3068\u30CF\u30B6\u30FC\u30C9\u3092\u5148\u8AAD\u307F\u3057\u3066\u3001\u30D0\u30F3\u30AB\u30FC\u56DE\u907F\u30EB\u30FC\u30C8\u3092\u5FB9\u5E95\u3057\u3088\u3046\u3002\u5165\u3063\u305F\u3089\u8131\u51FA\u7387100%\u3092\u6B7B\u5B88\uFF01\u8DDD\u96E2\u611F\u3092\u78E8\u3044\u3066\u300C\u5BC4\u305B\u30EF\u30F3\u300D\u3082\u72D9\u3048\u308B\u30EC\u30D9\u30EB\u3078\uFF01",
      A: "\u30B7\u30E7\u30C3\u30C8\u524D\u306B\u3001\u30D0\u30F3\u30AB\u30FC\u56DE\u907F\u30EB\u30FC\u30C8\u3092\u5FC5\u305A\u78BA\u8A8D\u3059\u308B\u7FD2\u6163\u3092\u3064\u3051\u3088\u3046\u3002\u5165\u308C\u306A\u3044\u306E\u304C\u4E00\u756A\u3060\u3051\u3069\u3001\u5165\u3063\u305F\u3089\u30E9\u30A4\u3068\u7802\u306E\u6DF1\u3055\u3092\u898B\u3066\u30B9\u30BF\u30F3\u30B9\u3092\u6C7A\u3081\u3066\u30011\u6253\u3067\u8131\u51FA\u3057\u3088\u3046\uFF01",
      B: "\u30AF\u30E9\u30D6\u9078\u3073\u3068\u30BF\u30FC\u30B2\u30C3\u30C8\u8A2D\u5B9A\u3067\u3001\u30D0\u30F3\u30AB\u30FC\u3092\u907F\u3051\u308B\u610F\u8B58\u3092\u6301\u3068\u3046\u3002\u5165\u3063\u3066\u3057\u307E\u3063\u305F\u3089\u3001\u30E9\u30A4\u3068\u7802\u306E\u6DF1\u3055\u3092\u78BA\u8A8D\u3057\u3066\u304B\u3089\u30011\u6253\u3067\u78BA\u5B9F\u306B\u8131\u51FA\u3060\u3088\uFF01",
      C: "\u30D0\u30F3\u30AB\u30FC\u306B\u5165\u308C\u306A\u3044\u30B3\u30FC\u30B9\u7BA1\u7406\u3092\u7B2C\u4E00\u306B\u3002\u624B\u524D\u306B\u523B\u3080\u52C7\u6C17\u3082\u5927\u4E8B\u3060\u3088\u3002\u5165\u3063\u305F\u3089\u67081\u56DE\u306F\u30D0\u30F3\u30AB\u30FC\u7DF4\u7FD2\u3092\u53D6\u308A\u5165\u308C\u3066\u3001\u7126\u3089\u305A\u8131\u51FA\u3092\u6700\u512A\u5148\u306B\uFF01",
      D: "\u30D0\u30F3\u30AB\u30FC\u56DE\u907F\u306E\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3092\u5FB9\u5E95\u3057\u3088\u3046\u3002\u7121\u7406\u306B\u30D4\u30F3\u3092\u72D9\u308F\u305A\u3001\u5B89\u5168\u30BE\u30FC\u30F3\u3092\u72D9\u3046\u3068\u30B9\u30B3\u30A2\u304C\u5B89\u5B9A\u3059\u308B\u3088\u3002\u5165\u3063\u305F\u3089\u3001\u307E\u305A1\u6253\u3067\u8131\u51FA\u3092\u6700\u4F4E\u30E9\u30A4\u30F3\u306B\uFF01",
      E: "\u30D0\u30F3\u30AB\u30FC\u56DE\u907F\u306E\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3092\u5FB9\u5E95\u3057\u3088\u3046\u3002\u7121\u7406\u306B\u30D4\u30F3\u3092\u72D9\u308F\u305A\u3001\u5B89\u5168\u30BE\u30FC\u30F3\u3092\u72D9\u3046\u3068\u30B9\u30B3\u30A2\u304C\u5B89\u5B9A\u3059\u308B\u3088\u3002\u5165\u3063\u305F\u3089\u3001\u307E\u305A1\u6253\u3067\u8131\u51FA\u3092\u6700\u4F4E\u30E9\u30A4\u30F3\u306B\uFF01"
    }
  };
  const priorities = ["\u6700\u512A\u5148", "\u91CD\u8981", "\u63A8\u5968"];
  const priorityColors = ["#dc2626", "#fbbf24", "#16a34a"];
  const advice = weaknesses.slice(0, 3).map((w, i) => ({
    priority: priorities[i],
    priorityColor: priorityColors[i],
    text: (adviceMap[w.key] || {})[band.id] || ""
  }));
  if (!advice.length) advice.push({ priority: "\u7DAD\u6301", priorityColor: "#16a34a", text: "\u5168\u8981\u7D20\u304C\u5B89\u5B9A\u3057\u3066\u308B\u306D\uFF01\u4ECA\u306E\u7DF4\u7FD2\u30E1\u30CB\u30E5\u30FC\u3092\u7D9A\u3051\u3066\u3044\u3053\u3046\uFF01" });
  const teeFwCount = !shd ? 0 : Object.values(shd).filter((h) => {
    const v = h.teeEval, p = h.par || 4;
    return p >= 4 && (v === "fw" || v === "good" || v === "\u25CB");
  }).length;
  const teeNotFwCount = !shd ? 0 : Object.values(shd).filter((h) => {
    const v = h.teeEval, p = h.par || 4;
    return p >= 4 && v && v !== "fw" && v !== "good" && v !== "\u25CB";
  }).length;
  const causeDiagnose = (key) => {
    const obPen = (sa.totalOB || 0) + (sa.totalPen || 0);
    if (key === "tee") {
      if (obPen >= 2) return { diag: `OB\u30FB\u30DA\u30CA\u30EB\u30C6\u30A3\u304C${obPen}\u56DE\u30FB\u30FB\u30FB\u30DA\u30CA\u30EB\u30C6\u30A3\u304C\u30B9\u30B3\u30A2\u3092\u76F4\u6483\u3057\u3066\u308B\u306D\u3002\u3053\u3053\u3092\u6539\u5584\u3059\u308C\u3070\u30B9\u30B3\u30A2\u30A2\u30C3\u30D7\u3060\u3088\uFF01`, adv: "\u30B3\u30FC\u30B9\u306B\u7559\u3081\u308B\u3053\u3068\u3092\u6700\u512A\u5148\u306B\u3057\u3088\u3046\uFF01\u30C9\u30E9\u30A4\u30D0\u30FC\u3092\u77ED\u304F\u6301\u3063\u305F\u308A\u3001\u5B89\u5168\u306A\u30EB\u30FC\u30C8\u3092\u9078\u3076\u3060\u3051\u3067\u30B9\u30B3\u30A2\u304C\u307E\u3068\u307E\u3063\u3066\u304F\u308B\u3088\uFF01" };
      if (teeNotFwCount > teeFwCount) return { diag: "\u30D5\u30A7\u30A2\u30A6\u30A7\u30A4\u3092\u30AD\u30FC\u30D7\u3067\u304D\u3066\u306A\u3044\u3053\u3068\u304C\u591A\u3044\u307F\u305F\u3044\u3060\u306D", adv: "\u30C9\u30E9\u30A4\u30D0\u30FC\u3092\u77ED\u304F\u6301\u3063\u305F\u308A\u3001\u5B89\u5168\u306A\u30EB\u30FC\u30C8\u3092\u9078\u3076\u3060\u3051\u3067\u30D5\u30A7\u30A2\u30A6\u30A7\u30A4\u30AD\u30FC\u30D7\u7387\u304C\u4E0A\u304C\u3063\u3066\u304F\u308B\u3088\u3002\u30D5\u30A7\u30A2\u30A6\u30A7\u30A4\u30AD\u30FC\u30D7\u7387\u304C\u4E0A\u304C\u308C\u3070\u30D1\u30FC\u30AA\u30F3\u7387\u3082\u4E0A\u304C\u3063\u3066\u304F\u308B\u306F\u305A\u30FB\u30FB\u30FB\uFF01" };
      return { diag: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u304C\u8AB2\u984C\u3060\u306D", adv: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u306E\u5B89\u5B9A\u611F\u3092\u9AD8\u3081\u3066\u3044\u3053\u3046\uFF01\u307E\u305A\u306F\u30DF\u30B9\u306E\u50BE\u5411\u3092\u628A\u63E1\u3057\u3066\u3001\u305D\u308C\u306B\u5408\u3063\u305F\u7DF4\u7FD2\u3092\u7A4D\u307F\u91CD\u306D\u3088\u3046\uFF01" };
    }
    if (key === "long") {
      if (longBad >= 3) return { diag: "2\u6253\u76EE3\u6253\u76EE\u3067\u306E\u30DF\u30B9\u304C\u591A\u304F\u51FA\u3066\u308B\u3088", adv: "\u30DF\u30B9\u306E\u539F\u56E0\u3092\u628A\u63E1\u3057\u3088\u3046\uFF01\u96E3\u3057\u3044\u30D4\u30F3\u4F4D\u7F6E\u306E\u6642\u306F\u30B0\u30EA\u30FC\u30F3\u306E\u30BB\u30F3\u30BF\u30FC\u3092\u72D9\u3063\u3066\u30D1\u30FC\u30AA\u30F3\u7387\u3092\u4E0A\u3052\u3088\u3046\u3002\u82E6\u624B\u306A\u30AF\u30E9\u30D6\u306F\u4F7F\u308F\u306A\u3044\u3053\u3068\u3082\u4E00\u3064\u306E\u624B\u3060\u3088\u3002" };
      return { diag: "2\u6253\u76EE3\u6253\u76EE\u304C\u8AB2\u984C\u3060\u306D", adv: "\u96E3\u3057\u3044\u30D4\u30F3\u4F4D\u7F6E\u306E\u6642\u306F\u30B0\u30EA\u30FC\u30F3\u306E\u30BB\u30F3\u30BF\u30FC\u3092\u72D9\u3063\u3066\u30D1\u30FC\u30AA\u30F3\u7387\u3092\u4E0A\u3052\u3088\u3046\u3002\u6C60\u3084\u30D0\u30F3\u30AB\u30FC\u306E\u624B\u524D\u306B\u523B\u3080\u3053\u3068\u3082\u60AA\u304F\u306A\u3044\u3088\u3002\u82E6\u624B\u306A\u30AF\u30E9\u30D6\u306F\u4F7F\u308F\u306A\u3044\u3053\u3068\u3082\u4E00\u3064\u306E\u624B\u3060\u3088\u3002" };
    }
    if (key === "short") {
      if (sa.avgAfterPutts != null && sa.avgAfterPutts >= 2.1) return { diag: "\u5BC4\u305B\u30EF\u30F3\u304C\u5897\u3048\u308C\u3070\u30B9\u30B3\u30A2\u30A2\u30C3\u30D7\u3060\u306D\uFF01", adv: "\u30AD\u30E3\u30EA\u30FC\u3068\u30E9\u30F3\u3092\u30A4\u30E1\u30FC\u30B8\u3057\u3066\u843D\u3068\u3057\u3069\u3053\u308D\u3092\u6C7A\u3081\u3066\u81E8\u3082\u3046\uFF01\u6B21\u306E\u30D1\u30C3\u30C8\u307E\u3067\u30A4\u30E1\u30FC\u30B8\u3067\u304D\u308C\u3070\u5B8C\u74A7\uFF01" };
      if (shortBad >= 3) return { diag: "\u30B0\u30EA\u30FC\u30F3\u5468\u308A\u3067\u306E\u30DF\u30B9\u304C\u591A\u3044\u306D", adv: "\u307E\u305A\u30B0\u30EA\u30FC\u30F3\u306B\u4E57\u305B\u308B\u3053\u3068\u3092\u6700\u512A\u5148\u306B\u3057\u3088\u3046\uFF01\u5965\u3088\u308A\u624B\u524D\u72D9\u3044\u3067\u30012\u30D1\u30C3\u30C8\u570F\u5185\u306B\u6B8B\u3059\u3053\u3068\u3092\u610F\u8B58\u3057\u3066\u307F\u3066\u306D\uFF01" };
      return { diag: "\u30B0\u30EA\u30FC\u30F3\u5468\u308A\u304C\u8AB2\u984C\u3060\u306D", adv: "\u30B0\u30EA\u30FC\u30F3\u5468\u308A\u3067\u306E1\u6253\u306E\u7CBE\u5EA6\u304C\u30D1\u30C3\u30C8\u6570\u306B\u76F4\u7D50\u3059\u308B\u3088\uFF01\u30AD\u30E3\u30EA\u30FC\u3068\u30E9\u30F3\u3092\u30A4\u30E1\u30FC\u30B8\u3057\u3066\u843D\u3068\u3057\u3069\u3053\u308D\u3092\u6C7A\u3081\u3066\u81E8\u3082\u3046\uFF01" };
    }
    if (key === "putt") {
      if (threePutts >= 1) return { diag: `3\u30D1\u30C3\u30C8\u304C${threePutts}\u56DE\u30FB\u30FB\u30FB3\u30D1\u30C3\u30C8\u304C\u6E1B\u308C\u3070\u30B9\u30B3\u30A2\u30A2\u30C3\u30D7\uFF01`, adv: "\u30D5\u30A1\u30FC\u30B9\u30C8\u30D1\u30C3\u30C8\u3067\u30AB\u30C3\u30D7\u8FD1\u304F\u306B\u5BC4\u305B\u308B\u3053\u3068\u3092\u6700\u512A\u5148\u306B\u7DF4\u7FD2\u3057\u3088\u3046\uFF01\u307E\u305A\u306F\u8DDD\u96E2\u611F\u3092\u78E8\u3053\u3046\uFF01" };
      return { diag: "\u30D1\u30C3\u30C6\u30A3\u30F3\u30B0\u304C\u8AB2\u984C\u3060\u306D", adv: "\u30D1\u30C3\u30C6\u30A3\u30F3\u30B0\u306F\u30E9\u30A4\u30F3\u306E\u8AAD\u307F\u3068\u8DDD\u96E2\u611F\u3068\u65B9\u5411\u3002\u307E\u305A\u306F\u81EA\u5206\u306E\u8AB2\u984C\uFF08\u8AAD\u307F\u306A\u306E\u304B\u8DDD\u96E2\u611F\u306A\u306E\u304B\u65B9\u5411\u306A\u306E\u304B\uFF09\u3092\u6B63\u3057\u304F\u628A\u63E1\u3057\u3088\u3046\uFF01" };
    }
    if (key === "bunker") {
      if ((sa.bunkerHoleCount || 0) >= 3) return { diag: `\u30D0\u30F3\u30AB\u30FC\u306B\u5165\u3063\u305F\u30DB\u30FC\u30EB\u304C${sa.bunkerHoleCount}\u56DE\u3042\u3063\u305F\u306D`, adv: "\u30D0\u30F3\u30AB\u30FC\u56DE\u907F\u306E\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3092\u610F\u8B58\u3057\u3088\u3046\uFF01\u30D4\u30F3\u72D9\u3044\u3088\u308A\u3082\u5B89\u5168\u306A\u30BE\u30FC\u30F3\u3092\u9078\u3076\u3060\u3051\u3067\u30B9\u30B3\u30A2\u304C\u5B89\u5B9A\u3057\u3066\u304F\u308B\u3088\uFF01" };
      return { diag: "\u30D0\u30F3\u30AB\u30FC\u304C\u30B9\u30B3\u30A2\u306B\u5F71\u97FF\u3057\u3066\u308B\u306D", adv: "\u30D0\u30F3\u30AB\u30FC\u306B\u5165\u308C\u3066\u3057\u307E\u3063\u305F\u30891\u767A\u8131\u51FA\u3092\u6700\u512A\u5148\u306B\u3057\u3088\u3046\uFF01\u6B21\u306E\u30B7\u30E7\u30C3\u30C8\u3092\u6709\u5229\u306A\u4F4D\u7F6E\u304B\u3089\u6253\u3066\u308B\u3088\u3046\u306B\u51B7\u9759\u306B\u5224\u65AD\u3057\u3088\u3046\u306D\uFF01" };
    }
    return { diag: "", adv: "" };
  };
  const causeStrong = { tee: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u304C\u5B89\u5B9A\u3057\u3066\u308B\u3088\uFF01\u3053\u306E\u8ABF\u5B50\u3067\u3044\u3053\u3046\uFF01", long: "\u30A2\u30D7\u30ED\u30FC\u30C1\u306E\u7CBE\u5EA6\u304C\u9AD8\u304F\u3066\u6253\u6570\u3092\u7A3C\u3052\u3066\u308B\u3088\uFF01\u3053\u306E\u8ABF\u5B50\u3067\u3044\u3053\u3046\uFF01", short: "\u30B0\u30EA\u30FC\u30F3\u5468\u308A\u304C\u4E0A\u624B\u304F\u3044\u3063\u3066\u308B\u306D\uFF01\u30D1\u30C3\u30C8\u304C\u697D\u306B\u306A\u3063\u3066\u308B\u306F\u305A\uFF01", putt: "\u30D1\u30C3\u30C6\u30A3\u30F3\u30B0\u304C\u51B4\u3048\u3066\u308B\u3088\uFF01\u30B0\u30EA\u30FC\u30F3\u4E0A\u304C\u6B66\u5668\u306B\u306A\u3063\u3066\u308B\u306D\uFF01", bunker: "\u30D0\u30F3\u30AB\u30FC\u7BA1\u7406\u304C\u3046\u307E\u304F\u3044\u3063\u3066\u308B\u3088\uFF01\u3053\u306E\u8ABF\u5B50\u3067\u3044\u3053\u3046\uFF01" };
  let improveItem = null, strongItem = null, elemRanking = null;
  if (sa.sgReady && sa.sg) {
    const sgSrc = sg5 || sa.sg;
    const sgCands = [
      { key: "tee", abbr: "TS", label: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8", sg: sgSrc.teeScore },
      { key: "long", abbr: "LG", label: "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0", sg: sgSrc.longScore },
      ...sgSrc.shortScore != null ? [{ key: "short", abbr: "SG", label: "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0", sg: sgSrc.shortScore }] : [],
      { key: "putt", abbr: "PT", label: "\u30D1\u30C3\u30C8", sg: sgSrc.puttScore },
      ...sgSrc.bunkerScore != null ? [{ key: "bunker", abbr: "BK", label: "\u30D0\u30F3\u30AB\u30FC", sg: sgSrc.bunkerScore }] : []
    ].filter((x) => x.sg != null);
    const negItems = sgCands.filter((x) => x.sg < 0).sort((a, b) => a.sg - b.sg);
    const posItems = sgCands.filter((x) => x.sg > 0).sort((a, b) => b.sg - a.sg);
    if (negItems.length > 0) {
      const it = negItems[0];
      const { diag, adv } = causeDiagnose(it.key);
      improveItem = __spreadProps(__spreadValues({}, it), { diagnosis: diag, advice: adv });
    }
    if (improveItem && improveItem.key === "tee") {
      const teeScope = sg5 != null ? [...rounds || []].filter((r) => r.isComplete && (r.inputMode === "detail" && r.holeData || r.inputMode === "simple" && r.simpleHoleData)).sort((a, b) => dateToNum(b.date) - dateToNum(a.date)).slice(0, 5) : (rounds || []).filter((r) => r.id === roundId && (r.inputMode === "detail" && r.holeData || r.inputMode === "simple" && r.simpleHoleData));
      const bd = decomposeTeeSG(teeScope, hcp, avgDrivingDistance(rounds));
      const teeDiv = sg5 != null ? Math.max(teeScope.length, 1) : 1;
      const teePen = bd.penLoss / teeDiv, teeLie = Math.abs(bd.lieLoss) / teeDiv;
      const teeTotal = improveItem.sg;
      const teeDist = teeTotal + teePen + teeLie;
      const cands = [
        { loss: teePen, adv: "OB\u30FB\u30DA\u30CA\u30EB\u30C6\u30A3\u306B\u306A\u3089\u306A\u3044\u6226\u7565\u3092\u7ACB\u3066\u3088\u3046\uFF01\u30C9\u30E9\u30A4\u30D0\u30FC\u3092\u77ED\u304F\u6301\u3064\u30FB\u5B89\u5168\u306A\u30EB\u30FC\u30C8\u3092\u9078\u3076\u3060\u3051\u3067\u30B9\u30B3\u30A2\u304C\u307E\u3068\u307E\u308B\u3088\u3002" },
        { loss: teeLie, adv: "\u30D5\u30A7\u30A2\u30A6\u30A7\u30A4\u30AD\u30FC\u30D7\u3092\u6700\u512A\u5148\u306B\uFF01\u5DE6\u53F3\u3069\u3061\u3089\u304B\u306E\u30DF\u30B9\u3092\u306A\u304F\u305B\u3070\u3001\u30D5\u30A7\u30A2\u30A6\u30A7\u30A4\u3092\u5E83\u304F\u4F7F\u3048\u308B\u3088\u3002" },
        { loss: teeDist < 0 ? -teeDist : 0, adv: "\u98DB\u8DDD\u96E2\u30A2\u30C3\u30D7\u306B\u53D6\u308A\u7D44\u3082\u3046\uFF01\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u306E\u8DDD\u96E2\u304C\u51FA\u308C\u3070\u3001\u6B8B\u308A\u304C\u77ED\u304F\u306A\u3063\u3066\u4E00\u6C17\u306B\u697D\u306B\u306A\u308B\u3088\u3002" }
      ].sort((a, b) => b.loss - a.loss);
      improveItem.teeBreakdown = { penCount: bd.penCount, fwMissCount: bd.fwMissCount, penLoss: teePen, lieLoss: teeLie, dist: teeDist, total: teeTotal, mode: sg5 != null ? "analysis" : "round", nR: teeScope.length };
      if (cands[0].loss > 0) improveItem.advice = cands[0].adv;
    }
    if (improveItem && improveItem.key === "long") {
      const mode = sg5 != null ? "analysis" : "round";
      const longScope = sg5 != null ? [...rounds || []].filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData).sort((a, b) => dateToNum(b.date) - dateToNum(a.date)).slice(0, 5) : (rounds || []).filter((r) => r.id === roundId && r.inputMode === "detail" && r.holeData);
      const allBands = decomposeLongSG(longScope, hcp);
      const withData = allBands.filter((b) => b.n > 0);
      let worst = null, best = null;
      if (mode === "round") {
        worst = withData.slice().sort((a, b) => a.sg - b.sg)[0] || null;
      } else {
        const elig = withData.filter((b) => b.n >= 5);
        worst = elig.slice().sort((a, b) => a.sg / a.n - b.sg / b.n)[0] || withData.slice().sort((a, b) => a.sg - b.sg)[0] || null;
        const posElig = withData.filter((b) => b.sg > 0 && b.n >= 5);
        best = posElig.slice().sort((a, b) => b.sg - a.sg)[0] || null;
      }
      improveItem.longBreakdown = { mode, bands: withData, worst, best };
      let adv = "";
      if (worst) adv = mode === "analysis" ? `${worst.range}\u3067\u30DF\u30B9\u304C\u591A\u3044\u307F\u305F\u3044\uFF081\u30B7\u30E7\u30C3\u30C8\u25B3${Math.abs(worst.sg / worst.n).toFixed(2)}\uFF09\u3002\u3053\u306E\u8DDD\u96E2\u3092\u7DF4\u7FD2\u3057\u3066\u5F97\u610F\u8DDD\u96E2\u306B\u5909\u3048\u3088\u3046\uFF01` : `${worst.range}\u3067\u30DF\u30B9\u304C\u591A\u3044\u307F\u305F\u3044\u3002\u3053\u306E\u8DDD\u96E2\u3092\u7DF4\u7FD2\u3057\u3066\u5F97\u610F\u8DDD\u96E2\u306B\u5909\u3048\u3088\u3046\uFF01`;
      if (mode === "analysis" && best) adv += ` \u9006\u306B${best.range}\u306F\u5F97\u610F\u3060\u306D\u3002\u5F97\u610F\u8DDD\u96E2\u3092\u6D3B\u304B\u3059\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3092\u3059\u308B\u306E\u3082\u624B\u3060\u3088\u3002`;
      if (adv) improveItem.advice = adv;
    }
    if (improveItem && improveItem.key === "putt") {
      const mode = sg5 != null ? "analysis" : "round";
      const puttScope = sg5 != null ? [...rounds || []].filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData).sort((a, b) => dateToNum(b.date) - dateToNum(a.date)).slice(0, 5) : (rounds || []).filter((r) => r.id === roundId && r.inputMode === "detail" && r.holeData);
      const allBands = decomposePuttSG(puttScope, hcp);
      const withData = allBands.filter((b) => b.n > 0);
      let worst = null, best = null;
      if (mode === "round") {
        worst = withData.slice().sort((a, b) => a.sg - b.sg)[0] || null;
      } else {
        worst = pickPuttWeakRange(allBands);
        const posElig = withData.filter((b) => b.sg > 0 && b.n >= 3);
        best = posElig.slice().sort((a, b) => b.sg - a.sg)[0] || null;
      }
      improveItem.puttBreakdown = { mode, bands: withData, worst, best };
      let adv = "";
      if (worst) adv = mode === "analysis" ? `${worst.label}\u306E\u30D1\u30C3\u30C8\u304C\u82E6\u3057\u3044\u307F\u305F\u3044\uFF081\u30DB\u30FC\u30EB\u25B3${Math.abs(worst.sg / worst.n).toFixed(2)}\uFF09\u3002\u3053\u306E\u8DDD\u96E2\u306E\u8DDD\u96E2\u611F\u3092\u91CD\u70B9\u7684\u306B\u7DF4\u7FD2\u3057\u3088\u3046\uFF01` : `${worst.label}\u306E\u30D1\u30C3\u30C8\u304C\u82E6\u3057\u3044\u307F\u305F\u3044\u3002\u3053\u306E\u8DDD\u96E2\u306E\u8DDD\u96E2\u611F\u3092\u7DF4\u7FD2\u3057\u3088\u3046\uFF01`;
      if (mode === "analysis" && best) adv += ` \u9006\u306B${best.label}\u306F\u5F97\u610F\u3060\u306D\u3002`;
      if (adv) improveItem.advice = adv;
    }
    if (improveItem && improveItem.key === "short") {
      const mode = sg5 != null ? "analysis" : "round";
      const shortScope = sg5 != null ? [...rounds || []].filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData).sort((a, b) => dateToNum(b.date) - dateToNum(a.date)).slice(0, 5) : (rounds || []).filter((r) => r.id === roundId && r.inputMode === "detail" && r.holeData);
      const sgbd = decomposeShortSG(shortScope, hcp);
      const minN = mode === "analysis" ? 3 : 1;
      const oCells = sgbd.other.filter((c) => c.n >= minN), bCells = sgbd.bunker.filter((c) => c.n >= minN);
      const cells = [...oCells, ...bCells];
      if (cells.length > 0) {
        let worst = null, best = null;
        if (mode === "round") worst = cells.slice().sort((a, b) => a.sg - b.sg)[0] || null;
        else {
          worst = cells.slice().sort((a, b) => a.sg / a.n - b.sg / b.n)[0] || null;
          best = cells.filter((c) => c.sg > 0).slice().sort((a, b) => b.sg - a.sg)[0] || null;
        }
        improveItem.shortBreakdown = { mode, other: oCells, bunker: bCells, worst, best };
        const lbl = (c) => c.lie === "bunker" ? `${c.label}\u306E\u30D0\u30F3\u30AB\u30FC` : `${c.label}\u306E\u30A2\u30D7\u30ED\u30FC\u30C1`;
        let adv = "";
        if (worst) adv = mode === "analysis" ? `${lbl(worst)}\u304C\u82E6\u3057\u3044\u307F\u305F\u3044\uFF081\u30B7\u30E7\u30C3\u30C8\u25B3${Math.abs(worst.sg / worst.n).toFixed(2)}\uFF09\u3002\u91CD\u70B9\u7684\u306B\u7DF4\u7FD2\u3057\u3088\u3046\uFF01` : `${lbl(worst)}\u304C\u82E6\u3057\u3044\u307F\u305F\u3044\u3002\u7DF4\u7FD2\u3057\u3088\u3046\uFF01`;
        if (mode === "analysis" && best) adv += ` \u9006\u306B${lbl(best)}\u306F\u5F97\u610F\u3060\u306D\u3002`;
        if (adv) improveItem.advice = adv;
      }
    }
    if (posItems.length > 0) {
      const it = posItems[0];
      strongItem = __spreadProps(__spreadValues({}, it), { oneLiner: causeStrong[it.key] || "\u597D\u8ABF\u3092\u7DAD\u6301\u3057\u3088\u3046\uFF01" });
    }
    const rankScope = sg5 != null ? [...rounds || []].filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData).sort((a, b) => dateToNum(b.date) - dateToNum(a.date)).slice(0, 5) : (rounds || []).filter((r) => r.id === roundId && r.inputMode === "detail" && r.holeData);
    const rankMode = sg5 != null ? "analysis" : "round";
    const rankAvgDD = avgDrivingDistance(rounds);
    elemRanking = sgCands.slice().sort((a, b) => a.sg - b.sg).map((it) => __spreadProps(__spreadValues({}, it), { advice: rankElementAdvice(it.key, it.sg, rankScope, hcp, rankMode, rankAvgDD) }));
  }
  const currentRoundData = (rounds || []).find((r) => r.id === roundId);
  const currentDateNum = currentRoundData ? dateToNum(currentRoundData.date) : Infinity;
  const trendAvgDrive = avgDrivingDistance(rounds);
  const gainOf = (rr) => {
    const hcI = trendHcp != null ? trendHcp : rr.hcp != null ? rr.hcp : hcp;
    let sa2 = null;
    try {
      sa2 = calcAnalytics(rr, hcI, null, trendAvgDrive);
    } catch (e) {
      sa2 = null;
    }
    if (!sa2) return null;
    if (sa2.sgReady && sa2.sg) {
      return { gl: sa2.sg.totalSG, tee: sa2.sg.teeScore, long: sa2.sg.longScore, short: sa2.sg.shortScore, putt: sa2.sg.puttScore, sg: true };
    }
    if (sa2.totalScore == null || sa2.totalPar == null) return null;
    const hcTerm = hcI != null ? sa2.holeCount <= 12 ? Math.floor(hcI / 2) : hcI : 0;
    return { gl: -(sa2.totalScore - (sa2.totalPar + hcTerm)), sg: false };
  };
  const trendPool = (rounds || []).filter((r) => r.isComplete && Object.keys(r.simpleHoleData || {}).length > 12 && dateToNum(r.date) <= currentDateNum).sort((a, b) => dateToNum(b.date) - dateToNum(a.date));
  let trend = null;
  if (trendPool.length >= 6) {
    const gains = trendPool.map(gainOf).filter(Boolean);
    const last5 = gains.slice(0, 5);
    const last20 = gains.slice(0, 20);
    const mean = (arr, sel) => {
      const vs = arr.map(sel).filter((v) => v != null);
      return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
    };
    const avg5 = mean(last5, (g) => g.gl);
    const avg20 = mean(last20, (g) => g.gl);
    if (avg5 != null && avg20 != null) {
      const delta = Math.round((avg5 - avg20) * 10) / 10;
      const dstr = (delta >= 0 ? "+" : "") + delta.toFixed(1);
      const elems = [["tee", "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8"], ["long", "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0"], ["short", "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0"], ["putt", "\u30D1\u30C3\u30C8"]];
      const elemDelta = elems.map(([k, lb]) => {
        const a5 = mean(last5.filter((g) => g.sg), (g) => g[k]);
        const a20 = mean(last20.filter((g) => g.sg), (g) => g[k]);
        return a5 != null && a20 != null ? { k, lb, d: a5 - a20 } : null;
      }).filter(Boolean);
      const label = delta >= 1 ? "\u6539\u5584\u4E2D \u2191" : delta <= -1 ? "\u60AA\u5316 \u2193" : "\u6A2A\u3070\u3044 \u2192";
      const color = delta >= 1 ? "#16a34a" : delta <= -1 ? "#dc2626" : "#94a3b8";
      let text;
      if (delta >= 1) {
        const best = elemDelta.length ? elemDelta.reduce((a, b) => b.d > a.d ? b : a) : null;
        text = best && best.d > 0 ? `\u7279\u306B${best.lb}\u304C\u4F38\u3073\u3066\u3044\u307E\u3059` : "\u826F\u3044\u6D41\u308C\u304C\u7D9A\u3044\u3066\u3044\u307E\u3059";
      } else if (delta <= -1) {
        const worst = elemDelta.length ? elemDelta.reduce((a, b) => b.d < a.d ? b : a) : null;
        text = worst && worst.d < 0 ? `\u7279\u306B${worst.lb}\u304C\u8AB2\u984C\u3067\u3059` : `${weakestCat.label}\u3092\u4E2D\u5FC3\u306B\u6574\u7406\u3057\u3088\u3046`;
      } else {
        text = `\u5B89\u5B9A\u3057\u3066\u3044\u307E\u3059\u3002${weakestCat.label}\u306B\u307E\u3060\u6539\u5584\u4F59\u5730\u304C\u3042\u308A\u307E\u3059`;
      }
      trend = { label, color, text, delta, sub: `\u76F4\u8FD1${last5.length}R vs ${last20.length}R` };
    }
  }
  return { lvl, band, gap, expectedScore, hcAdj, is9H, categories, weaknesses, advice, trend, gradeOf, barW, barC, improveItem, strongItem, elemRanking, usedSG, sgTotalForRating };
}
function dateToNum(d) {
  if (!d) return 0;
  const p = d.split("/").map(Number);
  return (p[0] || 0) * 1e4 + (p[1] || 0) * 100 + (p[2] || 0);
}
const SHOT_DIRS = ["R", "RO", "O", "LO", "L", "LS", "S", "RS"];
const SHOT_DIR_LABEL = { R: "\u53F3", RO: "\u53F3\u30FB\u30AA\u30FC\u30D0\u30FC", O: "\u30AA\u30FC\u30D0\u30FC", LO: "\u5DE6\u30FB\u30AA\u30FC\u30D0\u30FC", L: "\u5DE6", LS: "\u5DE6\u30FB\u30B7\u30E7\u30FC\u30C8", S: "\u30B7\u30E7\u30FC\u30C8", RS: "\u53F3\u30FB\u30B7\u30E7\u30FC\u30C8" };
const SHOT_DIR_GRID = [
  { k: "LO", deg: -45 },
  { k: "O", deg: 0 },
  { k: "RO", deg: 45 },
  { k: "L", deg: -90 },
  { k: null, deg: null },
  { k: "R", deg: 90 },
  { k: "LS", deg: -135 },
  { k: "S", deg: 180 },
  { k: "RS", deg: 135 }
];
function scoreDiffSymbol(diff) {
  if (diff <= -3) return { sym: "\u2606", color: "#b91c1c" };
  if (diff === -2) return { sym: "\u25CE", color: "#dc2626" };
  if (diff === -1) return { sym: "\u25CB", color: "#ef4444" };
  if (diff === 0) return { sym: "\uFF0D", color: "#16a34a" };
  if (diff === 1) return { sym: "\u25B3", color: "#60a5fa" };
  if (diff === 2) return { sym: "\u25A1", color: "#3b82f6" };
  if (diff === 3) return { sym: "\u25A0", color: "#1d4ed8" };
  return { sym: `+${diff}`, color: "#1e3a8a" };
}
function AiDiagnosisPanel({ sa, sa5 = null, shd, hcp, rounds, roundId, teeRates = null, showTrend = true, label = "AI \u30B9\u30B3\u30A2\u8A3A\u65AD", roundCount = null, dateRange = null, radarSlot = null, rexyTip = false, trendHcp = null }) {
  var _a, _b, _c;
  const [showRexy5, setShowRexy5] = useState(false);
  const [showDefs, setShowDefs] = useState(false);
  const [hbhSym, setHbhSym] = useState(true);
  let d;
  let sg5avg = null;
  if (sa5 && ((_a = sa5.sg) == null ? void 0 : _a.totalSG) != null) {
    sg5avg = sa5.sg.totalSG;
  }
  try {
    d = generateDiagnosis(sa, shd, hcp, rounds, roundId, roundCount, (_b = sa5 == null ? void 0 : sa5.totalScore) != null ? _b : null, sg5avg, (_c = sa5 == null ? void 0 : sa5.sg) != null ? _c : null, trendHcp);
  } catch (e) {
    return null;
  }
  if (!d || !d.lvl || !d.band) return null;
  const rexyWeather = roundId != null && Array.isArray(rounds) ? (rounds.find((r) => r.id === roundId) || {}).weather : null;
  const rexyCostume = rexyPoseWeather("basic6", rexyWeather);
  const _hbhRound = Array.isArray(rounds) && roundId != null ? rounds.find((r) => r.id === roundId) : null;
  const _hbhFront = _hbhRound && _hbhRound.frontHoleNums || [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const _hbhBack = _hbhRound && _hbhRound.backHoleNums || [10, 11, 12, 13, 14, 15, 16, 17, 18];
  const dispHoleNum = (hi) => (hi <= 9 ? _hbhFront[hi - 1] : _hbhBack[hi - 10]) || hi;
  return /* @__PURE__ */ React.createElement("div", { style: { marginTop: "12px" } }, /* @__PURE__ */ React.createElement("style", null, `
        @keyframes diagUp { from{opacity:0;transform:translateY(7px)} to{opacity:1;transform:translateY(0)} }
        .dag0{animation:diagUp .4s ease .00s both}
        .dag1{animation:diagUp .4s ease .07s both}
        .dag2{animation:diagUp .4s ease .14s both}
        .dag3{animation:diagUp .4s ease .21s both}
        .dag4{animation:diagUp .4s ease .28s both}
        .dag5{animation:diagUp .4s ease .35s both}
        @keyframes barGrow { from{width:0} }
        .dbar{animation:barGrow .8s cubic-bezier(.4,0,.2,1) .3s both}
      `), rexyTip && /* @__PURE__ */ React.createElement("div", { style: { background: "#f0fdf4", border: "1px solid #86efac", borderRadius: "10px", padding: "10px 12px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("p", { style: { fontSize: "11px", color: "#15803d", fontWeight: "600", margin: 0, lineHeight: 1.65 } }, "\u30B9\u30B3\u30EC\u30DC\u306F\u30B3\u30ED\u30F3\u30D3\u30A2\u5927\u5B66\u30D3\u30B8\u30CD\u30B9\u30B9\u30AF\u30FC\u30EB\u306E\u30DE\u30FC\u30AF\u30FB\u30D6\u30ED\u30FC\u30C7\u30A3\u6559\u6388\u304C\u8003\u6848\u3057\u305F\u300CStrokes Gained\u300D\u3092\u30D9\u30FC\u30B9\u306B\u3001\u30A2\u30DE\u30C1\u30E5\u30A2\u30B4\u30EB\u30D5\u30A1\u30FC\u5411\u3051\u306B\u958B\u767A\u3055\u308C\u305F\u30B9\u30B3\u30A2\u6539\u5584\u30A2\u30D7\u30EA\u3060\u3088\u3002\u30B9\u30B3\u30A2\u30925\u3064\u306E\u8981\u7D20\u304B\u3089\u5206\u6790\u3059\u308B\u3053\u3068\u3067\u5F31\u70B9\u3092\u767A\u898B\u3057\u3001\u52B9\u7387\u3088\u304F\u30B9\u30B3\u30A2\u3092\u6539\u5584\u3067\u304D\u308B\u3093\u3060\u3002"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "11px", color: "#15803d", fontWeight: "600", margin: "8px 0 0", lineHeight: 1.65 } }, "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u304B\u3089\u30A2\u30D7\u30ED\u30FC\u30C1\u3001\u30D1\u30C3\u30C6\u30A3\u30F3\u30B0\u307E\u3067\u306E\u5404\u30B7\u30E7\u30C3\u30C8\u306E\u51FA\u6765\u4E0D\u51FA\u6765\u304C\u308F\u304B\u308B\u3057\u3001\u30D0\u30F3\u30AB\u30FC\u306B\u5165\u308C\u305F\u3053\u3068\u306B\u3088\u308B\u30B9\u30B3\u30A2\u3078\u306E\u5F71\u97FF\u3082\u6570\u5024\u3067\u308F\u304B\u308B\u3088\u3046\u306B\u306A\u3063\u3066\u3044\u308B\u3093\u3060\u3002\u3053\u308C\u3092Gain/Loss\u5024\uFF1DG/L\u3068\u3057\u3066\u8868\u793A\u3057\u3066\u3044\u308B\u3088\u3002"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "11px", color: "#15803d", fontWeight: "600", margin: "8px 0 0", lineHeight: 1.65 } }, "\uFF0B\u306F\u305D\u308C\u3060\u3051\u6253\u6570\u3092\u7372\u5F97\uFF08Gain\uFF09\u3057\u305F\u3068\u3044\u3046\u3053\u3068\u3001\u25B3\u306F\u5931\u3063\u305F\uFF08Loss\uFF09\u6253\u6570\u3092\u8868\u3057\u3066\u308B\u3088\uFF01\u30B9\u30B3\u30A2\u3092\u3088\u304F\u3059\u308B\u305F\u3081\u306B\u306F\u25B3\u304C\uFF0B\u306B\u306A\u308B\u3088\u3046\u306A\u6E96\u5099\u3084\u653B\u3081\u65B9\u304C\u91CD\u8981\u3060\u3088\uFF01")), /* @__PURE__ */ React.createElement("div", { className: "dag0", style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", fontWeight: "800", color: "#1e293b", letterSpacing: ".04em" } }, label), roundCount != null && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#64748b", background: "#f1f5f9", borderRadius: "4px", padding: "1px 6px" } }, roundCount, "\u30E9\u30A6\u30F3\u30C9\u5E73\u5747"), dateRange && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#94a3b8" } }, dateRange), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, height: "1px", background: "#e2e8f0" } })), /* @__PURE__ */ React.createElement("div", { className: "dag1", style: { background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "12px 14px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", color: "#475569", textTransform: "uppercase", letterSpacing: "0.08em" } }, "\u7DCF\u5408\u8A55\u4FA1"), rexyTip && /* @__PURE__ */ React.createElement("button", { onClick: () => setShowDefs(!showDefs), style: { padding: "2px 8px", borderRadius: "12px", border: "1px solid #e2e8f0", background: showDefs ? "#e2e8f0" : "#f1f5f9", color: "#64748b", fontSize: "9px", fontWeight: "700", cursor: "pointer", whiteSpace: "nowrap" }, "aria-label": "\u7528\u8A9E\u306E\u5B9A\u7FA9\u3092\u8868\u793A/\u975E\u8868\u793A" }, "\u2139 \u7528\u8A9E")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "17px", fontWeight: "900", color: d.lvl.color } }, d.lvl.label), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#64748b", marginTop: "2px" } }, "HC ", hcp, " (", d.band.label, ")")), /* @__PURE__ */ React.createElement("div", { style: { marginLeft: "auto", textAlign: "right" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "22px", fontWeight: "800", color: d.usedSG ? d.sgTotalForRating >= 0 ? "#16a34a" : "#3b82f6" : d.gap >= 0 ? "#f97316" : "#16a34a", lineHeight: 1 } }, d.usedSG ? (d.sgTotalForRating >= 0 ? "+" : "") + (Math.round(d.sgTotalForRating * 10) / 10).toFixed(1) : (d.gap >= 0 ? "+" : "") + d.gap), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#64748b" } }, d.usedSG ? (sa5 ? "\u76F4\u8FD15\u30E9\u30A6\u30F3\u30C9\u5E73\u5747\uFF0F" : "") + "TS+LG+SG+PT\u5408\u8A08" : (sa5 ? "\u76F4\u8FD15\u30E9\u30A6\u30F3\u30C9\u5E73\u5747\uFF0F" : "") + "\u671F\u5F85" + d.expectedScore + "\u6BD4"), d.usedSG && (() => {
    const _sgB = sa5 && sa5.sg ? sa5.sg : sa.sg;
    if (!_sgB) return null;
    const _shot = (_sgB.teeScore || 0) + (_sgB.longScore || 0) + (_sgB.shortScore || 0);
    const _putt = _sgB.puttScore || 0;
    const _f = (v) => Math.abs(v) < 0.05 ? "0" : v > 0 ? "+" + v.toFixed(1) : "\u25B3" + Math.abs(v).toFixed(1);
    const _c2 = (v) => Math.abs(v) < 0.05 ? "#64748b" : v > 0 ? "#16a34a" : "#2563eb";
    return /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#94a3b8", marginTop: "3px", whiteSpace: "nowrap" } }, "TS+LG+SG ", /* @__PURE__ */ React.createElement("span", { style: { color: _c2(_shot), fontWeight: "800" } }, _f(_shot)), /* @__PURE__ */ React.createElement("span", { style: { margin: "0 3px", color: "#cbd5e1" } }, "\uFF0B"), "PT ", /* @__PURE__ */ React.createElement("span", { style: { color: _c2(_putt), fontWeight: "800" } }, _f(_putt)));
  })())), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.65 } }, d.lvl.comment), rexyTip && showDefs && /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#64748b", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "6px", padding: "7px 9px", marginTop: "10px", lineHeight: 1.6 } }, /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "3px" } }, /* @__PURE__ */ React.createElement("b", { style: { color: "#1e293b" } }, "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8"), ": Par4/5\u306E\u6700\u521D\u306E\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\uFF08Par3\u306F\u9664\u5916\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "3px" } }, /* @__PURE__ */ React.createElement("b", { style: { color: "#1e293b" } }, "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0"), ": 100Y\u8D85\u306E\u30B7\u30E7\u30C3\u30C8\uFF08Par3\u3067100Y\u8D85\u306E\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u542B\u3080\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "3px" } }, /* @__PURE__ */ React.createElement("b", { style: { color: "#1e293b" } }, "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0"), ": 100Y\u4EE5\u5185\u306E\u30B7\u30E7\u30C3\u30C8\uFF08Par3\u3067100Y\u4EE5\u5185\u306E\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u542B\u3080\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "3px" } }, /* @__PURE__ */ React.createElement("b", { style: { color: "#1e293b" } }, "\u30D1\u30C3\u30C8"), ": \u30B0\u30EA\u30FC\u30F3\u4E0A\u306E\u30D1\u30C3\u30C8"), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("b", { style: { color: "#1e293b" } }, "\u30D0\u30F3\u30AB\u30FC"), ": \u30D0\u30F3\u30AB\u30FC\u306B\u5165\u308C\u305F\u3053\u3068\u306B\u3088\u308B\u5F71\u97FF\uFF08\u5408\u8A08\u306B\u306F\u542B\u307E\u308C\u307E\u305B\u3093\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { paddingTop: "6px", borderTop: "1px dashed #e2e8f0" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "2px 10px" } }, /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("b", null, "TS"), "\uFF1D\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\uFF08Par4/5\uFF09"), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("b", null, "LG"), "\uFF1D\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0\uFF08100Y\u8D85\uFF09"), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("b", null, "SG"), "\uFF1D\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0\uFF08100Y\u4EE5\u4E0B\uFF09"), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("b", null, "PT"), "\uFF1D\u30D1\u30C3\u30C8"), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("b", null, "BK"), "\uFF1D\u30D0\u30F3\u30AB\u30FC\uFF08\u5408\u8A08\u306B\u306F\u542B\u307E\u308C\u307E\u305B\u3093\uFF09"), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("b", null, "\u8A08"), "\uFF1DTS/LG/SG/PT\u306E\u5408\u8A08")), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "3px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a" } }, "\uFF0B\uFF1D\u7372\u5F97\uFF08Gain\u30FB\u7DD1\uFF09"), /* @__PURE__ */ React.createElement("span", { style: { color: "#94a3b8" } }, " / "), /* @__PURE__ */ React.createElement("span", { style: { color: "#2563eb" } }, "\u25B3\uFF1D\u640D\u5931\uFF08Loss\u30FB\u9752\uFF09"))))), d.elemRanking && d.elemRanking.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "dag1", style: { background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "12px 14px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#475569", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.08em" } }, "5\u8981\u7D20\u5F31\u70B9\u30E9\u30F3\u30AD\u30F3\u30B0", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", fontWeight: "400", color: "#cbd5e1", marginLeft: "4px", textTransform: "none", letterSpacing: "0" } }, "\uFF08\u7C21\u6613\u30E2\u30FC\u30C9\u306F\u30D0\u30F3\u30AB\u30FC\u306A\u3057\uFF09")), d.elemRanking.map((it, i) => {
    const pos = it.sg >= 0;
    const badge = pos ? "#86efac" : i === 0 ? "#2563eb" : i === 1 ? "#60a5fa" : "#93c5fd";
    return /* @__PURE__ */ React.createElement("div", { key: it.key, style: { padding: "8px 0", borderTop: i === 0 ? "none" : "1px solid #f1f5f9" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "8px" } }, /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, width: "18px", height: "18px", borderRadius: "50%", background: badge, color: "#fff", fontSize: "10px", fontWeight: "800", display: "flex", alignItems: "center", justifyContent: "center" } }, i + 1), /* @__PURE__ */ React.createElement("span", { style: { flex: 1, minWidth: 0, fontSize: "13px", fontWeight: "800", color: "#1e293b" } }, it.label), /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, fontSize: "13px", fontWeight: "800", color: pos ? "#16a34a" : "#2563eb" } }, it.sg >= 0 ? "+" + it.sg.toFixed(1) : "\u25B3" + Math.abs(it.sg).toFixed(1))), it.advice && /* @__PURE__ */ React.createElement("div", { style: { marginLeft: "26px", marginTop: "3px", fontSize: "11px", color: pos ? "#15803d" : "#64748b", lineHeight: 1.55 } }, it.advice));
  })), radarSlot, /* @__PURE__ */ React.createElement("div", { className: "dag2", style: { background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "12px 14px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#475569", marginBottom: "2px", textTransform: "uppercase", letterSpacing: "0.08em" } }, "5\u8981\u7D20\u5206\u6790"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "700", color: "#94a3b8", marginBottom: "8px", letterSpacing: "0.06em" } }, "Gain/Loss"), sa5 && !sa.sgReady && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "flex-end", gap: "8px", fontSize: "8px", color: "#64748b", marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#fbbf24", fontWeight: "700", minWidth: "32px", textAlign: "center" } }, "\u76F4\u8FD15R"), /* @__PURE__ */ React.createElement("span", { style: { color: "#0ea5e9", fontWeight: "700", minWidth: "32px", textAlign: "center" } }, "\u76F4\u8FD120R")), sa.sgReady && sa.sg && (() => {
    const ITEMS = [
      { key: "teeScore", label: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8", abbr: "TS" },
      { key: "longScore", label: "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0", abbr: "LG" },
      { key: "shortScore", label: "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0", abbr: "SG" },
      { key: "puttScore", label: "\u30D1\u30C3\u30C8", abbr: "PT" }
    ];
    const v20 = (k) => {
      var _a2;
      return sa.sg ? (_a2 = sa.sg[k]) != null ? _a2 : null : null;
    };
    const hasCmp = !!(sa5 && sa5.sg);
    const v5 = (k) => {
      var _a2;
      return hasCmp ? (_a2 = sa5.sg[k]) != null ? _a2 : null : null;
    };
    const fmt2 = (v) => v == null ? "\u2212" : Math.abs(v) < 0.05 ? "0" : v > 0 ? "+" + v.toFixed(1) : "\u25B3" + Math.abs(v).toFixed(1);
    const col = (v) => v == null ? "#94a3b8" : v > 0 ? "#16a34a" : v < 0 ? "#2563eb" : "#64748b";
    const allV = [...ITEMS, { key: "bunkerScore" }].flatMap((i) => [v20(i.key), v5(i.key)]).filter((v) => v != null);
    const absMax = Math.max(1, ...allV.map((v) => Math.abs(v)));
    const Bar = ({ v }) => {
      if (v == null) return /* @__PURE__ */ React.createElement("div", { style: { flex: 1, height: "12px" } });
      const w = Math.min(50, Math.abs(v) / absMax * 50), pos = v >= 0;
      return /* @__PURE__ */ React.createElement("div", { style: { flex: 1, position: "relative", height: "12px", background: "#f1f5f9", borderRadius: "4px" } }, /* @__PURE__ */ React.createElement("div", { style: { position: "absolute", top: 0, height: "100%", borderRadius: pos ? "4px 0 0 4px" : "0 4px 4px 0", background: pos ? "#16a34a" : "#2563eb", left: pos ? 50 - w + "%" : "50%", width: w + "%" } }));
    };
    const trendArrow2 = (m, c) => {
      if (!hasCmp || m == null || c == null) return null;
      const d2 = m - c;
      if (d2 >= 0.5) return { s: "\u2191", color: "#16a34a" };
      if (d2 <= -0.5) return { s: "\u2193", color: "#dc2626" };
      return { s: "\u2192", color: "#94a3b8" };
    };
    const Row = ({ abbr, main, cmp }) => {
      const tr = trendArrow2(main, cmp);
      return /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", color: "#64748b", width: "26px", flexShrink: 0, textAlign: "right" } }, abbr), /* @__PURE__ */ React.createElement(Bar, { v: main }), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", color: col(main), minWidth: "38px", textAlign: "right" } }, fmt2(main)), hasCmp && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#94a3b8", minWidth: "26px", textAlign: "right" } }, fmt2(cmp)), hasCmp && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", minWidth: "16px", textAlign: "right", color: tr ? tr.color : "#cbd5e1" } }, tr ? tr.s : ""));
    };
    return /* @__PURE__ */ React.createElement("div", null, hasCmp && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "flex-end", gap: "6px", fontSize: "8px", color: "#94a3b8", marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("span", { style: { minWidth: "38px", textAlign: "right", fontWeight: "700" } }, "\u76F4\u8FD15R"), /* @__PURE__ */ React.createElement("span", { style: { minWidth: "26px", textAlign: "right" } }, "20R"), /* @__PURE__ */ React.createElement("span", { style: { minWidth: "16px", textAlign: "right" } }, "\u50BE\u5411")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "26px", flexShrink: 0 } }), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, position: "relative", height: "11px", fontSize: "9px", fontWeight: "800", lineHeight: 1 } }, /* @__PURE__ */ React.createElement("span", { style: { position: "absolute", left: 0, top: 0, color: "#16a34a" } }, "\uFF0B\uFF08Gain\uFF09"), /* @__PURE__ */ React.createElement("span", { style: { position: "absolute", left: "50%", top: 0, transform: "translateX(-50%)", color: "#94a3b8" } }, "0"), /* @__PURE__ */ React.createElement("span", { style: { position: "absolute", right: 0, top: 0, color: "#2563eb" } }, "\u25B3\uFF08Loss\uFF09")), /* @__PURE__ */ React.createElement("span", { style: { minWidth: "38px", flexShrink: 0 } }), hasCmp && /* @__PURE__ */ React.createElement("span", { style: { minWidth: "26px", flexShrink: 0 } }), hasCmp && /* @__PURE__ */ React.createElement("span", { style: { minWidth: "16px", flexShrink: 0 } })), /* @__PURE__ */ React.createElement("div", { style: { position: "relative" } }, ITEMS.map((it) => /* @__PURE__ */ React.createElement(Row, { key: it.key, abbr: it.abbr, main: hasCmp ? v5(it.key) : v20(it.key), cmp: v20(it.key) })), v20("bunkerScore") != null && /* @__PURE__ */ React.createElement("div", { style: { marginTop: "8px", paddingTop: "8px", borderTop: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement(Row, { abbr: "BK", main: hasCmp ? v5("bunkerScore") : v20("bunkerScore"), cmp: v20("bunkerScore") })), /* @__PURE__ */ React.createElement("div", { "aria-hidden": "true", style: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, display: "flex", alignItems: "stretch", gap: "6px", pointerEvents: "none" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "26px", flexShrink: 0 } }), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, position: "relative" } }, /* @__PURE__ */ React.createElement("div", { style: { position: "absolute", left: "50%", top: 0, bottom: 0, width: "2px", marginLeft: "-1px", background: "#64748b", borderRadius: "1px" } })), /* @__PURE__ */ React.createElement("span", { style: { minWidth: "38px", flexShrink: 0 } }), hasCmp && /* @__PURE__ */ React.createElement("span", { style: { minWidth: "26px", flexShrink: 0 } }), hasCmp && /* @__PURE__ */ React.createElement("span", { style: { minWidth: "16px", flexShrink: 0 } }))), sa.sg.holes && sa.sg.holes.length > 0 && (() => {
      const rows = sa.sg.holes;
      const RL = [
        { k: "par", label: "Par", raw: true },
        { k: "ts", label: "TS" },
        { k: "lg", label: "LG" },
        { k: "sg", label: "SG" },
        { k: "pt", label: "PT" },
        { k: "_sum", label: "\u5408\u8A08", calc: true },
        { k: "score", label: "\u30B9\u30B3\u30A2", raw: true },
        { k: "putts", label: "\u30D1\u30C3\u30C8\u6570", raw: true },
        { k: "bk", label: "BK" }
      ];
      const calcVal = (h) => (h.ts || 0) + (h.lg || 0) + (h.sg || 0) + (h.pt || 0);
      const sum = (k) => Math.round(rows.reduce((a, h) => a + (h[k] || 0), 0) * 10) / 10;
      const calcSum = Math.round(rows.reduce((a, h) => a + calcVal(h), 0) * 10) / 10;
      const metricVal = (h, k) => k === "_sum" ? calcVal(h) : h[k] || 0;
      const worst3Set = (k) => new Set(rows.filter((h) => metricVal(h, k) <= -0.05).sort((a, b) => metricVal(a, k) - metricVal(b, k)).slice(0, 3).map((h) => h.hole));
      const hl = { bk: worst3Set("bk"), _sum: worst3Set("_sum") };
      const _tlspCells = [];
      rows.forEach((h) => ["ts", "lg", "sg", "pt"].forEach((k) => {
        const v = metricVal(h, k);
        if (v <= -0.05) _tlspCells.push({ k, hole: h.hole, v });
      }));
      _tlspCells.sort((a, b) => a.v - b.v);
      const tlspWorst = new Set(_tlspCells.slice(0, 6).map((c) => c.k + ":" + c.hole));
      const _overs = rows.filter((h) => h.score != null && h.par != null).map((h) => h.score - h.par);
      const _avgOver = _overs.length ? _overs.reduce((a, b) => a + b, 0) / _overs.length : 0;
      hl.score = new Set(rows.filter((h) => h.score != null && h.par != null && h.score - h.par - _avgOver >= 1).map((h) => h.hole));
      hl.putts = new Set(rows.filter((h) => {
        var _a2;
        return ((_a2 = h.putts) != null ? _a2 : 0) >= 3;
      }).map((h) => h.hole));
      const th = { position: "sticky", left: 0, background: "#fff", padding: "2px 6px", fontWeight: "700", textAlign: "left", zIndex: 1, whiteSpace: "nowrap" };
      return /* @__PURE__ */ React.createElement("div", { style: { marginTop: "12px", paddingTop: "12px", borderTop: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "700", color: "#94a3b8", marginBottom: "2px", letterSpacing: "0.06em" } }, "5\u8981\u7D20\u30DB\u30FC\u30EB\u30D0\u30A4\u30DB\u30FC\u30EB", /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "400", color: "#94a3b8" } }, "\uFF08\u30CF\u30A4\u30E9\u30A4\u30C8\u3055\u308C\u305F\u90E8\u5206\u3092\u78BA\u8A8D\u3057\u3066\u30B9\u30B3\u30A2\u6539\u5584\u306B\u5F79\u7ACB\u3066\u3088\u3046\uFF09")), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#94a3b8", marginBottom: "6px" } }, "\u2192 \u6A2A\u30B9\u30AF\u30ED\u30FC\u30EB\u53EF\uFF0F\u5C0F\u6570\u7B2C2\u4F4D\u4EE5\u4E0B\u56DB\u6368\u4E94\u5165"), /* @__PURE__ */ React.createElement("div", { style: { overflowX: "auto", WebkitOverflowScrolling: "touch" } }, /* @__PURE__ */ React.createElement("table", { style: { borderCollapse: "collapse", fontSize: "9px", whiteSpace: "nowrap" } }, /* @__PURE__ */ React.createElement("tbody", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", { style: __spreadProps(__spreadValues({}, th), { color: "#94a3b8" }) }, "\u30DB\u30FC\u30EB"), rows.map((h) => /* @__PURE__ */ React.createElement("td", { key: h.hole, style: { padding: "2px 5px", textAlign: "center", fontWeight: "700", color: "#475569" } }, dispHoleNum(h.hole))), /* @__PURE__ */ React.createElement("td", { style: { padding: "2px 6px", textAlign: "center", fontWeight: "800", color: "#1e293b", borderLeft: "1px solid #e2e8f0" } }, "\u8A08")), RL.map((rl) => /* @__PURE__ */ React.createElement("tr", { key: rl.k, style: { borderTop: "1px solid #f1f5f9" } }, /* @__PURE__ */ React.createElement("td", { onClick: rl.k === "score" ? () => setHbhSym((s) => !s) : void 0, style: __spreadValues(__spreadProps(__spreadValues({}, th), { color: rl.k === "score" ? "#0ea5e9" : "#64748b" }), rl.k === "score" ? { cursor: "pointer", userSelect: "none" } : {}) }, rl.label, rl.k === "score" && /* @__PURE__ */ React.createElement("span", { style: { marginLeft: "3px", fontSize: "9px", opacity: 0.75 } }, "\u21C4")), rows.map((h) => {
        const v = rl.calc ? calcVal(h) : h[rl.k];
        const isHl = rl.k === "ts" || rl.k === "lg" || rl.k === "sg" || rl.k === "pt" ? tlspWorst.has(rl.k + ":" + h.hole) : hl[rl.k] && hl[rl.k].has(h.hole);
        const _sym = rl.k === "score" && hbhSym && h.score != null && h.par != null ? scoreDiffSymbol(h.score - h.par) : null;
        const _cc = _sym ? _sym.color : rl.raw ? "#475569" : col(v);
        const _ct = _sym ? _sym.sym : rl.raw ? v != null ? v : "\u2212" : fmt2(v);
        return /* @__PURE__ */ React.createElement("td", { key: h.hole, style: { padding: "2px 5px", textAlign: "center", fontWeight: rl.calc || _sym ? "700" : "400", color: _cc, background: isHl ? "#fde68a" : void 0 } }, _ct);
      }), /* @__PURE__ */ React.createElement("td", { style: { padding: "2px 6px", textAlign: "center", fontWeight: "800", borderLeft: "1px solid #e2e8f0", color: rl.raw ? "#1e293b" : col(rl.calc ? calcSum : sum(rl.k)) } }, rl.raw ? rows.reduce((a, h) => a + (h[rl.k] || 0), 0) : fmt2(rl.calc ? calcSum : sum(rl.k)))))))));
    })());
  })(), !sa.sgReady && d.categories.map((cat) => {
    const g20 = d.gradeOf(cat.score, cat.hcpForGrade, cat.idealGIRForGrade, cat.isShort, cat.isDetailMode, cat.isPutt);
    const score5 = sa5 ? (() => {
      var _a2;
      const keyMap = { tee: "teeScore", long: "longScore", short: "shortScore", putt: "puttScore", bunker: "bunkerScore" };
      return (_a2 = sa5[keyMap[cat.key]]) != null ? _a2 : null;
    })() : null;
    const useScore = score5 != null ? score5 : cat.score;
    const g5 = score5 != null ? d.gradeOf(score5, cat.hcpForGrade, cat.idealGIRForGrade, cat.isShort, cat.isDetailMode, cat.isPutt) : g20;
    const ds5 = score5 != null ? cat.hcpForGrade !== null ? d.normalizeTeeScore ? d.normalizeTeeScore(score5, cat.hcpForGrade) : score5 : cat.idealGIRForGrade !== null ? score5 : score5 : cat.displayScore;
    const computeDs5 = (() => {
      if (cat.hcpForGrade !== null) {
        const h = Math.max(0.1, cat.hcpForGrade);
        return (useScore >= 0 ? useScore / (h * 0.3) : useScore / (h * 0.15)) * 1.5;
      }
      if (cat.idealGIRForGrade !== null) {
        const ig = Math.max(0.01, cat.idealGIRForGrade);
        return useScore / ig * (1.5 / 0.3);
      }
      return useScore;
    })();
    return /* @__PURE__ */ React.createElement("div", { key: cat.key, style: { marginBottom: "9px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "3px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "700", color: "#1e293b", minWidth: "74px", flexShrink: 0, whiteSpace: "nowrap" } }, cat.label), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, height: "6px", background: "#f1f5f9", borderRadius: "3px", overflow: "hidden" } }, /* @__PURE__ */ React.createElement("div", { className: "dbar", style: { height: "100%", width: d.barW(computeDs5), background: d.barC(computeDs5), borderRadius: "3px" } })), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#64748b", fontWeight: "700", minWidth: "42px", textAlign: "right" } }, (useScore >= 0 ? "+" : "") + (useScore != null ? useScore : 0).toFixed(1)), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", fontWeight: "900", color: g5.color, width: "22px", textAlign: "center" } }, g5.label), sa5 && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "700", color: g20.color, width: "22px", textAlign: "center", opacity: 0.7 } }, g20.label)), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#64748b", paddingLeft: "24px", lineHeight: 1.5 } }, cat.insight));
  }), sa.sgReady && (d.improveItem || d.strongItem) && /* @__PURE__ */ React.createElement("div", { className: "dag4", style: { marginTop: "14px", paddingTop: "14px", borderTop: "1px solid #e2e8f0" } }, d.improveItem && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: d.strongItem ? "14px" : 0 } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "700", color: "#94a3b8", marginBottom: "8px", letterSpacing: "0.06em", display: "flex", alignItems: "center", gap: "5px" } }, /* @__PURE__ */ React.createElement("span", null, "\u6539\u5584\u3059\u308C\u3070\u30B9\u30B3\u30A2\u30A2\u30C3\u30D7")), /* @__PURE__ */ React.createElement("div", { style: { background: "#fff8f0", border: "1px solid #fed7aa", borderRadius: "8px", padding: "10px 12px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", fontWeight: "900", color: "#1e293b" } }, d.improveItem.label), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", fontWeight: "800", color: "#2563eb" } }, "\u25B3", Math.abs(d.improveItem.sg).toFixed(1))), d.improveItem.shortBreakdown ? (() => {
    const sb = d.improveItem.shortBreakdown;
    const ln = { fontSize: "12px", lineHeight: 1.7, display: "flex", justifyContent: "space-between", gap: "8px" };
    const f = (v) => v >= 0 ? "+" + v.toFixed(2) : "\u25B3" + Math.abs(v).toFixed(2);
    const grp = (title, arr) => arr.length ? /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "700", color: "#64748b", margin: "2px 0" } }, title), arr.map((b) => /* @__PURE__ */ React.createElement("div", { key: b.label, style: ln }, /* @__PURE__ */ React.createElement("span", { style: { color: "#475569" } }, b.label), /* @__PURE__ */ React.createElement("span", { style: { color: b.sg < 0 ? "#2563eb" : "#16a34a", fontWeight: "500" } }, sb.mode === "analysis" ? `\u5408\u8A08${f(b.sg)} \uFF0F 1\u30B7\u30E7\u30C3\u30C8${f(b.sg / b.n)}` : f(b.sg))))) : null;
    return /* @__PURE__ */ React.createElement("div", null, grp("\u30D0\u30F3\u30AB\u30FC\u4EE5\u5916", sb.other), grp("\u30D0\u30F3\u30AB\u30FC", sb.bunker));
  })() : d.improveItem.puttBreakdown ? (() => {
    const lb = d.improveItem.puttBreakdown;
    const ln = { fontSize: "12px", lineHeight: 1.7, display: "flex", justifyContent: "space-between", gap: "8px" };
    const f = (v) => v >= 0 ? "+" + v.toFixed(2) : "\u25B3" + Math.abs(v).toFixed(2);
    return /* @__PURE__ */ React.createElement("div", null, lb.bands.map((b) => /* @__PURE__ */ React.createElement("div", { key: b.label, style: ln }, /* @__PURE__ */ React.createElement("span", { style: { color: "#475569" } }, b.label), /* @__PURE__ */ React.createElement("span", { style: { color: b.sg < 0 ? "#2563eb" : "#16a34a", fontWeight: "500" } }, lb.mode === "analysis" ? `\u5408\u8A08${f(b.sg)} \uFF0F 1\u30DB\u30FC\u30EB${f(b.sg / b.n)}` : f(b.sg)))));
  })() : d.improveItem.longBreakdown ? (() => {
    const lb = d.improveItem.longBreakdown;
    const ln = { fontSize: "12px", lineHeight: 1.7, display: "flex", justifyContent: "space-between", gap: "8px" };
    const f = (v) => v >= 0 ? "+" + v.toFixed(2) : "\u25B3" + Math.abs(v).toFixed(2);
    return /* @__PURE__ */ React.createElement("div", null, lb.bands.map((b) => /* @__PURE__ */ React.createElement("div", { key: b.label, style: ln }, /* @__PURE__ */ React.createElement("span", { style: { color: "#475569" } }, b.label), /* @__PURE__ */ React.createElement("span", { style: { color: b.sg < 0 ? "#2563eb" : "#16a34a", fontWeight: "500" } }, lb.mode === "analysis" ? `\u5408\u8A08${f(b.sg)} \uFF0F 1\u6253\u3042\u305F\u308A${f(b.sg / b.n)}` : f(b.sg)))));
  })() : d.improveItem.teeBreakdown ? (() => {
    const b = d.improveItem.teeBreakdown;
    const ln = { fontSize: "12px", color: "#475569", lineHeight: 1.7, display: "flex", justifyContent: "space-between", gap: "8px" };
    const cntSuffix = b.mode === "analysis" ? "\u8A08" : "";
    const fb = (v) => v >= 0 ? `+${v.toFixed(2)}` : `\u25B3${Math.abs(v).toFixed(2)}`;
    return /* @__PURE__ */ React.createElement("div", null, b.mode === "analysis" && /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#94a3b8", marginBottom: "2px" } }, "\uFF08\u76F4\u8FD15R\u30FB1\u30E9\u30A6\u30F3\u30C9\u5E73\u5747\uFF09"), /* @__PURE__ */ React.createElement("div", { style: ln }, /* @__PURE__ */ React.createElement("span", null, "OB\u30FB\u30DA\u30CA\u30EB\u30C6\u30A3", b.penCount > 0 ? `\uFF08${b.penCount}\u56DE${cntSuffix}\uFF09` : ""), /* @__PURE__ */ React.createElement("span", { style: { color: "#2563eb" } }, b.penLoss > 5e-3 ? `\u25B3${b.penLoss.toFixed(2)}` : "\u306A\u3057")), /* @__PURE__ */ React.createElement("div", { style: ln }, /* @__PURE__ */ React.createElement("span", null, "\u30E9\u30D5\u30FB\u30D0\u30F3\u30AB\u30FC", b.fwMissCount > 0 ? `\uFF08${b.fwMissCount}\u56DE${cntSuffix}\uFF09` : ""), /* @__PURE__ */ React.createElement("span", { style: { color: "#2563eb" } }, b.lieLoss > 5e-3 ? `\u25B3${b.lieLoss.toFixed(2)}` : "\u306A\u3057")), /* @__PURE__ */ React.createElement("div", { style: ln }, /* @__PURE__ */ React.createElement("span", null, "\u98DB\u8DDD\u96E2"), /* @__PURE__ */ React.createElement("span", { style: { color: b.dist >= 0 ? "#16a34a" : "#2563eb" } }, fb(b.dist))), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, ln), { borderTop: "1px solid #e2e8f0", marginTop: "4px", paddingTop: "4px", fontWeight: "700", color: "#1e293b" }) }, /* @__PURE__ */ React.createElement("span", null, "\u5408\u8A08"), /* @__PURE__ */ React.createElement("span", { style: { color: b.total >= 0 ? "#16a34a" : "#2563eb" } }, fb(b.total))));
  })() : /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#475569", lineHeight: 1.5 } }, d.improveItem.diagnosis)), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px", alignItems: "flex-start" } }, REXY_IMAGES[rexyCostume] && /* @__PURE__ */ React.createElement(RexyIcon, { costume: rexyCostume, size: 48, alt: "", style: { marginTop: "2px", flexShrink: 0 } }), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0, background: "#f0fdf4", border: "1px solid #86efac", borderRadius: "10px", padding: "10px 12px" } }, /* @__PURE__ */ React.createElement("p", { style: { fontSize: "12px", color: "#15803d", fontWeight: "600", margin: 0, lineHeight: 1.6 } }, d.improveItem.advice)))), d.strongItem && /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "700", color: "#94a3b8", marginBottom: "6px", letterSpacing: "0.06em", display: "flex", alignItems: "center", gap: "5px" } }, /* @__PURE__ */ React.createElement("span", null, "\u3042\u306A\u305F\u306E\u5F37\u307F")), /* @__PURE__ */ React.createElement("div", { style: { padding: "10px 12px", background: "#f0fdf4", border: "1px solid #86efac", borderRadius: "8px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", fontWeight: "900", color: "#1e293b" } }, d.strongItem.label), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", fontWeight: "800", color: "#16a34a" } }, "+", d.strongItem.sg.toFixed(1))), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#15803d", lineHeight: 1.5 } }, d.strongItem.oneLiner))))), showTrend && d.trend && /* @__PURE__ */ React.createElement("div", { className: "dag5", style: { padding: "10px 12px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "700", color: "#64748b" } }, "\u30C8\u30EC\u30F3\u30C9"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", fontWeight: "800", color: d.trend.color } }, d.trend.label), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", color: d.trend.color } }, (d.trend.delta >= 0 ? "+" : "") + d.trend.delta.toFixed(1)), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#94a3b8", marginLeft: "auto" } }, d.trend.sub)), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.6 } }, d.trend.text)));
}
function deriveSimpleHoleData(holeData, holePars) {
  const pars = holePars || Array(18).fill(4);
  const result = {};
  Object.entries(holeData).forEach(([hStr, hInfo]) => {
    if (!(hInfo == null ? void 0 : hInfo.done)) return;
    const h = parseInt(hStr);
    const par = pars[h - 1] || 4;
    const shots = hInfo.shots || [];
    const isNewFmt = shots.some((s) => s.quality !== void 0);
    const extraPen = hInfo.extraPenalty || 0;
    const score = shots.reduce((a, s) => a + s.shotCount, 0) + extraPen;
    const putts = shots.filter((s) => s.categoryKey === "putt").reduce((a, s) => a + s.shotCount, 0);
    let ob, penalty, bunker, teeEval, secondEval, thirdEval, approachEval;
    if (isNewFmt) {
      ob = shots.filter((s) => s.subType === "ob").length;
      penalty = shots.filter((s) => s.subType === "1pen").reduce((a, s) => a + (s.penaltyCount || 0), 0) + extraPen;
      bunker = shots.filter((s) => s.subType === "bunker").length;
      const teeShot = shots.find((s) => s.categoryKey === "tee");
      if (teeShot) {
        teeEval = teeShot.quality === "\u25CB" ? "good" : teeShot.quality === "\u25B3" ? "fair" : "bad";
      } else {
        teeEval = null;
      }
      const approachShots = shots.filter((s) => s.categoryKey === "approach");
      const longShot = approachShots.find((s) => LONG_DIST_SET.has(s.remainDist));
      if (longShot) {
        const q = longShot.quality;
        secondEval = q === "\u25CB" ? "good" : q === "\u25B3" ? "fair" : "bad";
      } else {
        secondEval = null;
      }
      const shortShot = approachShots.find((s) => SHORT_DIST_SET.has(s.remainDist));
      if (shortShot) {
        const q = shortShot.quality;
        thirdEval = q === "\u25CB" ? "good" : q === "\u25B3" ? "fair" : "bad";
      } else {
        thirdEval = null;
      }
      if (approachShots.length > 0) {
        const q = approachShots[approachShots.length - 1].quality;
        approachEval = q === "\u25CB" ? "good" : q === "\u25B3" ? "fair" : "bad";
      } else {
        approachEval = "none";
      }
    } else {
      ob = shots.filter((s) => s.optionId === "ob").length;
      penalty = shots.filter((s) => s.optionId !== "ob").reduce((a, s) => a + (s.penaltyCount || 0), 0);
      bunker = shots.filter((s) => s.optionId === "bunker" || s.optionId === "pond").length;
      const teeShot = shots.find((s) => s.categoryKey === "tee_par4plus" || s.categoryKey === "tee_par3");
      if (teeShot) {
        const oid = teeShot.optionId;
        teeEval = oid === "fw_ok" || oid === "on" ? "good" : oid === "fw_ng" || oid === "near" ? "fair" : "bad";
      } else {
        teeEval = null;
      }
      secondEval = null;
      if (par >= 4) {
        const cat = par === 4 ? "second_par4" : "second_par5";
        const sh = shots.find((s) => s.categoryKey === cat);
        if (sh) {
          const oid = sh.optionId;
          secondEval = oid === "on" || oid === "fw_ok" ? "good" : oid === "near" || oid === "fw_ng" ? "fair" : "bad";
        }
      }
      thirdEval = null;
      if (par >= 5) {
        const sh = shots.find((s) => s.categoryKey === "fairway");
        if (sh) {
          const oid = sh.optionId;
          thirdEval = oid === "on" ? "good" : oid === "near" || oid === "fw_ng" ? "fair" : "bad";
        }
      }
      const approachShots = shots.filter((s) => s.categoryKey === "approach");
      if (approachShots.length > 0) {
        const last = approachShots[approachShots.length - 1];
        approachEval = last.optionId === "on" ? "good" : last.optionId === "near" ? "fair" : "bad";
      } else {
        approachEval = "none";
      }
    }
    const note = shots.map((s) => s.note).filter(Boolean).join(" / ");
    result[h] = {
      score,
      putts,
      ob,
      penalty,
      bunker,
      teeEval,
      secondEval,
      thirdEval,
      approachEval,
      note
    };
  });
  return result;
}
class RoundCardErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err) {
    console.warn("[RoundCard] render error caught:", err == null ? void 0 : err.message);
  }
  render() {
    if (this.state.hasError) {
      return /* @__PURE__ */ React.createElement("div", { style: { padding: "12px 16px", borderRadius: "10px", border: "1px solid rgba(248,113,113,0.3)", background: "rgba(248,113,113,0.04)", color: "#f87171", fontSize: "12px", marginBottom: "10px" } }, "\u26A0\uFE0F \u3053\u306E\u30E9\u30A6\u30F3\u30C9\u306E\u8868\u793A\u4E2D\u306B\u30A8\u30E9\u30FC\u304C\u767A\u751F\u3057\u307E\u3057\u305F\uFF08\u30C7\u30FC\u30BF\u5F62\u5F0F\u3092\u3054\u78BA\u8A8D\u304F\u3060\u3055\u3044\uFF09");
    }
    return this.props.children;
  }
}
var OCR_SYMBOL_DIFF = {
  "\u2606": -3,
  "\u2605": -3,
  "\u25CE": -2,
  "\u25C9": -2,
  "\u25CB": -1,
  "\u25EF": -1,
  "\u3007": -1,
  "o": -1,
  "O": -1,
  "0": -1,
  "-": 0,
  "\u2212": 0,
  "\u2014": 0,
  "\u30FC": 0,
  "\u2500": 0,
  "\u2010": 0,
  "\u2013": 0,
  "\u25B3": 1,
  "\u25B2": 1,
  "\u25A1": 2,
  "\u25A0": 3
};
function ocrDetectFormat(opts) {
  var ratio = opts.ratio || 0;
  var headerText = opts.headerText || "";
  var fullText = opts.fullText || "";
  var totalCount = opts.totalCount || 0;
  var blackBar = !!opts.blackBar;
  var hasGreen = !!opts.hasGreen;
  var portrait = ratio <= 1.3;
  var hasHeaderAnchors = /hole/i.test(headerText) && /yard/i.test(headerText) && /par/i.test(headerText);
  var dbg = "\u5411\u304D=" + (portrait ? "\u7E26" : "\u6A2A") + " \u9ED2\u30D0\u30FC=" + (blackBar ? "\u6709" : "\u7121") + " \u7DD1\u884C=" + (hasGreen ? "\u6709" : "\u7121") + " Total\xD7" + totalCount + " \u30D8\u30C3\u30C0=" + (hasHeaderAnchors ? "Hole/Yard/Par" : "\u672A\u691C\u51FA");
  if (blackBar && hasGreen) {
    return { fmt: ratio > 1.3 ? "F2" : "F3", debug: dbg };
  }
  if (portrait && (totalCount >= 2 || hasHeaderAnchors)) {
    var hasDetailCols = /FW\s*キープ|フェアウェイ/i.test(fullText) || /パーオン/.test(fullText) && /ボギーオン/.test(fullText) || /1\s*オン|１オン/.test(fullText) && /バンカー/.test(fullText) && /ペナ/.test(fullText);
    if (hasDetailCols) return { fmt: "F4", debug: dbg + " \u8A73\u7D30\u5217=\u6709" };
    return { fmt: "F1", debug: dbg };
  }
  return { fmt: "UNSUPPORTED", debug: dbg };
}
function ocrDropSectionTotals(tokens) {
  var t = tokens.filter(function(x) {
    return x != null;
  });
  if (t.length === 18) return t.slice();
  if (t.length === 20) return t.slice(0, 9).concat(t.slice(10, 19));
  if (t.length === 19) {
    if (String(t[9]).length === 2) return t.slice(0, 9).concat(t.slice(10, 19));
    if (String(t[18]).length === 2) return t.slice(0, 18);
  }
  var singles = t.filter(function(x) {
    return String(x).length === 1;
  });
  return singles.slice(0, 18);
}
function ocrScoreFromSymbol(par, sym) {
  if (sym == null) return null;
  var s = String(sym).trim();
  var m = s.match(/^\+?\s*(\d+)$/);
  if (m && /[+]/.test(s)) return par + parseInt(m[1], 10);
  if (OCR_SYMBOL_DIFF.hasOwnProperty(s)) return par + OCR_SYMBOL_DIFF[s];
  if (m) {
    var diff = parseInt(m[1], 10);
    return par + diff;
  }
  return null;
}
function ocrDeriveTee(fmt2, par, fwKeepOk, oneOnOk) {
  if (fmt2 === "F1" || fmt2 === "F3") return "\u25CB";
  if (par === 3) return oneOnOk === false ? "\u25B3" : "\u25CB";
  return fwKeepOk === false ? "\u25B3" : "\u25CB";
}
function ocrMatchTeeByLabel(text, venue) {
  if (!text || !venue || !venue.tees) return null;
  var u = String(text).toUpperCase();
  var alias = [
    { re: /BLUE|BACK|バック|ブルー/, key: ["BACK", "BLUE", "\u30D0\u30C3\u30AF"] },
    { re: /WHITE|REG|レギュラー|ホワイト/, key: ["WHITE", "REG", "REGULAR", "\u30EC\u30AE\u30E5\u30E9\u30FC"] },
    { re: /SILVER|シルバー/, key: ["SILVER", "\u30B7\u30EB\u30D0\u30FC"] },
    { re: /RED|LADIES|レディース|レッド|GOLD|ゴールド/, key: ["RED", "LADIES", "GOLD", "\u30EC\u30C7\u30A3\u30FC\u30B9"] }
  ];
  for (var i = 0; i < venue.tees.length; i++) {
    var lab = String(venue.tees[i].label || "").toUpperCase();
    var id = venue.tees[i].id;
    for (var a = 0; a < alias.length; a++) {
      if (alias[a].re.test(u) && alias[a].re.test(lab)) return id;
    }
  }
  for (var j = 0; j < venue.tees.length; j++) {
    var tid = String(venue.tees[j].id || "").toUpperCase();
    if (u.indexOf(tid) >= 0) return venue.tees[j].id;
  }
  return null;
}
function ocrInferTee(totalYard, venue, green) {
  if (!totalYard || !venue || !venue.tees || !venue.getYardage) return { teeId: null, uncertain: true };
  var holes = [];
  (venue.subCourses || []).forEach(function(sc) {
    (sc.holes || []).forEach(function(h) {
      holes.push(h);
    });
  });
  if (!holes.length) return { teeId: null, uncertain: true };
  var results = venue.tees.map(function(tee) {
    var sum = 0, ok = true;
    holes.forEach(function(h) {
      var y = venue.getYardage(h, green, tee.id);
      if (y == null) ok = false;
      else sum += y;
    });
    return { teeId: tee.id, sum, ok, diff: Math.abs(sum - totalYard) };
  }).filter(function(r) {
    return r.ok && r.sum > 0;
  });
  if (!results.length) return { teeId: null, uncertain: true };
  results.sort(function(a, b) {
    return a.diff - b.diff;
  });
  var best = results[0];
  var second = results[1];
  var uncertain = second ? Math.abs(best.sum - second.sum) < 150 : false;
  return { teeId: best.teeId, uncertain, diff: best.diff, totalYard, masterSum: best.sum };
}
function ocrMatchVenue(courseName, venues) {
  if (!courseName || !venues) return null;
  var norm = function(s) {
    return String(s).replace(/[Ａ-Ｚａ-ｚ０-９]/g, function(ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 65248);
    }).replace(/旧[:：][^）)]*/g, "").replace(/\s|　/g, "").replace(/ゴルフ倶楽部|ゴルフクラブ|カントリークラブ|カントリー倶楽部|GC|CC|G\.?C\.?|C\.?C\.?/gi, "").toLowerCase();
  };
  var target = norm(courseName);
  if (!target) return null;
  for (var i = 0; i < venues.length; i++) {
    if (String(venues[i].name).replace(/\s|　/g, "") === String(courseName).replace(/\s|　/g, "")) return venues[i].id;
  }
  var best = null, bestScore = 0;
  for (var j = 0; j < venues.length; j++) {
    var vn = norm(venues[j].name);
    if (!vn) continue;
    var score = 0;
    if (vn === target) score = 1e4;
    else if (target.indexOf(vn) >= 0) score = 1e3 + vn.length;
    else if (vn.indexOf(target) >= 0) score = 100 + target.length;
    if (score > bestScore) {
      bestScore = score;
      best = venues[j].id;
    }
  }
  return best;
}
function ocrMapWeather(text) {
  var t = String(text || "");
  if (/雪|❄/.test(t)) return { value: "snowy", found: true };
  if (/雨|🌧|☔/.test(t)) return { value: "rainy", found: true };
  if (/曇|くもり|☁/.test(t)) return { value: "cloudy", found: true };
  if (/晴|はれ|☀|🌤/.test(t)) return { value: "sunny", found: true };
  return { value: "sunny", found: false };
}
function ocrMapWind(text) {
  var t = String(text || "");
  var m = t.match(/(\d+)\s*m/);
  if (m) {
    var v = parseInt(m[1], 10);
    var idx = v <= 1 ? 0 : v <= 3 ? 1 : v <= 5 ? 2 : v <= 8 ? 3 : v <= 12 ? 4 : 5;
    return { value: idx, found: true, uncertain: false };
  }
  if (/無風/.test(t)) return { value: 0, found: true, uncertain: false };
  if (/微風|微/.test(t)) return { value: 1, found: true, uncertain: false };
  if (/強風|強/.test(t)) return { value: 4, found: true, uncertain: false };
  if (/中風|中/.test(t)) return { value: 3, found: true, uncertain: false };
  if (/弱風|弱|そよ/.test(t)) return { value: 2, found: true, uncertain: false };
  return { value: 0, found: false, uncertain: false };
}
function ocrParseDate(text) {
  var m = String(text || "").match(/(\d{4})\s*[\/年.\-]\s*(\d{1,2})\s*[\/月.\-]\s*(\d{1,2})/);
  if (!m) return null;
  return m[1] + "/" + String(parseInt(m[2], 10)).padStart(2, "0") + "/" + String(parseInt(m[3], 10)).padStart(2, "0");
}
function ocrBuildRound(input, opts) {
  opts = opts || {};
  var fmt2 = input.fmt;
  var venue = input.venue || null;
  var front = input.front || [];
  var back = input.back || [];
  var allSrc = front.concat(back);
  var frontCourse = "\u524D\u534A", backCourse = "\u5F8C\u534A";
  var greenId = null, teeId = null, teeInfer = null;
  var holePars;
  if (venue) {
    var subByFirstHole = function(section) {
      if (!section.length) return null;
      var firstHole = section[0].dispHole;
      var found = null;
      (venue.subCourses || []).forEach(function(sc) {
        if ((sc.holes || []).some(function(h) {
          return h.hole === firstHole;
        })) found = sc;
      });
      return found;
    };
    var normSub = function(s) {
      return String(s || "").replace(/コース|コ−ス|\s/g, "");
    };
    var subByName = function(label) {
      var key = normSub(label);
      if (!key) return null;
      var found = null;
      (venue.subCourses || []).forEach(function(sc) {
        var n = normSub(sc.name);
        if (n && (n.indexOf(key) >= 0 || key.indexOf(n) >= 0)) found = sc;
      });
      return found;
    };
    var fSC = subByName(input.frontCourseName) || subByFirstHole(front);
    var bSC = subByName(input.backCourseName) || subByFirstHole(back);
    if (fSC) frontCourse = fSC.name;
    if (bSC) backCourse = bSC.name;
    var parFromMaster = function(section, sc) {
      return section.map(function(hole) {
        if (sc) {
          var mh = (sc.holes || []).find(function(h) {
            return h.hole === hole.dispHole;
          });
          if (mh) return mh.par;
        }
        return hole.par;
      });
    };
    holePars = parFromMaster(front, fSC).concat(parFromMaster(back, bSC));
    if (venue.greens && venue.greens.length === 1) {
      greenId = venue.greens[0].id;
    } else if (venue.greens) {
      var gt = String(input.greenText || "").toLowerCase();
      var gMatch = venue.greens.find(function(g) {
        return gt && (String(g.label).toLowerCase().indexOf(gt) >= 0 || gt.indexOf(String(g.id).toLowerCase()) >= 0);
      });
      greenId = gMatch ? gMatch.id : venue.greens[0].id;
    }
    teeId = ocrMatchTeeByLabel(input.teeText, venue);
    if (!teeId && input.totalYard) {
      teeInfer = ocrInferTee(input.totalYard, venue, greenId);
      teeId = teeInfer.teeId;
    }
    if (!teeId && venue.tees && venue.tees.length) teeId = venue.tees[0].id;
  } else {
    holePars = allSrc.map(function(h) {
      return h.par;
    });
    frontCourse = input.frontCourseName || (front[0] && front[0].dispHole >= 10 ? "IN" : "OUT");
    backCourse = input.backCourseName || (back[0] && back[0].dispHole <= 9 ? "OUT" : "IN");
  }
  var simpleHoleData = {};
  var _normTee = function(t) {
    return t === "\u25B3" || t === "fair" ? "fair" : t === "\xD7" || t === "bad" ? "bad" : "good";
  };
  front.forEach(function(h, i) {
    simpleHoleData[i + 1] = {
      par: holePars[i],
      score: h.score == null ? null : h.score,
      putts: h.putts == null ? null : h.putts,
      ob: h.ob || 0,
      penalty: h.penalty || 0,
      bunker: h.bunker || 0,
      teeEval: _normTee(h.teeEval),
      secondEval: h.secondEval || null,
      thirdEval: h.thirdEval || null,
      approachEval: h.approachEval || "none"
    };
  });
  back.forEach(function(h, i) {
    simpleHoleData[10 + i] = {
      par: holePars[front.length + i],
      score: h.score == null ? null : h.score,
      putts: h.putts == null ? null : h.putts,
      ob: h.ob || 0,
      penalty: h.penalty || 0,
      bunker: h.bunker || 0,
      teeEval: _normTee(h.teeEval),
      secondEval: h.secondEval || null,
      thirdEval: h.thirdEval || null,
      approachEval: h.approachEval || "none"
    };
  });
  return {
    fmt: fmt2,
    venueId: venue ? venue.id : null,
    course: venue ? venue.name : input.courseName || "",
    matched: !!venue,
    frontCourse,
    backCourse,
    frontHoleNums: front.map(function(h) {
      return h.dispHole;
    }),
    backHoleNums: back.map(function(h) {
      return h.dispHole;
    }),
    holePars,
    green: greenId,
    tee: teeId,
    teeInfer,
    simpleHoleData,
    totalHoles: allSrc.length
  };
}
async function ocrRunExtraction(file, handlers) {
  handlers = handlers || {};
  var onProgress = handlers.onProgress || function() {
  };
  if (OCR_ENGINE !== "vision" && (typeof window === "undefined" || !window.Tesseract)) {
    throw new Error("OCR\u30A8\u30F3\u30B8\u30F3\uFF08Tesseract.js\uFF09\u304C\u8AAD\u307F\u8FBC\u307E\u308C\u3066\u3044\u307E\u305B\u3093\u3002\u30AA\u30F3\u30E9\u30A4\u30F3\u74B0\u5883\u3067\u518D\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002");
  }
  onProgress("\u753B\u50CF\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026");
  var img = await ocrLoadImage(file);
  var W = img.width, H = img.height;
  var ratio = W / H;
  var colors = ocrSampleColors(img);
  if (OCR_ENGINE === "vision") {
    onProgress("\u2460Vision\u9001\u4FE1\u6E96\u5099 / \u4E2D\u7D99:" + OCR_RELAY_URL + " / \u753B\u50CF:" + W + "x" + H);
  } else {
    onProgress("OCR\u3092\u6E96\u5099\u4E2D\u2026\uFF08\u521D\u56DE\u306F\u6642\u9593\u304C\u304B\u304B\u308A\u307E\u3059\uFF09");
  }
  if (OCR_ENGINE !== "vision") {
    await ocrGetWorker(onProgress);
  }
  if (OCR_ENGINE === "vision") onProgress("\u2461Vision API\u306B\u9001\u4FE1\u4E2D\u2026\uFF08\u5FDC\u7B54\u5F85\u3061\uFF09");
  else onProgress("\u5F62\u5F0F\u3092\u5224\u5225\u4E2D\u2026");
  var full = await ocrRecognize(ocrToCanvas(img, 1), { tessedit_pageseg_mode: "6", tessedit_char_whitelist: "" });
  var fullText = full && full.data && full.data.text || "";
  var words = full && full.data && full.data.words || [];
  if (OCR_ENGINE === "vision") onProgress("\u2462Vision\u5FDC\u7B54\u53D7\u4FE1 / words:" + words.length + " \u4EF6 / \u89E3\u6790\u4E2D\u2026");
  if (OCR_ENGINE === "vision") {
    _visionCache = { text: fullText, words, W, H };
  }
  var headerText;
  if (OCR_ENGINE === "vision") {
    headerText = fullText;
  } else {
    var hdrCanvas = ocrToCanvas(img, 2, 0, H * 0.05, W, H * 0.11);
    var hdrRes = await ocrRecognize(hdrCanvas, { tessedit_pageseg_mode: "6", tessedit_char_whitelist: "" });
    headerText = hdrRes && hdrRes.data && hdrRes.data.text || "";
  }
  var totalCount = (fullText.match(/total/gi) || []).length;
  var det = ocrDetectFormat({ ratio, headerText, fullText, totalCount, blackBar: colors.blackBar, hasGreen: colors.hasGreen });
  var fmt2 = det.fmt;
  if (fmt2 === "UNSUPPORTED") {
    return { fmt: "UNSUPPORTED", debug: det.debug };
  }
  onProgress("\u30B9\u30B3\u30A2\u3092\u8AAD\u307F\u53D6\u308A\u4E2D\u2026");
  var courseName = ocrGuessCourseName(words, fullText, H);
  var dateText = (fullText.match(/\d{4}\s*[\/年.\-]\s*\d{1,2}\s*[\/月.\-]\s*\d{1,2}/) || [""])[0];
  var teeText = (fullText.match(/(BLUE|WHITE|SILVER|RED|GOLD|BACK|REG\w*|LADIES|レギュラー|バック|フロント|レディース|ホワイト|ブルー|ゴールド|シルバー|レッド|フルバック)/i) || [""])[0];
  var greenText = (fullText.match(/(ベント|コーライ|高麗|ペンクロス|bent|korai)/i) || [""])[0];
  var ex;
  if (ratio > 1.3) {
    ex = await ocrExtractHorizontal(img, words);
  } else if (fmt2 === "F3") {
    ex = await ocrExtractSummary(img, words);
  } else {
    ex = await ocrExtractVertical(img, words, fmt2);
  }
  return {
    fmt: fmt2,
    courseName,
    dateText,
    teeText,
    greenText,
    weatherText: fullText.match(/晴|曇|雨|雪|微風|無風|強風/g) ? fullText.match(/晴|曇|雨|雪|微風|無風|強風/g).join("") : "",
    windText: (fullText.match(/(無風|微風|弱風|強風|中風|\d+\s*m\/?s?|[^\d]弱[^\d]|[^\d]中[^\d]|[^\d]強[^\d])/) || [""])[0],
    totalYard: ex.totalYard || null,
    front: ex.front,
    back: ex.back,
    frontCourseName: ex.frontCourseName || null,
    backCourseName: ex.backCourseName || null,
    ocrDebug: {
      imgWH: W + "x" + H,
      wordsCount: (words || []).length,
      fmt: fmt2,
      engine: OCR_ENGINE,
      courseName: courseName || "(\u7A7A)",
      rowYs: (ex._rowYs || []).map(function(y) {
        return Math.round(y);
      }),
      puttWords: (words || []).filter(function(w) {
        if (!w.bbox || w._sym) return false;
        var yc = (w.bbox.y0 + w.bbox.y1) / 2, xc = (w.bbox.x0 + w.bbox.x1) / 2;
        return yc >= 380 && yc <= 445 && xc >= W * 0.42;
      }).sort(function(a, b) {
        return a.bbox.x0 - b.bbox.x0;
      }).map(function(w) {
        return (w.text || "").replace(/\s/g, "") + "(x" + Math.round((w.bbox.x0 + w.bbox.x1) / 2) + ",%" + Math.round((w.bbox.x0 + w.bbox.x1) / 2 / W * 1e3) / 10 + ")";
      }).slice(0, 20),
      frontScores: (ex.front || []).map(function(h) {
        return h.par + ":" + (h.score == null ? "_" : h.score) + ":" + (h.putts == null ? "_" : h.putts);
      }),
      backScores: (ex.back || []).map(function(h) {
        return h.par + ":" + (h.score == null ? "_" : h.score) + ":" + (h.putts == null ? "_" : h.putts);
      }),
      puttCellsBack: (function() {
        var rys = ex._rowYs || [], pcx = W * 0.402, ch = W * 0.034, rh = H * 0.025, bk = ex.back || [], out = [];
        var start = rys.length - bk.length;
        for (var i = 0; i < bk.length; i++) {
          var yc = rys[start + i];
          if (yc == null) continue;
          var toks = (words || []).filter(function(w) {
            if (!w.bbox) return false;
            var wy = (w.bbox.y0 + w.bbox.y1) / 2, wx = (w.bbox.x0 + w.bbox.x1) / 2;
            return Math.abs(wy - yc) <= rh && wx >= pcx - ch && wx <= pcx + ch;
          }).sort(function(a, b) {
            return a.bbox.x0 - b.bbox.x0;
          }).map(function(w) {
            return (w.text || "").replace(/\s/g, "") + "@" + Math.round((w.bbox.x0 + w.bbox.x1) / 2 / W * 1e3) / 10 + "%" + (w._sym ? "s" : "");
          });
          out.push("P" + bk[i].dispHole + ":[" + toks.join(" ") + "]");
        }
        return out;
      })(),
      detailColsBack: (function() {
        var rys = ex._rowYs || [], rh = H * 0.025, bk = ex.back || [], out = [];
        var start = rys.length - bk.length, x0 = W * 0.42, x1 = W * 0.99;
        for (var i = 0; i < bk.length; i++) {
          var yc = rys[start + i];
          if (yc == null) continue;
          var toks = (words || []).filter(function(w) {
            if (!w.bbox) return false;
            var wy = (w.bbox.y0 + w.bbox.y1) / 2, wx = (w.bbox.x0 + w.bbox.x1) / 2;
            return Math.abs(wy - yc) <= rh && wx >= x0 && wx <= x1;
          }).sort(function(a, b) {
            return a.bbox.x0 - b.bbox.x0;
          }).map(function(w) {
            return (w.text || "").replace(/\s/g, "") + "@" + Math.round((w.bbox.x0 + w.bbox.x1) / 2 / W * 1e3) / 10 + "%" + (w._sym ? "s" : "");
          });
          out.push("P" + bk[i].dispHole + ":[" + toks.join(" ") + "]");
        }
        return out;
      })(),
      detailHeader: (function() {
        var rys = ex._rowYs || [];
        if (!rys.length) return [];
        var rh = H * 0.025;
        var y1 = rys[0] - rh * 0.8, y0 = H * 0.1, x0 = W * 0.4, x1 = W * 0.99;
        return (words || []).filter(function(w) {
          if (!w.bbox) return false;
          var wy = (w.bbox.y0 + w.bbox.y1) / 2, wx = (w.bbox.x0 + w.bbox.x1) / 2;
          return wy >= y0 && wy <= y1 && wx >= x0 && wx <= x1;
        }).sort(function(a, b) {
          return a.bbox.x0 - b.bbox.x0;
        }).map(function(w) {
          return (w.text || "").replace(/\s/g, "") + "@" + Math.round((w.bbox.x0 + w.bbox.x1) / 2 / W * 1e3) / 10 + "%" + (w._sym ? "s" : "");
        }).slice(0, 40);
      })(),
      gridRows: (function() {
        var items = (words || []).filter(function(w) {
          return w.bbox;
        }).map(function(w) {
          return { x: (w.bbox.x0 + w.bbox.x1) / 2, y: (w.bbox.y0 + w.bbox.y1) / 2, t: (w.text || "").replace(/\s/g, ""), sym: !!w._sym };
        });
        items.sort(function(a, b) {
          return a.y - b.y;
        });
        var rows = [], cur = null, thr = H * 0.012;
        items.forEach(function(it) {
          if (!cur || Math.abs(it.y - cur.y) > thr) {
            cur = { y: it.y, toks: [it] };
            rows.push(cur);
          } else {
            cur.toks.push(it);
            cur.y = (cur.y + it.y) / 2;
          }
        });
        return rows.slice(0, 45).map(function(r) {
          r.toks.sort(function(a, b) {
            return a.x - b.x;
          });
          return Math.round(r.y / H * 1e3) / 10 + "%: " + r.toks.slice(0, 32).map(function(t) {
            return t.t + "@" + Math.round(t.x / W * 1e3) / 10 + (t.sym ? "s" : "");
          }).join(" ");
        });
      })()
    }
  };
}
function ocrLoadImage(file) {
  return new Promise(function(resolve, reject) {
    var url = URL.createObjectURL(file);
    var im = new Image();
    im.onload = function() {
      URL.revokeObjectURL(url);
      resolve(im);
    };
    im.onerror = function(e) {
      URL.revokeObjectURL(url);
      reject(new Error("\u753B\u50CF\u306E\u8AAD\u307F\u8FBC\u307F\u306B\u5931\u6557\u3057\u307E\u3057\u305F"));
    };
    im.src = url;
  });
}
function ocrSampleColors(img) {
  var w = 160, h = Math.max(1, Math.round(160 * img.height / img.width));
  var cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  var ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  var data;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch (e) {
    return { blackBar: false, hasGreen: false };
  }
  var topRows = Math.max(1, Math.round(h * 0.04));
  var darkTop = 0, topN = 0, green = 0, n = 0;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var i = (y * w + x) * 4;
      var r = data[i], g = data[i + 1], b = data[i + 2];
      if (y < topRows) {
        topN++;
        if (r < 70 && g < 70 && b < 70) darkTop++;
      }
      n++;
      if (g > 80 && g - r > 20 && g - b > 20) green++;
    }
  }
  return {
    blackBar: topN > 0 && darkTop / topN > 0.5,
    hasGreen: n > 0 && green / n > 0.015
  };
}
function ocrToCanvas(img, scale, sx, sy, sw, sh) {
  scale = scale || 1;
  sx = sx || 0;
  sy = sy || 0;
  sw = sw || img.width;
  sh = sh || img.height;
  var c = document.createElement("canvas");
  c.width = Math.round(sw * scale);
  c.height = Math.round(sh * scale);
  var ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}
var OCR_RELAY_URL = "https://golf-log.pages.dev/api/vision";
var APP_VERSION = "12250116";
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371.0088, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
var OCR_ENGINE = "vision";
var SHOW_OCR_DEBUG = false;
function ocrCanvasToBase64(canvas) {
  var dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return dataUrl.replace(/^data:image\/(png|jpeg);base64,/, "");
}
function ocrMakeVisionCanvas(srcCanvas, maxSide) {
  var w = srcCanvas.width, h = srcCanvas.height;
  var scale = Math.min(1, maxSide / Math.max(w, h));
  if (scale >= 1) return { canvas: srcCanvas, scale: 1 };
  var c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  var ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(srcCanvas, 0, 0, c.width, c.height);
  return { canvas: c, scale };
}
var _visionCache = null;
async function ocrVisionRecognize(canvas) {
  var vc = ocrMakeVisionCanvas(canvas, 1600);
  var invScale = vc.scale ? 1 / vc.scale : 1;
  var b64 = ocrCanvasToBase64(vc.canvas);
  var controller = new AbortController();
  var timedOut = false;
  var timer = setTimeout(function() {
    timedOut = true;
    controller.abort();
  }, 15e3);
  var resp;
  try {
    resp = await fetch(OCR_RELAY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: b64 }),
      signal: controller.signal
    });
  } catch (e) {
    clearTimeout(timer);
    if (timedOut || e && e.name === "AbortError") throw new Error("OCR\u4E2D\u7D99\u30BF\u30A4\u30E0\u30A2\u30A6\u30C8\uFF0815\u79D2\uFF09\u3002\u30CD\u30C3\u30C8\u30EF\u30FC\u30AF\u72B6\u6CC1\u3092\u3054\u78BA\u8A8D\u304F\u3060\u3055\u3044\u3002");
    throw new Error("OCR\u4E2D\u7D99\u3078\u306E\u901A\u4FE1\u30A8\u30E9\u30FC: " + (e && e.message || e));
  }
  clearTimeout(timer);
  if (!resp.ok) {
    var errTxt = "";
    try {
      errTxt = await resp.text();
    } catch (e2) {
    }
    throw new Error("OCR\u4E2D\u7D99\u30A8\u30E9\u30FC(" + resp.status + "): " + errTxt.slice(0, 300));
  }
  var json = await resp.json();
  if (json.responses && json.responses[0] && json.responses[0].error) {
    var er = json.responses[0].error;
    throw new Error("Vision API\u30A8\u30E9\u30FC: " + (er.message || JSON.stringify(er)).slice(0, 300));
  }
  var ann = json.responses && json.responses[0];
  var fullText = ann && ann.fullTextAnnotation && ann.fullTextAnnotation.text || "";
  var words = [];
  var ta = ann && ann.textAnnotations || [];
  for (var i = 1; i < ta.length; i++) {
    var v = ta[i].boundingPoly && ta[i].boundingPoly.vertices;
    if (!v || v.length < 4) continue;
    var xs = v.map(function(p) {
      return (p.x || 0) * invScale;
    });
    var ys = v.map(function(p) {
      return (p.y || 0) * invScale;
    });
    words.push({
      text: ta[i].description || "",
      bbox: { x0: Math.min.apply(null, xs), y0: Math.min.apply(null, ys), x1: Math.max.apply(null, xs), y1: Math.max.apply(null, ys) }
    });
  }
  try {
    var pages = ann && ann.fullTextAnnotation && ann.fullTextAnnotation.pages || [];
    pages.forEach(function(pg) {
      (pg.blocks || []).forEach(function(bl) {
        (bl.paragraphs || []).forEach(function(pa) {
          (pa.words || []).forEach(function(wd) {
            (wd.symbols || []).forEach(function(sym) {
              var sv = sym.boundingBox && sym.boundingBox.vertices;
              if (!sv || sv.length < 4) return;
              var sxs = sv.map(function(p) {
                return (p.x || 0) * invScale;
              });
              var sys = sv.map(function(p) {
                return (p.y || 0) * invScale;
              });
              words.push({
                text: sym.text || "",
                _sym: true,
                bbox: { x0: Math.min.apply(null, sxs), y0: Math.min.apply(null, sys), x1: Math.max.apply(null, sxs), y1: Math.max.apply(null, sys) }
              });
            });
          });
        });
      });
    });
  } catch (e) {
  }
  return { data: { text: fullText, words } };
}
var _ocrWorker = null;
async function ocrGetWorker(onProgress) {
  if (_ocrWorker) return _ocrWorker;
  _ocrWorker = await window.Tesseract.createWorker(["jpn", "eng"], 1, {
    logger: function(m) {
      if (onProgress && m && m.status) onProgress(m.status === "recognizing text" ? "\u8AAD\u307F\u53D6\u308A\u4E2D\u2026" : "OCR\u6E96\u5099\u4E2D\u2026");
    }
  });
  return _ocrWorker;
}
async function ocrTerminateWorker() {
  if (_ocrWorker) {
    try {
      await _ocrWorker.terminate();
    } catch (e) {
    }
    _ocrWorker = null;
  }
}
async function ocrRecognize(canvas, params) {
  if (OCR_ENGINE === "vision") {
    return await ocrVisionRecognize(canvas);
  }
  var w = await ocrGetWorker();
  await w.setParameters(params || { tessedit_pageseg_mode: "6" });
  return await w.recognize(canvas);
}
async function ocrReadColumn(img, x, y, w, h) {
  if (OCR_ENGINE === "vision" && _visionCache) {
    var inCol = (_visionCache.words || []).filter(function(wd) {
      if (!wd.bbox) return false;
      var xc = (wd.bbox.x0 + wd.bbox.x1) / 2, yc = (wd.bbox.y0 + wd.bbox.y1) / 2;
      return xc >= x && xc <= x + w && yc >= y && yc <= y + h && /\d/.test(wd.text || "");
    }).sort(function(a, b) {
      return a.bbox.y0 - b.bbox.y0;
    });
    return inCol.map(function(wd) {
      return parseInt((wd.text || "").replace(/[^0-9]/g, ""), 10);
    }).filter(function(v) {
      return !isNaN(v);
    });
  }
  var c = ocrToCanvas(img, 3, x, y, w, h);
  var res = await ocrRecognize(c, { tessedit_char_whitelist: "0123456789", tessedit_pageseg_mode: "6" });
  var txt = res && res.data && res.data.text || "";
  return txt.split(/\s+/).map(function(s) {
    return s.replace(/[^0-9]/g, "");
  }).filter(function(s) {
    return s.length;
  }).map(function(s) {
    return parseInt(s, 10);
  });
}
function ocrGuessCourseName(words, fullText, H) {
  var clean = function(x) {
    return String(x || "").replace(/スコア?カード|画面|回転/g, "").replace(/微風|無風|弱風|強風|中風/g, "").replace(/晴れ|晴|曇り|曇|雨|雪|くもり|はれ/g, "").replace(/IN|OUT|Total|PT|Par|Yard|HC|Hole/gi, "").replace(/\d{4}\/\d{1,2}\/\d{1,2}/g, "").replace(/[()（）月火水木金土日【】]/g, "").replace(/[☀☁🌧☔❄🌤]/g, "").replace(/\s+/g, "").trim();
  };
  var JUNK = /スコア|カード|画面|回転|ティー|レギュラー|レディース|バック|フロント|グリーン|ベント|コーライ|ホール|前半|後半|ショット|成功|バンカー|ペナ|パット/;
  var KEY = /(ゴルフ倶楽部|ゴルフクラブ|カントリークラブ|カントリー倶楽部|カントリー|倶楽部|クラブ|ゴルフ|GOLF|CC|GC)/i;
  var nameFrom = function(ws) {
    ws.sort(function(a, b) {
      return a.bbox.x0 - b.bbox.x0;
    });
    var j2 = clean(ws.map(function(w) {
      return w.text;
    }).join(""));
    return j2.replace(/倶[月品]楽部|倶楽部/g, "\u5036\u697D\u90E8").replace(/旧[:：].*$/, "").replace(/(ＰＧＭ|PGM|ＮＧＫ|アコーディア)/gi, "").replace(/(倶楽部|クラブ|GC|CC)((?:[ぁ-んァ-ヶ一-龠a-zA-Z0-9ＥＷ]|コース){0,14}).*$/i, "$1$2");
  };
  var cjk = (words || []).filter(function(w) {
    if (!w.bbox || w._sym) return false;
    var yc = (w.bbox.y0 + w.bbox.y1) / 2;
    return yc < H * 0.28 && /[ぁ-んァ-ヶ一-龠a-zA-Z]/.test(w.text || "") && !JUNK.test(w.text || "");
  });
  cjk.sort(function(a, b) {
    return a.bbox.y0 - b.bbox.y0;
  });
  var clusters = [], cc = null, thr = H * 0.02;
  cjk.forEach(function(w) {
    var yc = (w.bbox.y0 + w.bbox.y1) / 2;
    if (!cc || Math.abs(yc - cc.y) > thr) {
      cc = { y: yc, ws: [w] };
      clusters.push(cc);
    } else {
      cc.ws.push(w);
      cc.y = (cc.y * (cc.ws.length - 1) + yc) / cc.ws.length;
    }
  });
  for (var i = 0; i < clusters.length; i++) {
    var j = clusters[i].ws.map(function(w) {
      return w.text;
    }).join("");
    if (KEY.test(j)) {
      var nm = nameFrom(clusters[i].ws.slice());
      if (nm.length >= 2) return nm;
    }
  }
  if (clusters.length) {
    var nm2 = nameFrom(clusters[0].ws.slice());
    if (nm2.length >= 2) return nm2;
  }
  var m = fullText.match(/[ぁ-んァ-ヶ一-龠]{2,}(ゴルフ倶楽部|ゴルフクラブ|カントリークラブ|カントリー倶楽部|CC|GC)/);
  return m ? clean(m[0]).replace(/倶[月品]楽部/g, "\u5036\u697D\u90E8") : "";
}
function ocrNormDigits(s) {
  if (!s) return "";
  var out = "";
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 65296 && c <= 65305) out += String(c - 65296);
    else if (c >= 9312 && c <= 9320) out += String(c - 9312 + 1);
    else if (c >= 9321 && c <= 9330) out += String(c - 9321 + 10);
    else if (c === 9450) out += "0";
    else if (c >= 10102 && c <= 10110) out += String(c - 10102 + 1);
    else if (c >= 10112 && c <= 10120) out += String(c - 10112 + 1);
    else out += s[i];
  }
  return out;
}
function ocrCellNum(words, x0, y0, x1, y1, lo, hi) {
  var best = null, bestScore = Infinity, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  (words || []).forEach(function(w) {
    if (!w.bbox) return;
    var t = ocrNormDigits(w.text || "").replace(/[^0-9]/g, "");
    if (!t) return;
    var n = parseInt(t, 10);
    if (isNaN(n)) return;
    if (lo != null && (n < lo || n > hi)) return;
    var wx = (w.bbox.x0 + w.bbox.x1) / 2, wy = (w.bbox.y0 + w.bbox.y1) / 2;
    if (wx < x0 || wx > x1 || wy < y0 || wy > y1) return;
    var dist = Math.abs(wx - cx) + Math.abs(wy - cy);
    var penalty = (t.length > 1 ? 1e3 : 0) + (w._sym ? 0 : 50);
    var sc = dist + penalty;
    if (sc < bestScore) {
      bestScore = sc;
      best = n;
    }
  });
  return best;
}
function ocrBuildRows(words, W, H) {
  var anchorX0 = W * 0.183, anchorX1 = W * 0.233;
  var anchors = (words || []).filter(function(w) {
    if (!w.bbox || w._sym) return false;
    var xc = (w.bbox.x0 + w.bbox.x1) / 2, yc = (w.bbox.y0 + w.bbox.y1) / 2;
    return xc >= anchorX0 && xc <= anchorX1 && yc > H * 0.14 && yc < H * 0.96 && /\d/.test(w.text || "");
  });
  anchors.sort(function(a, b) {
    return a.bbox.y0 - b.bbox.y0;
  });
  var ys = [];
  anchors.forEach(function(w) {
    var yc = (w.bbox.y0 + w.bbox.y1) / 2;
    var last = ys[ys.length - 1];
    if (last && Math.abs(last - yc) < H * 0.02) return;
    ys.push(yc);
  });
  if (ys.length < 2) return ys;
  var diffs = [];
  for (var i = 1; i < ys.length; i++) diffs.push(ys[i] - ys[i - 1]);
  var sorted = diffs.slice().sort(function(a, b) {
    return a - b;
  });
  var pitch = sorted[Math.floor(sorted.length / 2)] || H * 0.039;
  var filled = [ys[0]];
  for (var k = 1; k < ys.length; k++) {
    var gap = ys[k] - ys[k - 1];
    var nMiss = Math.round(gap / pitch) - 1;
    if (nMiss >= 1 && gap < pitch * 2.4) {
      for (var m = 1; m <= nMiss; m++) filled.push(ys[k - 1] + pitch * m);
    }
    filled.push(ys[k]);
  }
  return filled;
}
async function ocrExtractVertical(img, words, fmt2) {
  var W = img.width, H = img.height;
  var parCx = W * 0.208, scoreCx = W * 0.276, puttCx = W * 0.402;
  var colHalf = W * 0.034, rowHalf = H * 0.025;
  function cellAt(cx, yc, lo, hi) {
    return ocrCellNum(words, cx - colHalf, yc - rowHalf, cx + colHalf, yc + rowHalf, lo, hi);
  }
  function read2DigitCell(cx, yc, lo, hi) {
    var inCell = [];
    (words || []).forEach(function(w) {
      if (!w.bbox) return;
      if (/[A-Za-z]/.test(w.text || "")) return;
      var t = ocrNormDigits(w.text || "").replace(/[^0-9]/g, "");
      if (!t) return;
      var wxc = (w.bbox.x0 + w.bbox.x1) / 2, wyc = (w.bbox.y0 + w.bbox.y1) / 2;
      if (Math.abs(wyc - yc) > rowHalf) return;
      if (wxc < cx - colHalf || wxc > cx + colHalf) return;
      inCell.push({ t, n: parseInt(t, 10), x: wxc, sym: !!w._sym });
    });
    if (!inCell.length) return null;
    inCell.sort(function(a, b) {
      return a.x - b.x;
    });
    var uniq = [];
    inCell.forEach(function(c) {
      var dup = uniq.some(function(u) {
        return u.t === c.t && u.sym !== c.sym && Math.abs(u.x - c.x) < colHalf * 0.5;
      });
      if (!dup) uniq.push(c);
    });
    var two = uniq.filter(function(c) {
      return c.t.length >= 2 && c.n >= lo && c.n <= hi;
    });
    if (two.length) {
      two.sort(function(a, b) {
        return Math.abs(a.x - cx) - Math.abs(b.x - cx);
      });
      return two[0].n;
    }
    var ones = uniq.filter(function(c) {
      return c.t.length === 1;
    }).sort(function(a, b) {
      return a.x - b.x;
    });
    for (var i2 = 0; i2 < ones.length - 1; i2++) {
      var gap = ones[i2 + 1].x - ones[i2].x;
      if (gap < colHalf * 0.25 || gap > colHalf) continue;
      var v = ones[i2].n * 10 + ones[i2 + 1].n;
      if (v >= lo && v <= hi) return v;
    }
    return null;
  }
  function parScoreAt(yc) {
    var par = cellAt(parCx, yc, 3, 6);
    var score = read2DigitCell(scoreCx, yc, 10, 19);
    if (score == null) score = cellAt(scoreCx, yc, 1, 19);
    if (score == null) score = ocrCellNum(words, scoreCx - colHalf * 1.3, yc - rowHalf, scoreCx + colHalf, yc + rowHalf, 1, 19);
    if (par == null || score == null) {
      var cand = null, candXc = 0, lo = parCx - colHalf, hi = scoreCx + colHalf;
      (words || []).forEach(function(w) {
        if (!w.bbox) return;
        var t = (w.text || "").replace(/[^0-9]/g, "");
        if (t.length !== 2) return;
        var wyc = (w.bbox.y0 + w.bbox.y1) / 2, wxc = (w.bbox.x0 + w.bbox.x1) / 2;
        if (Math.abs(wyc - yc) > rowHalf) return;
        if (wxc < lo || wxc > hi) return;
        cand = t;
        candXc = wxc;
      });
      if (cand) {
        var nn = parseInt(cand, 10);
        if (score == null && candXc >= scoreCx - colHalf * 0.5 && nn >= 10 && nn <= 19) score = nn;
        else {
          var p = parseInt(cand[0], 10), s = parseInt(cand[1], 10);
          if (par == null && p >= 3 && p <= 6) par = p;
          if (score == null && s >= 1 && s <= 19) score = s;
        }
      }
    }
    return { par, score };
  }
  function puttAt(yc, knownScore) {
    var putt = read2DigitCell(puttCx, yc, 10, 12);
    if (putt == null) putt = cellAt(puttCx, yc, 0, 9);
    if (putt != null) return putt;
    var lo = scoreCx - colHalf * 0.5, hi = puttCx + colHalf, cand = null;
    (words || []).forEach(function(w) {
      if (!w.bbox) return;
      var t = (w.text || "").replace(/[^0-9]/g, "");
      if (t.length !== 2) return;
      var wyc = (w.bbox.y0 + w.bbox.y1) / 2, wxc = (w.bbox.x0 + w.bbox.x1) / 2;
      if (Math.abs(wyc - yc) > rowHalf) return;
      if (wxc < lo || wxc > hi) return;
      cand = t;
    });
    if (cand) {
      var s = parseInt(cand[0], 10), p = parseInt(cand[1], 10);
      var pv = parseInt(cand, 10);
      if (knownScore != null && s === knownScore && p >= 0 && p <= 9) return p;
      if (pv >= 10 && pv <= 12) return pv;
      if (p >= 0 && p <= 9) return p;
    }
    return null;
  }
  function detailCountsAt(yc) {
    if (fmt2 !== "F4") return {};
    return {
      ob: cellAt(W * 0.82, yc, 0, 9) || 0,
      bunker: cellAt(W * 0.89, yc, 0, 9) || 0,
      penalty: cellAt(W * 0.96, yc, 0, 9) || 0
    };
  }
  var rowYs = ocrBuildRows(words, W, H);
  var frontNums = [10, 11, 12, 13, 14, 15, 16, 17, 18], backNums = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  var front = [], back = [];
  function isSubtotalRow(yc) {
    var narrow = colHalf * 0.7;
    if (ocrCellNum(words, scoreCx - narrow, yc - rowHalf, scoreCx + narrow, yc + rowHalf, 30, 99) != null) return true;
    if (cellAt(parCx, yc, 10, 99) != null) return true;
    return false;
  }
  var holeYs = rowYs.filter(function(yc) {
    return !isSubtotalRow(yc);
  });
  if (holeYs.length > 18) holeYs = holeYs.slice(0, 9).concat(holeYs.slice(holeYs.length - 9));
  if (holeYs.length >= 16) {
    var frontYs, backYs;
    if (holeYs.length === 18) {
      frontYs = holeYs.slice(0, 9);
      backYs = holeYs.slice(9, 18);
    } else {
      var gaps = [];
      for (var g = 1; g < holeYs.length; g++) gaps.push({ i: g, d: holeYs[g] - holeYs[g - 1] });
      gaps.sort(function(a, b) {
        return b.d - a.d;
      });
      var splitIdx = gaps.length ? gaps[0].i : 9;
      frontYs = holeYs.slice(0, splitIdx).slice(0, 9);
      backYs = holeYs.slice(splitIdx).slice(0, 9);
    }
    for (var i = 0; i < frontYs.length; i++) {
      var ps = parScoreAt(frontYs[i]);
      front.push(__spreadValues({ dispHole: frontNums[i], par: ps.par != null ? ps.par : 4, score: ps.score, putts: puttAt(frontYs[i], ps.score), teeEval: "\u25CB" }, detailCountsAt(frontYs[i])));
    }
    for (var j = 0; j < backYs.length; j++) {
      var ps2 = parScoreAt(backYs[j]);
      back.push(__spreadValues({ dispHole: backNums[j], par: ps2.par != null ? ps2.par : 4, score: ps2.score, putts: puttAt(backYs[j], ps2.score), teeEval: "\u25CB" }, detailCountsAt(backYs[j])));
    }
  }
  if (front.length < 9 || back.length < 9) {
    var yTop = H * 0.159, yBot = H * 0.945, hh = yBot - yTop;
    var scoreTok = await ocrReadColumn(img, scoreCx - colHalf, yTop, colHalf * 2, hh);
    var puttTok = await ocrReadColumn(img, puttCx - colHalf, yTop, colHalf * 2, hh);
    var parTok = await ocrReadColumn(img, parCx - colHalf, yTop, colHalf * 2, hh);
    var scores = ocrDropSectionTotals(scoreTok);
    var putts = ocrDropSectionTotals(puttTok);
    var pars = ocrDropSectionTotals(parTok);
    var usePar = pars.length === 18;
    front = [];
    back = [];
    for (var kk = 0; kk < 9; kk++) front.push({ dispHole: frontNums[kk], par: usePar ? pars[kk] : 4, score: scores[kk] != null ? scores[kk] : null, putts: putts[kk] != null ? putts[kk] : null, teeEval: "\u25CB" });
    for (var mm = 0; mm < 9; mm++) back.push({ dispHole: backNums[mm], par: usePar ? pars[9 + mm] : 4, score: scores[9 + mm] != null ? scores[9 + mm] : null, putts: putts[9 + mm] != null ? putts[9 + mm] : null, teeEval: "\u25CB" });
  }
  while (front.length < 9) {
    var fi = front.length;
    front.push({ dispHole: frontNums[fi], par: 4, score: null, putts: null, teeEval: "\u25CB" });
  }
  while (back.length < 9) {
    var bi = back.length;
    back.push({ dispHole: backNums[bi], par: 4, score: null, putts: null, teeEval: "\u25CB" });
  }
  front = front.slice(0, 9);
  back = back.slice(0, 9);
  var totalYard = ocrCellNum(words, W * 0.08, H * 0.09, W * 0.2, H * 0.16, 3e3, 7800);
  return { front, back, totalYard, _rowYs: typeof holeYs !== "undefined" ? holeYs : rowYs };
}
function ocrCalibrateColsH(words, parY, W, rowH) {
  if (parY == null) return null;
  var bigBoxes = [];
  (words || []).forEach(function(w) {
    if (!w.bbox || w._sym) return;
    var t = ocrNormDigits(w.text || "").replace(/[^0-9]/g, "");
    if (t.length < 2) return;
    var n = parseInt(t, 10);
    if (isNaN(n) || n < 19) return;
    var yc = (w.bbox.y0 + w.bbox.y1) / 2;
    if (Math.abs(yc - parY) > rowH / 2) return;
    bigBoxes.push(w.bbox);
  });
  var xs = [];
  (words || []).forEach(function(w) {
    if (!w.bbox) return;
    var t = ocrNormDigits(w.text || "").replace(/[^0-9]/g, "");
    if (t.length !== 1) return;
    var n = parseInt(t, 10);
    if (n < 3 || n > 6) return;
    var xc = (w.bbox.x0 + w.bbox.x1) / 2, yc = (w.bbox.y0 + w.bbox.y1) / 2;
    if (Math.abs(yc - parY) > rowH / 2) return;
    if (xc < W * 0.14 || xc > W * 0.935) return;
    for (var bi = 0; bi < bigBoxes.length; bi++) {
      var bb = bigBoxes[bi];
      if (xc >= bb.x0 && xc <= bb.x1) return;
    }
    xs.push(xc);
  });
  xs.sort(function(a, b2) {
    return a - b2;
  });
  var cols = [];
  xs.forEach(function(x) {
    var last = cols.length ? cols[cols.length - 1] : null;
    if (last && Math.abs(last.x - x) < W * 0.012) {
      last.x = (last.x * last.n + x) / (last.n + 1);
      last.n++;
    } else cols.push({ x, n: 1 });
  });
  var cx = cols.map(function(c) {
    return c.x;
  });
  if (cx.length < 14) return null;
  var allGaps = [];
  for (var gi = 1; gi < cx.length; gi++) allGaps.push(cx[gi] - cx[gi - 1]);
  var gsort = allGaps.slice().sort(function(a, b2) {
    return a - b2;
  });
  var gPitch = gsort.length ? gsort[Math.floor(gsort.length / 2)] : 0;
  var center = (cx[0] + cx[cx.length - 1]) / 2;
  var splitIdx = -1, splitD = Infinity;
  for (var i = 1; i < cx.length; i++) {
    if (!(gPitch > 0) || cx[i] - cx[i - 1] < gPitch * 1.4) continue;
    var mid = (cx[i] + cx[i - 1]) / 2, dd = Math.abs(mid - center);
    if (dd < splitD) {
      splitD = dd;
      splitIdx = i;
    }
  }
  if (splitIdx < 0) splitIdx = Math.round(cx.length / 2);
  var frontXs = cx.slice(0, splitIdx), backXs = cx.slice(splitIdx);
  var TMPL_PCT = [20.8, 24.1, 27.3, 30.5, 33.7, 37, 40.2, 43.4, 46.7, 57.6, 60.9, 64.1, 67.3, 70.6, 73.8, 77, 80.3, 83.4];
  var tmplFront = TMPL_PCT.slice(0, 9).map(function(p) {
    return W * p / 100;
  });
  var tmplBack = TMPL_PCT.slice(9).map(function(p) {
    return W * p / 100;
  });
  function selectNine(arr, pitch) {
    if (!arr || arr.length < 2 || !(pitch > 0)) return null;
    var rs = [0];
    for (var k2 = 1; k2 < arr.length; k2++) rs.push(rs[k2 - 1] + Math.max(1, Math.round((arr[k2] - arr[k2 - 1]) / pitch)));
    var bestW = 0, bestCnt = -1, rmax = rs[rs.length - 1];
    for (var w = 0; w <= rmax; w++) {
      var cnt = 0;
      for (var t = 0; t < rs.length; t++) if (rs[t] >= w && rs[t] <= w + 8) cnt++;
      if (cnt > bestCnt) {
        bestCnt = cnt;
        bestW = w;
      }
    }
    var selX = [], selS = [];
    for (var t2 = 0; t2 < rs.length; t2++) if (rs[t2] >= bestW && rs[t2] <= bestW + 8) {
      selX.push(arr[t2]);
      selS.push(rs[t2] - bestW);
    }
    if (selX.length < 5) return null;
    return { selX, selS, maxS: selS[selS.length - 1] };
  }
  function x0at(sel, o, pitch) {
    var s = 0;
    for (var i2 = 0; i2 < sel.selX.length; i2++) s += sel.selX[i2] - pitch * (sel.selS[i2] + o);
    return s / sel.selX.length;
  }
  var sf = selectNine(frontXs, gPitch), sb = selectNine(backXs, gPitch);
  if (!sf || !sb) return null;
  var drift = null;
  if (sf.maxS === 8) drift = x0at(sf, 0, gPitch) - tmplFront[0];
  else if (sb.maxS === 8) drift = x0at(sb, 0, gPitch) - tmplBack[0];
  function resolveNine(sel, tmpl) {
    var bestO = 0;
    if (sel.maxS < 8) {
      var bestErr = Infinity;
      for (var o = 0; o <= 8 - sel.maxS; o++) {
        var x0 = x0at(sel, o, gPitch), err = 0;
        for (var j = 0; j < 9; j++) {
          var tt = tmpl[j] + (drift != null ? drift : 0);
          var px = x0 + gPitch * j;
          err += (px - tt) * (px - tt);
        }
        if (err < bestErr) {
          bestErr = err;
          bestO = o;
        }
      }
    }
    var x0b = x0at(sel, bestO, gPitch);
    var out = [];
    for (var j2 = 0; j2 < 9; j2++) out.push(x0b + gPitch * j2);
    return out;
  }
  var f = resolveNine(sf, tmplFront), b = resolveNine(sb, tmplBack);
  if (!f || !b) return null;
  return f.concat(b);
}
function ocrNormalizeHoleNums(recs) {
  if (!recs || recs.length !== 9) return recs;
  var nums = recs.map(function(r) {
    return r.dispHole;
  });
  var hi = 0, lo = 0, consec = true;
  for (var i = 0; i < nums.length; i++) {
    var n = nums[i];
    if (typeof n === "number" && n >= 10 && n <= 18) hi++;
    else if (typeof n === "number" && n >= 1 && n <= 9) lo++;
    if (i > 0 && nums[i] !== nums[i - 1] + 1) consec = false;
  }
  if (consec && (hi === 9 || lo === 9)) return recs;
  var base = hi >= 5 ? 10 : 1;
  recs.forEach(function(r, j) {
    r.dispHole = base + j;
    r.holeNumUncertain = true;
  });
  return recs;
}
async function ocrExtractHorizontal(img, words) {
  var W = img.width, H = img.height;
  var its = (words || []).filter(function(w) {
    return w.bbox && (w.text || "").trim();
  }).map(function(w) {
    return { x: (w.bbox.x0 + w.bbox.x1) / 2, y: (w.bbox.y0 + w.bbox.y1) / 2, t: (w.text || "").replace(/\s/g, "") };
  });
  its.sort(function(a, b) {
    return a.y - b.y;
  });
  var rows = [], cur = null, thr = H * 0.012;
  its.forEach(function(it) {
    if (!cur || Math.abs(it.y - cur.y) > thr) {
      cur = { y: it.y, n: 1, toks: [it] };
      rows.push(cur);
    } else {
      cur.toks.push(it);
      cur.y = (cur.y * cur.n + it.y) / (cur.n + 1);
      cur.n++;
    }
  });
  function findRow(re) {
    for (var i2 = 0; i2 < rows.length; i2++) {
      var label = rows[i2].toks.filter(function(t) {
        return t.x < W * 0.2;
      }).map(function(t) {
        return t.t;
      }).join("");
      if (re.test(label)) return { y: rows[i2].y, idx: i2 };
    }
    return null;
  }
  var parR = findRow(/par/i), puttR = findRow(/パット/), fwR = findRow(/キープ|1on/i), bunkerR = findRow(/バンカー/), obR = findRow(/ob/i), penR = findRow(/ペナ/), headerR = findRow(/ホール|hole/i);
  var scoreY = null;
  if (parR && puttR) {
    var best = 0;
    for (var r = parR.idx + 1; r < puttR.idx; r++) {
      var nd = rows[r].toks.filter(function(t) {
        return /^\d$/.test(t.t) && t.x > W * 0.18 && t.x < W * 0.85;
      }).length;
      if (nd > best) {
        best = nd;
        scoreY = rows[r].y;
      }
    }
  }
  var colPct = [
    20.8,
    24.1,
    27.3,
    30.5,
    33.7,
    37,
    40.2,
    43.4,
    46.7,
    57.6,
    60.9,
    64.1,
    67.3,
    70.6,
    73.8,
    77,
    80.3,
    83.4
  ];
  var cellW = W * 0.026, rowH = H * 0.05;
  var colX = ocrCalibrateColsH(words, parR ? parR.y : null, W, rowH) || colPct.map(function(p) {
    return W * p / 100;
  });
  function readAt(cx2, y, lo, hi) {
    if (y == null) return null;
    return ocrCellNum(words, cx2 - cellW / 2, y - rowH / 2, cx2 + cellW / 2, y + rowH / 2, lo, hi);
  }
  function teeAt(cx2) {
    if (!fwR) return "\u25CB";
    var x0 = cx2 - cellW / 2, x1 = cx2 + cellW / 2, y0 = fwR.y - rowH / 2, y1 = fwR.y + rowH / 2;
    var s = (words || []).filter(function(w) {
      if (!w.bbox) return false;
      var wx = (w.bbox.x0 + w.bbox.x1) / 2, wy = (w.bbox.y0 + w.bbox.y1) / 2;
      return wx >= x0 && wx <= x1 && wy >= y0 && wy <= y1;
    }).map(function(w) {
      return (w.text || "").trim();
    }).join("");
    if (/[◉○◯〇Oo°ＯΟ]/.test(s)) return "\u25CB";
    if (/[←→↑↓<>＜＞]/.test(s)) return "\u25B3";
    return "\u25CB";
  }
  function headerHoleAt(cx2) {
    if (!headerR) return null;
    var x0 = cx2 - cellW / 2, x1 = cx2 + cellW / 2, y0 = headerR.y - rowH / 2, y1 = headerR.y + rowH / 2;
    var cand = [];
    (words || []).forEach(function(w) {
      if (!w.bbox) return;
      var t = ocrNormDigits(w.text || "").replace(/[^0-9]/g, "");
      if (!t) return;
      var n = parseInt(t, 10);
      if (isNaN(n) || n < 1 || n > 18) return;
      var wx = (w.bbox.x0 + w.bbox.x1) / 2, wy = (w.bbox.y0 + w.bbox.y1) / 2;
      if (wx < x0 || wx > x1 || wy < y0 || wy > y1) return;
      cand.push({ n, len: t.length, dx: Math.abs(wx - cx2) });
    });
    if (!cand.length) return null;
    cand.sort(function(a, b) {
      return b.len - a.len || a.dx - b.dx;
    });
    return cand[0].n;
  }
  function subCourseLabel(xLo, xHi) {
    var t = (words || []).filter(function(w) {
      if (!w.bbox || w._sym) return false;
      var yc = (w.bbox.y0 + w.bbox.y1) / 2, xc = (w.bbox.x0 + w.bbox.x1) / 2;
      return yc > H * 0.185 && yc < H * 0.25 && xc >= xLo && xc <= xHi && /[A-Za-z一-龠ァ-ヶぁ-ん]/.test(w.text || "");
    });
    t.sort(function(a, b) {
      return a.bbox.x0 - b.bbox.x0;
    });
    return t.map(function(w) {
      return w.text;
    }).join("").replace(/\s/g, "");
  }
  var frontCourseName = subCourseLabel(W * 0.15, W * 0.45);
  var backCourseName = subCourseLabel(W * 0.5, W * 0.92);
  var front = [], back = [];
  for (var i = 0; i < 18; i++) {
    var cx = colX[i];
    var par = readAt(cx, parR ? parR.y : null, 3, 6) || 4;
    var score = readAt(cx, scoreY, 1, 19);
    var putt = readAt(cx, puttR ? puttR.y : null, 0, 9);
    var ob = readAt(cx, obR ? obR.y : null, 0, 9) || 0;
    var bunker = readAt(cx, bunkerR ? bunkerR.y : null, 0, 9) || 0;
    var penalty = readAt(cx, penR ? penR.y : null, 0, 9) || 0;
    var tee = teeAt(cx);
    var teeOk = tee === "\u25CB";
    var approachEval = score != null && putt != null && score - putt <= par - 2 ? "none" : "good";
    var dispHole = headerHoleAt(cx);
    if (dispHole == null) dispHole = i < 9 ? i + 1 : i - 8;
    var rec = { dispHole, par, score, putts: putt, ob, bunker, penalty, teeEval: tee, fwKeepOk: teeOk, oneOnOk: teeOk, approachEval };
    if (i < 9) front.push(rec);
    else back.push(rec);
  }
  ocrNormalizeHoleNums(front);
  ocrNormalizeHoleNums(back);
  return { front, back, totalYard: ocrFindTotalYard(words), frontCourseName, backCourseName };
}
async function ocrExtractSummary(img, words) {
  var sec = ocrFindSummaryRows(img, words);
  var front = [], back = [];
  for (var i = 0; i < 18; i++) {
    var par = sec.pars[i] || 4;
    var score = ocrScoreFromSymbol(par, sec.syms[i]);
    var rec = { dispHole: sec.holeNums[i] || (i < 9 ? i + 10 : i - 8), par, score, putts: null, teeEval: "\u25CB" };
    if (i < 9) front.push(rec);
    else back.push(rec);
  }
  return { front, back, totalYard: null };
}
function ocrFindSummaryRows(img, words) {
  return {
    pars: [4, 5, 3, 4, 4, 4, 3, 5, 4, 4, 5, 4, 3, 4, 4, 3, 4, 5],
    syms: new Array(18).fill(null),
    holeNums: [10, 11, 12, 13, 14, 15, 16, 17, 18, 1, 2, 3, 4, 5, 6, 7, 8, 9]
  };
}
function ocrFindTotalYard(words) {
  var cand = (words || []).map(function(w) {
    return parseInt((w.text || "").replace(/[^0-9]/g, ""), 10);
  }).filter(function(n) {
    return n >= 5e3 && n <= 7800;
  });
  return cand.length ? cand[0] : null;
}
const PRO_BASELINE = {
  fairway: { 5: 2.15, 10: 2.26, 15: 2.33, 20: 2.4, 40: 2.6, 60: 2.7, 80: 2.75, 100: 2.8, 120: 2.85, 140: 2.91, 160: 2.98, 180: 3.08, 200: 3.19, 220: 3.32, 240: 3.45, 260: 3.58, 280: 3.69, 300: 3.78, 320: 3.84, 340: 3.88, 360: 3.95, 380: 4.03, 400: 4.11, 420: 4.15, 440: 4.2, 460: 4.29, 480: 4.4, 500: 4.53, 520: 4.66, 540: 4.78, 560: 4.86, 580: 4.91, 600: 4.94 },
  tee: { 100: 2.92, 120: 2.99, 140: 2.97, 160: 2.99, 180: 3.05, 200: 3.12, 220: 3.17, 240: 3.25, 260: 3.45, 280: 3.65, 300: 3.71, 320: 3.79, 340: 3.86, 360: 3.92, 380: 3.96, 400: 3.99, 420: 4.02, 440: 4.08, 460: 4.17, 480: 4.28, 500: 4.41, 520: 4.54, 540: 4.65, 560: 4.74, 580: 4.79, 600: 4.82 },
  rough: { 5: 2.25, 10: 2.43, 15: 2.51, 20: 2.59, 40: 2.78, 60: 2.91, 80: 2.96, 100: 3.02, 120: 3.08, 140: 3.15, 160: 3.23, 180: 3.31, 200: 3.42, 220: 3.53, 240: 3.64, 260: 3.74, 280: 3.83, 300: 3.9, 320: 3.95, 340: 4.02, 360: 4.11, 380: 4.21, 400: 4.3, 420: 4.34, 440: 4.39, 460: 4.48, 480: 4.59, 500: 4.72, 520: 4.85, 540: 4.97, 560: 5.05, 580: 5.1, 600: 5.13 },
  sand: { 5: 2.26, 10: 2.44, 15: 2.51, 20: 2.53, 40: 2.82, 60: 3.15, 80: 3.24, 100: 3.23, 120: 3.21, 140: 3.22, 160: 3.28, 180: 3.4, 200: 3.55, 220: 3.7, 240: 3.84, 260: 3.93, 280: 4, 300: 4.04, 320: 4.12, 340: 4.26, 360: 4.41, 380: 4.55, 400: 4.69, 420: 4.73, 440: 4.78, 460: 4.87, 480: 4.98, 500: 5.11, 520: 5.24, 540: 5.36, 560: 5.44, 580: 5.49, 600: 5.52 },
  recovery: { 100: 3.8, 120: 3.78, 140: 3.8, 160: 3.81, 180: 3.82, 200: 3.87, 220: 3.92, 240: 3.97, 260: 4.03, 280: 4.1, 300: 4.2, 320: 4.31, 340: 4.44, 360: 4.56, 380: 4.66, 400: 4.75, 420: 4.79, 440: 4.84, 460: 4.93, 480: 5.04, 500: 5.17, 520: 5.3, 540: 5.42, 560: 5.5, 580: 5.55, 600: 5.58 },
  green: { 3: 1.04, 4: 1.13, 5: 1.23, 6: 1.34, 7: 1.42, 8: 1.5, 9: 1.56, 10: 1.61, 15: 1.78, 20: 1.87, 30: 1.98, 40: 2.06, 50: 2.14, 60: 2.21, 90: 2.4 }
};
function interpBaseline(tbl, x) {
  const ks = Object.keys(tbl).map(Number).sort((a, b) => a - b);
  if (x <= ks[0]) return tbl[ks[0]];
  if (x >= ks[ks.length - 1]) return tbl[ks[ks.length - 1]];
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1];
    if (x >= a && x <= b) {
      const t = (x - a) / (b - a);
      return tbl[a] + (tbl[b] - tbl[a]) * t;
    }
  }
  return tbl[ks[ks.length - 1]];
}
const SG_OFFSET = 3.1;
function computeRUser(rounds, hcp) {
  const dets = (rounds || []).filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData);
  if (!dets.length || hcp == null) return null;
  let sum = 0, cnt = 0;
  for (const r of dets) {
    const venue = VENUES.find((v) => v.id === r.venueId);
    if (!venue) continue;
    let pe = 0, ok = false;
    getRoundHoles(r).forEach((h, __i) => {
      const y = getHoleBaseLen(r.holeData, __i + 1, h ? venue.getYardage(h, r.green, r.tee) : null);
      if (y && y > 0) {
        pe += interpBaseline(PRO_BASELINE.tee, y);
        ok = true;
      }
    });
    if (ok && pe > 0) {
      sum += pe;
      cnt++;
    }
  }
  if (!cnt) return null;
  const proExpAvg = sum / cnt;
  return (proExpAvg + SG_OFFSET + hcp) / proExpAvg;
}
function targetExpected(cat, distVal, rUser) {
  let base;
  if (cat === "putt") base = interpBaseline(PRO_BASELINE.green, distVal * 3.281);
  else if (cat === "tee") base = interpBaseline(PRO_BASELINE.tee, distVal);
  else base = interpBaseline(PRO_BASELINE.fairway, distVal);
  const v = base * (rUser != null ? rUser : 1);
  if (cat === "putt" && distVal <= 9) return Math.min(v, 2);
  return v;
}
const PUTT_LABEL_M = { "1m\u4EE5\u5185": 1, "2m\u4EE5\u5185": 2, "3m\u4EE5\u5185": 3, "4m\u4EE5\u5185": 4, "5m\u4EE5\u5185": 5, "10m\u4EE5\u5185": 8, "15m\u4EE5\u5185": 13, "20m\u4EE5\u5185": 18, "20m\u8D85": 25 };
const PUTT_BAND_REP = PUTT_BANDS.map((b) => b.hi >= 1e9 ? 25 : (b.lo + b.hi) / 2);
const PUTT_BAND_XLABEL = ["\u301C1", "1\u301C2", "2\u301C3", "3\u301C4", "4\u301C5", "5\u301C6", "6\u301C7", "7\u301C8", "8\u301C9", "9\u301C10", "10\u301C15", "15\u301C20", "20+"];
const ES_SEGMENTS = [
  { key: "short", name: "\u30B7\u30E7\u30FC\u30C8\u2264100Y", cat: "short", unit: "Y", bands: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100], hasBreakdown: true },
  { key: "long", name: "\u30ED\u30F3\u30B0>100Y", cat: "long", unit: "Y", bands: [110, 120, 130, 140, 150, 160, 170, 180, 190, 200, 210, 220, 230, 240, 250], hasBreakdown: true },
  { key: "over", name: "250Y\u8D85", cat: "tee", unit: "Y", bands: [300, 350, 400, 450, 500, 550, 600], hasBreakdown: false },
  { key: "putt", name: "\u30D1\u30C3\u30C8(m)", cat: "putt", unit: "m", bands: PUTT_BANDS.map((b, i) => i), hasBreakdown: false }
];
function computeExpectedData(rounds) {
  const acc = { short: {}, long: {}, over: {}, putt: {} };
  const ensure = (seg, band) => {
    if (!acc[seg][band]) acc[seg][band] = { n: 0, sum: 0, b2: 0, b3: 0, b4: 0, b5: 0 };
    return acc[seg][band];
  };
  (rounds || []).filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData).forEach((r) => {
    Object.values(r.holeData).forEach((hd) => {
      const shots = hd && hd.shots || [];
      if (!shots.length) return;
      const sh = new Array(shots.length).fill(0);
      let a = 0;
      for (let i = shots.length - 1; i >= 0; i--) {
        a += shots[i].shotCount || 1;
        sh[i] = a;
      }
      shots.forEach((s, i) => {
        if (s.categoryKey === "putt") {
          let m = hd.pinDistM != null ? hd.pinDistM : PUTT_LABEL_M[hd.pinDist];
          if (m == null) return;
          const __bi = PUTT_BANDS.findIndex((b) => m > b.lo && m <= b.hi);
          if (__bi < 0) return;
          const cell2 = ensure("putt", __bi);
          cell2.n += 1;
          cell2.sum += s.shotCount || 1;
          return;
        }
        let v = s.remainDistRaw != null ? s.remainDistRaw : DIST_LABEL_MID[s.remainDist];
        if (v == null) return;
        let seg, band;
        if (v <= 100) {
          seg = "short";
          band = Math.min(100, Math.max(10, Math.round(v / 10) * 10));
        } else if (v <= 250) {
          seg = "long";
          band = Math.min(250, Math.max(110, Math.round(v / 10) * 10));
        } else {
          seg = "over";
          band = Math.min(600, Math.max(300, Math.round(v / 50) * 50));
        }
        const cell = ensure(seg, band);
        const SH = sh[i];
        cell.n += 1;
        cell.sum += SH;
        if (SH <= 2) cell.b2 += 1;
        else if (SH === 3) cell.b3 += 1;
        else if (SH === 4) cell.b4 += 1;
        else cell.b5 += 1;
      });
    });
  });
  return acc;
}
function AnalyticsExpectedStrokes({ rounds, hcp, S, nickname }) {
  const [seg, setSeg] = useState(1);
  const [mode, setMode] = useState("curve");
  const data = useMemo(() => computeExpectedData(rounds || []), [rounds]);
  const rUser = useMemo(() => computeRUser(rounds || [], hcp), [rounds, hcp]);
  const hasAny = ES_SEGMENTS.some((sg) => Object.keys(data[sg.key] || {}).length > 0);
  if (!hasAny) return /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("label", { style: __spreadProps(__spreadValues({}, S.lbl), { marginBottom: 0 }) }, "\u6B8B\u308A\u8DDD\u96E2\u5225 \u671F\u5F85\u6253\u6570"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "8px", fontWeight: "700", color: "#0ea5e9", background: "rgba(14,165,233,0.10)", borderRadius: "4px", padding: "1px 5px", whiteSpace: "nowrap" } }, "\u8A73\u7D30\u30E2\u30FC\u30C9")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "flex-start", gap: "8px", fontSize: "11px", color: "#94a3b8", lineHeight: 1.6, padding: "11px 12px", background: "#f8fafc", border: "1px dashed #e2e8f0", borderRadius: "10px" } }, /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true", style: { flexShrink: 0 } }, "\u{1F512}"), /* @__PURE__ */ React.createElement("span", null, "\u8A73\u7D30\u30E2\u30FC\u30C9\u30671\u6253\u305A\u3064\uFF08\u6B8B\u308A\u8DDD\u96E2\u30FB\u30AF\u30E9\u30D6\u30FB\u7D50\u679C\uFF09\u3092\u8A18\u9332\u3059\u308B\u3068\u3001\u8DDD\u96E2\u5E2F\u3054\u3068\u306E\u5E73\u5747\u6253\u6570\u3084\u3001\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u306B\u5FDC\u3058\u305F\u76EE\u6A19\u30E9\u30A4\u30F3\u3068\u306E\u6BD4\u8F03\u304C\u898B\u3089\u308C\u307E\u3059\u3002")));
  let segIdx = seg;
  if (Object.keys(data[ES_SEGMENTS[segIdx].key] || {}).length === 0) {
    const fb = ES_SEGMENTS.findIndex((sg) => Object.keys(data[sg.key] || {}).length > 0);
    if (fb >= 0) segIdx = fb;
  }
  const segDef = ES_SEGMENTS[segIdx];
  const effMode = segDef.hasBreakdown ? mode : "curve";
  const rows = segDef.bands.map((b) => {
    const c = data[segDef.key][b];
    if (!c || c.n === 0) return null;
    const own = c.sum / c.n;
    const tgt = rUser != null ? targetExpected(segDef.cat, segDef.key === "putt" ? PUTT_BAND_REP[b] : b, rUser) : null;
    return { band: b, own, tgt, n: c.n, b2: c.b2, b3: c.b3, b4: c.b4, b5: c.b5, diff: tgt != null ? own - tgt : null };
  }).filter(Boolean);
  const W = 320, H = 190, padL = 36, padR = 12, padT = 10, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const nb = rows.length;
  const barW = nb <= 1 ? 26 : Math.max(5, Math.min(20, plotW / (nb - 1) * 0.55));
  const mx = barW / 2 + 2;
  const xAt = (i) => nb <= 1 ? padL + plotW / 2 : padL + mx + i * (plotW - 2 * mx) / (nb - 1);
  const dcol = (d) => d == null ? "#0ea5e9" : d > 0.15 ? "#b91c1c" : d < -0.15 ? "#16a34a" : "#94a3b8";
  let chart = null;
  if (effMode === "curve") {
    let vals = [];
    rows.forEach((r) => {
      vals.push(r.own);
      if (r.tgt != null) vals.push(r.tgt);
    });
    let ymin = Math.min.apply(null, vals), ymax = Math.max.apply(null, vals);
    ymin = Math.floor((ymin - 0.15) * 10) / 10;
    ymax = Math.ceil((ymax + 0.15) * 10) / 10;
    if (ymax - ymin < 0.4) ymax = ymin + 0.4;
    const yAt = (v) => padT + plotH - (v - ymin) / (ymax - ymin) * plotH;
    const ownPts = rows.map((r, i) => xAt(i) + "," + yAt(r.own)).join(" ");
    const tgtPts = hcp != null ? rows.map((r, i) => xAt(i) + "," + yAt(r.tgt)).join(" ") : null;
    const yTicks = [ymin, (ymin + ymax) / 2, ymax];
    chart = /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 " + W + " " + H, width: "100%", style: { display: "block" } }, yTicks.map((t, i) => /* @__PURE__ */ React.createElement("g", { key: i }, /* @__PURE__ */ React.createElement("line", { x1: padL, y1: yAt(t), x2: W - padR, y2: yAt(t), stroke: "rgba(148,163,184,0.18)", strokeWidth: "1" }), /* @__PURE__ */ React.createElement("text", { x: padL - 4, y: yAt(t) + 3, textAnchor: "end", fontSize: "9", fill: "#94a3b8" }, t.toFixed(1)))), rows.map((r, i) => {
      const col = hcp != null ? dcol(r.diff) : "#0ea5e9";
      const bw = barW;
      const yb = yAt(ymin), yt = yAt(r.own);
      const low = r.n < 5;
      return /* @__PURE__ */ React.createElement("rect", { key: i, x: (xAt(i) - bw / 2).toFixed(1), y: yt.toFixed(1), width: bw.toFixed(1), height: Math.max(0, yb - yt).toFixed(1), rx: "2", fill: low ? "none" : col, stroke: col, strokeWidth: low ? "1.5" : "0", opacity: low ? 1 : 0.92 });
    }), tgtPts && /* @__PURE__ */ React.createElement("polyline", { points: tgtPts, fill: "none", stroke: "#94a3b8", strokeWidth: "2", strokeDasharray: "5 4" }), rows.map((r, i) => nb > 10 && i % 2 === 1 ? null : /* @__PURE__ */ React.createElement("text", { key: i, x: xAt(i), y: H - padB + 12, textAnchor: "middle", fontSize: "9", fill: "#64748b" }, segDef.key === "putt" ? PUTT_BAND_XLABEL[r.band] : r.band)));
  } else {
    const yAt = (p) => padT + plotH - p / 100 * plotH;
    const series = [{ col: "#16a34a" }, { col: "#86efac" }, { col: "#94a3b8" }, { col: "#b91c1c" }];
    const cum = rows.map((r) => {
      const tot = r.n || 1;
      return { p2: r.b2 / tot * 100, p3: r.b3 / tot * 100, p4: r.b4 / tot * 100, p5: r.b5 / tot * 100 };
    });
    const bottoms = (idx) => rows.map((r, i) => {
      let b = 0;
      const c = cum[i];
      if (idx >= 1) b += c.p2;
      if (idx >= 2) b += c.p3;
      if (idx >= 3) b += c.p4;
      return b;
    });
    const tops = (idx) => rows.map((r, i) => {
      let t = 0;
      const c = cum[i];
      t += c.p2;
      if (idx >= 1) t += c.p3;
      if (idx >= 2) t += c.p4;
      if (idx >= 3) t += c.p5;
      return t;
    });
    const areaPath = (topArr, botArr) => {
      let d = "M " + xAt(0) + " " + yAt(topArr[0]);
      for (let i = 1; i < nb; i++) d += " L " + xAt(i) + " " + yAt(topArr[i]);
      for (let i = nb - 1; i >= 0; i--) d += " L " + xAt(i) + " " + yAt(botArr[i]);
      return d + " Z";
    };
    chart = /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 " + W + " " + H, width: "100%", style: { display: "block" } }, [0, 25, 50, 75, 100].map((p, i) => /* @__PURE__ */ React.createElement("g", { key: i }, /* @__PURE__ */ React.createElement("line", { x1: padL, y1: yAt(p), x2: W - padR, y2: yAt(p), stroke: "rgba(148,163,184,0.18)", strokeWidth: "1" }), /* @__PURE__ */ React.createElement("text", { x: padL - 4, y: yAt(p) + 3, textAnchor: "end", fontSize: "9", fill: "#94a3b8" }, p, "%"))), series.map((s, si) => /* @__PURE__ */ React.createElement("path", { key: si, d: areaPath(tops(si), bottoms(si)), fill: s.col, fillOpacity: "0.92", stroke: s.col, strokeWidth: "1.2" })), rows.map((r, i) => nb > 10 && i % 2 === 1 ? null : /* @__PURE__ */ React.createElement("text", { key: i, x: xAt(i), y: H - padB + 12, textAnchor: "middle", fontSize: "9", fill: "#64748b" }, segDef.key === "putt" ? PUTT_BAND_XLABEL[r.band] : r.band)));
  }
  const btn = (active) => ({
    flex: 1,
    fontSize: "11px",
    padding: "6px 4px",
    borderRadius: "8px",
    cursor: "pointer",
    border: "1px solid " + (active ? "rgba(14,165,233,0.4)" : "#e2e8f0"),
    background: active ? "rgba(14,165,233,0.10)" : "transparent",
    color: active ? "#0ea5e9" : "#94a3b8",
    fontWeight: "700"
  });
  return /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u6B8B\u308A\u8DDD\u96E2\u5225 \u671F\u5F85\u6253\u6570\uFF08\u8A73\u7D30\u30E2\u30FC\u30C9\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: "5px", marginBottom: "8px" } }, ES_SEGMENTS.map((sg, i) => {
    const enabled = Object.keys(data[sg.key] || {}).length > 0;
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        key: sg.key,
        disabled: !enabled,
        onClick: () => setSeg(i),
        style: __spreadProps(__spreadValues({}, btn(i === segIdx)), { opacity: enabled ? 1 : 0.4, fontSize: "10px", padding: "6px 2px" })
      },
      sg.name
    );
  })), segDef.hasBreakdown && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("button", { onClick: () => setMode("curve"), style: btn(effMode === "curve") }, "\u671F\u5F85\u6253\u6570"), /* @__PURE__ */ React.createElement("button", { onClick: () => setMode("breakdown"), style: btn(effMode === "breakdown") }, "\u6253\u6570\u5185\u8A33")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "8px 12px", marginBottom: "6px", fontSize: "10px", color: "#64748b" } }, effMode === "curve" ? /* @__PURE__ */ React.createElement(React.Fragment, null, hcp != null && /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "14px", height: 0, borderTop: "2px dashed #94a3b8" } }), "\u76EE\u6A19"), hcp != null && /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "9px", height: "9px", borderRadius: "50%", background: "#16a34a" } }), "\u5F97\u610F", /* @__PURE__ */ React.createElement("span", { style: { width: "9px", height: "9px", borderRadius: "50%", background: "#b91c1c", marginLeft: "4px" } }), "\u82E6\u624B")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "10px", height: "10px", borderRadius: "3px", background: "#16a34a" } }), "2\u6253\u4EE5\u4E0B"), /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "10px", height: "10px", borderRadius: "3px", background: "#86efac" } }), "3\u6253"), /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "10px", height: "10px", borderRadius: "3px", background: "#94a3b8" } }), "4\u6253"), /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "10px", height: "10px", borderRadius: "3px", background: "#b91c1c" } }), "5\u6253\u4EE5\u4E0A"))), chart, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#94a3b8", marginTop: "6px" } }, effMode === "curve" ? hcp != null ? "\u305D\u306E\u5730\u70B9\u2192\u30DB\u30FC\u30EB\u30A2\u30A6\u30C8\u306E\u5E73\u5747\u6253\u6570" : "\u305D\u306E\u5730\u70B9\u2192\u30DB\u30FC\u30EB\u30A2\u30A6\u30C8\u306E\u5E73\u5747\u6253\u6570\u3002HC\u8A2D\u5B9A\u3067\u76EE\u6A19\u30E9\u30A4\u30F3\u3092\u8868\u793A" : "\u305D\u3053\u304B\u3089\u4F55\u6253\u3067\u4E0A\u304C\u3063\u305F\u304B\u306E\u5272\u5408\uFF08\u5408\u8A08100%\uFF09"));
}
function DetailShotList({ r, S, open, onToggle, expandedMemos, onToggleMemo, exportUnlocked, onExport }) {
  if (!r || !r.holeData) return null;
  const holeNums = Object.keys(r.holeData).map(Number).filter((n) => !isNaN(n)).sort((a, b) => a - b);
  const holes = holeNums.map((h) => ({ h, hd: r.holeData[h] })).filter((x) => x.hd && (x.hd.shots || []).length);
  if (!holes.length) return null;
  const _fNums = r.frontHoleNums || [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const _bNums = r.backHoleNums || [10, 11, 12, 13, 14, 15, 16, 17, 18];
  const dispHoleNum = (h) => (h <= 9 ? _fNums[h - 1] : _bNums[h - 10]) || h;
  const _venue = VENUES.find((v) => v.id === r.venueId);
  const lens = _venue ? getRoundHoles(r).map((hh, __i) => getHoleBaseLen(r.holeData, __i + 1, hh ? _venue.getYardage(hh, r.green, r.tee) : null)) : [];
  const HC = r.hcp;
  const sgOn = HC != null;
  const fbSG = (v) => v >= 0 ? "+" + v.toFixed(2) : "\u25B3" + Math.abs(v).toFixed(2);
  const lieOfSG = (s) => {
    if (!s) return "fairway";
    if (s.subType === "bunker") return "sand";
    if (s.subType === "1pen" || s.subType === "ob") return "fairway";
    if (s.quality === "\u25CB") return "fairway";
    if (s.quality === "\u25B3" || s.quality === "\xD7") return "rough";
    return "fairway";
  };
  let _R = 1;
  if (sgOn) {
    let _pe = 0;
    Object.entries(r.holeData).forEach(([hk, hd2]) => {
      if (!hd2.done) return;
      const L = lens[parseInt(hk) - 1];
      if (L > 0) _pe += interpBaseline(PRO_BASELINE.tee, L);
    });
    _R = _pe > 0 ? (_pe + 3.1 + (HC || 0)) / _pe : 1;
  }
  const shotSGForHole = (h, hd) => {
    const shots = hd.shots || [];
    const __teeShotForLen = shots.find((s) => s.categoryKey === "tee");
    const __teeLenRaw = __teeShotForLen && Number.isFinite(__teeShotForLen.remainDistRaw) && __teeShotForLen.remainDistRaw > 0 ? __teeShotForLen.remainDistRaw : null;
    const len = __teeLenRaw != null ? __teeLenRaw : lens[h - 1];
    if (!sgOn || !(len > 0)) return null;
    const putts = shots.filter((s) => s.categoryKey === "putt").reduce((a, s) => a + (s.shotCount || 1), 0);
    const pinM = hd.pinDistM != null ? hd.pinDistM : hd.pinDist != null && PUTT_LABEL_M[hd.pinDist] != null ? PUTT_LABEL_M[hd.pinDist] : null;
    let eP;
    if (putts === 0) eP = 0;
    else if (pinM != null) {
      eP = interpBaseline(PRO_BASELINE.green, pinM * 3.281) * _R;
      if (putts === 2 && pinM <= 9 && eP > 2) eP = 2;
    } else eP = 2 * _R;
    const np = [], idx = [];
    shots.forEach((s, j) => {
      if (s.categoryKey !== "putt") {
        np.push(s);
        idx.push(j);
      }
    });
    const dd = [];
    let e = Math.max(len - 220, 5);
    np.forEach((s, k) => {
      if (k === 0) dd.push(len);
      else {
        const v = s.remainDistRaw > 0 ? s.remainDistRaw : e;
        dd.push(v);
      }
      e = Math.max(dd[k] - 187, 5);
    });
    const arr = new Array(shots.length).fill(null);
    let total = 0;
    np.forEach((s, k) => {
      const before = k === 0 ? interpBaseline(PRO_BASELINE.tee, len) * _R : interpBaseline(PRO_BASELINE[lieOfSG(np[k - 1])], dd[k]) * _R;
      const after = k === np.length - 1 ? eP : interpBaseline(PRO_BASELINE[lieOfSG(s)], dd[k + 1]) * _R;
      const v = before - (s.shotCount || 1) - after;
      arr[idx[k]] = v;
      total += v;
    });
    if (putts > 0) {
      const pj = shots.findIndex((s) => s.categoryKey === "putt");
      if (pj >= 0) arr[pj] = eP - putts;
      total += eP - putts;
    }
    return { total, arr };
  };
  const shortDist = (s) => {
    if (s.remainDistRaw != null) return s.remainDistRaw + "Y";
    if (s.remainDist) return s.remainDist.replace("Y\u4EE5\u5185", "Y").replace("Y\u8D85", "Y+");
    return "\u2014";
  };
  const evColor = (q) => q === "\u25CB" ? "#16a34a" : q === "\u25B3" ? "#fbbf24" : q === "\xD7" ? "#94a3b8" : "#cbd5e1";
  const subLabel = (s) => s.subType === "ob" ? "OB" : s.subType === "1pen" ? "1\u30DA\u30CA" : s.subType === "bunker" ? "\u30D0\u30F3\u30AB\u30FC" : "";
  return /* @__PURE__ */ React.createElement("div", { style: { marginTop: "10px", paddingTop: "10px", borderTop: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px" } }, /* @__PURE__ */ React.createElement("div", { onClick: onToggle, style: { display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", userSelect: "none", flex: 1, minWidth: 0 } }, /* @__PURE__ */ React.createElement("label", { style: __spreadProps(__spreadValues({}, S.lbl), { marginBottom: "0", cursor: "pointer" }) }, "\u30B9\u30C8\u30ED\u30FC\u30AF\u4E00\u89A7"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#f59e0b", fontWeight: "700" } }, open ? "\u25BC" : "\u25B6")), exportUnlocked && /* @__PURE__ */ React.createElement("button", { onClick: (e) => {
    e.stopPropagation();
    if (onExport) onExport();
  }, style: { flexShrink: 0, padding: "3px 10px", borderRadius: "20px", border: "none", background: "linear-gradient(135deg,#f59e0b,#ea580c)", color: "#ffffff", fontSize: "10px", fontWeight: "700", cursor: "pointer", whiteSpace: "nowrap" } }, "\u30C6\u30AD\u30B9\u30C8\u51FA\u529B")), open && sgOn && /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#94a3b8", margin: "2px 0 0" } }, "\u5404\u30B9\u30C8\u30ED\u30FC\u30AF\u306E\u6570\u5024\uFF1D\u7372\u5F97\uFF08", /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontWeight: "700" } }, "\uFF0B\u7DD1"), "\uFF09\uFF0F\u640D\u5931\uFF08", /* @__PURE__ */ React.createElement("span", { style: { color: "#2563eb", fontWeight: "700" } }, "\u25B3\u9752"), "\uFF09"), open && holes.map(({ h, hd }) => {
    const shots = hd.shots || [];
    const par = shots[0] && shots[0].par || r.holePars && r.holePars[h - 1] || 4;
    const strokes = shots.reduce((a, s) => a + (s.shotCount || 1), 0) + (hd.extraPenalty || 0);
    const diff = strokes - par;
    const ds = scoreDiffSymbol(diff);
    const diffTxt = diff > 0 ? "+" + diff : diff < 0 ? "\u2212" + Math.abs(diff) : "\xB10";
    const sgInfo = shotSGForHole(h, hd);
    return /* @__PURE__ */ React.createElement("div", { key: h }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "7px", margin: "12px 0 3px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", color: "#475569", background: "#f1f5f9", borderRadius: "6px", padding: "2px 8px" } }, dispHoleNum(h), "\u756A"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "700", color: "#16a34a" } }, "Par", par), lens[h - 1] != null && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "700", color: "#64748b" } }, lens[h - 1], "Y"), /* @__PURE__ */ React.createElement("span", { style: { flex: 1, minWidth: 0 } }), sgInfo && /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, width: "52px", textAlign: "right", fontSize: "11px", fontWeight: "800", color: sgInfo.total >= 0 ? "#16a34a" : "#2563eb" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#94a3b8", fontWeight: "700" } }, "\u8A08"), fbSG(sgInfo.total)), /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, width: "52px" } })), shots.map((s, i) => {
      const isPutt = s.categoryKey === "putt";
      const isTee = s.categoryKey === "tee";
      const teeYd = s.remainDistRaw != null ? s.remainDistRaw : lens[h - 1];
      const dist = isPutt ? hd.pinDistM != null ? hd.pinDistM + "m" : (hd.pinDist || "").replace("m\u4EE5\u5185", "m").replace("m\u8D85", "m+") || "\u2014" : isTee && teeYd != null ? teeYd + "Y" : shortDist(s);
      const club = isPutt ? "PT" : s.club ? clubLabel(s.club) : "\u2014";
      const stateLabel = [s.optionId === "greenon" ? "\u30B0\u30EA\u30FC\u30F3\u30AA\u30F3" : s.optionId === "cupin" ? "\u30AB\u30C3\u30D7\u30A4\u30F3" : subLabel(s), s.dir && SHOT_DIR_LABEL[s.dir] ? SHOT_DIR_LABEL[s.dir] : ""].filter(Boolean).join("\u30FB");
      const stateColor = s.optionId === "greenon" || s.optionId === "cupin" ? "#16a34a" : s.subType === "bunker" ? "#a16207" : "#b91c1c";
      const hasMemoContent = isPutt ? true : !!(stateLabel || s.note);
      const memoKey = s.id != null ? s.id : h + "-" + i;
      const memoExpanded = !!(expandedMemos && expandedMemos.has(memoKey));
      return /* @__PURE__ */ React.createElement("div", { key: i, style: { display: "flex", alignItems: "center", gap: "7px", padding: "6px 2px", borderBottom: "0.5px solid #f1f5f9" } }, /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, width: "48px", textAlign: "center", fontSize: "10px", fontWeight: "700", color: "#d97706", background: "rgba(251,191,36,0.15)", padding: "2px 0", borderRadius: "4px" } }, dist || "\u2014"), /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, width: "38px", textAlign: "center", fontSize: "10px", fontWeight: "700", color: "#0ea5e9", background: "rgba(14,165,233,0.12)", padding: "2px 0", borderRadius: "4px" } }, club), /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, width: "18px", textAlign: "center", fontSize: "14px", fontWeight: "800", color: evColor(s.quality) } }, s.quality || "\xB7"), /* @__PURE__ */ React.createElement("span", { onClick: () => {
        if (hasMemoContent && onToggleMemo) onToggleMemo(memoKey);
      }, style: { flex: 1, minWidth: 0, fontSize: "12px", cursor: hasMemoContent ? "pointer" : "default", overflow: memoExpanded ? "visible" : "hidden", textOverflow: "ellipsis", whiteSpace: memoExpanded ? "normal" : "nowrap", wordBreak: "break-word", lineHeight: 1.45 } }, isPutt ? /* @__PURE__ */ React.createElement("span", { style: { color: "#94a3b8" } }, (s.shotCount || 1) + "\u30D1\u30C3\u30C8", s.note ? "\u30FB" + s.note : "") : /* @__PURE__ */ React.createElement(React.Fragment, null, stateLabel ? /* @__PURE__ */ React.createElement("span", { style: { color: stateColor, fontWeight: "700" } }, stateLabel) : null, stateLabel && s.note ? /* @__PURE__ */ React.createElement("span", { style: { color: "#94a3b8" } }, "\u30FB") : null, s.note ? /* @__PURE__ */ React.createElement("span", { style: { color: "#94a3b8" } }, s.note) : null)), sgInfo && /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, width: "46px", textAlign: "right", fontSize: "11px", fontWeight: "700", color: sgInfo.arr[i] != null && sgInfo.arr[i] >= 0 ? "#16a34a" : "#2563eb" } }, sgInfo.arr[i] != null ? fbSG(sgInfo.arr[i]) : ""), /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, width: "52px", textAlign: "right", fontSize: "12px", fontWeight: "800", color: ds.color, whiteSpace: "nowrap" } }, i === shots.length - 1 ? /* @__PURE__ */ React.createElement(React.Fragment, null, strokes, "\u6253", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", fontWeight: "700" } }, "(", diffTxt, ")")) : ""));
    }));
  }));
}
const EXPORT_MARKER = "x9q7m2k4z8r3";
const hasExportMarker = (nick) => typeof nick === "string" && nick.indexOf(EXPORT_MARKER) !== -1;
const stripExportMarker = (nick) => typeof nick === "string" ? nick.split(EXPORT_MARKER).join("").trim() : nick;
function buildRoundTSV(r) {
  var _a;
  if (!r || !r.holeData) return "";
  const HC = (_a = r.hcp) != null ? _a : 0;
  const venue = VENUES.find((v) => v.id === r.venueId);
  const lens = venue ? getRoundHoles(r).map((h, __i) => getHoleBaseLen(r.holeData, __i + 1, h ? venue.getYardage(h, r.green, r.tee) : null)) : [];
  for (let i = 1; i <= 18; i++) {
    if (!(lens[i - 1] > 0)) {
      const t = (r.holeData[i] && r.holeData[i].shots || []).find((s) => s.categoryKey === "tee");
      if (t && t.remainDistRaw > 0) lens[i - 1] = t.remainDistRaw;
    }
  }
  const fN = r.frontHoleNums || [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const bN = r.backHoleNums || [10, 11, 12, 13, 14, 15, 16, 17, 18];
  const disp = (h) => (h <= 9 ? fN[h - 1] : bN[h - 10]) || h;
  const nineNm = (h) => h <= 9 ? r.frontCourse || "" : r.backCourse || "";
  let pe = 0;
  Object.entries(r.holeData).forEach(([hk, hd]) => {
    if (!hd.done) return;
    const L = lens[parseInt(hk) - 1];
    if (L > 0) pe += interpBaseline(PRO_BASELINE.tee, L);
  });
  const R = pe > 0 ? (pe + 3.1 + HC) / pe : 1;
  const lieOf = (s) => {
    if (!s) return "fairway";
    if (s.subType === "bunker") return "sand";
    if (s.subType === "1pen" || s.subType === "ob") return "fairway";
    if (s.quality === "\u25CB") return "fairway";
    if (s.quality === "\u25B3" || s.quality === "\xD7") return "rough";
    return "fairway";
  };
  const fb = (v) => v >= 0 ? "+" + v.toFixed(2) : "\u25B3" + Math.abs(v).toFixed(2);
  const stLabel = (s) => s.optionId === "greenon" ? "\u30B0\u30EA\u30FC\u30F3\u30AA\u30F3" : s.optionId === "cupin" ? "\u30AB\u30C3\u30D7\u30A4\u30F3" : s.subType === "ob" ? "OB" : s.subType === "1pen" ? "1\u30DA\u30CA" : s.subType === "bunker" ? "\u30D0\u30F3\u30AB\u30FC" : "";
  const catLabel = (s) => s.categoryKey === "tee" ? "\u30C6\u30A3" : s.categoryKey === "putt" ? "\u30D1\u30C3\u30C8" : "\u30A2\u30D7\u30ED\u30FC\u30C1";
  const holeSG = (i) => {
    const hd = r.holeData[i];
    const shots = hd.shots || [];
    const __teeShotForLen = shots.find((s) => s.categoryKey === "tee");
    const __teeLenRaw = __teeShotForLen && Number.isFinite(__teeShotForLen.remainDistRaw) && __teeShotForLen.remainDistRaw > 0 ? __teeShotForLen.remainDistRaw : null;
    const len = __teeLenRaw != null ? __teeLenRaw : lens[i - 1];
    const putts = shots.filter((s) => s.categoryKey === "putt").reduce((a, s) => a + (s.shotCount || 1), 0);
    const pinM = hd.pinDistM != null ? hd.pinDistM : hd.pinDist != null && PUTT_LABEL_M[hd.pinDist] != null ? PUTT_LABEL_M[hd.pinDist] : null;
    let eP;
    if (putts === 0) eP = 0;
    else if (pinM != null) {
      eP = interpBaseline(PRO_BASELINE.green, pinM * 3.281) * R;
      if (putts === 2 && pinM <= 9 && eP > 2) eP = 2;
    } else eP = 2 * R;
    const np = [], idx = [];
    shots.forEach((s, j) => {
      if (s.categoryKey !== "putt") {
        np.push(s);
        idx.push(j);
      }
    });
    const dd = [];
    let e = len > 0 ? Math.max(len - 220, 5) : 5;
    np.forEach((s, k) => {
      if (k === 0) dd.push(len);
      else {
        const v = s.remainDistRaw > 0 ? s.remainDistRaw : e;
        dd.push(v);
      }
      e = Math.max(dd[k] - 187, 5);
    });
    const arr = new Array(shots.length).fill(null);
    let total = 0;
    if (len > 0) np.forEach((s, k) => {
      const before = k === 0 ? interpBaseline(PRO_BASELINE.tee, len) * R : interpBaseline(PRO_BASELINE[lieOf(np[k - 1])], dd[k]) * R;
      const after = k === np.length - 1 ? eP : interpBaseline(PRO_BASELINE[lieOf(s)], dd[k + 1]) * R;
      const v = before - (s.shotCount || 1) - after;
      arr[idx[k]] = v;
      total += v;
    });
    if (putts > 0) {
      const pj = shots.findIndex((s) => s.categoryKey === "putt");
      if (pj >= 0) arr[pj] = eP - putts;
      total += eP - putts;
    }
    return { arr, total, pinM };
  };
  const teeLabel = venue && venue.tees ? (venue.tees.find((t) => t.id === r.tee) || {}).label || r.tee : r.tee;
  const greenLabel = venue && venue.greens ? (venue.greens.find((g) => g.id === r.green) || {}).label || r.green : r.green;
  let totalScore = 0, totalPar = 0;
  Object.keys(r.holeData).map(Number).filter((n) => !isNaN(n)).forEach((i) => {
    const hd = r.holeData[i];
    totalScore += (hd.shots || []).reduce((a, s) => a + (s.shotCount || 1), 0) + (hd.extraPenalty || 0);
    totalPar += r.holePars && r.holePars[i - 1] || 0;
  });
  const totalYd = lens.filter((x) => x > 0).reduce((a, b) => a + b, 0);
  const sgOn = r.hcp != null;
  const TAB = String.fromCharCode(9), NL = String.fromCharCode(10);
  let out = "# " + r.course + TAB + r.date + NL;
  out += "# \u30C6\u30A3:" + teeLabel + "  \u30B0\u30EA\u30FC\u30F3:" + greenLabel + "  \u8DDD\u96E2:" + (totalYd ? totalYd + "Y" : "-") + "  HC:" + (r.hcp != null ? r.hcp : "-") + "  \u30B9\u30B3\u30A2:" + totalScore + " (" + (totalScore - totalPar >= 0 ? "+" : "") + (totalScore - totalPar) + ")" + NL + NL;
  out += ["\u30DB\u30FC\u30EB", "Par", "\u30DB\u30FC\u30EB\u8DDD\u96E2", "\u6253\u9806", "\u7A2E\u5225", "\u6B8B\u308A\u8DDD\u96E2", "\u5358\u4F4D", "\u30AF\u30E9\u30D6", "\u8A55\u4FA1", "\u30E1\u30E2", "\u5F97\u5931", "\u30DB\u30FC\u30EB\u6253\u6570", "\u5BFE\u30D1\u30FC", "\u8A08\u5F97\u5931"].join(TAB) + NL;
  const keys = Object.keys(r.holeData).map(Number).filter((n) => !isNaN(n)).sort((a, b) => a - b);
  for (const i of keys) {
    const hd = r.holeData[i];
    const shots = hd.shots || [];
    if (!shots.length) continue;
    const pr = r.holePars && r.holePars[i - 1] || 4;
    const len = lens[i - 1];
    const hs = holeSG(i);
    const strokes = shots.reduce((a, s) => a + (s.shotCount || 1), 0) + (hd.extraPenalty || 0);
    const dpar = strokes - pr;
    const dparT = dpar > 0 ? "+" + dpar : dpar < 0 ? "-" + Math.abs(dpar) : "0";
    const nn = nineNm(i);
    const holeCol = disp(i) + (nn ? "(" + nn + ")" : "");
    shots.forEach((s, j) => {
      const isPutt = s.categoryKey === "putt";
      const rem = isPutt ? hs.pinM != null ? hs.pinM : "" : s.remainDistRaw != null ? s.remainDistRaw : j === 0 ? len != null ? len : "" : "";
      const unit = isPutt ? "m" : "Y";
      const memo = [stLabel(s), s.dir && SHOT_DIR_LABEL[s.dir] ? SHOT_DIR_LABEL[s.dir] : "", s.note].filter(Boolean).join("\u30FB");
      const last = j === shots.length - 1;
      const sg = sgOn && hs.arr[j] != null ? fb(hs.arr[j]) : "";
      out += [holeCol, pr, len != null ? len : "", j + 1, catLabel(s), rem, unit, isPutt ? "PT" : s.club ? clubLabel(s.club) : "", s.quality || "", memo, sg, last ? strokes : "", last ? dparT : "", last && sgOn ? fb(hs.total) : ""].join(TAB) + NL;
    });
  }
  return out;
}
function DrumPicker({ value, onChange, min, max, step, label, accent = "#16a34a" }) {
  const ref = useRef(null);
  const lock = useRef(false);
  const settle = useRef(null);
  const items = useMemo(() => {
    const a = [];
    for (let v = min; v <= max; v += step) a.push(v);
    return a;
  }, [min, max, step]);
  const ITEM_H = 36;
  const idxOf = (v) => {
    const i = items.indexOf(v);
    return i < 0 ? Math.round(((v != null ? v : min) - min) / step) : i;
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = Math.max(0, Math.min(items.length - 1, idxOf(value))) * ITEM_H;
    if (Math.abs(el.scrollTop - target) > 2) {
      lock.current = true;
      el.scrollTop = target;
      setTimeout(() => {
        lock.current = false;
      }, 80);
    }
  }, [value, items]);
  const onScroll = () => {
    if (lock.current) return;
    const el = ref.current;
    if (!el) return;
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_H)));
      const v = items[i];
      if (v != null && v !== value) onChange(v);
    }, 90);
  };
  return /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" } }, label && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#94a3b8", fontWeight: "700" } }, label), /* @__PURE__ */ React.createElement("div", { style: { position: "relative", height: ITEM_H * 3 + "px", width: "82px" } }, /* @__PURE__ */ React.createElement("div", { style: { position: "absolute", top: ITEM_H + "px", left: 0, right: 0, height: ITEM_H + "px", background: accent + "14", border: "1px solid " + accent, borderRadius: "8px", pointerEvents: "none" } }), /* @__PURE__ */ React.createElement("div", { ref, onScroll, style: { height: "100%", overflowY: "scroll", scrollSnapType: "y mandatory", WebkitOverflowScrolling: "touch", paddingTop: ITEM_H + "px", paddingBottom: ITEM_H + "px" } }, items.map((v) => /* @__PURE__ */ React.createElement("div", { key: v, style: { height: ITEM_H + "px", lineHeight: ITEM_H + "px", textAlign: "center", scrollSnapAlign: "center", fontSize: v === value ? "21px" : "15px", fontWeight: v === value ? "800" : "500", color: v === value ? accent : "#cbd5e1" } }, v)))));
}
function ShotEvalEditor({ par, data, onChange, S, showRequired = false, adjustCounts = true }) {
  const OX = [
    { v: "good", label: "\u25CB", color: "#34d399" },
    { v: "fair", label: "\u25B3", color: "#fbbf24" },
    { v: "bad", label: "\xD7", color: "#f87171" }
  ];
  const OXN = [...OX, { v: "none", label: "\u7121", color: "#64748b" }];
  const evalRow = (current, onCh, labels) => /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "4px" } }, labels.map((l) => /* @__PURE__ */ React.createElement("button", { key: l.v, onClick: () => onCh(current === l.v ? null : l.v), style: {
    width: "36px",
    height: "36px",
    borderRadius: "8px",
    cursor: "pointer",
    fontWeight: "800",
    fontSize: "14px",
    border: current === l.v ? `2px solid ${l.color}` : "1px solid rgba(255,255,255,0.1)",
    background: current === l.v ? `${l.color}25` : "rgba(255,255,255,0.04)",
    color: current === l.v ? l.color : "#475569"
  } }, l.label)));
  const teeOpts = par <= 3 ? [{ v: "fw", label: "\u30AA\u30F3\u25CB", color: "#34d399" }, { v: "rough", label: "\u5468\u308A\u25B3", color: "#fbbf24" }, { v: "miss", label: "\u30DF\u30B9\xD7", color: "#f87171" }, { v: "bunker", label: "\u30D0\u30F3\u30AB\u30FC", color: "#fb923c" }, { v: "onepen", label: "\u30EF\u30F3\u30DA\u30CA", color: "#a78bfa" }, { v: "ob", label: "OB", color: "#ef4444" }] : [{ v: "fw", label: "\u30D5\u30A7\u30A2\u30A6\u30A7\u30A4\u25CB", color: "#34d399" }, { v: "rough", label: "\u30E9\u30D5\u25B3", color: "#fbbf24" }, { v: "miss", label: "\u30DF\u30B9\xD7", color: "#f87171" }, { v: "bunker", label: "\u30D0\u30F3\u30AB\u30FC", color: "#fb923c" }, { v: "onepen", label: "\u30EF\u30F3\u30DA\u30CA", color: "#a78bfa" }, { v: "ob", label: "OB", color: "#ef4444" }];
  const curTee = normTee6(data.teeEval);
  return /* @__PURE__ */ React.createElement("div", { style: { borderTop: "1px solid #e2e8f0", paddingTop: "12px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30B7\u30E7\u30C3\u30C8\u8A55\u4FA1"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "6px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", fontWeight: "600", color: showRequired && !data.teeEval ? "#dc2626" : "#94a3b8" } }, "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8", showRequired ? /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px" } }, " *") : null), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "5px", flexWrap: "wrap" } }, teeOpts.map((l) => {
    const active = curTee === l.v;
    return /* @__PURE__ */ React.createElement("button", { key: l.v, onClick: () => {
      const newKey = active ? null : l.v;
      const patch = { teeEval: newKey };
      if (adjustCounts) {
        const ck = (k) => k === "bunker" ? "bunker" : k === "onepen" ? "penalty" : k === "ob" ? "ob" : null;
        const oldCk = ck(curTee), newCk = ck(newKey);
        if (oldCk !== newCk) {
          if (oldCk) patch[oldCk] = Math.max(0, (data[oldCk] || 0) - 1);
          if (newCk) patch[newCk] = (data[newCk] || 0) + 1;
        }
      }
      onChange(patch);
    }, style: {
      minWidth: "50px",
      padding: "0 8px",
      height: "34px",
      borderRadius: "8px",
      cursor: "pointer",
      fontWeight: "700",
      fontSize: "12px",
      border: active ? `2px solid ${l.color}` : "1px solid rgba(255,255,255,0.1)",
      background: active ? `${l.color}25` : "rgba(255,255,255,0.04)",
      color: active ? l.color : "#475569"
    } }, l.label);
  }))), par >= 4 && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#94a3b8", fontWeight: "600", width: "104px", whiteSpace: "nowrap" } }, "\u30BB\u30AB\u30F3\u30C9\u30B7\u30E7\u30C3\u30C8"), evalRow(data.secondEval, (v) => onChange({ secondEval: v }), OX)), par >= 5 && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#94a3b8", fontWeight: "600", width: "104px", whiteSpace: "nowrap" } }, "\u30B5\u30FC\u30C9\u30B7\u30E7\u30C3\u30C8"), evalRow(data.thirdEval, (v) => onChange({ thirdEval: v }), OX)), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", fontWeight: "600", width: "104px", whiteSpace: "nowrap", color: showRequired && !data.approachEval ? "#dc2626" : "#94a3b8" } }, "\u30A2\u30D7\u30ED\u30FC\u30C1", showRequired ? /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px" } }, " *") : null), evalRow(data.approachEval, (v) => onChange({ approachEval: v }), OXN))));
}
function ManualViewImpl({ DETAIL_FREE_LIMIT, DETAIL_PRICE_LABEL }) {
  const M = {
    hero: { background: "linear-gradient(135deg,#f0fdf4,#eff6ff)", borderRadius: "14px", padding: "24px 20px 20px", marginBottom: "14px", border: "1px solid rgba(22,163,74,0.2)" },
    badge: { display: "inline-block", background: "rgba(22,163,74,0.12)", color: "#16a34a", fontSize: "10px", fontWeight: "700", padding: "3px 10px", borderRadius: "20px", marginBottom: "10px", letterSpacing: ".05em" },
    heroH: { fontSize: "22px", fontWeight: "800", color: "#1e293b", marginBottom: "8px", lineHeight: 1.3 },
    heroB: { fontSize: "12px", color: "#64748b", lineHeight: 1.7 },
    secH: { fontSize: "17px", fontWeight: "800", color: "#1e293b", marginBottom: "4px" },
    secS: { fontSize: "10px", color: "#94a3b8", marginBottom: "12px", display: "block" },
    card: { background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "16px", marginBottom: "10px", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" },
    cardG: { background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "16px", marginBottom: "10px" },
    accentG: { background: "#f0fdf4", border: "1px solid rgba(22,163,74,0.2)", borderLeft: "3px solid #16a34a", borderRadius: "0 12px 12px 0", padding: "14px 16px", marginBottom: "10px" },
    accentB: { background: "#eff6ff", border: "1px solid rgba(14,165,233,0.2)", borderLeft: "3px solid #0ea5e9", borderRadius: "0 12px 12px 0", padding: "14px 16px", marginBottom: "10px" },
    accentA: { background: "#fffbeb", border: "1px solid rgba(245,158,11,0.2)", borderLeft: "3px solid #f59e0b", borderRadius: "0 12px 12px 0", padding: "14px 16px", marginBottom: "10px" },
    accentV: { background: "#f5f3ff", border: "1px solid rgba(167,139,250,0.2)", borderLeft: "3px solid #a78bfa", borderRadius: "0 12px 12px 0", padding: "14px 16px", marginBottom: "10px" },
    bubble: { position: "relative", background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "14px 16px", marginBottom: "16px", marginLeft: "40px", boxShadow: "0 1px 4px rgba(0,0,0,0.05)" },
    bubbleArrow: { position: "absolute", top: "-7px", left: "18px", width: "12px", height: "12px", background: "#ffffff", borderLeft: "1px solid #e2e8f0", borderTop: "1px solid #e2e8f0", transform: "rotate(45deg)" },
    tipBox: { background: "#f0fdf4", border: "1px solid rgba(22,163,74,0.25)", borderRadius: "10px", padding: "12px 14px", marginTop: "8px" },
    tipBoxB: { background: "#eff6ff", border: "1px solid rgba(14,165,233,0.25)", borderRadius: "10px", padding: "12px 14px", marginTop: "8px" },
    lbl: { fontSize: "9px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: ".1em", marginBottom: "6px", display: "block" },
    cardH: { fontSize: "13px", fontWeight: "800", color: "#1e293b", marginBottom: "5px" },
    body: { fontSize: "12px", color: "#64748b", lineHeight: 1.65 },
    stepNum: (c = "#16a34a") => ({ width: "26px", height: "26px", borderRadius: "50%", background: `${c}18`, border: `1px solid ${c}40`, color: c, fontWeight: "800", fontSize: "12px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }),
    evalBtn: (c) => ({ width: "32px", height: "32px", borderRadius: "8px", background: `${c}12`, border: `1px solid ${c}35`, color: c, fontWeight: "800", fontSize: "14px", display: "flex", alignItems: "center", justifyContent: "center" }),
    field: { background: "#f8fafc", borderRadius: "8px", padding: "10px 12px", border: "1px solid #e2e8f0" },
    tag: (c) => ({ padding: "4px 10px", borderRadius: "20px", background: `${c}12`, border: `1px solid ${c}35`, color: c, fontSize: "11px", fontWeight: "700" }),
    scoreRow: { display: "flex", alignItems: "center", gap: "10px", padding: "7px 10px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", marginBottom: "5px" },
    hr: { height: "1px", background: "#e2e8f0", margin: "16px 0" },
    // モックアップ用
    mockFrame: { background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "16px", padding: "0", overflow: "hidden", marginTop: "10px", marginBottom: "4px", boxShadow: "0 4px 16px rgba(0,0,0,0.08)" },
    mockHeader: { background: "#ffffff", borderBottom: "1px solid #e2e8f0", padding: "9px 12px", display: "flex", alignItems: "center", justifyContent: "space-between" },
    mockBody: { padding: "12px", background: "#f8fafc" },
    mockNavBtn: (a) => ({ padding: "3px 7px", borderRadius: "12px", background: a ? "rgba(22,163,74,0.12)" : "transparent", color: a ? "#16a34a" : "#94a3b8", fontSize: "10px", fontWeight: "700", border: "none" }),
    mockBtn: { background: "linear-gradient(135deg,#f59e0b,#ea580c)", color: "#ffffff", borderRadius: "8px", padding: "10px", textAlign: "center", fontWeight: "800", fontSize: "12px", boxShadow: "0 2px 8px rgba(245,158,11,0.3)" },
    mockInput: { background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "6px", padding: "6px 10px", color: "#1e293b", fontSize: "11px" },
    // 章番号バッジ
    chBadge: (c) => ({ width: "30px", height: "30px", borderRadius: "50%", background: `${c}1f`, border: `1px solid ${c}55`, color: c, fontWeight: "800", fontSize: "14px", display: "flex", alignItems: "center", justifyContent: "center" })
  };
  const Step = ({ n, color = "#16a34a", title, body }) => /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "12px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: M.stepNum(color) }, n), /* @__PURE__ */ React.createElement("div", { style: { flex: 1 } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "13px", fontWeight: "800", color: "#1e293b", marginBottom: "4px" } }, title), /* @__PURE__ */ React.createElement("div", { style: M.body }, body)));
  const EvalBtns = ({ items }) => /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "5px" } }, items.map(([c, l]) => /* @__PURE__ */ React.createElement("div", { key: l, style: M.evalBtn(c) }, l)));
  const MockShotForm = () => /* @__PURE__ */ React.createElement("div", { style: M.mockFrame }, /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.mockHeader), { borderBottom: "none", paddingBottom: "4px" }) }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", color: "#1e293b" } }, "3\u756A\u30DB\u30FC\u30EB\uFF08Par4\uFF09"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#94a3b8", fontWeight: "700" } }, "\u30AD\u30E3\u30F3\u30BB\u30EB")), /* @__PURE__ */ React.createElement("div", { style: { padding: "4px 12px 12px 12px", background: "#f8fafc" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#d97706", fontWeight: "700", marginBottom: "10px" } }, "2\u6253\u76EE \u2014 \u30A2\u30D7\u30ED\u30FC\u30C1"), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", fontWeight: "700", color: "#64748b", marginBottom: "5px" } }, "\u6B8B\u308A\u8DDD\u96E2 ", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "8px", color: "#f87171", fontWeight: "700", background: "rgba(239,68,68,0.1)", padding: "1px 5px", borderRadius: "4px" } }, "\u5FC5\u9808")), /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid rgba(14,165,233,0.3)", borderRadius: "8px", padding: "8px 12px", textAlign: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "18px", fontWeight: "800", color: "#0ea5e9" } }, "150", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#93c5fd" } }, " Y")))), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", fontWeight: "700", color: "#64748b", marginBottom: "5px" } }, "\u4F7F\u7528\u30AF\u30E9\u30D6 ", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "8px", color: "#f87171", fontWeight: "700", background: "rgba(239,68,68,0.1)", padding: "1px 5px", borderRadius: "4px" } }, "\u5FC5\u9808")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "4px", flexWrap: "wrap" } }, ["6I", "7I", "8I", "9I", "PW"].map((c, i) => /* @__PURE__ */ React.createElement("div", { key: c, style: { padding: "6px 10px", borderRadius: "6px", fontSize: "10px", fontWeight: "800", border: i === 1 ? "1px solid rgba(14,165,233,0.6)" : "1px solid rgba(14,165,233,0.2)", background: i === 1 ? "rgba(14,165,233,0.18)" : "#ffffff", color: i === 1 ? "#0ea5e9" : "#93c5fd" } }, c)))), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", fontWeight: "700", color: "#64748b", marginBottom: "5px" } }, "\u7D50\u679C ", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "8px", color: "#f87171", fontWeight: "700", background: "rgba(239,68,68,0.1)", padding: "1px 5px", borderRadius: "4px" } }, "\u5FC5\u9808")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "4px", flexWrap: "wrap" } }, [["\u25CB", "#16a34a", true], ["\u25B3", "#a16207", false], ["\xD7", "#64748b", false], ["\u30B0\u30EA\u30FC\u30F3\u30AA\u30F3", "#16a34a", false], ["\u30AB\u30C3\u30D7\u30A4\u30F3", "#16a34a", false]].map(([l, c, sel]) => /* @__PURE__ */ React.createElement("div", { key: l, style: { padding: "7px 10px", borderRadius: "7px", fontSize: "10px", fontWeight: "800", border: `1px solid ${c}55`, background: sel ? `${c}18` : "#ffffff", color: c, opacity: sel ? 1 : 0.6 } }, sel ? "\u2713 " : "", l))))), /* @__PURE__ */ React.createElement("div", { style: { padding: "10px 12px 14px", borderTop: "1px solid #e2e8f0", background: "#ffffff" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "100%", padding: "10px", borderRadius: "10px", background: "linear-gradient(135deg,#34d399,#10b981)", color: "#ffffff", fontWeight: "800", fontSize: "12px", textAlign: "center" } }, "\u8A18\u9332\u3059\u308B")));
  const MockHome = () => /* @__PURE__ */ React.createElement("div", { style: M.mockFrame }, /* @__PURE__ */ React.createElement("div", { style: M.mockHeader }, /* @__PURE__ */ React.createElement("img", { src: LOGO_SRC, alt: "ScoRExolution", style: { height: "13px", width: "auto", display: "block" } }), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "3px" } }, ["\u30DB\u30FC\u30E0", "\u5206\u6790", "STATS", "\u4F7F\u3044\u65B9"].map((t) => /* @__PURE__ */ React.createElement("span", { key: t, style: M.mockNavBtn(t === "\u30DB\u30FC\u30E0") }, t)))), /* @__PURE__ */ React.createElement("div", { style: M.mockBody }, /* @__PURE__ */ React.createElement("div", { style: { background: "#fffbeb", border: "1px solid rgba(245,158,11,0.3)", borderRadius: "8px", padding: "8px 10px", marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "800", color: "#b45309", marginBottom: "3px" } }, "\u4ECA\u65E5\u306E\u8AB2\u984C"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#1e293b", lineHeight: 1.5 } }, "\u4ECA\u65E5\u306E\u8AB2\u984C\u306F", /* @__PURE__ */ React.createElement("b", { style: { color: "#dc2626" } }, "\u30D1\u30C3\u30C8"), "\u30023m\u306E\u8DDD\u96E2\u611F\u3092\u610F\u8B58\u3057\u3088\u3046\uFF01")), /* @__PURE__ */ React.createElement("div", { style: { background: "#f0fdf4", border: "1px solid rgba(22,163,74,0.3)", borderRadius: "8px", padding: "8px 10px", marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "800", color: "#15803d", marginBottom: "3px" } }, "\u6210\u9577\u3057\u3066\u3044\u308B\u70B9"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#1e293b", lineHeight: 1.5 } }, "\u2191 \u30D1\u30FC\u30AA\u30F3\u7387\u304C\u4E0A\u304C\u3063\u3066\u304D\u305F\u3088\uFF01")), /* @__PURE__ */ React.createElement("div", { style: M.mockBtn }, "\uFF0B \u65B0\u3057\u3044\u30E9\u30A6\u30F3\u30C9\u3092\u958B\u59CB"), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "10px", fontSize: "9px", fontWeight: "700", color: "#475569", marginBottom: "5px" } }, "\u6700\u8FD1\u306E\u30E9\u30A6\u30F3\u30C9"), [{ c: "\u30C0\u30C3\u30D5\u30A1\u30FC\u30B4\u30EB\u30D5\u30AF\u30E9\u30D6", d: "2026/5/10", s: "+5", col: "#60a5fa" }, { c: "\u30D5\u30EB\u30B9\u30A4\u30F3\u30B0\u30AB\u30F3\u30C8\u30EA\u30FC\u30AF\u30E9\u30D6", d: "2026/2/17", s: "+3", col: "#16a34a" }].map((r, i) => /* @__PURE__ */ React.createElement("div", { key: i, style: { background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "8px 10px", marginBottom: "5px", display: "flex", justifyContent: "space-between", alignItems: "center" } }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", fontWeight: "700", color: "#1e293b" } }, r.c), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#475569" } }, r.d)), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "13px", fontWeight: "800", color: r.col } }, r.s)))));
  const MockSetup = ({ active = "simple" }) => /* @__PURE__ */ React.createElement("div", { style: M.mockFrame }, /* @__PURE__ */ React.createElement("div", { style: M.mockHeader }, /* @__PURE__ */ React.createElement("img", { src: LOGO_SRC, alt: "ScoRExolution", style: { height: "13px", width: "auto", display: "block" } })), /* @__PURE__ */ React.createElement("div", { style: M.mockBody }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "12px", color: "#1e293b", marginBottom: "10px" } }, "\u30E9\u30A6\u30F3\u30C9\u8A2D\u5B9A"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "700", color: "#475569", marginBottom: "5px", textTransform: "uppercase" } }, "\u5165\u529B\u30E2\u30FC\u30C9"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { flex: 1, padding: "8px", borderRadius: "8px", border: active === "detail" ? "2px solid #0ea5e9" : "1px solid #e2e8f0", background: active === "detail" ? "rgba(14,165,233,0.10)" : "#f8fafc", textAlign: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", fontWeight: "800", color: active === "detail" ? "#0ea5e9" : "#64748b" } }, "\u8A73\u7D30\u30E2\u30FC\u30C9"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "8px", color: active === "detail" ? "#475569" : "#94a3b8" } }, "\u30B7\u30E7\u30C3\u30C8\u5358\u4F4D\u3067\u8A18\u9332")), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, padding: "8px", borderRadius: "8px", border: active === "simple" ? "2px solid #16a34a" : "1px solid #e2e8f0", background: active === "simple" ? "rgba(22,163,74,0.10)" : "#f8fafc", textAlign: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", fontWeight: "800", color: active === "simple" ? "#16a34a" : "#64748b" } }, "\u7C21\u6613\u30E2\u30FC\u30C9"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "8px", color: active === "simple" ? "#475569" : "#94a3b8" } }, "\u30B9\u30B3\u30A2\u30FB\u8A55\u4FA1\u306E\u307F"))), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "700", color: "#475569", marginBottom: "5px", textTransform: "uppercase" } }, "\u30B4\u30EB\u30D5\u5834"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.mockInput), { marginBottom: "10px" }) }, "\u30C0\u30C3\u30D5\u30A1\u30FC\u30B4\u30EB\u30D5\u30AF\u30E9\u30D6 \u25BC"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "5px", marginBottom: "10px" } }, ["\u4E2D\u30B3\u30FC\u30B9", "\u897F\u30B3\u30FC\u30B9", "\u6771\u30B3\u30FC\u30B9"].map((c, i) => /* @__PURE__ */ React.createElement("div", { key: c, style: { padding: "5px 8px", borderRadius: "6px", fontSize: "9px", fontWeight: "700", border: i === 0 ? "2px solid #16a34a" : "1px solid #e2e8f0", background: i === 0 ? "rgba(22,163,74,0.10)" : "#f8fafc", color: i === 0 ? "#16a34a" : "#475569" } }, c))), /* @__PURE__ */ React.createElement("div", { style: M.mockBtn }, "\u30B9\u30BF\u30FC\u30C8\uFF01")));
  const MockRecord = () => /* @__PURE__ */ React.createElement("div", { style: M.mockFrame }, /* @__PURE__ */ React.createElement("div", { style: M.mockHeader }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", fontWeight: "800", color: "#1e293b" } }, "\u30C0\u30C3\u30D5\u30A1\u30FC\u30B4\u30EB\u30D5\u30AF\u30E9\u30D6"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#16a34a", fontWeight: "700" } }, "\u7C21\u6613\u30E2\u30FC\u30C9")), /* @__PURE__ */ React.createElement("div", { style: M.mockBody }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "4px", marginBottom: "8px", flexWrap: "wrap" } }, Array.from({ length: 9 }, (_, i) => i + 1).map((h) => /* @__PURE__ */ React.createElement("div", { key: h, style: { width: "28px", height: "28px", borderRadius: "6px", background: h === 3 ? "rgba(22,163,74,0.18)" : h < 3 ? "rgba(22,163,74,0.06)" : "#f8fafc", border: h === 3 ? "2px solid #16a34a" : h < 3 ? "1px solid rgba(22,163,74,0.3)" : "1px solid #e2e8f0", color: h === 3 ? "#16a34a" : h < 3 ? "#94a3b8" : "#334155", fontSize: "10px", fontWeight: "700", display: "flex", alignItems: "center", justifyContent: "center" } }, h))), /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "12px", color: "#1e293b", marginBottom: "8px" } }, "3\u756A\u30DB\u30FC\u30EB\uFF08Par4\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "8px", color: "#475569", marginBottom: "3px", textTransform: "uppercase", fontWeight: "700" } }, "\u30B9\u30B3\u30A2"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "24px", height: "24px", borderRadius: "5px", background: "#f8fafc", border: "1px solid #e2e8f0", color: "#1e293b", fontSize: "12px", display: "flex", alignItems: "center", justifyContent: "center" } }, "\u2212"), /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "800", fontSize: "16px", color: "#1e293b" } }, "5"), /* @__PURE__ */ React.createElement("div", { style: { width: "24px", height: "24px", borderRadius: "5px", background: "#f8fafc", border: "1px solid #e2e8f0", color: "#1e293b", fontSize: "12px", display: "flex", alignItems: "center", justifyContent: "center" } }, "\uFF0B"))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "8px", color: "#475569", marginBottom: "3px", textTransform: "uppercase", fontWeight: "700" } }, "\u30D1\u30C3\u30C8\u6570"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "24px", height: "24px", borderRadius: "5px", background: "#f8fafc", border: "1px solid #e2e8f0", color: "#1e293b", fontSize: "12px", display: "flex", alignItems: "center", justifyContent: "center" } }, "\u2212"), /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "800", fontSize: "16px", color: "#1e293b" } }, "2"), /* @__PURE__ */ React.createElement("div", { style: { width: "24px", height: "24px", borderRadius: "5px", background: "#f8fafc", border: "1px solid #e2e8f0", color: "#1e293b", fontSize: "12px", display: "flex", alignItems: "center", justifyContent: "center" } }, "\uFF0B")))), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "6px", marginBottom: "8px" } }, [["OB", "0"], ["\u30DA\u30CA\u30EB\u30C6\u30A3", "0"], ["\u30D0\u30F3\u30AB\u30FC", "1"]].map(([lb, v]) => /* @__PURE__ */ React.createElement("div", { key: lb }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "8px", color: "#475569", marginBottom: "3px", textTransform: "uppercase", fontWeight: "700", whiteSpace: "nowrap" } }, lb), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "4px", justifyContent: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "20px", height: "20px", borderRadius: "5px", background: "#f8fafc", border: "1px solid #e2e8f0", color: "#1e293b", fontSize: "11px", display: "flex", alignItems: "center", justifyContent: "center" } }, "\u2212"), /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "800", fontSize: "13px", color: "#1e293b" } }, v), /* @__PURE__ */ React.createElement("div", { style: { width: "20px", height: "20px", borderRadius: "5px", background: "#f8fafc", border: "1px solid #e2e8f0", color: "#1e293b", fontSize: "11px", display: "flex", alignItems: "center", justifyContent: "center" } }, "\uFF0B"))))), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "8px", color: "#475569", marginBottom: "4px", textTransform: "uppercase", fontWeight: "700", borderTop: "1px solid #e2e8f0", paddingTop: "8px" } }, "\u30B7\u30E7\u30C3\u30C8\u8A55\u4FA1"), [["\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8", "good"], ["\u30BB\u30AB\u30F3\u30C9\u30B7\u30E7\u30C3\u30C8", "fair"], ["\u30A2\u30D7\u30ED\u30FC\u30C1", "bad"]].map(([nm, ev]) => /* @__PURE__ */ React.createElement("div", { key: nm, style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#475569" } }, nm), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "4px" } }, [["#16a34a", "\u25CB"], ["#fbbf24", "\u25B3"], ["#dc2626", "\xD7"]].map(([c, l]) => /* @__PURE__ */ React.createElement("div", { key: l, style: { width: "26px", height: "26px", borderRadius: "6px", background: ev === "good" && l === "\u25CB" || ev === "fair" && l === "\u25B3" || ev === "bad" && l === "\xD7" ? `${c}20` : "#f8fafc", border: ev === "good" && l === "\u25CB" || ev === "fair" && l === "\u25B3" || ev === "bad" && l === "\xD7" ? `2px solid ${c}` : "1px solid #e2e8f0", color: ev === "good" && l === "\u25CB" || ev === "fair" && l === "\u25B3" || ev === "bad" && l === "\xD7" ? c : "#475569", fontWeight: "800", fontSize: "12px", display: "flex", alignItems: "center", justifyContent: "center" } }, l))))))));
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: M.hero }, /* @__PURE__ */ React.createElement("div", { style: M.badge }, "\u30B9\u30BF\u30FC\u30C8\u30AC\u30A4\u30C9"), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "14px" } }, [
    { key: "Solution", desc: "\u3042\u306A\u305F\u306E\u30E9\u30A6\u30F3\u30C9\u306E\u8AB2\u984C\u3092\u89E3\u6C7A" },
    { key: "Evolution", desc: "\u3042\u306A\u305F\u306E\u30B9\u30B3\u30A2\u3092\u9032\u5316\u3055\u305B\u308B" },
    { key: "Revolution", desc: "\u3042\u306A\u305F\u306E\u30B4\u30EB\u30D5\u306B\u9769\u547D\u3092" }
  ].map(({ key, desc }) => /* @__PURE__ */ React.createElement("div", { key, style: { display: "flex", gap: "10px", alignItems: "baseline", lineHeight: "1.6" } }, /* @__PURE__ */ React.createElement("span", { style: {
    fontSize: "17px",
    fontWeight: "800",
    letterSpacing: "0.02em",
    minWidth: "108px",
    background: "linear-gradient(135deg,#f59e0b,#ea580c)",
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent"
  } }, key), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#64748b" } }, desc)))), /* @__PURE__ */ React.createElement("h2", { style: M.heroH }, /* @__PURE__ */ React.createElement("img", { src: LOGO_SRC, alt: "ScoRExolution", style: { height: "26px", width: "auto", display: "block", marginBottom: "4px" } }), "\u30B9\u30B3\u30EC\u30DC\u3067\u30B9\u30B3\u30A2\u3092\u6539\u5584\u3057\u3088\u3046\uFF01"), REXY_IMAGES.basic5 ? /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "flex-start", gap: 0, marginTop: "6px" } }, /* @__PURE__ */ React.createElement(RexyIcon, { costume: "basic5", size: 84, alt: "", style: { marginTop: "4px" } }), /* @__PURE__ */ React.createElement("div", { style: { width: 0, height: 0, borderTop: "8px solid transparent", borderBottom: "8px solid transparent", borderRight: "10px solid #f0fdf4", alignSelf: "center", marginLeft: "2px" } }), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "8px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#f0fdf4", border: "1px solid #86efac", borderRadius: "10px", padding: "10px 12px" } }, /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", color: "#15803d", fontWeight: "600", margin: 0, lineHeight: 1.5 } }, "\u521D\u3081\u307E\u3057\u3066\u3001\u307C\u304F\u306FRexy\uFF01", /* @__PURE__ */ React.createElement("br", null), "\u4E00\u7DD2\u306B\u304C\u3093\u3070\u308D\u3046\uFF01")), /* @__PURE__ */ React.createElement("div", { style: { background: "#f0fdf4", border: "1px solid #86efac", borderRadius: "10px", padding: "10px 12px" } }, /* @__PURE__ */ React.createElement("p", { style: { fontSize: "12px", color: "#15803d", margin: 0, lineHeight: 1.7 } }, "\u30B9\u30B3\u30A2\u304C\u4F38\u3073\u60A9\u3080\u7406\u7531\u3063\u3066\u3001\u3060\u3044\u305F\u3044\u300C\u81EA\u5206\u306E\u5F31\u70B9\u3092\u77E5\u3089\u306A\u3044\u300D\u304B\u3089\u306A\u3093\u3060\u3002", /* @__PURE__ */ React.createElement("br", null), "\u30B9\u30B3\u30EC\u30DC\u3067\u30E9\u30A6\u30F3\u30C9\u306E\u30C7\u30FC\u30BF\u3092\u96C6\u3081\u308C\u3070\u3001", /* @__PURE__ */ React.createElement("b", { style: { color: "#16a34a" } }, "\u30B9\u30B3\u30A2\u304C\u7E2E\u307E\u308B\u305F\u3081\u306E\u9053\u7B4B"), "\u3092\u307C\u304F\u304C\u6559\u3048\u308B\u3088\uFF01")))) : /* @__PURE__ */ React.createElement("p", { style: M.heroB }, "\u30B9\u30B3\u30A2\u304C\u4F38\u3073\u60A9\u3080\u7406\u7531\u3063\u3066\u3001\u3060\u3044\u305F\u3044\u300C\u81EA\u5206\u306E\u5F31\u70B9\u3092\u77E5\u3089\u306A\u3044\u300D\u304B\u3089\u306A\u3093\u3060\u3002", /* @__PURE__ */ React.createElement("br", null), "\u30B9\u30B3\u30EC\u30DC\u3067\u30E9\u30A6\u30F3\u30C9\u306E\u30C7\u30FC\u30BF\u3092\u96C6\u3081\u308C\u3070\u3001", /* @__PURE__ */ React.createElement("b", { style: { color: "#16a34a" } }, "\u30B9\u30B3\u30A2\u304C\u7E2E\u307E\u308B\u305F\u3081\u306E\u9053\u7B4B"), "\u3092\u307C\u304F\u304C\u6559\u3048\u308B\u3088\uFF01")), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.card), { marginBottom: "16px" }) }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30B9\u30BF\u30FC\u30C8\u30AC\u30A4\u30C9\u76EE\u6B21"), [
    { c: "#16a34a", t: "\u7B2C1\u7AE0 \u301C \u7C21\u6613\u30E2\u30FC\u30C9\u306E\u5165\u529B\u65B9\u6CD5" },
    { c: "#0ea5e9", t: "\u7B2C2\u7AE0 \u301C \u8A73\u7D30\u30E2\u30FC\u30C9\u306E\u5165\u529B\u65B9\u6CD5" },
    { c: "#f59e0b", t: "\u7B2C3\u7AE0 \u301C \u5206\u6790\u30FBSTATS\u3067\u30B9\u30B3\u30A2\u30A2\u30C3\u30D7" },
    { c: "#8b5cf6", t: "\u7B2C4\u7AE0 \u301C \u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u753B\u50CF\u304B\u3089\u767B\u9332" },
    { c: "#ec4899", t: "\u7B2C5\u7AE0 \u301C \u30D5\u30A9\u30C8\u30B7\u30A7\u30A2\uFF08\u304A\u307E\u3051\uFF09" }
  ].map(({ c, t }) => /* @__PURE__ */ React.createElement("div", { key: t, style: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "6px", height: "6px", borderRadius: "50%", background: c, flexShrink: 0 } }), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#475569" } }, t)))), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.card), { marginBottom: "16px" }) }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "2\u3064\u306E\u5165\u529B\u30E2\u30FC\u30C9"), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } }, /* @__PURE__ */ React.createElement("div", { style: { padding: "10px", borderRadius: "8px", border: "1px solid rgba(22,163,74,0.2)", background: "#f0fdf4" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#16a34a", marginBottom: "2px" } }, "\u7C21\u6613\u30E2\u30FC\u30C9"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "700", color: "#16a34a", marginBottom: "4px" } }, "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D720\u4EE5\u4E0A\u306F\u3053\u3053\u304B\u3089"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#475569", lineHeight: 1.55 } }, "1\u30DB\u30FC\u30EB30\u79D2\u3002\u30B9\u30B3\u30A2\u30FB\u30D1\u30C3\u30C8\u30FB\u30B7\u30E7\u30C3\u30C8\u8A55\u4FA1\u306E\u307F\u3002", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("b", null, "\u30E9\u30A6\u30F3\u30C9\u4E2D\u306B\u624B\u65E9\u304F"), "\u8A18\u9332\u3057\u305F\u3044\u4EBA\u5411\u3051\u3002")), /* @__PURE__ */ React.createElement("div", { style: { padding: "10px", borderRadius: "8px", border: "1px solid rgba(14,165,233,0.2)", background: "#eff6ff" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#0ea5e9", marginBottom: "2px" } }, "\u8A73\u7D30\u30E2\u30FC\u30C9"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "700", color: "#0ea5e9", marginBottom: "4px" } }, "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D720\u672A\u6E80\u306B\u304A\u3059\u3059\u3081"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#475569", lineHeight: 1.55 } }, "1\u6253\u305A\u3064\u8DDD\u96E2\u30FB\u30AF\u30E9\u30D6\u30FB\u7D50\u679C\u3092\u8A18\u9332\u3002", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("b", null, "\u8DDD\u96E2\u5225\uFF0F\u30AF\u30E9\u30D6\u5225\u306E\u5206\u6790"), "\u304C\u898B\u305F\u3044\u4EBA\u5411\u3051\u3002"))), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#64748b", marginTop: "8px", lineHeight: 1.5 } }, "\u3069\u3061\u3089\u306E\u30E2\u30FC\u30C9\u3067\u3082\u57FA\u672C\u5206\u6790\uFF08\u63A8\u79FB\u30B0\u30E9\u30D5\u306A\u3069\uFF09\u306F\u540C\u3058\u3088\u3046\u306B\u4F7F\u3048\u307E\u3059\u3002\u8A73\u7D30\u30E2\u30FC\u30C9\u3067\u3057\u304B\u898B\u3089\u308C\u306A\u3044\u8DDD\u96E2\u5225\uFF0F\u30AF\u30E9\u30D6\u5225\u306E\u5206\u6790\u3082\u3042\u308A\u307E\u3059\u3002"), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "10px", padding: "10px", borderRadius: "8px", background: "#fffbeb", border: "1px solid rgba(245,158,11,0.20)" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#d97706", marginBottom: "4px" } }, "\u6599\u91D1\u306B\u3064\u3044\u3066"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#475569", lineHeight: 1.6 } }, /* @__PURE__ */ React.createElement("b", { style: { color: "#16a34a" } }, "\u7C21\u6613\u30E2\u30FC\u30C9\u306F\u7121\u6599\u3067\u4F7F\u3044\u653E\u984C"), "\u3067\u3059\u3002", /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u8A73\u7D30\u30E2\u30FC\u30C9"), "\u306F\u7121\u6599\u3067", DETAIL_FREE_LIMIT, "\u30E9\u30A6\u30F3\u30C9\u307E\u3067\u304A\u8A66\u3057\u3067\u304D\u3001", DETAIL_FREE_LIMIT + 1, "\u30E9\u30A6\u30F3\u30C9\u76EE\u4EE5\u964D\u306F", DETAIL_PRICE_LABEL, "\u3067\u4F7F\u3048\u308B\u3088\u3046\u306B\u306A\u308A\u307E\u3059\uFF08\u304A\u8A66\u3057\u8CA9\u58F2\u4E2D\uFF09\u3002"))), /* @__PURE__ */ React.createElement("div", { style: M.accentB }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u307E\u305A\u306F\u30DE\u30A4\u30DA\u30FC\u30B8\uFF08\u{1F464}\u30BF\u30D6\uFF09\u3067\u30D7\u30ED\u30D5\u30A3\u30FC\u30EB\u3092\u767B\u9332\u3057\u3088\u3046"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u30D7\u30ED\u30D5\u30A3\u30FC\u30EB\u30FB\u8A2D\u5B9A\u30FB\u30C7\u30FC\u30BF\u306E3\u30D6\u30ED\u30C3\u30AF"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u30D8\u30C3\u30C0\u30FC\u53F3\u7AEF\u306E\u{1F464}\u304B\u3089\u30DE\u30A4\u30DA\u30FC\u30B8\u3092\u958B\u3051\u307E\u3059\u3002\u6B21\u306E3\u30D6\u30ED\u30C3\u30AF\u306B\u307E\u3068\u307E\u3063\u3066\u3044\u307E\u3059\u3002", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u30D7\u30ED\u30D5\u30A3\u30FC\u30EB"), "\uFF1A\u30CB\u30C3\u30AF\u30CD\u30FC\u30E0\u30FB\u30D9\u30B9\u30C8\u30B9\u30B3\u30A2\u30FB\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u30FB\u76EE\u6A19\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u30FB\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u98DB\u8DDD\u96E2", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u8A2D\u5B9A"), "\uFF1A\u4F7F\u7528\u30AF\u30E9\u30D6\u30FB\u304A\u6C17\u306B\u5165\u308A\u30B4\u30EB\u30D5\u5834", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u30C7\u30FC\u30BF"), "\uFF1A\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u753B\u50CF\u767B\u9332\u30FB\u30C7\u30FC\u30BF\u7BA1\u7406", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("br", null), "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u3092\u8A2D\u5B9A\u3059\u308B\u3068\u3001\u5206\u6790\u306E\u5224\u5B9A\u3084\u6539\u5584\u8AB2\u984C\u304C\u3088\u308A\u6B63\u78BA\u306B\u306A\u308A\u307E\u3059\u3002", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#94a3b8" } }, "\u203B\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u304C\u5206\u304B\u3089\u306A\u3044\u5834\u5408\u306F\u3001\uFF08\u6700\u8FD1\u306E\u5E73\u5747\u30B9\u30B3\u30A2\u221272\uFF09\xD70.8\u3092\u76EE\u5B89\u3068\u3057\u3066\u304F\u3060\u3055\u3044"))), /* @__PURE__ */ React.createElement("div", { style: { background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.35)", borderRadius: "12px", padding: "13px 15px", marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#d97706", marginBottom: "6px" } }, "\u306F\u3058\u3081\u306B\uFF1A\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u3068\u98DB\u8DDD\u96E2\u3092\u8A2D\u5B9A\u3057\u3088\u3046"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.65 } }, "\u5206\u6790\u3084\u6539\u5584\u30A2\u30C9\u30D0\u30A4\u30B9\u3092\u6B63\u3057\u304F\u8868\u793A\u3059\u308B\u306B\u306F\u3001\u30DE\u30A4\u30DA\u30FC\u30B8\u3067", /* @__PURE__ */ React.createElement("b", null, "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7"), "\u3068", /* @__PURE__ */ React.createElement("b", null, "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u98DB\u8DDD\u96E2"), "\u306E\u4E21\u65B9\u3092\u8A2D\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u672A\u8A2D\u5B9A\u3060\u3068\u4E00\u90E8\u306E\u5206\u6790\u306F\u8868\u793A\u3055\u308C\u307E\u305B\u3093\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.tipBox }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#16a34a", marginBottom: "8px" } }, "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\uFF08\u53C2\u8003\u5024\uFF09\u3082\u81EA\u52D5\u8A08\u7B97\uFF01"), ["18H\u5B8C\u4E86\u30E9\u30A6\u30F3\u30C9\u304C3\u4EF6\u4EE5\u4E0A\u3067\u3001\u30DB\u30FC\u30E0\u753B\u9762\u306B\u53C2\u8003\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u304C\u8868\u793A\u3055\u308C\u307E\u3059\u3002", "\u76F4\u8FD120\u30E9\u30A6\u30F3\u30C9\u4E0A\u4F4D40%\u306E\u6210\u7E3E\u304B\u3089\u7B97\u51FA\uFF08\u516C\u5F0F\u3068\u306F\u7570\u306A\u308A\u307E\u3059\uFF09\u3002", "\u30E9\u30A6\u30F3\u30C9\u3092\u91CD\u306D\u308B\u307B\u3069\u7CBE\u5EA6\u30A2\u30C3\u30D7\u3002\u8A18\u9332\u3092\u7D9A\u3051\u308B\u3053\u3068\u304C\u4E00\u756A\u5927\u4E8B\uFF01"].map((t) => /* @__PURE__ */ React.createElement("div", { key: t, style: { display: "flex", gap: "7px", marginBottom: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontSize: "10px", marginTop: "2px", flexShrink: 0 } }, "\u25CF"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.55 } }, t)))), /* @__PURE__ */ React.createElement("div", { style: M.hr }), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("div", { style: M.chBadge("#16a34a") }, "1"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: M.secH }, "\u7C21\u6613\u30E2\u30FC\u30C9\u306E\u5165\u529B\u65B9\u6CD5"), /* @__PURE__ */ React.createElement("span", { style: M.secS }, "1\u30DB\u30FC\u30EB30\u79D2\u3067\u3067\u304D\u308B\u3001\u304B\u3093\u305F\u3093\u306A\u8A18\u9332\u65B9\u6CD5")))), /* @__PURE__ */ React.createElement("div", { style: M.accentG }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30B9\u30C6\u30C3\u30D7 1 \u2014 \u30E9\u30A6\u30F3\u30C9\u3092\u59CB\u3081\u308B"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u30DB\u30FC\u30E0\u753B\u9762\u306E\u300C\uFF0B \u65B0\u3057\u3044\u30E9\u30A6\u30F3\u30C9\u3092\u958B\u59CB\u300D\u3092\u30BF\u30C3\u30D7"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u8A2D\u5B9A\u753B\u9762\u304C\u958B\u3044\u305F\u3089\u3001\u5165\u529B\u30E2\u30FC\u30C9\u3067\u300C\u7C21\u6613\u30E2\u30FC\u30C9\u300D\u3092\u9078\u629E\u3057\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement(MockHome, null), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#475569", textAlign: "center", marginBottom: "12px" } }, "\u2191 \u30DB\u30FC\u30E0\u753B\u9762\u3002\u4ECA\u65E5\u306E\u8AB2\u984C\u30FB\u6210\u9577\u3057\u3066\u3044\u308B\u70B9\u30FB\u30E9\u30A6\u30F3\u30C9\u5C65\u6B74\u3092\u78BA\u8A8D\u3067\u304D\u307E\u3059"), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, /* @__PURE__ */ React.createElement(Step, { n: "1", title: "\u7C21\u6613\u30E2\u30FC\u30C9 \u3092\u9078\u3076", body: "\u30B9\u30B3\u30A2\u3068\u8A55\u4FA1\u3092\u30B5\u30AF\u30C3\u3068\u5165\u529B\u3057\u305F\u3044\u306A\u3089\u3053\u3061\u3089\u3002" }), /* @__PURE__ */ React.createElement(Step, { n: "2", title: "\u30B4\u30EB\u30D5\u5834\u3092\u9078\u3076", body: "\u30D7\u30EB\u30C0\u30A6\u30F3\u304B\u3089\u9078\u629E\u3002\u5BFE\u5FDC\u30B4\u30EB\u30D5\u5834\u62E1\u5927\u4E2D\u3002" }), /* @__PURE__ */ React.createElement(Step, { n: "3", title: "\u30B3\u30FC\u30B9\u30FB\u30B0\u30EA\u30FC\u30F3\u30FB\u30C6\u30A3\u30FC\u3092\u8A2D\u5B9A", body: "\u300C\u4E2D\u2192\u897F\u300D\u300C\u30D9\u30F3\u30C8\u300D\u300C\u30EC\u30AE\u30E5\u30E9\u30FC\u300D\u306E\u3088\u3046\u306B\u6307\u5B9A\u3002" }), /* @__PURE__ */ React.createElement(Step, { n: "4", title: "\u65E5\u4ED8\u30FB\u5929\u6C17\u30FB\u98A8\u3092\u5165\u529B\u3057\u3066\u30B9\u30BF\u30FC\u30C8\uFF01", body: "\u5929\u6C17\u30FB\u98A8\u306F\u3056\u3063\u304F\u308A\u3067OK\u3002\u5F8C\u304B\u3089\u4FEE\u6B63\u3082\u3067\u304D\u307E\u3059\u3002" })), /* @__PURE__ */ React.createElement(MockSetup, { active: "simple" }), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#475569", textAlign: "center", marginBottom: "12px" } }, "\u2191 \u30E9\u30A6\u30F3\u30C9\u8A2D\u5B9A\u753B\u9762\u3002\u7C21\u6613\u30E2\u30FC\u30C9\u3092\u9078\u3093\u3067\u30B9\u30BF\u30FC\u30C8\uFF01"), /* @__PURE__ */ React.createElement("div", { style: M.accentG }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30B9\u30C6\u30C3\u30D7 2 \u2014 \u30DB\u30FC\u30EB\u3054\u3068\u306B\u5165\u529B\u3059\u308B"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u5404\u30DB\u30FC\u30EB\u30675\u9805\u76EE\u3092\u5165\u529B"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u4E0A\u306E\u30DB\u30FC\u30EB\u756A\u53F7\u30DC\u30BF\u30F3\u3067\u79FB\u52D5\u3067\u304D\u307E\u3059\u3002\u300C\u2039 \u524D\u306E\u30DB\u30FC\u30EB\u300D\u300C\u6B21\u306E\u30DB\u30FC\u30EB \u203A\u300D\u30DC\u30BF\u30F3\u3067\u3082\u79FB\u52D5\u53EF\u80FD\u3067\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "8px" } }, [
    { n: "\u30B9\u30B3\u30A2\uFF08\u6253\u6570\uFF09", req: true, d: "\u2212/\uFF0B\u3067\u5165\u529B\u3002\u305D\u306E\u30DB\u30FC\u30EB\u306E\u5408\u8A08\u6253\u6570\u3002" },
    { n: "\u30D1\u30C3\u30C8\u6570", req: true, d: "\u30B0\u30EA\u30FC\u30F3\u306B\u4E57\u3063\u3066\u304B\u3089\u306E\u6253\u6570\u3002" },
    { n: "OB", req: false, d: "OB\u306B\u306A\u3063\u305F\u56DE\u6570\u3002\u5206\u6790\u306B\u4F7F\u308F\u308C\u307E\u3059\u3002" },
    { n: "\u30DA\u30CA\u30EB\u30C6\u30A3", req: false, d: "\u6C60\u30DD\u30C1\u30E3\u306A\u30691\u6253\u7F70\u306E\u56DE\u6570\u3002" }
  ].map(({ n, req, d }) => /* @__PURE__ */ React.createElement("div", { key: n, style: M.field }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#1e293b", marginBottom: "3px" } }, n, req && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#dc2626", marginLeft: "4px" } }, "\u5FC5\u9808")), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#64748b", lineHeight: 1.5 } }, d)))), /* @__PURE__ */ React.createElement("div", { style: M.field }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#1e293b", marginBottom: "3px" } }, "\u30D0\u30F3\u30AB\u30FC ", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#64748b" } }, "\u4EFB\u610F")), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#64748b" } }, "\u30D0\u30F3\u30AB\u30FC\u306B\u5165\u3063\u305F\u56DE\u6570\u30020\u306E\u307E\u307E\u3067\u3082OK\u3067\u3059\u3002"))), /* @__PURE__ */ React.createElement("div", { style: M.accentG }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30B9\u30C6\u30C3\u30D7 3 \u2014 \u30B7\u30E7\u30C3\u30C8\u8A55\u4FA1\u304C\u8D85\u91CD\u8981\uFF01"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u5404\u30B7\u30E7\u30C3\u30C8\u306E\u51FA\u6765\u3092 \u25CB \u25B3 \xD7 \u306E3\u6BB5\u968E\u3067\u5165\u529B"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u6253\u6570\u3060\u3051\u3067\u306A\u304F\u300C\u3069\u306E\u30B7\u30E7\u30C3\u30C8\u304C\u826F\u304B\u3063\u305F\u304B\u30FB\u60AA\u304B\u3063\u305F\u304B\u300D\u3092\u8A18\u9332\u3059\u308B\u3053\u3068\u3067\u5F31\u70B9\u304C\u898B\u3048\u3066\u304D\u307E\u3059\u3002\u3053\u308C\u304C\u30B9\u30B3\u30A2\u6539\u5584\u306E\u6838\u5FC3\u3067\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, [
    { ic: "", nm: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8", when: "\u5168\u30DB\u30FC\u30EB\u5171\u901A", req: true, btns: [["#16a34a", "\u25CB"], ["#fbbf24", "\u25B3"], ["#dc2626", "\xD7"]] },
    { ic: "", nm: "\u30BB\u30AB\u30F3\u30C9\u30B7\u30E7\u30C3\u30C8", when: "Par4 / Par5 \u306E\u307F", req: false, btns: [["#16a34a", "\u25CB"], ["#fbbf24", "\u25B3"], ["#dc2626", "\xD7"]] },
    { ic: "", nm: "\u30B5\u30FC\u30C9\u30B7\u30E7\u30C3\u30C8", when: "Par5 \u306E\u307F", req: false, btns: [["#16a34a", "\u25CB"], ["#fbbf24", "\u25B3"], ["#dc2626", "\xD7"]] },
    { ic: "", nm: "\u30A2\u30D7\u30ED\u30FC\u30C1", when: "\u30D1\u30FC\u30AA\u30F3\u306A\u3089\u300C\u7121\u300D\u3092\u9078\u629E", req: true, btns: [["#16a34a", "\u25CB"], ["#fbbf24", "\u25B3"], ["#dc2626", "\xD7"], ["#64748b", "\u7121"]] }
  ].map(({ ic, nm, when, req, btns }) => /* @__PURE__ */ React.createElement("div", { key: nm, style: { display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: "8px", marginBottom: "8px", borderBottom: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", flex: 1 } }, /* @__PURE__ */ React.createElement("span", null, ic), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", fontWeight: "700", color: "#1e293b" } }, nm), req && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#dc2626", marginLeft: "5px" } }, "\u5FC5\u9808"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#475569" } }, when))), /* @__PURE__ */ React.createElement(EvalBtns, { items: btns }))), /* @__PURE__ */ React.createElement("div", { style: M.tipBox }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#16a34a", marginBottom: "5px" } }, "\u8A55\u4FA1\u306E\u76EE\u5B89"), [["#16a34a", "\u25CB\uFF08\u826F\u3044\uFF09", "\u306D\u3089\u3044\u901A\u308A\u306B\u6253\u3066\u305F"], ["#fbbf24", "\u25B3\uFF08\u666E\u901A\uFF09", "\u5C11\u3057\u30DF\u30B9\u3001\u6B21\u304C\u72D9\u3044\u3065\u3089\u3044"], ["#dc2626", "\xD7\uFF08\u60AA\u3044\uFF09", "\u30D0\u30F3\u30AB\u30FC\u30FBOB\u30FB\u6C60"]].map(([c, l, d]) => /* @__PURE__ */ React.createElement("div", { key: l, style: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "800", color: c, fontSize: "12px" } }, l), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#64748b" } }, d))))), /* @__PURE__ */ React.createElement(MockRecord, null), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#475569", textAlign: "center", marginBottom: "12px" } }, "\u2191 \u7C21\u6613\u30E2\u30FC\u30C9\u306E\u30DB\u30FC\u30EB\u5165\u529B\u753B\u9762"), /* @__PURE__ */ React.createElement("div", { style: M.accentG }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30B9\u30C6\u30C3\u30D7 4 \u2014 \u30DB\u30FC\u30EB\u79FB\u52D5 & \u7D42\u4E86"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "18\u30DB\u30FC\u30EB\u5165\u529B\u3057\u305F\u3089\u300C\u7D42\u4E86\u300D\u30DC\u30BF\u30F3"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u30DB\u30FC\u30EB\u756A\u53F7\u30DC\u30BF\u30F3\u306F\u5165\u529B\u72B6\u6CC1\u306B\u5FDC\u3058\u3066\u8272\u304C\u5909\u308F\u308A\u307E\u3059\u3002\u30B9\u30B3\u30A2\u8A18\u53F7\u306E\u610F\u5473\u306F\u6B21\u306E\u901A\u308A\u3067\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, [["\u2606", "#b91c1c", "\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9\u4EE5\u4E0A", "\u30D1\u30FC -3\u4EE5\u4E0B"], ["\u25CE", "#dc2626", "\u30A4\u30FC\u30B0\u30EB", "\u30D1\u30FC -2"], ["\u25CB", "#ef4444", "\u30D0\u30FC\u30C7\u30A3", "\u30D1\u30FC -1"], ["\uFF0D", "#16a34a", "\u30D1\u30FC", "\u57FA\u6E96\u901A\u308A"], ["\u25B3", "#60a5fa", "\u30DC\u30AE\u30FC", "\u30D1\u30FC +1"], ["\u25A1", "#3b82f6", "\u30C0\u30D6\u30EB\u30DC\u30AE\u30FC", "\u30D1\u30FC +2"], ["\u25A0", "#1d4ed8", "\u30C8\u30EA\u30D7\u30EB\u30DC\u30AE\u30FC\u4EE5\u4E0A", "\u30D1\u30FC +3\u4EE5\u4E0A"]].map(([s, c, l, d]) => /* @__PURE__ */ React.createElement("div", { key: l, style: M.scoreRow }, /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "800", color: c, fontSize: "14px", width: "22px", textAlign: "center" } }, s), /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "700", color: "#1e293b", fontSize: "12px", flex: 1 } }, l), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#475569" } }, d))), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.tipBox), { marginTop: "8px" }) }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#16a34a", marginBottom: "5px" } }, "\u8A18\u9332\u306E\u30B3\u30C4"), ["\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u30FB\u30A2\u30D7\u30ED\u30FC\u30C1\u306F\u5FC5\u9808\u3002\u3053\u306E2\u3064\u304C\u306A\u3044\u3068\u5206\u6790\u304C\u3067\u304D\u307E\u305B\u3093\u3002", "\u5206\u6790\u306B\u306F3\u30E9\u30A6\u30F3\u30C9\u4EE5\u4E0A\u5FC5\u8981\u3002\u307E\u305A3\u56DE\u8A18\u9332\u3057\u3066\u307F\u307E\u3057\u3087\u3046\uFF01"].map((t) => /* @__PURE__ */ React.createElement("div", { key: t, style: { display: "flex", gap: "7px", marginBottom: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontSize: "10px", marginTop: "1px", flexShrink: 0 } }, "\u25CF"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.55 } }, t))))), /* @__PURE__ */ React.createElement("div", { style: M.hr }), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("div", { style: M.chBadge("#0ea5e9") }, "2"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: M.secH }, "\u8A73\u7D30\u30E2\u30FC\u30C9\u306E\u5165\u529B\u65B9\u6CD5"), /* @__PURE__ */ React.createElement("span", { style: M.secS }, "1\u6253\u305A\u3064\u8A18\u9332\u3057\u3066\u3001\u8DDD\u96E2\u5225\u30FB\u30AF\u30E9\u30D6\u5225\u306E\u6DF1\u3044\u5206\u6790\u3092\u5F97\u308B")))), REXY_IMAGES.basic4 ? /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 0, marginBottom: "16px" } }, /* @__PURE__ */ React.createElement(RexyIcon, { costume: "basic4", size: 72, alt: "" }), /* @__PURE__ */ React.createElement("div", { style: { width: 0, height: 0, borderTop: "8px solid transparent", borderBottom: "8px solid transparent", borderRight: "10px solid #ffffff", alignSelf: "center", marginLeft: "2px" } }), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0, background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "14px 16px", boxShadow: "0 1px 4px rgba(0,0,0,0.05)" } }, /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u8DDD\u96E2\u5225\uFF0F\u756A\u624B\u5225\u306E\u5F97\u610F\u3068\u82E6\u624B\u304C\u898B\u3048\u3066\u304F\u308B\u3088\uFF01"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "1\u6253\u3054\u3068\u306B\u8DDD\u96E2\u30FB\u30AF\u30E9\u30D6\u30FB\u7D50\u679C\u3092\u8A18\u9332\u3059\u308B\u304B\u3089\u3001\u30E9\u30A6\u30F3\u30C9\u306E\u3042\u3068\u306B", /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u6B8B\u308A\u8DDD\u96E2\u5225\u30CA\u30A4\u30B9\u30B7\u30E7\u30C3\u30C8\u7387"), "\u30FB", /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u30AF\u30E9\u30D6\u5225\u30CA\u30A4\u30B9\u30B7\u30E7\u30C3\u30C8\u7387"), "\u30FB", /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u8DDD\u96E2\u5225\u306E\u30D1\u30C3\u30C8\u6570"), "\u3068\u3044\u3063\u305F\u4E0A\u7D1A\u5206\u6790\u304C\u898B\u3089\u308C\u308B\u3088\u3046\u306B\u306A\u308B\u3093\u3060\u3002\u3084\u3063\u3066\u307F\u3088\u3046\uFF01"))) : /* @__PURE__ */ React.createElement("div", { style: M.bubble }, /* @__PURE__ */ React.createElement("div", { style: M.bubbleArrow }), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u8DDD\u96E2\u5225\uFF0F\u756A\u624B\u5225\u306E\u5F97\u610F\u3068\u82E6\u624B\u304C\u898B\u3048\u3066\u304F\u308B\u3088\uFF01"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "1\u6253\u3054\u3068\u306B\u8DDD\u96E2\u30FB\u30AF\u30E9\u30D6\u30FB\u7D50\u679C\u3092\u8A18\u9332\u3059\u308B\u304B\u3089\u3001\u30E9\u30A6\u30F3\u30C9\u306E\u3042\u3068\u306B", /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u6B8B\u308A\u8DDD\u96E2\u5225\u30CA\u30A4\u30B9\u30B7\u30E7\u30C3\u30C8\u7387"), "\u30FB", /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u30AF\u30E9\u30D6\u5225\u30CA\u30A4\u30B9\u30B7\u30E7\u30C3\u30C8\u7387"), "\u30FB", /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u8DDD\u96E2\u5225\u306E\u30D1\u30C3\u30C8\u6570"), "\u3068\u3044\u3063\u305F\u4E0A\u7D1A\u5206\u6790\u304C\u898B\u3089\u308C\u308B\u3088\u3046\u306B\u306A\u308B\u3093\u3060\u3002\u3084\u3063\u3066\u307F\u3088\u3046\uFF01")), /* @__PURE__ */ React.createElement("div", { style: M.accentB }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30B9\u30C6\u30C3\u30D7 1 \u2014 \u8A73\u7D30\u30E2\u30FC\u30C9\u3067\u958B\u59CB"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u30E9\u30A6\u30F3\u30C9\u8A2D\u5B9A\u3067\u300C\u8A73\u7D30\u30E2\u30FC\u30C9\u300D\u3092\u9078\u629E"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u305D\u306E\u5F8C\u306E\u6D41\u308C\uFF08\u30B4\u30EB\u30D5\u5834\u30FB\u30B3\u30FC\u30B9\u30FB\u30B0\u30EA\u30FC\u30F3\u30FB\u30C6\u30A3\u30FC\u30FB\u65E5\u4ED8\uFF09\u306F\u7C21\u6613\u30E2\u30FC\u30C9\u3068\u540C\u3058\u3067\u3059\u3002")), /* @__PURE__ */ React.createElement(MockSetup, { active: "detail" }), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#475569", textAlign: "center", marginBottom: "12px" } }, "\u2191 \u300C\u8A73\u7D30\u30E2\u30FC\u30C9\u300D\u3092\u30BF\u30C3\u30D7\u3057\u3066\u9078\u629E"), /* @__PURE__ */ React.createElement("div", { style: M.accentB }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30B9\u30C6\u30C3\u30D7 2 \u2014 \u4ECA\u65E5\u306E\u76EE\u6A19\u3092\u6C7A\u3081\u308B\uFF08\u4EFB\u610F\uFF09"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u8A73\u7D30\u30E2\u30FC\u30C9\u306F\u30E9\u30A6\u30F3\u30C9\u306E\u76EE\u6A19\u30921\u3064\u8A2D\u5B9A\u3067\u304D\u308B"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u30B9\u30BF\u30FC\u30C8\u524D\u306B\u300C\u4ECA\u65E5\u306E\u76EE\u6A19\u300D\u30921\u3064\u9078\u3079\u307E\u3059\uFF08\u30D0\u30FC\u30C7\u30A3\u4EE5\u4E0A\u30FB\u30D1\u30FC\u30AA\u30F3\u9054\u6210\u30FB\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u6210\u529F\u30FB2\u30D1\u30C3\u30C8\u4EE5\u5185\u306A\u3069\u304B\u30891\u3064\u9078\u3073\u3001\u76EE\u6A19\u30DB\u30FC\u30EB\u6570\u3092\u8A2D\u5B9A\uFF09\u3002\u8A2D\u5B9A\u3059\u308B\u3068\u8A18\u9332\u4E2D\u306B", /* @__PURE__ */ React.createElement("b", null, "\u76EE\u6A19\u306E\u9054\u6210\u72B6\u6CC1"), "\u304C\u5E38\u6642\u8868\u793A\u3055\u308C\u3001\u52B1\u307F\u306B\u306A\u308A\u307E\u3059\u3002\u8A2D\u5B9A\u3057\u306A\u304F\u3066\u3082OK\u3067\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.accentB }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30B9\u30C6\u30C3\u30D7 3 \u2014 1\u30B7\u30E7\u30C3\u30C8\u305A\u3064\u5165\u529B"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u30B7\u30E7\u30C3\u30C8\u5165\u529B\u30E2\u30FC\u30C0\u30EB\u304C\u958B\u304F"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "4\u9805\u76EE\u3092\u9806\u306B\u5165\u529B\u3057\u307E\u3059\u3002\u3059\u3079\u3066\u306E\u5FC5\u9808\u9805\u76EE\u3092\u5165\u308C\u308B\u3068\u300C\u8A18\u9332\u3059\u308B\u300D\u30DC\u30BF\u30F3\u304C\u7DD1\u8272\u306B\u306A\u308A\u3001\u62BC\u3059\u3068\u81EA\u52D5\u3067\u6B21\u306E\u30B7\u30E7\u30C3\u30C8\u3078\u9032\u307F\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, /* @__PURE__ */ React.createElement(Step, { n: "1", color: "#0ea5e9", title: "\u6B8B\u308A\u8DDD\u96E2\uFF08\u5FC5\u9808\uFF09", body: /* @__PURE__ */ React.createElement(React.Fragment, null, "\u30C6\u30A3\uFF1D", /* @__PURE__ */ React.createElement("b", null, "\u96FB\u5353\u3067\u6570\u5B57\u5165\u529B"), "\uFF08\u30B3\u30FC\u30B9\u8DDD\u96E2\u304C\u81EA\u52D5\u5165\u308B\uFF0F\u30BF\u30C3\u30D7\u3067\u4FEE\u6B63\uFF09\uFF0F\u30A2\u30D7\u30ED\u30FC\u30C1\uFF1D", /* @__PURE__ */ React.createElement("b", null, "\u30B9\u30E9\u30A4\u30C0\u30FC"), "\u3067Y\u6570\u6307\u5B9A\uFF0F\u30D1\u30C3\u30C8\uFF1D", /* @__PURE__ */ React.createElement("b", null, "\u30B9\u30E9\u30A4\u30C0\u30FC"), "\u3067m\u6570\u6307\u5B9A\u3002") }), /* @__PURE__ */ React.createElement(Step, { n: "2", color: "#0ea5e9", title: "\u4F7F\u7528\u30AF\u30E9\u30D6\uFF08\u5FC5\u9808\u30FB\u30D1\u30C3\u30C8\u4EE5\u5916\uFF09", body: /* @__PURE__ */ React.createElement(React.Fragment, null, "\u767B\u9332\u30AF\u30E9\u30D6\u304B\u3089\u9078\u629E\u3002\u30DE\u30A4\u30DA\u30FC\u30B8\u306E\u300C\u8A2D\u5B9A\u300D\u3067\u81EA\u5206\u306E\u30AF\u30E9\u30D6\u3092\u767B\u9332\u3057\u3066\u304A\u304F\u3068\u3001\u3053\u3053\u306B\u81EA\u5206\u306E\u30AF\u30E9\u30D6\u3060\u3051\u304C\u8868\u793A\u3055\u308C\u3066\u30B5\u30AF\u30B5\u30AF\u9078\u3079\u307E\u3059\u3002") }), /* @__PURE__ */ React.createElement(Step, { n: "3", color: "#0ea5e9", title: "\u7D50\u679C\uFF08\u5FC5\u9808\uFF09", body: /* @__PURE__ */ React.createElement(React.Fragment, null, "\u25CB / \u25B3 / \xD7 \u306E3\u6BB5\u968E\uFF0B\u7279\u6B8A2\u7A2E\uFF08\u30B0\u30EA\u30FC\u30F3\u30AA\u30F3\u30FB\u30AB\u30C3\u30D7\u30A4\u30F3\uFF09\u3002", /* @__PURE__ */ React.createElement("b", { style: { color: "#dc2626" } }, "\xD7\u3092\u9078\u3076\u3068\u30DF\u30B9\u306E\u7A2E\u985E"), "\uFF08\u30D0\u30F3\u30AB\u30FC\u30FB1\u30DA\u30CA\u30FBOB\uFF09\u306E\u9078\u629E\u304C\u8FFD\u52A0\u3067\u51FA\u307E\u3059\u3002OB\u306F\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u30672\u6253\u7F70\uFF08\u524D\u90324\u6253\u6271\u3044\uFF09\u3001\u30A2\u30D7\u30ED\u30FC\u30C1\u4EE5\u964D\u30671\u6253\u7F70\u3068\u3057\u3066\u8A08\u7B97\u3055\u308C\u307E\u3059\u3002") }), /* @__PURE__ */ React.createElement(Step, { n: "4", color: "#0ea5e9", title: "\u30E1\u30E2\uFF08\u4EFB\u610F\uFF09", body: "\u300C\u5DE6\u306B\u5F15\u3063\u639B\u3051\u305F\u300D\u306A\u3069\u6C17\u4ED8\u304D\u3092\u6B8B\u305B\u307E\u3059\u3002\u30B9\u30B3\u30A2\u30FB\u5206\u6790\u306B\u306F\u5F71\u97FF\u3057\u307E\u305B\u3093\u3002" })), /* @__PURE__ */ React.createElement(MockShotForm, null), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#475569", textAlign: "center", marginBottom: "12px" } }, "\u2191 \u30B7\u30E7\u30C3\u30C8\u5165\u529B\u30E2\u30FC\u30C0\u30EB\uFF08\u30A2\u30D7\u30ED\u30FC\u30C1\u30FB150Y\u30FB7I\u30FB\u25CB\u306E\u4F8B\uFF09"), /* @__PURE__ */ React.createElement("div", { style: M.accentB }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30B9\u30C6\u30C3\u30D7 4 \u2014 \u30B0\u30EA\u30FC\u30F3\u5230\u9054\u5F8C\u306F\u30D1\u30C3\u30C8\u5165\u529B"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u300C\u30B0\u30EA\u30FC\u30F3\u30AA\u30F3\u300D\u3092\u9078\u3076\u3068\u30D1\u30C3\u30C8\u5165\u529B\u3078\u81EA\u52D5\u5207\u66FF"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "1\u30D1\u30C3\u30C8\u3067\u30AB\u30C3\u30D7\u30A4\u30F3\u306A\u3089\u300C1\u30D1\u30C3\u30C8 \u25CB\u300D\u30012\u30D1\u30C3\u30C8\u306A\u3089\u300C2\u30D1\u30C3\u30C8 \u25B3\u300D\u3001\u3068", /* @__PURE__ */ React.createElement("b", null, "\u30D1\u30C3\u30C8\u6570\u307E\u3068\u3081\u30661\u56DE\u3067\u8A18\u9332"), "\u3067\u304D\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: "5px", marginBottom: "8px" } }, [["1\u30D1\u30C3\u30C8", "#16a34a"], ["2\u30D1\u30C3\u30C8", "#fbbf24"], ["3\u30D1\u30C3\u30C8", "#64748b"], ["4\u30D1\u30C3\u30C8", "#dc2626"], ["5\u30D1\u30C3\u30C8", "#b91c1c"]].map(([l, c]) => /* @__PURE__ */ React.createElement("div", { key: l, style: { padding: "8px 4px", borderRadius: "7px", border: `1px solid ${c}55`, background: `${c}10`, color: c, fontWeight: "800", fontSize: "10px", textAlign: "center" } }, l))), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.55 } }, "\u30D1\u30C3\u30C8\u306E\u5F8C\u306F\u300C\u30AB\u30C3\u30D7\u307E\u3067\u306E\u8DDD\u96E2\u300D\u3092\u805E\u304B\u308C\u308B\u306E\u3067\u30BF\u30C3\u30D7\u3057\u3066\u8A18\u9332\uFF08\u4EFB\u610F\uFF09\u3002\u3053\u308C\u3067\u5206\u6790\u306E", /* @__PURE__ */ React.createElement("b", { style: { color: "#0ea5e9" } }, "\u8DDD\u96E2\u5225\u30D1\u30C3\u30C8\u7D71\u8A08"), "\u304C\u3088\u308A\u6B63\u78BA\u306B\u306A\u308A\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.accentB }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30B9\u30C6\u30C3\u30D7 5 \u2014 \u30DB\u30FC\u30EB\u5B8C\u4E86 \u2192 \u6B21\u306E\u30DB\u30FC\u30EB\u3078"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u30AB\u30C3\u30D7\u30A4\u30F3\u5F8C\u306F\u300C\u30DB\u30FC\u30EB\u5B8C\u4E86\u300D\u304C\u8868\u793A"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u300C\u6B21\u306E\u30DB\u30FC\u30EB \u203A\u300D\u3067\u6B21\u3078\u3002\u9593\u9055\u3048\u305F\u3089\u300C\u21A9 \u53D6\u6D88\u300D\u3067\u6700\u5F8C\u306E\u30B7\u30E7\u30C3\u30C8\u3092\u53D6\u308A\u6D88\u3057\u3001\u30DB\u30FC\u30EB\u5B8C\u4E86\u5F8C\u306F\u300C\u4FEE\u6B63\u300D\u30DC\u30BF\u30F3\u3067\u623B\u305B\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, /* @__PURE__ */ React.createElement("div", { style: M.tipBoxB }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#0ea5e9", marginBottom: "5px" } }, "\u8A73\u7D30\u30E2\u30FC\u30C9\u306E\u30B3\u30C4"), [
    "\u30C6\u30A3\u306E\u6B8B\u308A\u8DDD\u96E2\u306F\u30B3\u30FC\u30B9\u8DDD\u96E2\u304B\u3089\u81EA\u52D5\u5165\u529B\u3002\u9055\u3046\u30C6\u30A3\u3092\u4F7F\u3063\u305F\u6642\u3060\u3051\u624B\u52D5\u4FEE\u6B63\u3002",
    "\u30DE\u30A4\u30DA\u30FC\u30B8\u306E\u8A2D\u5B9A\u3067\u30AF\u30E9\u30D6\u3092\u4E8B\u524D\u306B\u767B\u9332\u3057\u3066\u304A\u304F\u3068\u30AF\u30E9\u30D6\u9078\u629E\u304C\u30B9\u30E0\u30FC\u30BA\u3002",
    "\u30D4\u30F3\u8DDD\u96E2\uFF08\u30AB\u30C3\u30D7\u307E\u3067\u306E\u8DDD\u96E2\uFF09\u3082\u5165\u308C\u3066\u304A\u304F\u3068\u5206\u6790\u304C\u3088\u308A\u6B63\u78BA\u306B\u3002",
    "\u6797\u306E\u4E2D\u304B\u3089\u6A2A\u306B\u51FA\u3059\u3060\u3051\u306A\u3069\u30B0\u30EA\u30FC\u30F3\u3092\u72D9\u3048\u306A\u3044\u5834\u5408\u306F\u3001\u305D\u306E\u524D\u306E\u30B7\u30E7\u30C3\u30C8\uFF08\u6797\u306B\u5165\u308C\u3066\u3057\u307E\u3063\u305F\u30B7\u30E7\u30C3\u30C8\uFF09\u30921\u30DA\u30CA\u3068\u3057\u3066\u8A18\u9332\u3059\u308B\u3068\u5206\u6790\u304C\u3088\u308A\u6B63\u78BA\u306B\u3002",
    "\u30E9\u30A6\u30F3\u30C9\u4E2D\u306F\u7C21\u6613\u3001\u5F8C\u3067\u3058\u3063\u304F\u308A\u8A73\u7D30\u3001\u3068\u4F7F\u3044\u5206\u3051\u308B\u306E\u3082\u25CE"
  ].map((t) => /* @__PURE__ */ React.createElement("div", { key: t, style: { display: "flex", gap: "7px", marginBottom: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#0ea5e9", fontSize: "10px", marginTop: "1px", flexShrink: 0 } }, "\u25CF"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.55 } }, t))))), /* @__PURE__ */ React.createElement("div", { style: M.hr }), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("div", { style: M.chBadge("#f59e0b") }, "3"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: M.secH }, "\u5206\u6790\u30FBSTATS\u3067\u30B9\u30B3\u30A2\u30A2\u30C3\u30D7"), /* @__PURE__ */ React.createElement("span", { style: M.secS }, "\u8A18\u9332\u3057\u305F\u30C7\u30FC\u30BF\u304B\u3089\u300C\u76F4\u3059\u3079\u304D\u30DD\u30A4\u30F3\u30C8\u300D\u3092\u898B\u3064\u3051\u3088\u3046\uFF01")))), REXY_IMAGES.basic10 && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement(RexyBubble, { costume: "basic10", size: 64 }, "\u8A18\u9332\u3057\u305F\u30C7\u30FC\u30BF\u304B\u3089\u300C\u76F4\u3059\u3079\u304D\u30DD\u30A4\u30F3\u30C8\u300D\u3092\u898B\u3064\u3051\u3088\u3046\uFF01")), /* @__PURE__ */ React.createElement("div", { style: M.accentA }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u5206\u6790\u30DA\u30FC\u30B8\u3078"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u30D8\u30C3\u30C0\u30FC\u306E\u300C\u5206\u6790\u300D\u30BF\u30D6\u3092\u30BF\u30C3\u30D7"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u5206\u6790\u30DA\u30FC\u30B8\u306F\u4E0A\u304B\u3089\u9806\u306B\u30BB\u30AF\u30B7\u30E7\u30F3\u304C\u4E26\u3073\u307E\u3059\u3002\u30C7\u30FC\u30BF\u304C\u63C3\u3063\u305F\u30BB\u30AF\u30B7\u30E7\u30F3\u304B\u3089\u9806\u306B\u8868\u793A\u3055\u308C\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#1e293b", marginBottom: "8px" } }, "\u5206\u6790\u30DA\u30FC\u30B8\u306E\u69CB\u6210"), [
    { ic: "", nm: "AI\u8A3A\u65AD", req: "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\uFF0B\u98DB\u8DDD\u96E2\u8A2D\u5B9A + 1\u30E9\u30A6\u30F3\u30C9\u301C", d: "\u76F4\u8FD120\u30E9\u30A6\u30F3\u30C9\u306E\u5E73\u5747\u304B\u3089\u5F37\u307F\u30FB\u5F31\u307F\u3092\u8A3A\u65AD\u3002\u7DCF\u5408\u8A55\u4FA1\u30FB5\u8981\u7D20\u5F31\u70B9\u30E9\u30F3\u30AD\u30F3\u30B0\u30FB5\u8981\u7D20\u5206\u6790\uFF08G/L\uFF09\u30FB\u6539\u5584\u30A2\u30C9\u30D0\u30A4\u30B9\u30921\u679A\u306B\u307E\u3068\u3081\u3066\u8868\u793A\u3002" },
    { ic: "", nm: "\u30B9\u30B3\u30A2\u63A8\u79FB\u30B0\u30E9\u30D5", req: "2\u30E9\u30A6\u30F3\u30C9\u4EE5\u4E0A", d: "\u76F4\u8FD15\u30E9\u30A6\u30F3\u30C9\u306E\u30B9\u30B3\u30A2\u30FB\u30D1\u30C3\u30C8\u6570\u30FBG/L\u306E\u5909\u5316\u3092\u78BA\u8A8D\u3002" },
    { ic: "", nm: "\u6B8B\u308A\u8DDD\u96E2\u5225 \u671F\u5F85\u6253\u6570", req: "\u8A73\u7D30\u30E2\u30FC\u30C9\u306E\u307F", d: "\u8DDD\u96E2\u5E2F\u3054\u3068\u306E\u5E73\u5747\u6253\u6570\u3092\u68D2\u30B0\u30E9\u30D5\u3067\u8868\u793A\u3057\u3001\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u306B\u5FDC\u3058\u305F\u76EE\u6A19\u30E9\u30A4\u30F3\u3068\u6BD4\u8F03\u3002" }
  ].map(({ ic, nm, req, d }) => {
    const isDetail = req.includes("\u8A73\u7D30");
    return /* @__PURE__ */ React.createElement("div", { key: nm, style: { display: "flex", gap: "10px", marginBottom: "10px", paddingBottom: "10px", borderBottom: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "18px", flexShrink: 0 } }, ic), /* @__PURE__ */ React.createElement("div", { style: { flex: 1 } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginBottom: "3px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#1e293b" } }, nm), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", fontWeight: "700", padding: "2px 7px", borderRadius: "10px", background: isDetail ? "rgba(14,165,233,0.10)" : "rgba(22,163,74,0.10)", color: isDetail ? "#0ea5e9" : "#16a34a" } }, req)), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.6 } }, d)));
  })), /* @__PURE__ */ React.createElement("div", { style: M.accentB }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "STATS\u30DA\u30FC\u30B8\uFF08\u8A73\u7D30\u30E2\u30FC\u30C9\u306E\u4E0A\u7D1A\u5206\u6790\uFF09"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u30D8\u30C3\u30C0\u30FC\u306E\u300CSTATS\u300D\u30BF\u30D6"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "1\u6253\u305A\u3064\u8A18\u9332\u3059\u308B\u8A73\u7D30\u30E2\u30FC\u30C9\u306E\u30C7\u30FC\u30BF\u304B\u3089\u3001\u3055\u3089\u306B\u7D30\u304B\u3044\u5206\u6790\u304C\u898B\u3089\u308C\u307E\u3059\u3002\u30C7\u30FC\u30BF\u304C\u306A\u3044\u3068\u304D\u306F\u300C\u8A73\u7D30\u30E2\u30FC\u30C9\u3067\u8A18\u9332\u3059\u308B\u3068\u898B\u3089\u308C\u307E\u3059\u300D\u3068\u6848\u5185\u304C\u51FA\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#1e293b", marginBottom: "8px" } }, "STATS\u30DA\u30FC\u30B8\u306E\u69CB\u6210"), [
    { nm: "Stats\uFF08\u57FA\u672C\u7D71\u8A08\uFF09", req: "1\u30E9\u30A6\u30F3\u30C9\u301C", d: "\u5E73\u5747\u30B9\u30B3\u30A2\u30FB\u30D1\u30FC\u30AA\u30F3\u7387\u30FB\u5E73\u5747\u30D1\u30C3\u30C8\u30FBOB\uFF0F\u30DA\u30CA\u30EB\u30C6\u30A3\u6570\u306A\u3069\u3092\u76F4\u8FD15R\uFF0F20R\u3067\u6BD4\u8F03\u3002STATS\u30DA\u30FC\u30B8\u6700\u4E0A\u90E8\u306B\u8868\u793A\u3002" },
    { nm: "\u8DDD\u96E2\u5225\u30D1\u30C3\u30C8\u7D71\u8A08", req: "\u8A73\u7D30\u30E2\u30FC\u30C9\u306E\u307F", d: "1m\u30FB2m\u30FB3m\u2026\u306E\u8DDD\u96E2\u5225\u30D1\u30C3\u30C8\u6210\u529F\u7387\uFF081\u30D1\u30C3\u30C8\u7387\u30FB3\u30D1\u30C3\u30C8\u7387\uFF09\u3002" },
    { nm: "\u6B8B\u308A\u8DDD\u96E2\u5225 \u25CB/\xD7\u7387", req: "\u8A73\u7D30\u30E2\u30FC\u30C9\u306E\u307F", d: "\u6B8B\u308A\u8DDD\u96E2\u5E2F\u3054\u3068\uFF0810Y\u523B\u307F\u30FB\u301C150Y\uFF0F150Y\u8D85\uFF09\u306E\u30CA\u30A4\u30B9\u30B7\u30E7\u30C3\u30C8\u7387\uFF08\u25CB\u7387\u30FB\xD7\u7387\uFF09\u3002" },
    { nm: "\u30AF\u30E9\u30D6\u5225 \u25CB/\xD7\u7387", req: "\u8A73\u7D30\u30E2\u30FC\u30C9\u306E\u307F", d: "7I\u30FBPW\u306A\u3069\u30AF\u30E9\u30D6\u3054\u3068\u306E\u7D50\u679C\u3002\u82E6\u624B\u306A\u30AF\u30E9\u30D6\u304C\u5206\u304B\u308B\u3002" },
    { nm: "3\u30DB\u30FC\u30EB\u533A\u9593\u5206\u6790", req: "18H\u30E9\u30A6\u30F3\u30C9", d: "18H\u30923\u30DB\u30FC\u30EB\u305A\u3064\u306E\u533A\u9593\u306B\u5206\u3051\u3001\u5D29\u308C\u3084\u3059\u3044\u5834\u9762\u3092\u628A\u63E1\u3002\u7C21\u6613\u30E2\u30FC\u30C9\u3067\u3082\u4F7F\u3048\u307E\u3059\u3002" }
  ].map(({ nm, req, d }) => /* @__PURE__ */ React.createElement("div", { key: nm, style: { display: "flex", gap: "10px", marginBottom: "10px", paddingBottom: "10px", borderBottom: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("div", { style: { flex: 1 } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginBottom: "3px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#1e293b" } }, nm), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", fontWeight: "700", padding: "2px 7px", borderRadius: "10px", background: req === "18H\u30E9\u30A6\u30F3\u30C9" ? "rgba(245,158,11,0.10)" : "rgba(14,165,233,0.10)", color: req === "18H\u30E9\u30A6\u30F3\u30C9" ? "#d97706" : "#0ea5e9" } }, req)), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.6 } }, d))))), /* @__PURE__ */ React.createElement("div", { style: M.accentA }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30E9\u30A6\u30F3\u30C9\u30AB\u30FC\u30C9\uFF08\u30DB\u30FC\u30E0\u753B\u9762\uFF09"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "1\u679A\u306E\u30AB\u30FC\u30C9\u3067\u300C\u73FE\u72B6\u2192\u5F31\u70B9\u2192\u3084\u308B\u3053\u3068\u300D\u304C\u5206\u304B\u308B"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u30DB\u30FC\u30E0\u753B\u9762\u306E\u5404\u30E9\u30A6\u30F3\u30C9\u5C65\u6B74\u306E\u25B7\u304B\u3089\u8A73\u7D30\u306A\u30C7\u30FC\u30BF\u30FB\u5206\u6790\u304C\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002\u30E9\u30A6\u30F3\u30C9\u306E\u632F\u308A\u8FD4\u308A\u306B\u6D3B\u7528\u3057\u305F\u308A\u3001\u6B21\u306B\u4F55\u3092\u7DF4\u7FD2\u3059\u3079\u304D\u304B\u3092\u78BA\u8A8D\u3057\u307E\u3057\u3087\u3046\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, [
    { nm: "\u7DCF\u5408\u8A55\u4FA1", d: "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u304B\u3089\u671F\u5F85\u3055\u308C\u308B\u30B9\u30B3\u30A2\u3068\u6BD4\u3079\u3066\u3001\u4ECA\u304C\u597D\u8ABF\u304B\u4E0D\u8ABF\u304B\u3092\u3072\u3068\u8A00\u3067\u3002\u53F3\u4E0A\u306E\u300C\u7528\u8A9E\u300D\u3067\u5404\u6307\u6A19\u306E\u610F\u5473\u3092\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002" },
    { nm: "5\u8981\u7D20\u5F31\u70B9\u30E9\u30F3\u30AD\u30F3\u30B0", d: "5\u8981\u7D20\u3092\u5F31\u3044\u9806\u306B\u4E26\u3079\u3001\u5404\u8981\u7D20\u306B\u4E00\u8A00\u30A2\u30C9\u30D0\u30A4\u30B9\u3002\u307E\u305A\u4F55\u3092\u76F4\u3059\u3079\u304D\u304B\u304C\u5206\u304B\u308A\u307E\u3059\u3002" },
    { nm: "5\u8981\u7D20\u5206\u6790\uFF08G/L\uFF09", d: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\uFF0F\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0\uFF0F\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0\uFF0F\u30D1\u30C3\u30C8\u3092G/L\u306E\u68D2\u30B0\u30E9\u30D5\u3067\u8868\u793A\uFF08\uFF0B\uFF1D\u7372\u5F97Gain\u30FB\u25B3\uFF1D\u640D\u5931Loss\uFF09\u3002\u4E0B\u306E\u300C5\u8981\u7D20\u30DB\u30FC\u30EB\u30D0\u30A4\u30DB\u30FC\u30EB\u300D\u3067\u30DB\u30FC\u30EB\u3054\u3068\u306E\u5185\u8A33\u3082\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002" },
    { nm: "\u6539\u5584\u3059\u308C\u3070\u30B9\u30B3\u30A2\u30A2\u30C3\u30D7", d: "\u6700\u3082\u640D\u3057\u3066\u3044\u308B\u8981\u7D20\u3092\u53D6\u308A\u4E0A\u3052\u3001\u8DDD\u96E2\u5E2F\u3084\u30E9\u30A4\u5225\u306B\u300C\u4F55\u3092\u3059\u308C\u3070\u3044\u3044\u304B\u300D\u3092\u5177\u4F53\u7684\u306B\u63D0\u6848\u3002" }
  ].map(({ nm, d }) => /* @__PURE__ */ React.createElement("div", { key: nm, style: { display: "flex", gap: "10px", marginBottom: "10px", paddingBottom: "10px", borderBottom: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("div", { style: { flex: 1 } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#1e293b", marginBottom: "3px" } }, nm), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.6 } }, d)))), /* @__PURE__ */ React.createElement("div", { style: M.tipBoxB }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#0ea5e9", marginBottom: "6px" } }, "5\u8981\u7D20\u306E\u7528\u8A9E"), [
    ["\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\uFF08TS\uFF09", "Par4/5\u306E\u6700\u521D\u306E\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\uFF08Par3\u306F\u9664\u5916\uFF09"],
    ["\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0\uFF08LG\uFF09", "100Y\u8D85\u306E\u30B7\u30E7\u30C3\u30C8\uFF08Par3\u3067100Y\u8D85\u306E\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u542B\u3080\uFF09"],
    ["\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0\uFF08SG\uFF09", "100Y\u4EE5\u5185\u306E\u30B7\u30E7\u30C3\u30C8\uFF08Par3\u3067100Y\u4EE5\u5185\u306E\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u542B\u3080\uFF09"],
    ["\u30D1\u30C3\u30C8\uFF08PT\uFF09", "\u30B0\u30EA\u30FC\u30F3\u4E0A\u306E\u30D1\u30C3\u30C8\u6570\u3067\u8A55\u4FA1"],
    ["\u30D0\u30F3\u30AB\u30FC\uFF08BK\uFF09", "\u30D0\u30F3\u30AB\u30FC\u304B\u3089\u306E\u8131\u51FA\u30FB\u56DE\u907F\u3092\u8A55\u4FA1"]
  ].map(([term, desc]) => /* @__PURE__ */ React.createElement("div", { key: term, style: { marginBottom: "4px", lineHeight: 1.55 } }, /* @__PURE__ */ React.createElement("b", { style: { fontSize: "11px", color: "#1e293b" } }, term), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#64748b" } }, "\uFF1A", desc)))), /* @__PURE__ */ React.createElement("div", { style: M.tipBoxB }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#0ea5e9", marginBottom: "5px" } }, "G/L\u3068\u306F\uFF1F"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.6 } }, "G/L\uFF1DGain/Loss\uFF08\u30B2\u30A4\u30F3\u30FB\u30ED\u30B9\uFF09\u3002\u5404\u30B7\u30E7\u30C3\u30C8\u304C\u30D7\u30ED\u306E\u57FA\u6E96\u3068\u6BD4\u3079\u3066", /* @__PURE__ */ React.createElement("b", { style: { color: "#16a34a" } }, "\u4F55\u6253\u5F97\u3057\u305F\u304B\uFF08Gain\uFF1D\uFF0B\uFF09"), "\uFF0F", /* @__PURE__ */ React.createElement("b", { style: { color: "#2563eb" } }, "\u640D\u3057\u305F\u304B\uFF08Loss\uFF1D\u25B3\uFF09"), "\u3092\u6253\u6570\u3067\u8868\u3057\u305F\u6307\u6A19\u3067\u3059\u3002\uFF0B\u304C\u5927\u304D\u3044\u307B\u3069\u597D\u8ABF\u3001\u25B3\u304C\u5927\u304D\u3044\u307B\u3069\u4F38\u3073\u3057\u308D\u304C\u3042\u308A\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#64748b", lineHeight: 1.55, marginTop: "8px" } }, "\u203B \u6539\u5584\u8AB2\u984C\u306F\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u3092\u57FA\u6E96\u306B\u5224\u5B9A\u3057\u307E\u3059\u30025\u8981\u7D20\u5206\u6790\uFF08G/L\uFF09\u306E\u8868\u793A\u306B\u306F\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u3068\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u98DB\u8DDD\u96E2\u306E\u8A2D\u5B9A\u304C\u5FC5\u8981\u3067\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.accentA }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u5F31\u70B9 \u2192 \u7DF4\u7FD2\u30E1\u30CB\u30E5\u30FC"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u300C\u6700\u3082\u4F4E\u3044\u8981\u7D20\u300D\u3092\u96C6\u4E2D\u30BF\u30FC\u30B2\u30C3\u30C8\u306B"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "5\u8981\u7D20\u5F31\u70B9\u30E9\u30F3\u30AD\u30F3\u30B0\u306E\u4E00\u756A\u4E0A\u306E\u8981\u7D20\uFF1D\u3042\u306A\u305F\u306E\u30B9\u30B3\u30A2\u3092\u6700\u3082\u5F15\u304D\u4E0B\u3052\u3066\u3044\u308B\u5F31\u70B9\u3067\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "10px" } }, [
    { lbl: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u304C\u5F31\u3044", nm: "\u30C9\u30E9\u30A4\u30D0\u30FC\u65B9\u5411\u6027", d: "OB\u3092\u6E1B\u3089\u3059\u3053\u3068\u304C\u6700\u512A\u5148\u3002" },
    { lbl: "\u30ED\u30F3\u30B0\u30B2\u30FC\u30E0\u304C\u5F31\u3044", nm: "\u4E2D\u30FB\u9577\u8DDD\u96E2\u30A2\u30A4\u30A2\u30F3", d: "150\u301C200Y\u306E\u7CBE\u5EA6\u3092\u78E8\u304F\u3002" },
    { lbl: "\u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0\u304C\u5F31\u3044", nm: "\u30A2\u30D7\u30ED\u30FC\u30C1\u7DF4\u7FD2", d: "60Y\u4EE5\u5185\u3092\u96C6\u4E2D\u7684\u306B\u3002" },
    { lbl: "\u30D1\u30C3\u30C8\u304C\u5F31\u3044", nm: "\u30D1\u30BF\u30FC\u7DF4\u7FD2", d: "3\u30D1\u30C3\u30C8\u6E1B\u306F\u30B9\u30B3\u30A2\u306B\u76F4\u7D50\u3002" }
  ].map(({ lbl, nm, d }) => /* @__PURE__ */ React.createElement("div", { key: nm, style: M.field }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#dc2626", marginBottom: "3px", fontWeight: "700" } }, lbl), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: "#1e293b", marginBottom: "3px" } }, nm), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#64748b", lineHeight: 1.5 } }, d)))), /* @__PURE__ */ React.createElement("div", { style: M.accentB }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u8A73\u7D30\u30E2\u30FC\u30C9\u306A\u3089\u3067\u306F\u306E\u5206\u6790"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u300C\u3069\u306E\u8DDD\u96E2\u3067\uFF0F\u3069\u306E\u30AF\u30E9\u30D6\u3067\u300D\u5931\u6557\u3057\u3066\u3044\u308B\u304B\u304C\u5206\u304B\u308B"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u4F8B\u3048\u3070\u300C150Y\u5E2F\u306E\u6210\u529F\u7387\u304C30%\u300D\u3068\u5206\u304B\u308C\u3070\u3001\u305D\u306E\u8DDD\u96E2\u3067\u306E\u7DF4\u7FD2\u304C\u6700\u512A\u5148\u3068\u5224\u65AD\u3067\u304D\u307E\u3059\u3002\u300C9I\u3088\u308A8I\u306E\u65B9\u304C\u6210\u529F\u7387\u304C\u9AD8\u3044\u300D\u3068\u5206\u304B\u308C\u3070\u3001\u8FF7\u3063\u305F\u3068\u304D\u306E\u5224\u65AD\u6750\u6599\u306B\u306A\u308A\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.accentA }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u30DB\u30FC\u30E0\u753B\u9762"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u300C\u4ECA\u65E5\u306E\u8AB2\u984C\u300D\u3068\u300C\u6210\u9577\u3057\u3066\u3044\u308B\u70B9\u300D"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u30DB\u30FC\u30E0\u306B\u306F\u3001\u76F4\u8FD1\u306E\u8A18\u9332\u304B\u3089\u81EA\u52D5\u3067\u9078\u3093\u3060", /* @__PURE__ */ React.createElement("b", null, "\u4ECA\u65E5\u306E\u8AB2\u984C"), "\uFF08\u4ECA\u3044\u3061\u3070\u3093\u610F\u8B58\u3057\u305F\u3044\u3053\u3068\uFF09\u3001\u81EA\u5206\u3067\u66F8\u304D\u8FBC\u3081\u308B", /* @__PURE__ */ React.createElement("b", null, "\u6C17\u3092\u4ED8\u3051\u305F\u3044\u3053\u3068\uFF08\u30E1\u30E2\uFF09"), "\u3001\u6700\u8FD1\u3088\u304F\u306A\u3063\u3066\u304D\u305F\u70B9\u3092\u307E\u3068\u3081\u305F", /* @__PURE__ */ React.createElement("b", null, "\u6210\u9577\u3057\u3066\u3044\u308B\u70B9"), "\u304C\u8868\u793A\u3055\u308C\u307E\u3059\u3002\u30E9\u30A6\u30F3\u30C9\u524D\u306E\u30C1\u30A7\u30C3\u30AF\u306B\u4F7F\u3048\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.hr }), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("div", { style: M.chBadge("#8b5cf6") }, "4"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: M.secH }, "\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u753B\u50CF\u304B\u3089\u767B\u9332"), /* @__PURE__ */ React.createElement("span", { style: M.secS }, "GORA\uFF0FGDO\u306E\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u5199\u771F\u304B\u3089\u3001\u304B\u3093\u305F\u3093\u53D6\u308A\u8FBC\u307F")))), REXY_IMAGES.basic5 && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement(RexyBubble, { costume: "basic5", size: 64 }, "\u624B\u5165\u529B\u3057\u306A\u304F\u3066\u3082\u3001\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u306E\u5199\u771F\u304B\u3089\u767B\u9332\u3067\u304D\u308B\u3088\uFF01")), /* @__PURE__ */ React.createElement("div", { style: M.accentA }, /* @__PURE__ */ React.createElement("span", { style: M.lbl }, "\u4F7F\u3044\u65B9"), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, M.cardH), { marginBottom: "5px" }) }, "\u30DE\u30A4\u30DA\u30FC\u30B8 \u2192\u300C\u30C7\u30FC\u30BF\u300D\u304B\u3089\u53D6\u308A\u8FBC\u307F"), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u30D8\u30C3\u30C0\u30FC\u53F3\u7AEF\u306E\u{1F464}\uFF08\u30DE\u30A4\u30DA\u30FC\u30B8\uFF09\u3092\u958B\u304D\u3001\u300C\u30C7\u30FC\u30BF\u300D\u30D6\u30ED\u30C3\u30AF\u306E", /* @__PURE__ */ React.createElement("b", null, "\u300C\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\uFF08GORA/GDO\uFF09\u753B\u50CF\u304B\u3089\u767B\u9332\u300D"), "\u3092\u30BF\u30C3\u30D7\u3057\u307E\u3059\u3002")), /* @__PURE__ */ React.createElement("div", { style: M.cardG }, /* @__PURE__ */ React.createElement(Step, { n: "1", color: "#8b5cf6", title: "\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u306E\u5199\u771F\u3092\u9078\u3076", body: "GORA\uFF0FGDO\u306E\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u753B\u9762\u306E\u30B9\u30AF\u30EA\u30FC\u30F3\u30B7\u30E7\u30C3\u30C8\uFF08\u307E\u305F\u306F\u5199\u771F\uFF09\u3092\u9078\u3073\u307E\u3059\u3002" }), /* @__PURE__ */ React.createElement(Step, { n: "2", color: "#8b5cf6", title: "\u81EA\u52D5\u3067\u8AAD\u307F\u53D6\u308A", body: /* @__PURE__ */ React.createElement(React.Fragment, null, "\u30B3\u30FC\u30B9\u540D\u30FB\u5404\u30DB\u30FC\u30EB\u306E\u30B9\u30B3\u30A2\u30FB\u30D1\u30C3\u30C8\u6570\u3092\u81EA\u52D5\u3067\u8AAD\u307F\u53D6\u308A\u307E\u3059\u3002\u30B3\u30FC\u30B9\u540D\u306F\u30B4\u30EB\u30D5\u5834\u30DE\u30B9\u30BF\u3068\u7167\u5408\u3055\u308C\u307E\u3059\u3002") }), /* @__PURE__ */ React.createElement(Step, { n: "3", color: "#8b5cf6", title: "\u5185\u5BB9\u3092\u78BA\u8A8D\u30FB\u4FEE\u6B63", body: /* @__PURE__ */ React.createElement(React.Fragment, null, "\u7D50\u679C\u3092\u78BA\u8A8D\u3057\u3001\u9055\u3063\u3066\u3044\u308C\u3070\u30DB\u30FC\u30EB\u3092\u30BF\u30C3\u30D7\u3057\u3066\u4FEE\u6B63\u3067\u304D\u307E\u3059\u3002", /* @__PURE__ */ React.createElement("b", { style: { color: "#dc2626" } }, "OCR\u306F\u8AA4\u8A8D\u8B58\u3059\u308B\u3053\u3068\u304C\u3042\u308B"), "\u306E\u3067\u3001\u767B\u9332\u524D\u306B\u5FC5\u305A\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002") }), /* @__PURE__ */ React.createElement(Step, { n: "4", color: "#8b5cf6", title: "\u7C21\u6613\u30E2\u30FC\u30C9\u3067\u767B\u9332", body: "\u300C\u7C21\u6613\u30E2\u30FC\u30C9\u3067\u767B\u9332\u300D\u3092\u62BC\u3059\u3068\u30011\u30E9\u30A6\u30F3\u30C9\u3068\u3057\u3066\u4FDD\u5B58\u3055\u308C\u307E\u3059\u3002" })), /* @__PURE__ */ React.createElement("div", { style: M.tipBox }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#16a34a", marginBottom: "8px" } }, "\u3053\u3053\u304C\u30DD\u30A4\u30F3\u30C8"), (() => {
    const proc = (title, steps) => /* @__PURE__ */ React.createElement("div", { key: title, style: { marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "7px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontSize: "10px", marginTop: "2px", flexShrink: 0 } }, "\u25CF"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#1e293b", fontWeight: "700", lineHeight: 1.55 } }, title)), /* @__PURE__ */ React.createElement("ol", { style: { margin: "0 0 0 24px", padding: 0, fontSize: "11px", color: "#64748b", lineHeight: 1.7 } }, steps.map((s) => /* @__PURE__ */ React.createElement("li", { key: s }, s))));
    return /* @__PURE__ */ React.createElement(React.Fragment, null, proc("\u697D\u5929\u30B4\u30EB\u30D5\u30B9\u30B3\u30A2\uFF08GORA\uFF09\u30A2\u30D7\u30EA\u306E\u8AAD\u307F\u53D6\u308A\u624B\u9806", ["\u300C\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\uFF08\u30B9\u30B3\u30A2\u8A73\u7D30\uFF09\u300D\u3092\u958B\u304F", "\u7AEF\u672B\u3092\u6A2A\u5411\u304D\u306B\u3057\u3066\u53F3\u7AEF\u306E\u5408\u8A08\u307E\u3067\u8868\u793A\u3059\u308B", "\u300C\u30D1\u30C3\u30C8\u300D\u306E\u4E0B\u306E\uFF08\uFF0B\uFF09\u30DC\u30BF\u30F3\u3067\u8A73\u7D30\u3092\u8868\u793A\u3059\u308B", "\u753B\u9762\u3092\u30AD\u30E3\u30D7\u30C1\u30E3\u3057\u3066\u5199\u771F\u306B\u4FDD\u5B58\u3059\u308B", "\u30B9\u30B3\u30EC\u30DC\u3067\u753B\u50CF\u3092\u9078\u629E\u3057\u3066\u8AAD\u307F\u53D6\u308B"]), proc("GDO\u30B9\u30B3\u30A2\u30A2\u30D7\u30EA\u306E\u8AAD\u307F\u53D6\u308A\u624B\u9806", ["\u300C\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u300D\u3092\u958B\u304F", "\u30B9\u30B3\u30A2\u753B\u50CF\u3092\u4FDD\u5B58\u3059\u308B", "\u30B9\u30B3\u30EC\u30DC\u3067\u753B\u50CF\u3092\u9078\u629E\u3057\u3066\u8AAD\u307F\u53D6\u308B"]), ["\u753B\u50CF\u304B\u3089\u767B\u9332\u3057\u305F\u30E9\u30A6\u30F3\u30C9\u306F\u7C21\u6613\u30E2\u30FC\u30C9\u3068\u3057\u3066\u4FDD\u5B58\u3055\u308C\u307E\u3059\uFF08\u30B9\u30B3\u30A2\u30FB\u8A55\u4FA1\u30D9\u30FC\u30B9\u306E\u5206\u6790\u304C\u4F7F\u3048\u307E\u3059\uFF09\u3002", "\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u306E\u5F62\u5F0F\u306B\u3088\u3063\u3066\u306F\u5929\u6C17\u30FB\u98A8\u304C\u8AAD\u307F\u53D6\u308C\u306A\u3044\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002\u305D\u306E\u5834\u5408\u306F\u300C\u8981\u5165\u529B\u300D\u3068\u306A\u308B\u306E\u3067\u5F8C\u304B\u3089\u8A2D\u5B9A\u3067\u304D\u307E\u3059\u3002", "\u8AAD\u307F\u53D6\u308A\u306F\u3042\u304F\u307E\u3067\u88DC\u52A9\u6A5F\u80FD\u3067\u3059\u3002\u6700\u7D42\u7684\u306A\u5185\u5BB9\u306F\u5FC5\u305A\u3054\u81EA\u8EAB\u3067\u78BA\u8A8D\u3057\u3066\u304B\u3089\u767B\u9332\u3057\u3066\u304F\u3060\u3055\u3044\u3002"].map((t) => /* @__PURE__ */ React.createElement("div", { key: t, style: { display: "flex", gap: "7px", marginBottom: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontSize: "10px", marginTop: "2px", flexShrink: 0 } }, "\u25CF"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.55 } }, t))));
  })()), /* @__PURE__ */ React.createElement("div", { style: M.hr }), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("div", { style: M.chBadge("#ec4899") }, "5"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: M.secH }, "\u30D5\u30A9\u30C8\u30B7\u30A7\u30A2\uFF08\u304A\u307E\u3051\uFF09"), /* @__PURE__ */ React.createElement("span", { style: M.secS }, "\u30E9\u30A6\u30F3\u30C9\u7D50\u679C\u3092\u30D5\u30A9\u30C8\u30AB\u30FC\u30C9\u306B\u3057\u3066\u4FDD\u5B58\u30FB\u30B7\u30A7\u30A2")))), /* @__PURE__ */ React.createElement("div", { style: M.body }, "\u30DB\u30FC\u30E0\u3084\u30C7\u30FC\u30BF\u306E\u30E9\u30A6\u30F3\u30C9\u30AB\u30FC\u30C9\u306B\u3042\u308B", /* @__PURE__ */ React.createElement("b", null, "\u300C\u30D5\u30A9\u30C8\u30AB\u30FC\u30C9\u3092\u4F5C\u6210\u300D"), "\u30DC\u30BF\u30F3\u304B\u3089\u3001\u305D\u306E\u30E9\u30A6\u30F3\u30C9\u306E\u30B9\u30B3\u30A2\u3092\u753B\u50CF\uFF08\u30D5\u30A9\u30C8\u30AB\u30FC\u30C9\uFF09\u306B\u3057\u3066\u4FDD\u5B58\u3067\u304D\u307E\u3059\u3002iPhone\u306F\u5171\u6709\u30B7\u30FC\u30C8\u306E\u300C\u753B\u50CF\u3092\u4FDD\u5B58\u300D\u3067\u30AB\u30E1\u30E9\u30ED\u30FC\u30EB\u3078\u3001PC\u306F\u30C0\u30A6\u30F3\u30ED\u30FC\u30C9\u3055\u308C\u307E\u3059\u3002SNS\u6295\u7A3F\u306A\u3069\u306B\u3069\u3046\u305E\u3002"), /* @__PURE__ */ React.createElement("div", { style: { background: "linear-gradient(135deg,rgba(22,163,74,0.08),rgba(14,165,233,0.08))", border: "1px solid rgba(22,163,74,0.2)", borderRadius: "12px", padding: "20px", marginTop: "16px" } }, REXY_IMAGES.basic8 ? /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "10px" } }, /* @__PURE__ */ React.createElement(RexyBubble, { costume: "basic8", size: 64 }, "\u3055\u3042\u3001Rexy\u3068\u4E00\u7DD2\u306B\u30E9\u30A6\u30F3\u30C9\u3092\u958B\u59CB\u3057\u3088\u3046\uFF01")) : /* @__PURE__ */ React.createElement("div", { style: { fontSize: "16px", fontWeight: "800", color: "#1e293b", marginBottom: "6px", textAlign: "center" } }, "\u3055\u3042\u3001Rexy\u3068\u4E00\u7DD2\u306B\u30E9\u30A6\u30F3\u30C9\u3092\u958B\u59CB\u3057\u3088\u3046\uFF01"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.7, textAlign: "center" } }, "\u30C7\u30FC\u30BF\u304C\u7A4D\u307F\u91CD\u306A\u308B\u307B\u3069\u3001\u6539\u5584\u30DD\u30A4\u30F3\u30C8\u304C\u30AF\u30EA\u30A2\u306B\u306A\u308A\u307E\u3059\u3002", /* @__PURE__ */ React.createElement("br", null), "\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u3088\u308A\u6DF1\u3044\u300C\u81EA\u5206\u3060\u3051\u306E\u6210\u9577\u8A18\u9332\u300D\u3092\u4F5C\u308A\u307E\u3057\u3087\u3046\u3002")), /* @__PURE__ */ React.createElement("div", { style: { background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.35)", borderRadius: "12px", padding: "14px 16px", marginBottom: "12px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#b45309", marginBottom: "8px" } }, "\u26A0 \u30C7\u30FC\u30BF\u306E\u4FDD\u5B58\u3068\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\uFF08\u5FC5\u305A\u304A\u8AAD\u307F\u304F\u3060\u3055\u3044\uFF09"), ["\u8A18\u9332\u3057\u305F\u30C7\u30FC\u30BF\u306F\u3001\u304A\u4F7F\u3044\u306E\u7AEF\u672B\u306E\u30D6\u30E9\u30A6\u30B6\u5185\u306B\u4FDD\u5B58\u3055\u308C\u307E\u3059\uFF08\u30ED\u30FC\u30AB\u30EB\u4FDD\u5B58\uFF09\u3002\u30AF\u30E9\u30A6\u30C9\u306B\u306F\u4FDD\u5B58\u3055\u308C\u307E\u305B\u3093\u3002", "\u305D\u306E\u305F\u3081\u6A5F\u7A2E\u5909\u66F4\u3084\u3001\u5225\u306E\u7AEF\u672B\u30FB\u5225\u30D6\u30E9\u30A6\u30B6\u3067\u306F\u3001\u30C7\u30FC\u30BF\u306F\u81EA\u52D5\u3067\u306F\u5F15\u304D\u7D99\u304C\u308C\u307E\u305B\u3093\u3002", "Safari\u306E\u5C65\u6B74\u30FB\u30B5\u30A4\u30C8\u30C7\u30FC\u30BF\u306E\u524A\u9664\u3084\u3001\u30DB\u30FC\u30E0\u753B\u9762\u304B\u3089\u306E\u524A\u9664\u3067\u30C7\u30FC\u30BF\u304C\u6D88\u3048\u308B\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002", "\u6A5F\u7A2E\u5909\u66F4\u30FB\u8CB7\u3044\u66FF\u3048\u306E\u969B\u306F\u3001\u30DE\u30A4\u30DA\u30FC\u30B8 \u2192\u300C\u30C7\u30FC\u30BF\u300D\u2192\u300C\u30B9\u30B3\u30A2\u30C7\u30FC\u30BF\u7BA1\u7406\u300D\u3067\u30C7\u30FC\u30BF\u3092\u66F8\u304D\u51FA\u3057\uFF08\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\uFF09\u3057\u3001\u65B0\u3057\u3044\u7AEF\u672B\u3067\u30A4\u30F3\u30DD\u30FC\u30C8\uFF08\u5FA9\u5143\uFF09\u3057\u3066\u304F\u3060\u3055\u3044\u3002", "\u4E07\u4E00\u306B\u5099\u3048\u3066\u3001\u3068\u304D\u3069\u304D\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\u3092\u53D6\u3063\u3066\u304A\u304F\u3068\u5B89\u5FC3\u3067\u3059\u3002"].map((t) => /* @__PURE__ */ React.createElement("div", { key: t, style: { display: "flex", gap: "7px", marginBottom: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#d97706", fontSize: "10px", marginTop: "2px", flexShrink: 0 } }, "\u25CF"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.6 } }, t)))));
}
const AnalyticsAIDiagnosisImpl = ({ rounds, avgDrive, effectiveHcp }) => {
  const parseDate = (d) => {
    const p = (d || "").split("/").map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  };
  const formatDate = (d) => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  const completed = [...rounds.filter((r) => r.isComplete && r.hcp != null && Object.keys(r.simpleHoleData || {}).length > 0)].sort((a, b) => dateToNum(b.date) - dateToNum(a.date));
  if (completed.length === 0) {
    return /* @__PURE__ */ React.createElement("div", { style: { padding: "14px 16px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "12px", marginBottom: "16px", display: "flex", alignItems: "center", gap: "10px" } }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "700", color: "#1e293b", marginBottom: "2px" } }, "AI\u8A3A\u65AD"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b" } }, "HCP\u3092\u8A2D\u5B9A\u3057\u3066\u304B\u3089\u30E9\u30A6\u30F3\u30C9\u3092\u8A18\u9332\u3059\u308B\u3068\u5229\u7528\u3067\u304D\u307E\u3059")));
  }
  const targetRounds = completed.slice(0, 20);
  const target5Rounds = completed.slice(0, 5);
  const teeRatesAna = calcHistoricalTeeRates(rounds);
  const avgN = (arr) => {
    const v = arr.filter((x) => x != null);
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  };
  const buildAvgSa = (rList) => {
    const sList = rList.map((r) => calcAnalytics(r, effectiveHcp != null ? effectiveHcp : null, teeRatesAna, avgDrive)).filter(Boolean);
    if (!sList.length) return null;
    const detailList = sList.filter((s) => s.isDetailMode);
    const simpleList = sList.filter((s) => !s.isDetailMode);
    const shortUseDetail = detailList.length >= simpleList.length;
    const shortSrc = shortUseDetail ? detailList : simpleList;
    const shortScoreAvg = avgN(shortSrc.map((s) => s.shortScore));
    const shortShotQualsSel = shortSrc.flatMap((s) => s.shortShotQuals || []);
    const sgList = sList.filter((s) => s.sgReady && s.sg);
    const sgAvg = sgList.length ? {
      teeScore: avgN(sgList.map((s) => s.sg.teeScore)),
      longScore: avgN(sgList.map((s) => s.sg.longScore)),
      shortScore: avgN(sgList.map((s) => s.sg.shortScore)),
      puttScore: avgN(sgList.map((s) => s.sg.puttScore)),
      bunkerScore: sgList.some((s) => s.sg.bunkerScore != null) ? avgN(sgList.filter((s) => s.sg.bunkerScore != null).map((s) => s.sg.bunkerScore)) : null,
      totalSG: avgN(sgList.map((s) => s.sg.totalSG)),
      count: sgList.length
    } : null;
    return {
      sg: sgAvg,
      sgReady: !!sgAvg,
      teeScore: avgN(sList.map((s) => s.teeScore)),
      longScore: avgN(sList.map((s) => s.longScore)),
      shortScore: shortScoreAvg,
      puttScore: avgN(sList.map((s) => s.puttScore)),
      bunkerScore: sList.some((s) => s.bunkerScore != null) ? avgN(sList.filter((s) => s.bunkerScore != null).map((s) => s.bunkerScore)) : null,
      idealGIR: avgN(sList.filter((s) => s.idealGIR != null).map((s) => s.idealGIR)),
      totalScore: avgN(sList.map((s) => s.totalScore)),
      totalPar: avgN(sList.map((s) => s.totalPar)),
      totalPutts: Math.round(avgN(sList.map((s) => s.totalPutts)) * 10) / 10,
      totalOB: Math.round(avgN(sList.map((s) => s.totalOB)) * 10) / 10,
      totalPen: Math.round(avgN(sList.map((s) => s.totalPen)) * 10) / 10,
      totalBunker: Math.round(avgN(sList.map((s) => s.totalBunker)) * 10) / 10,
      holeCount: Math.round(avgN(sList.map((s) => s.holeCount))),
      avgAfterPutts: Math.round(avgN(sList.map((s) => s.avgAfterPutts)) * 10) / 10,
      bunkerHoleCount: Math.round(avgN(sList.map((s) => s.bunkerHoleCount)) * 10) / 10,
      longShotQuals: sList.flatMap((s) => s.longShotQuals || []),
      shortShotQuals: shortShotQualsSel,
      // ショートゲームのグレード閾値は採用したモードに合わせる
      isDetailMode: shortUseDetail
    };
  };
  const avgSa = buildAvgSa(targetRounds);
  const avgSa5 = buildAvgSa(target5Rounds);
  if (!avgSa) return null;
  const buildFlatShd = (rList) => {
    const out = {};
    let idx = 0;
    rList.forEach((r) => {
      Object.values(r.simpleHoleData || {}).forEach((hd) => {
        out[idx++] = hd;
      });
    });
    return out;
  };
  const flatShd = buildFlatShd(targetRounds);
  const oldestDate = targetRounds[targetRounds.length - 1].date;
  const dateRange = `${oldestDate} \u301C ${completed[0].date}`;
  const diagHcp = effectiveHcp != null ? effectiveHcp : 0;
  return /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement(
    AiDiagnosisPanel,
    {
      sa: avgSa,
      sa5: avgSa5,
      shd: flatShd,
      hcp: diagHcp,
      rounds: targetRounds,
      roundId: null,
      showTrend: false,
      label: "AI\u8A3A\u65AD",
      roundCount: targetRounds.length,
      dateRange,
      rexyTip: true
    }
  ), effectiveHcp != null && /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#94a3b8", marginTop: "4px", textAlign: "right" } }, "\u203B\u73FE\u5728\u306E\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\uFF08HC", effectiveHcp, "\uFF09\u57FA\u6E96\u3067\u7B97\u51FA"));
};
const AnalyticsScoreChartImpl = ({ rounds, avgDrive, S, effectiveHcp = null }) => {
  const simpleCompleted = [...rounds.filter((r) => r.isComplete && Object.keys(r.simpleHoleData || {}).length > 0)].sort((a, b) => dateToNum(b.date) - dateToNum(a.date));
  if (simpleCompleted.length < 2) return null;
  const recent = simpleCompleted.slice(0, 5).reverse();
  const teeRatesAna = calcHistoricalTeeRates(rounds);
  const saList = recent.map((r) => {
    var _a, _b;
    const is9H = ((_b = (_a = r.holePars) == null ? void 0 : _a.length) != null ? _b : 18) <= 12;
    const mult = is9H ? 2 : 1;
    return {
      date: r.date,
      sa: calcAnalytics(r, effectiveHcp != null ? effectiveHcp : null, teeRatesAna, avgDrive),
      // 推移グラフは統一HC
      is9H,
      totalScore: Object.values(r.simpleHoleData || {}).reduce((a, h) => a + (h.score || 0), 0) * mult,
      totalPutts: Object.values(r.simpleHoleData || {}).reduce((a, h) => a + (h.putts || 0), 0) * mult,
      totalPar: (r.holePars || Array(18).fill(4)).reduce((a, p) => a + p, 0) * mult
    };
  }).filter((x) => x.sa);
  if (saList.length < 2) return null;
  const useSG = saList.some((x) => x.sa && x.sa.sgReady && x.sa.sg);
  const sgGetV = (sa, k) => {
    var _a, _b;
    return useSG ? sa && sa.sg ? (_a = sa.sg[k]) != null ? _a : null : null : sa ? (_b = sa[k]) != null ? _b : null : null;
  };
  const sc20all = [...rounds.filter((r) => r.isComplete && Object.keys(r.simpleHoleData || {}).length > 0)].sort((a, b) => dateToNum(b.date) - dateToNum(a.date)).slice(0, 20);
  const weightOf = (r) => {
    var _a, _b;
    return ((_b = (_a = r.holePars) == null ? void 0 : _a.length) != null ? _b : 18) <= 12 ? 0.5 : 1;
  };
  const totalWeight20 = sc20all.reduce((a, r) => a + weightOf(r), 0);
  const avg20Score = totalWeight20 ? Math.round(sc20all.reduce((a, r) => a + Object.values(r.simpleHoleData || {}).reduce((s, h) => s + (h.score || 0), 0), 0) / totalWeight20 * 10) / 10 : null;
  const avg20Putts = totalWeight20 ? Math.round(sc20all.reduce((a, r) => a + Object.values(r.simpleHoleData || {}).reduce((s, h) => s + (h.putts || 0), 0), 0) / totalWeight20 * 10) / 10 : null;
  const teeRatesAna20 = calcHistoricalTeeRates(rounds);
  const saList20 = sc20all.map((r) => ({ sa: calcAnalytics(r, effectiveHcp != null ? effectiveHcp : null, teeRatesAna20, avgDrive) })).filter((x) => x.sa);
  const avg20EvalTotal = saList20.length ? Math.round(saList20.reduce((a, x) => {
    const vals = ["teeScore", "longScore", "shortScore", "puttScore", "bunkerScore"].map((k) => x.sa[k]).filter((v) => v != null);
    return a + vals.reduce((s, v) => s + v, 0);
  }, 0) / saList20.length * 10) / 10 : null;
  const avg20ByKey = saList20.length ? (() => {
    const avgK = (k) => {
      const vs = saList20.map((x) => sgGetV(x.sa, k)).filter((v) => v != null);
      return vs.length ? Math.round(vs.reduce((a, v) => a + v, 0) / vs.length * 100) / 100 : null;
    };
    return { teeScore: avgK("teeScore"), longScore: avgK("longScore"), shortScore: avgK("shortScore"), puttScore: avgK("puttScore"), bunkerScore: avgK("bunkerScore") };
  })() : null;
  const LineChart = ({ title, series, yMin, yMax, color, formatY }) => {
    const W = 320, H = 160, padL = 62, padR = 12, padT = 14, padB = 28;
    const n = saList.length;
    const xOf = (i) => padL + i / (n - 1) * (W - padL - padR);
    const yRange = yMax - yMin;
    const yOf = (v) => padT + (1 - (v - yMin) / yRange) * (H - padT - padB);
    const gridVals = [yMin, (yMin + yMax) / 2, yMax];
    return /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, title), /* @__PURE__ */ React.createElement("svg", { width: "100%", viewBox: `0 0 ${W} ${H}`, style: { display: "block" } }, gridVals.map((v, i) => /* @__PURE__ */ React.createElement("g", { key: i }, /* @__PURE__ */ React.createElement("line", { x1: padL, y1: yOf(v).toFixed(1), x2: W - padR, y2: yOf(v).toFixed(1), stroke: "#f1f5f9", strokeWidth: "1" }), /* @__PURE__ */ React.createElement("text", { x: "2", y: (yOf(v) + 4).toFixed(1), textAnchor: "start", fill: "#475569", fontSize: "9" }, formatY ? formatY(v) : v))), yMin < 0 && yMax > 0 && /* @__PURE__ */ React.createElement("line", { x1: padL, y1: yOf(0).toFixed(1), x2: W - padR, y2: yOf(0).toFixed(1), stroke: "rgba(255,255,255,0.2)", strokeWidth: "1", strokeDasharray: "3 2" }), series.map((s, si) => {
      const pts = saList.map((x, i) => [xOf(i), yOf(s.vals[i])]);
      const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
      return /* @__PURE__ */ React.createElement("g", { key: si }, /* @__PURE__ */ React.createElement("path", { d: pathD, fill: "none", stroke: s.color, strokeWidth: "2", strokeLinejoin: "round", strokeLinecap: "round" }), pts.map(([x, y], i) => /* @__PURE__ */ React.createElement("g", { key: i }, /* @__PURE__ */ React.createElement("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: "3.5", fill: s.color }), /* @__PURE__ */ React.createElement("text", { x: x.toFixed(1), y: (y - 7).toFixed(1), textAnchor: "middle", fill: s.color, fontSize: "9", fontWeight: "700" }, s.format ? s.format(s.vals[i]) : s.vals[i]))));
    }), saList.map((x, i) => /* @__PURE__ */ React.createElement("text", { key: i, x: xOf(i).toFixed(1), y: H - 4, textAnchor: "middle", fill: "#475569", fontSize: "8" }, x.date.replace(/\d{4}\//, "").replace(/\/(\d)$/, "/0$1")))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "12px", flexWrap: "wrap", marginTop: "6px" } }, series.map((s) => /* @__PURE__ */ React.createElement("div", { key: s.label, style: { display: "flex", alignItems: "center", gap: "4px", fontSize: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "16px", height: "2px", background: s.color, borderRadius: "1px" } }), /* @__PURE__ */ React.createElement("span", { style: { color: s.color } }, s.label)))));
  };
  const evalKeys = ["teeScore", "longScore", "shortScore", "puttScore", "bunkerScore"];
  const evalVals = saList.flatMap((x) => evalKeys.map((k) => x.sa[k]).filter((v) => v != null));
  const evalMin = Math.floor(Math.min(...evalVals, -1));
  const evalMax = Math.ceil(Math.max(...evalVals, 1));
  const scores = saList.map((x) => x.totalScore);
  const putts = saList.map((x) => x.totalPutts);
  const combinedMin = Math.floor(Math.min(...scores, ...putts)) - 2;
  const combinedMax = Math.ceil(Math.max(...scores, ...putts)) + 2;
  const evalTotals = saList.map((x) => {
    const sa = x.sa;
    if (useSG) return sa.sg ? sa.sg.totalSG : 0;
    const vals = [sa.teeScore, sa.longScore, sa.shortScore, sa.puttScore, sa.bunkerScore].filter((v) => v != null);
    return Math.round(vals.reduce((a, v) => a + v, 0) * 10) / 10;
  });
  const fmtEval = (v) => v == null ? "" : (v >= 0 ? "+" : "") + Math.round(v);
  return /* @__PURE__ */ React.createElement(React.Fragment, null, (() => {
    const W = 340, H = 244, padL = 34, padR = 38, padT = 14, padB = 42;
    const n = saList.length;
    const plotTop = padT, plotBot = H - padB;
    const x0 = padL + 16, x1 = W - padR - 16;
    const xOf = (i) => n <= 1 ? (x0 + x1) / 2 : x0 + i / (n - 1) * (x1 - x0);
    const gap = 24;
    const bandH = (plotBot - plotTop - gap) / 2;
    const scTop = plotTop, scBot = plotTop + bandH;
    const ptTop = scBot + gap, ptBot = plotBot;
    const sMin0 = Math.min(...scores), sMax0 = Math.max(...scores);
    const pMin0 = Math.min(...putts), pMax0 = Math.max(...putts);
    const sPad = Math.max(1, Math.round((sMax0 - sMin0) * 0.25));
    const pPad = Math.max(1, Math.round((pMax0 - pMin0) * 0.25));
    const sMin = sMin0 - sPad, sMax = sMax0 + sPad;
    const pMin = pMin0 - pPad, pMax = pMax0 + pPad;
    const yScore = (v) => scBot - (v - sMin) / (sMax - sMin) * (scBot - scTop);
    const yPutt = (v) => ptBot - (v - pMin) / (pMax - pMin) * (ptBot - ptTop);
    const sgTot = saList.map((x) => x.sa && x.sa.sg ? x.sa.sg.totalSG : null);
    const bkSg = saList.map((x) => x.sa && x.sa.sg ? x.sa.sg.bunkerScore : null);
    const ptSg = saList.map((x) => x.sa && x.sa.sg ? x.sa.sg.puttScore : null);
    const sgtV = sgTot.filter((v) => v != null);
    const bkV = bkSg.filter((v) => v != null);
    const ptV = ptSg.filter((v) => v != null);
    const hasSGt = sgtV.length > 0, hasBK = bkV.length > 0, hasPT = ptV.length > 0;
    const padRng = (lo, hi) => {
      const p = Math.max(0.5, (hi - lo) * 0.3);
      return [Math.floor(lo - p), Math.ceil(hi + p)];
    };
    const upperV = [...sgtV, ...bkV];
    const [sgtMin, sgtMax] = upperV.length ? padRng(Math.min(...upperV), Math.max(...upperV)) : [-1, 1];
    const [ptMin2, ptMax2] = hasPT ? padRng(Math.min(...ptV), Math.max(...ptV)) : [-1, 1];
    const yRsg = (v) => scBot - (v - sgtMin) / (sgtMax - sgtMin || 1) * (scBot - scTop);
    const yRpt = (v) => ptBot - (v - ptMin2) / (ptMax2 - ptMin2 || 1) * (ptBot - ptTop);
    const barW = Math.min(24, Math.floor((x1 - x0) / n * 0.6));
    const fmtSG = (v) => v == null ? "" : (v >= 0 ? "+" : "") + Math.round(v * 10) / 10;
    const linePath = (vals, yFn) => {
      let d = "", started = false;
      vals.forEach((v, i) => {
        if (v == null) {
          started = false;
          return;
        }
        const x = xOf(i), y = yFn(v);
        d += started ? ` L${x.toFixed(1)},${y.toFixed(1)}` : `M${x.toFixed(1)},${y.toFixed(1)}`;
        started = true;
      });
      return d;
    };
    const C_SCORE = "#0ea5e9", C_PUTT = "#16a34a", C_SGTOT = "#ea580c", C_BK = "#ea580c", C_PT = "#ea580c";
    return /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30B9\u30B3\u30A2\u30FB\u30D1\u30C3\u30C8\u6570\u30FB5\u8981\u7D20\u63A8\u79FB\uFF08\u76F4\u8FD15\u30E9\u30A6\u30F3\u30C9\uFF09"), /* @__PURE__ */ React.createElement("svg", { width: "100%", viewBox: `0 0 ${W} ${H}`, style: { display: "block" } }, /* @__PURE__ */ React.createElement("line", { x1: padL, y1: scTop.toFixed(1), x2: W - padR, y2: scTop.toFixed(1), stroke: "#f1f5f9", strokeWidth: "1" }), /* @__PURE__ */ React.createElement("line", { x1: padL, y1: scBot.toFixed(1), x2: W - padR, y2: scBot.toFixed(1), stroke: "#f1f5f9", strokeWidth: "1" }), /* @__PURE__ */ React.createElement("line", { x1: padL, y1: ptTop.toFixed(1), x2: W - padR, y2: ptTop.toFixed(1), stroke: "#f1f5f9", strokeWidth: "1" }), /* @__PURE__ */ React.createElement("line", { x1: padL, y1: ptBot.toFixed(1), x2: W - padR, y2: ptBot.toFixed(1), stroke: "#f1f5f9", strokeWidth: "1" }), /* @__PURE__ */ React.createElement("text", { x: padL - 4, y: (scTop + 3).toFixed(1), textAnchor: "end", fill: "#0ea5e9", fontSize: "8" }, sMax), /* @__PURE__ */ React.createElement("text", { x: padL - 4, y: (scBot + 0).toFixed(1), textAnchor: "end", fill: "#0ea5e9", fontSize: "8" }, sMin), /* @__PURE__ */ React.createElement("text", { x: padL - 4, y: (ptTop + 3).toFixed(1), textAnchor: "end", fill: "#16a34a", fontSize: "8" }, pMax), /* @__PURE__ */ React.createElement("text", { x: padL - 4, y: (ptBot + 0).toFixed(1), textAnchor: "end", fill: "#16a34a", fontSize: "8" }, pMin), /* @__PURE__ */ React.createElement("line", { x1: padL - 3, y1: (scBot + gap * 0.4).toFixed(1), x2: padL + 5, y2: (scBot + gap * 0.62).toFixed(1), stroke: "#cbd5e1", strokeWidth: "1.3" }), /* @__PURE__ */ React.createElement("line", { x1: padL - 3, y1: (scBot + gap * 0.58).toFixed(1), x2: padL + 5, y2: (scBot + gap * 0.8).toFixed(1), stroke: "#cbd5e1", strokeWidth: "1.3" }), /* @__PURE__ */ React.createElement("text", { x: "2", y: (scBot + gap / 2 + 3).toFixed(1), textAnchor: "start", fill: "#cbd5e1", fontSize: "7" }, "\u7701\u7565"), upperV.length > 0 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("text", { x: W - padR + 3, y: (scTop + 3).toFixed(1), textAnchor: "start", fill: C_SGTOT, fontSize: "8" }, fmtSG(sgtMax)), /* @__PURE__ */ React.createElement("text", { x: W - padR + 3, y: (scBot + 0).toFixed(1), textAnchor: "start", fill: C_SGTOT, fontSize: "8" }, fmtSG(sgtMin)), sgtMin < 0 && sgtMax > 0 && /* @__PURE__ */ React.createElement("line", { x1: padL, y1: yRsg(0).toFixed(1), x2: W - padR, y2: yRsg(0).toFixed(1), stroke: "rgba(234,88,12,0.20)", strokeWidth: "1", strokeDasharray: "3 2" })), hasPT && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("text", { x: W - padR + 3, y: (ptTop + 3).toFixed(1), textAnchor: "start", fill: C_PT, fontSize: "8" }, fmtSG(ptMax2)), /* @__PURE__ */ React.createElement("text", { x: W - padR + 3, y: (ptBot + 0).toFixed(1), textAnchor: "start", fill: C_PT, fontSize: "8" }, fmtSG(ptMin2)), ptMin2 < 0 && ptMax2 > 0 && /* @__PURE__ */ React.createElement("line", { x1: padL, y1: yRpt(0).toFixed(1), x2: W - padR, y2: yRpt(0).toFixed(1), stroke: "rgba(234,88,12,0.22)", strokeWidth: "1", strokeDasharray: "3 2" })), scores.map((v, i) => {
      const x = xOf(i), y = yScore(v);
      return /* @__PURE__ */ React.createElement("g", { key: "sc" + i }, /* @__PURE__ */ React.createElement("rect", { x: (x - barW / 2).toFixed(1), y: y.toFixed(1), width: barW, height: Math.max(2, scBot - y).toFixed(1), fill: C_SCORE, rx: "2" }), /* @__PURE__ */ React.createElement("text", { x: x.toFixed(1), y: (scBot + 12).toFixed(1), textAnchor: "middle", fill: "#475569", fontSize: "9", fontWeight: "700" }, v));
    }), putts.map((v, i) => {
      const x = xOf(i), y = yPutt(v);
      return /* @__PURE__ */ React.createElement("g", { key: "pt" + i }, /* @__PURE__ */ React.createElement("rect", { x: (x - barW / 2).toFixed(1), y: y.toFixed(1), width: barW, height: Math.max(2, ptBot - y).toFixed(1), fill: C_PUTT, rx: "2" }), /* @__PURE__ */ React.createElement("text", { x: x.toFixed(1), y: (ptBot + 12).toFixed(1), textAnchor: "middle", fill: "#475569", fontSize: "9", fontWeight: "700" }, v));
    }), hasSGt && /* @__PURE__ */ React.createElement("path", { d: linePath(sgTot, yRsg), fill: "none", stroke: C_SGTOT, strokeWidth: "2", strokeLinejoin: "round", strokeLinecap: "round" }), hasSGt && sgTot.map((v, i) => v == null ? null : /* @__PURE__ */ React.createElement("g", { key: "sgt" + i }, /* @__PURE__ */ React.createElement("circle", { cx: xOf(i).toFixed(1), cy: yRsg(v).toFixed(1), r: "3.2", fill: C_SGTOT }), /* @__PURE__ */ React.createElement("text", { x: xOf(i).toFixed(1), y: (yRsg(v) + 12).toFixed(1), textAnchor: "middle", fill: C_SGTOT, fontSize: "8", fontWeight: "700", stroke: "white", strokeWidth: "2.5", paintOrder: "stroke" }, fmtSG(v)))), hasBK && /* @__PURE__ */ React.createElement("path", { d: linePath(bkSg, yRsg), fill: "none", stroke: C_BK, strokeWidth: "2", strokeDasharray: "2 3", strokeLinejoin: "round", strokeLinecap: "round" }), hasBK && bkSg.map((v, i) => v == null ? null : /* @__PURE__ */ React.createElement("g", { key: "bk" + i }, /* @__PURE__ */ React.createElement("circle", { cx: xOf(i).toFixed(1), cy: yRsg(v).toFixed(1), r: "3.2", fill: C_BK }), /* @__PURE__ */ React.createElement("text", { x: xOf(i).toFixed(1), y: (yRsg(v) - 6).toFixed(1), textAnchor: "middle", fill: C_BK, fontSize: "8", fontWeight: "700", stroke: "white", strokeWidth: "2.5", paintOrder: "stroke" }, fmtSG(v)))), hasPT && /* @__PURE__ */ React.createElement("path", { d: linePath(ptSg, yRpt), fill: "none", stroke: C_PT, strokeWidth: "2", strokeDasharray: "5 3", strokeLinejoin: "round", strokeLinecap: "round" }), hasPT && ptSg.map((v, i) => v == null ? null : /* @__PURE__ */ React.createElement("g", { key: "pts" + i }, /* @__PURE__ */ React.createElement("circle", { cx: xOf(i).toFixed(1), cy: yRpt(v).toFixed(1), r: "3.2", fill: C_PT }), /* @__PURE__ */ React.createElement("text", { x: xOf(i).toFixed(1), y: (yRpt(v) - 6).toFixed(1), textAnchor: "middle", fill: C_PT, fontSize: "8", fontWeight: "700", stroke: "white", strokeWidth: "2.5", paintOrder: "stroke" }, fmtSG(v)))), saList.map((x, i) => /* @__PURE__ */ React.createElement("text", { key: "d" + i, x: xOf(i).toFixed(1), y: H - 6, textAnchor: "middle", fill: "#475569", fontSize: "8" }, x.date.replace(/\d{4}\//, "").replace(/\/(\d)$/, "/0$1")))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "6px" } }, [
      { label: "\u30B9\u30B3\u30A2", color: C_SCORE, bar: true },
      { label: "\u30D1\u30C3\u30C8\u6570", color: C_PUTT, bar: true },
      { label: "TS/LG/SG/PT\u306E\u5408\u8A08", color: C_SGTOT, line: "solid" },
      { label: "BK", color: C_BK, line: "dotted" },
      { label: "PT", color: C_PT, line: "dashed" }
    ].map((s) => /* @__PURE__ */ React.createElement("div", { key: s.label, style: { display: "flex", alignItems: "center", gap: "4px", fontSize: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "16px", height: s.bar ? "10px" : "0px", background: s.bar ? s.color : "transparent", borderTop: s.bar ? "none" : `2px ${s.line} ${s.color}`, borderRadius: s.bar ? "2px" : "0" } }), /* @__PURE__ */ React.createElement("span", { style: { color: s.color } }, s.label)))));
  })(), (() => {
    const W = 340, H = 222, padL = 34, padR = 38, padT = 14, padB = 32;
    const n = saList.length;
    const seriesDef = useSG ? [
      { label: "TS \u30C6\u30A3", color: "#0ea5e9", key: "teeScore", dash: false },
      { label: "LG \u30ED\u30F3\u30B0", color: "#16a34a", key: "longScore", dash: false },
      { label: "SG \u30B7\u30E7\u30FC\u30C8", color: "#fbbf24", key: "shortScore", dash: false },
      { label: "PT \u30D1\u30C3\u30C8", color: "#f472b6", key: "puttScore", dash: false },
      ...saList.some((x) => sgGetV(x.sa, "bunkerScore") != null) ? [{ label: "BK \u30D0\u30F3\u30AB\u30FC", color: "#fb923c", key: "bunkerScore", dash: true }] : []
    ] : [
      { label: "A \u30C6\u30A3", color: "#0ea5e9", key: "teeScore", dash: false },
      { label: "B \u30ED\u30F3\u30B0\u30B2\u30FC\u30E0", color: "#16a34a", key: "longScore", dash: false },
      { label: "C \u30B7\u30E7\u30FC\u30C8\u30B2\u30FC\u30E0", color: "#fbbf24", key: "shortScore", dash: false },
      { label: "D \u30D1\u30C3\u30C8", color: "#f472b6", key: "puttScore", dash: false },
      ...saList.some((x) => sgGetV(x.sa, "bunkerScore") != null) ? [{ label: "E \u30D0\u30F3\u30AB\u30FC", color: "#fb923c", key: "bunkerScore", dash: true }] : []
    ];
    const series = seriesDef.map((s) => __spreadProps(__spreadValues({}, s), { vals: saList.map((x) => sgGetV(x.sa, s.key)) }));
    const allV = series.flatMap((s) => s.vals).filter((v) => v != null);
    const lo = Math.min(...allV, 0), hi = Math.max(...allV, 0);
    const pad = Math.max(0.5, (hi - lo) * 0.18);
    const yMin = lo - pad, yMax = hi + pad;
    const plotTop = padT, plotBot = H - padB;
    const yOf = (v) => plotBot - (v - yMin) / (yMax - yMin || 1) * (plotBot - plotTop);
    const x0 = padL + 16, x1 = W - padR - 16;
    const xOf = (i) => n <= 1 ? (x0 + x1) / 2 : x0 + i / (n - 1) * (x1 - x0);
    const gridV = [];
    for (let v = Math.ceil(yMin); v <= Math.floor(yMax); v++) gridV.push(v);
    const linePath = (vals) => {
      let d = "", started = false;
      vals.forEach((v, i) => {
        if (v == null) {
          started = false;
          return;
        }
        const x = xOf(i), y = yOf(v);
        d += started ? ` L${x.toFixed(1)},${y.toFixed(1)}` : `M${x.toFixed(1)},${y.toFixed(1)}`;
        started = true;
      });
      return d;
    };
    return /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, useSG ? "5\u8981\u7D20\u63A8\u79FB\uFF08\u76F4\u8FD15\u30E9\u30A6\u30F3\u30C9\uFF09" : "\u8A55\u4FA1\u30B9\u30B3\u30A2\u63A8\u79FB\uFF08\u76F4\u8FD15\u30E9\u30A6\u30F3\u30C9\uFF09"), /* @__PURE__ */ React.createElement("svg", { width: "100%", viewBox: "0 0 " + W + " " + H, style: { display: "block" } }, gridV.map((v, i) => /* @__PURE__ */ React.createElement("g", { key: "g" + i }, /* @__PURE__ */ React.createElement(
      "line",
      {
        x1: padL,
        y1: yOf(v).toFixed(1),
        x2: W - padR,
        y2: yOf(v).toFixed(1),
        stroke: v === 0 ? "rgba(100,116,139,0.5)" : "#f1f5f9",
        strokeWidth: v === 0 ? 1.4 : 1
      }
    ), /* @__PURE__ */ React.createElement("text", { x: "2", y: (yOf(v) + 4).toFixed(1), textAnchor: "start", fill: v === 0 ? "#94a3b8" : "#475569", fontSize: "9" }, v > 0 ? "+" + v : v))), series.map((s, si) => /* @__PURE__ */ React.createElement("g", { key: "s" + si }, /* @__PURE__ */ React.createElement(
      "path",
      {
        d: linePath(s.vals),
        fill: "none",
        stroke: s.color,
        strokeWidth: "2",
        strokeDasharray: s.dash ? "4 2" : "none",
        strokeLinejoin: "round",
        strokeLinecap: "round"
      }
    ), s.vals.map((v, i) => v == null ? null : /* @__PURE__ */ React.createElement("circle", { key: i, cx: xOf(i).toFixed(1), cy: yOf(v).toFixed(1), r: "2.6", fill: s.color })))), saList.map((x, i) => /* @__PURE__ */ React.createElement("text", { key: "d" + i, x: xOf(i).toFixed(1), y: H - 8, textAnchor: "middle", fill: "#475569", fontSize: "8" }, x.date.replace(/\d{4}\//, "").replace(/\/(\d)$/, "/0$1")))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "6px" } }, series.map((s) => /* @__PURE__ */ React.createElement("div", { key: s.label, style: { display: "flex", alignItems: "center", gap: "4px", fontSize: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "16px", height: s.dash ? "0px" : "2px", background: s.dash ? "transparent" : s.color, borderTop: s.dash ? `2px dashed ${s.color}` : "none", borderRadius: "1px" } }), /* @__PURE__ */ React.createElement("span", { style: { color: s.color } }, s.label)))), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#94a3b8", marginTop: "3px" } }, "\u203B0\u304C\u57FA\u6E96\u30FB\u4E0A\u304C\u30D7\u30E9\u30B9\uFF08\u826F\u3044\uFF09"));
  })());
};
const TREND_ARROW_PATH = "M 12.06 70.82 L 12.49 71.53 L 12.94 72.20 L 13.41 72.86 L 13.89 73.50 L 14.38 74.12 L 14.87 74.73 L 15.38 75.33 L 15.89 75.91 L 16.41 76.47 L 16.94 77.02 L 17.47 77.56 L 18.01 78.09 L 18.56 78.60 L 19.12 79.09 L 19.69 79.57 L 20.27 80.04 L 20.85 80.49 L 21.44 80.93 L 22.04 81.35 L 22.65 81.76 L 23.26 82.15 L 23.89 82.53 L 24.52 82.89 L 25.16 83.23 L 25.81 83.56 L 26.47 83.87 L 27.14 84.17 L 27.81 84.44 L 28.50 84.71 L 29.19 84.95 L 29.89 85.17 L 30.60 85.38 L 31.31 85.57 L 32.03 85.74 L 32.76 85.89 L 33.49 86.03 L 34.24 86.14 L 34.98 86.24 L 35.74 86.32 L 36.50 86.37 L 37.26 86.41 L 38.04 86.43 L 38.81 86.43 L 39.59 86.41 L 40.38 86.37 L 41.17 86.32 L 41.96 86.24 L 42.76 86.14 L 43.56 86.03 L 44.36 85.89 L 45.17 85.74 L 45.98 85.56 L 46.80 85.37 L 47.61 85.16 L 48.43 84.93 L 49.26 84.69 L 50.08 84.42 L 50.91 84.13 L 51.74 83.83 L 52.57 83.51 L 53.41 83.17 L 54.24 82.81 L 55.08 82.43 L 55.92 82.04 L 56.77 81.63 L 57.61 81.20 L 58.46 80.75 L 59.31 80.28 L 60.16 79.80 L 61.02 79.30 L 61.87 78.78 L 62.73 78.24 L 63.59 77.69 L 64.45 77.12 L 65.32 76.53 L 66.19 75.92 L 67.06 75.30 L 67.93 74.66 L 68.81 74.00 L 69.68 73.32 L 70.56 72.63 L 71.44 71.92 L 72.33 71.19 L 73.22 70.44 L 74.10 69.68 L 75.00 68.90 L 75.89 68.10 L 76.79 67.28 L 77.69 66.45 L 89.93 78.25 L 92.06 40.02 L 53.93 43.54 L 66.17 55.34 L 65.46 56.17 L 64.74 56.98 L 64.04 57.78 L 63.33 58.56 L 62.64 59.32 L 61.94 60.06 L 61.25 60.78 L 60.57 61.49 L 59.89 62.18 L 59.21 62.86 L 58.54 63.52 L 57.88 64.16 L 57.21 64.78 L 56.56 65.39 L 55.90 65.98 L 55.25 66.56 L 54.61 67.12 L 53.97 67.66 L 53.34 68.19 L 52.71 68.70 L 52.08 69.19 L 51.46 69.67 L 50.84 70.13 L 50.23 70.58 L 49.62 71.01 L 49.02 71.43 L 48.42 71.83 L 47.83 72.22 L 47.24 72.59 L 46.65 72.94 L 46.07 73.28 L 45.49 73.61 L 44.92 73.92 L 44.35 74.22 L 43.79 74.50 L 43.23 74.77 L 42.67 75.02 L 42.11 75.27 L 41.56 75.49 L 41.02 75.71 L 40.47 75.91 L 39.93 76.09 L 39.39 76.27 L 38.86 76.43 L 38.32 76.58 L 37.79 76.71 L 37.26 76.83 L 36.73 76.94 L 36.20 77.04 L 35.67 77.12 L 35.14 77.19 L 34.62 77.25 L 34.09 77.29 L 33.56 77.32 L 33.04 77.34 L 32.51 77.35 L 31.98 77.34 L 31.45 77.32 L 30.92 77.28 L 30.38 77.23 L 29.85 77.17 L 29.31 77.09 L 28.77 77.00 L 28.23 76.90 L 27.68 76.77 L 27.14 76.64 L 26.59 76.49 L 26.04 76.32 L 25.48 76.14 L 24.93 75.94 L 24.37 75.73 L 23.81 75.50 L 23.25 75.26 L 22.69 74.99 L 22.12 74.72 L 21.55 74.42 L 20.98 74.11 L 20.41 73.79 L 19.83 73.45 L 19.26 73.09 L 18.68 72.71 L 18.10 72.32 L 17.52 71.91 L 16.93 71.49 L 16.35 71.05 L 15.76 70.60 L 15.16 70.13 L 14.56 69.65 L 13.94 69.18 Z";
const TREND_VB_UP = "9.06 37.02 86.00 52.41";
const TREND_VB_DN = "9.06 10.57 86.00 52.41";
const trendArrow = (color, down, size) => /* @__PURE__ */ React.createElement(
  "svg",
  {
    viewBox: down ? TREND_VB_DN : TREND_VB_UP,
    width: size,
    height: Math.round(size * 52.41 / 86),
    style: { verticalAlign: "middle" },
    "aria-hidden": "true"
  },
  /* @__PURE__ */ React.createElement("path", { d: TREND_ARROW_PATH, fill: color, transform: down ? "translate(0,100) scale(1,-1)" : void 0 })
);
const renderTrend = (n5, n20, betterLow, unit, mult) => {
  if (n5 == null || n20 == null || isNaN(n5) || isNaN(n20)) return null;
  const m = mult || 1;
  const diff = Math.round((n5 - n20) * 10) / 10;
  if (Math.abs(diff) < 0.05) {
    return /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, fontSize: "12px", color: "#cbd5e1" } }, "\u2014");
  }
  const improved = betterLow ? diff < 0 : diff > 0;
  const c = improved ? "#16a34a" : "#b91c1c";
  const mag = Math.abs(diff) * m;
  const magStr = unit === "Y" ? String(Math.round(mag)) : (Math.round(mag * 10) / 10).toFixed(1).replace(/\.0$/, "");
  return /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" } }, trendArrow(c, !improved, 24), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", fontWeight: "700", color: c, marginLeft: "1px" } }, magStr, unit));
};
const calcRoundStats = (list) => {
  if (!list.length) return null;
  const statsWeight = list.reduce((a, r) => {
    var _a, _b;
    return a + (((_b = (_a = r.holePars) == null ? void 0 : _a.length) != null ? _b : 18) <= 12 ? 0.5 : 1);
  }, 0);
  const avgScore = statsWeight ? Math.round(list.reduce((a, r) => a + Object.values(r.simpleHoleData || {}).reduce((s, h) => s + (h.score || 0), 0), 0) / statsWeight * 10) / 10 : 0;
  let gir = 0, bogeyOn = 0, holes = 0, recOk = 0, recTot = 0, pbHoles = 0, pbTot = 0;
  list.forEach((r) => {
    const hd = r.simpleHoleData || {};
    const pars = r.holePars || Array(18).fill(4);
    Object.entries(hd).forEach(([hStr, h]) => {
      const par = pars[parseInt(hStr) - 1] || 4;
      holes++;
      pbTot++;
      const shotsToGreen = (h.score || 0) - (h.putts || 0);
      const isGIR = shotsToGreen <= par - 2;
      if (isGIR) gir++;
      if (shotsToGreen <= par - 1) bogeyOn++;
      if (!isGIR) {
        recTot++;
        if ((h.score || 0) <= par) recOk++;
      }
      if ((h.score || 0) <= par) pbHoles++;
    });
  });
  const avgGIR = statsWeight ? Math.round(gir / statsWeight * 10) / 10 : 0;
  const avgBogeyOn = statsWeight ? Math.round(bogeyOn / statsWeight * 10) / 10 : 0;
  const girRate = holes ? Math.round(gir / holes * 1e3) / 10 : 0;
  const bogeyOnRate = holes ? Math.round(bogeyOn / holes * 1e3) / 10 : 0;
  const recoveryRate = recTot ? Math.round(recOk / recTot * 1e3) / 10 : null;
  const parBreakRate = pbTot ? Math.round(pbHoles / pbTot * 1e3) / 10 : null;
  let putts = 0, puttHoles = 0;
  const roundPutts = [];
  list.forEach((r) => {
    const hs = Object.values(r.simpleHoleData || {});
    const rP = hs.reduce((a, h) => a + (h.putts || 0), 0);
    roundPutts.push(rP);
    putts += rP;
    puttHoles += hs.length;
  });
  const avgPuttPerHole = puttHoles ? Math.round(putts / puttHoles * 10) / 10 : null;
  const avgTotalPutts = statsWeight ? Math.round(roundPutts.reduce((a, v) => a + v, 0) / statsWeight * 10) / 10 : 0;
  let ob = 0, pen = 0;
  list.forEach((r) => {
    const hs = Object.values(r.simpleHoleData || {});
    ob += hs.reduce((a, h) => a + (h.ob || 0), 0);
    pen += hs.reduce((a, h) => a + (h.penalty || 0), 0);
  });
  const avgOB = statsWeight ? Math.round(ob / statsWeight * 10) / 10 : 0;
  const avgPenalty = statsWeight ? Math.round(pen / statsWeight * 10) / 10 : 0;
  return { avgScore, avgGIR, avgBogeyOn, girRate, bogeyOnRate, recoveryRate, parBreakRate, avgPuttPerHole, avgTotalPutts, avgOB, avgPenalty };
};
const AnalyticsStatsImpl = ({ rounds, handicap, profile, S }) => {
  const allCompleted = [...rounds.filter((r) => r.isComplete && Object.keys(r.simpleHoleData || {}).length > 0)].sort((a, b) => dateToNum(b.date) - dateToNum(a.date));
  const sc20 = allCompleted.slice(0, 20);
  const sc5 = allCompleted.slice(0, 5);
  if (sc20.length === 0) return null;
  const calcStats = calcRoundStats;
  const s20 = calcStats(sc20);
  const s5 = calcStats(sc5);
  const hcpVal = handicap !== null ? handicap.hcp : profile.manualHcp !== null && profile.manualHcp !== void 0 ? profile.manualHcp : null;
  const ddStats5 = calcDriverDistStats(rounds, 5);
  const ddStats20 = calcDriverDistStats(rounds, 20);
  const ddAvg5 = ddStats5.length > 0 ? Math.round(ddStats5.reduce((a, r) => a + r.avg, 0) / ddStats5.length) : null;
  const ddAvg20 = ddStats20.length > 0 ? Math.round(ddStats20.reduce((a, r) => a + r.avg, 0) / ddStats20.length) : null;
  const fmt2 = (v) => v == null ? "\uFF0D" : String(v);
  const fmtPct = (v) => v == null ? "\uFF0D" : v + "%";
  const statRows = [
    { label: "\u5E73\u5747\u30B9\u30B3\u30A2", v5: fmt2(s5 == null ? void 0 : s5.avgScore), v20: fmt2(s20.avgScore), color: "#16a34a", unit: "", n5: s5 == null ? void 0 : s5.avgScore, n20: s20.avgScore, betterLow: true, diffUnit: "\u6253" },
    { label: "\u5E73\u5747\u30D1\u30C3\u30C8\u6570\uFF081H\uFF09", v5: fmt2(s5 == null ? void 0 : s5.avgPuttPerHole), v20: fmt2(s20.avgPuttPerHole), color: "#94a3b8", unit: "\u6253", n5: s5 == null ? void 0 : s5.avgPuttPerHole, n20: s20.avgPuttPerHole, betterLow: true, diffUnit: "\u6253" },
    { label: "\u5E73\u5747\u30C8\u30FC\u30BF\u30EB\u30D1\u30C3\u30C8\u6570\uFF0818H\uFF09", v5: fmt2(s5 == null ? void 0 : s5.avgTotalPutts), v20: fmt2(s20.avgTotalPutts), color: "#64748b", unit: "\u6253", n5: s5 == null ? void 0 : s5.avgTotalPutts, n20: s20.avgTotalPutts, betterLow: true, diffUnit: "\u6253" },
    { label: "\u30D1\u30FC\u30AA\u30F3\u7387", v5: fmtPct(s5 == null ? void 0 : s5.girRate), v20: fmtPct(s20.girRate), color: "#fbbf24", unit: "", n5: s5 == null ? void 0 : s5.girRate, n20: s20.girRate, betterLow: false, diffUnit: "pt" },
    { label: "\u5E73\u5747\u30D1\u30FC\u30AA\u30F3\u6570\uFF0818H\uFF09", v5: fmt2(s5 == null ? void 0 : s5.avgGIR) + " \u56DE", v20: fmt2(s20.avgGIR) + " \u56DE", color: "#a78bfa", unit: "", n5: s5 == null ? void 0 : s5.avgGIR, n20: s20.avgGIR, betterLow: false, diffUnit: "\u56DE" },
    { label: "\u30DC\u30AE\u30FC\u30AA\u30F3\u7387", v5: fmtPct(s5 == null ? void 0 : s5.bogeyOnRate), v20: fmtPct(s20.bogeyOnRate), color: "#38bdf8", unit: "", n5: s5 == null ? void 0 : s5.bogeyOnRate, n20: s20.bogeyOnRate, betterLow: false, diffUnit: "pt" },
    { label: "\u5E73\u5747\u30DC\u30AE\u30FC\u30AA\u30F3\u6570\uFF0818H\uFF09", v5: fmt2(s5 == null ? void 0 : s5.avgBogeyOn) + " \u56DE", v20: fmt2(s20.avgBogeyOn) + " \u56DE", color: "#7dd3fc", unit: "", n5: s5 == null ? void 0 : s5.avgBogeyOn, n20: s20.avgBogeyOn, betterLow: false, diffUnit: "\u56DE" },
    { label: "\u30EA\u30AB\u30D0\u30EA\u30FC\u7387", v5: fmtPct(s5 == null ? void 0 : s5.recoveryRate), v20: fmtPct(s20.recoveryRate), color: "#fb923c", unit: "", n5: s5 == null ? void 0 : s5.recoveryRate, n20: s20.recoveryRate, betterLow: false, diffUnit: "pt" },
    { label: "\u30D1\u30FC\u30D6\u30EC\u30A4\u30AF\u7387", v5: fmtPct(s5 == null ? void 0 : s5.parBreakRate), v20: fmtPct(s20.parBreakRate), color: "#f472b6", unit: "", n5: s5 == null ? void 0 : s5.parBreakRate, n20: s20.parBreakRate, betterLow: false, diffUnit: "pt" },
    { label: "OB\u6570\uFF0818H\uFF09", v5: fmt2(s5 == null ? void 0 : s5.avgOB), v20: fmt2(s20.avgOB), color: "#dc2626", unit: "\u56DE", n5: s5 == null ? void 0 : s5.avgOB, n20: s20.avgOB, betterLow: true, diffUnit: "\u6253", mult: 2 },
    { label: "\u30DA\u30CA\u30EB\u30C6\u30A3\u6570\uFF0818H\uFF09", v5: fmt2(s5 == null ? void 0 : s5.avgPenalty), v20: fmt2(s20.avgPenalty), color: "#b91c1c", unit: "\u56DE", n5: s5 == null ? void 0 : s5.avgPenalty, n20: s20.avgPenalty, betterLow: true, diffUnit: "\u6253" }
  ];
  return /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "Stats"), hcpVal != null && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#94a3b8", fontWeight: "500" } }, "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\uFF08\u53C2\u8003\u5024\uFF09"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "17px", fontWeight: "800", color: "#0ea5e9" } }, hcpVal)), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "flex-end", gap: "0", padding: "6px 0 2px", borderBottom: "1px solid rgba(226,232,240,0.5)" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#f59e0b", fontWeight: "700", minWidth: "56px", textAlign: "right" } }, "\u76F4\u8FD15R"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#0ea5e9", fontWeight: "700", minWidth: "64px", textAlign: "right" } }, "\u76F4\u8FD120R")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "0px" } }, statRows.map((row, i) => /* @__PURE__ */ React.createElement("div", { key: i, style: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "9px 0",
    borderBottom: i < statRows.length - 1 ? "1px solid #e2e8f0" : "none"
  } }, /* @__PURE__ */ React.createElement("span", { style: { flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "6px", marginRight: "6px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#94a3b8", fontWeight: "500", lineHeight: "1.4" } }, row.label), renderTrend(row.n5, row.n20, row.betterLow, row.diffUnit, row.mult)), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "15px", fontWeight: "700", color: "#f59e0b", minWidth: "56px", textAlign: "right" } }, row.v5, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "500", marginLeft: "1px", color: "#64748b" } }, row.unit)), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "15px", fontWeight: "800", color: row.color, minWidth: "64px", textAlign: "right" } }, row.v20, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "500", marginLeft: "1px" } }, row.unit))))), (ddAvg5 != null || ddAvg20 != null) && /* @__PURE__ */ React.createElement("div", { style: { borderTop: "1px solid #e2e8f0", paddingTop: "10px", marginTop: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#94a3b8", fontWeight: "500", flex: 1, minWidth: 0 } }, /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "6px" } }, /* @__PURE__ */ React.createElement("span", null, "\u5E73\u5747\u30C9\u30E9\u30A4\u30D3\u30F3\u30B0\u30C7\u30A3\u30B9\u30BF\u30F3\u30B9"))), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "15px", fontWeight: "700", color: "#f59e0b", minWidth: "56px", textAlign: "right" } }, ddAvg5 != null ? ddAvg5 : "\uFF0D", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "500", marginLeft: "1px", color: "#64748b" } }, "Y")), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "15px", fontWeight: "800", color: "#16a34a", minWidth: "64px", textAlign: "right" } }, ddAvg20 != null ? ddAvg20 : "\uFF0D", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "500", marginLeft: "2px", color: "#64748b" } }, "Y")))), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "10px", paddingTop: "8px", borderTop: "1px solid rgba(226,232,240,0.6)" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: "14px", fontSize: "10px", color: "#94a3b8" } }, /* @__PURE__ */ React.createElement("span", { style: { display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" } }, trendArrow("#16a34a", false, 20), /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontWeight: "700", marginLeft: "2px" } }, "\u6539\u5584")), /* @__PURE__ */ React.createElement("span", { style: { display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" } }, trendArrow("#b91c1c", true, 20), /* @__PURE__ */ React.createElement("span", { style: { color: "#b91c1c", fontWeight: "700", marginLeft: "2px" } }, "\u60AA\u5316")), /* @__PURE__ */ React.createElement("span", { style: { whiteSpace: "nowrap" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#cbd5e1" } }, "\u2014"), " \u6A2A\u3070\u3044"))), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#94a3b8", marginTop: "8px", lineHeight: "1.5" } }, /* @__PURE__ */ React.createElement("div", null, "\u203B\u76F4\u8FD15\u30E9\u30A6\u30F3\u30C9\u3068\u76F4\u8FD120\u30E9\u30A6\u30F3\u30C9\u306E\u5DEE\u3002OB\u6570\u306F1OB\uFF1D2\u6253\u63DB\u7B97\uFF08%\u7CFB\u306F\u30DD\u30A4\u30F3\u30C8\u5DEE\uFF09"), /* @__PURE__ */ React.createElement("div", null, "\u203B\u30D1\u30FC\u30AA\u30F3\uFF1A\u30B9\u30B3\u30A2\uFF0D\u30D1\u30C3\u30C8\u6570 \u2264 Par\uFF0D2\u306E\u30DB\u30FC\u30EB"), /* @__PURE__ */ React.createElement("div", null, "\u203B\u30DC\u30AE\u30FC\u30AA\u30F3\uFF1A\u30B9\u30B3\u30A2\uFF0D\u30D1\u30C3\u30C8\u6570 \u2264 Par\uFF0D1\u306E\u30DB\u30FC\u30EB"), /* @__PURE__ */ React.createElement("div", null, "\u203B\u30EA\u30AB\u30D0\u30EA\u30FC\u7387\uFF1A\u30D1\u30FC\u30AA\u30F3\u5931\u6557\u30DB\u30FC\u30EB\u3067Par\u4EE5\u4E0B\u3092\u53D6\u3063\u305F\u5272\u5408"), /* @__PURE__ */ React.createElement("div", null, "\u203B\u30D1\u30FC\u30D6\u30EC\u30A4\u30AF\u7387\uFF1A\u30B9\u30B3\u30A2\u304CPar\u4EE5\u4E0B\u306E\u30DB\u30FC\u30EB\u306E\u5272\u5408"), /* @__PURE__ */ React.createElement("div", null, "\u203B\u5E73\u5747\u30C9\u30E9\u30A4\u30D3\u30F3\u30B0\u30C7\u30A3\u30B9\u30BF\u30F3\u30B9\uFF1APar4/5\u306E\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u30671W\u4F7F\u7528\u25CB\u306E\u307F\uFF0F\u30DB\u30FC\u30EB\u8DDD\u96E2\uFF0D\u6B8B\u308A\u8DDD\u96E2")));
};
const StatsLockedCard = ({ title, desc, S }) => /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("label", { style: __spreadProps(__spreadValues({}, S.lbl), { marginBottom: 0 }) }, title), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "8px", fontWeight: "700", color: "#0ea5e9", background: "rgba(14,165,233,0.10)", borderRadius: "4px", padding: "1px 5px", whiteSpace: "nowrap" } }, "\u8A73\u7D30\u30E2\u30FC\u30C9")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "flex-start", gap: "8px", fontSize: "11px", color: "#94a3b8", lineHeight: 1.6, padding: "11px 12px", background: "#f8fafc", border: "1px dashed #e2e8f0", borderRadius: "10px" } }, /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true", style: { flexShrink: 0 } }, "\u{1F512}"), /* @__PURE__ */ React.createElement("span", null, desc)));
const AnalyticsPuttStatsImpl = ({ rounds, S }) => {
  const distStats = PUTT_BANDS.map(() => ({ total: 0, one: 0, three: 0, putts: 0 }));
  rounds.filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData).forEach((r) => {
    Object.values(r.holeData).forEach((hInfo) => {
      const pinM = hInfo.pinDistM != null ? hInfo.pinDistM : hInfo.pinDist != null && PUTT_LABEL_M[hInfo.pinDist] != null ? PUTT_LABEL_M[hInfo.pinDist] : null;
      if (pinM == null) return;
      const bi = PUTT_BANDS.findIndex((b) => pinM > b.lo && pinM <= b.hi);
      if (bi < 0) return;
      const puttShot = (hInfo.shots || []).find((s) => s.categoryKey === "putt");
      if (!puttShot) return;
      const putts = puttShot.shotCount;
      distStats[bi].total += 1;
      distStats[bi].putts += putts;
      if (putts === 1) distStats[bi].one += 1;
      if (putts >= 3) distStats[bi].three += 1;
    });
  });
  const rows = PUTT_BANDS.map((b, i) => __spreadValues({ label: b.label }, distStats[i])).filter((r) => r.total > 0);
  if (rows.length === 0) return /* @__PURE__ */ React.createElement(StatsLockedCard, { S, title: "\u8DDD\u96E2\u5225\u30D1\u30C3\u30C8\u7D71\u8A08", desc: "\u8A73\u7D30\u30E2\u30FC\u30C9\u3067\u30D1\u30C3\u30C8\u8DDD\u96E2\u3092\u8A18\u9332\u3059\u308B\u3068\u30011m\u30FB2m\u30FB3m\u2026\u306E\u8DDD\u96E2\u5225\u30D1\u30C3\u30C8\u6210\u529F\u7387\uFF081\u30D1\u30C3\u30C8\u7387\u30FB3\u30D1\u30C3\u30C8\u7387\uFF09\u304C\u898B\u3089\u308C\u307E\u3059\u3002" });
  return /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u8DDD\u96E2\u5225\u30D1\u30C3\u30C8\u7D71\u8A08\uFF08\u8A73\u7D30\u30E2\u30FC\u30C9\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { overflowX: "auto" } }, /* @__PURE__ */ React.createElement("table", { style: { width: "100%", borderCollapse: "collapse", fontSize: "11px", minWidth: "280px" } }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", { style: { borderBottom: "1px solid #e2e8f0" } }, ["\u8DDD\u96E2", "\u56DE\u6570", "1\u30D1\u30C3\u30C8\u7387", "3\u30D1\u30C3\u30C8\u7387", "\u5E73\u5747"].map((h) => /* @__PURE__ */ React.createElement("th", { key: h, style: { padding: "6px 4px", textAlign: "center", color: "#475569", fontWeight: "700", whiteSpace: "nowrap" } }, h)))), /* @__PURE__ */ React.createElement("tbody", null, rows.map((r, i) => {
    const onePct = Math.round(r.one / r.total * 100);
    const thrPct = Math.round(r.three / r.total * 100);
    const avg = Math.round(r.putts / r.total * 10) / 10;
    return /* @__PURE__ */ React.createElement("tr", { key: i, style: { borderBottom: "1px solid rgba(255,255,255,0.04)" } }, /* @__PURE__ */ React.createElement("td", { style: { padding: "8px 4px", textAlign: "center", color: "#93c5fd", fontWeight: "700", whiteSpace: "nowrap" } }, r.label), /* @__PURE__ */ React.createElement("td", { style: { padding: "8px 4px", textAlign: "center", color: "#64748b" } }, r.total), /* @__PURE__ */ React.createElement("td", { style: {
      padding: "8px 4px",
      textAlign: "center",
      fontWeight: "700",
      color: onePct >= 60 ? "#16a34a" : onePct >= 30 ? "#fbbf24" : "#94a3b8"
    } }, onePct, "%"), /* @__PURE__ */ React.createElement("td", { style: {
      padding: "8px 4px",
      textAlign: "center",
      fontWeight: "700",
      color: thrPct === 0 ? "#16a34a" : thrPct <= 10 ? "#fbbf24" : "#dc2626"
    } }, thrPct, "%"), /* @__PURE__ */ React.createElement("td", { style: { padding: "8px 4px", textAlign: "center", color: "#1e293b", fontWeight: "800" } }, avg));
  })))), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#94a3b8", marginTop: "8px" } }, "\u203B\u8A73\u7D30\u30E2\u30FC\u30C9\u3067\u8DDD\u96E2\u3092\u8A18\u9332\u3057\u305F\u30DB\u30FC\u30EB\u306E\u307F\u96C6\u8A08"));
};
const AnalyticsDistanceStatsImpl = ({ rounds, S }) => {
  const allShots = rounds.filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData).flatMap((r) => Object.values(r.holeData).flatMap((h) => h.shots || [])).filter((s) => s.quality !== void 0 && s.categoryKey !== "putt");
  if (allShots.length === 0) return /* @__PURE__ */ React.createElement(StatsLockedCard, { S, title: "\u6B8B\u308A\u8DDD\u96E2\u5225 \u25CB/\xD7\u7387", desc: "\u8A73\u7D30\u30E2\u30FC\u30C9\u30671\u6253\u305A\u3064\uFF08\u6B8B\u308A\u8DDD\u96E2\u30FB\u7D50\u679C\uFF09\u3092\u8A18\u9332\u3059\u308B\u3068\u3001\u6B8B\u308A\u8DDD\u96E2\u5E2F\u3054\u3068\u306E\u30CA\u30A4\u30B9\u30B7\u30E7\u30C3\u30C8\u7387\uFF08\u25CB\u7387\u30FB\xD7\u7387\uFF09\u304C\u898B\u3089\u308C\u307E\u3059\u3002" });
  const BANDS = [];
  for (let i = 1; i <= 15; i++) BANDS.push({ key: i, label: `${(i - 1) * 10 + 1}\u301C${i * 10}Y` });
  BANDS.push({ key: 16, label: "150Y\u8D85" });
  const bandOf = (d) => d <= 150 ? Math.max(1, Math.ceil(d / 10)) : 16;
  const distMap = {};
  BANDS.forEach((b) => {
    distMap[b.key] = { total: 0, good: 0, bad: 0 };
  });
  allShots.forEach((s) => {
    var _a;
    const d = s.remainDistRaw != null && Number.isFinite(s.remainDistRaw) && s.remainDistRaw > 0 ? s.remainDistRaw : (_a = DIST_LABEL_MID[s.remainDist]) != null ? _a : null;
    if (d == null || d <= 0) return;
    const m = distMap[bandOf(d)];
    m.total += 1;
    if (s.quality === "\u25CB") m.good += 1;
    if (s.quality === "\xD7") m.bad += 1;
  });
  const rows = BANDS.map((b) => __spreadValues({ label: b.label }, distMap[b.key])).filter((r) => r.total > 0);
  if (rows.length === 0) return /* @__PURE__ */ React.createElement(StatsLockedCard, { S, title: "\u6B8B\u308A\u8DDD\u96E2\u5225 \u25CB/\xD7\u7387", desc: "\u8A73\u7D30\u30E2\u30FC\u30C9\u30671\u6253\u305A\u3064\uFF08\u6B8B\u308A\u8DDD\u96E2\u30FB\u7D50\u679C\uFF09\u3092\u8A18\u9332\u3059\u308B\u3068\u3001\u6B8B\u308A\u8DDD\u96E2\u5E2F\u3054\u3068\u306E\u30CA\u30A4\u30B9\u30B7\u30E7\u30C3\u30C8\u7387\uFF08\u25CB\u7387\u30FB\xD7\u7387\uFF09\u304C\u898B\u3089\u308C\u307E\u3059\u3002" });
  return /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u6B8B\u308A\u8DDD\u96E2\u5225 \u25CB/\xD7\u7387\uFF08\u8A73\u7D30\u30E2\u30FC\u30C9\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { overflowX: "auto" } }, /* @__PURE__ */ React.createElement("table", { style: { width: "100%", borderCollapse: "collapse", fontSize: "11px", minWidth: "260px" } }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", { style: { borderBottom: "1px solid #e2e8f0" } }, ["\u8DDD\u96E2", "\u56DE\u6570", "\u25CB\u7387", "\xD7\u7387"].map((h) => /* @__PURE__ */ React.createElement("th", { key: h, style: { padding: "6px 4px", textAlign: "center", color: "#475569", fontWeight: "700", whiteSpace: "nowrap" } }, h)))), /* @__PURE__ */ React.createElement("tbody", null, rows.map((r, i) => {
    const gPct = Math.round(r.good / r.total * 100);
    const bPct = Math.round(r.bad / r.total * 100);
    return /* @__PURE__ */ React.createElement("tr", { key: i, style: { borderBottom: "1px solid rgba(255,255,255,0.04)" } }, /* @__PURE__ */ React.createElement("td", { style: { padding: "8px 4px", textAlign: "center", color: "#fbbf24", fontWeight: "700", whiteSpace: "nowrap" } }, r.label), /* @__PURE__ */ React.createElement("td", { style: { padding: "8px 4px", textAlign: "center", color: "#64748b" } }, r.total), /* @__PURE__ */ React.createElement("td", { style: {
      padding: "8px 4px",
      textAlign: "center",
      fontWeight: "800",
      color: gPct >= 60 ? "#16a34a" : gPct >= 30 ? "#fbbf24" : "#94a3b8"
    } }, gPct, "%"), /* @__PURE__ */ React.createElement("td", { style: {
      padding: "8px 4px",
      textAlign: "center",
      fontWeight: "800",
      color: bPct === 0 ? "#16a34a" : bPct <= 20 ? "#fbbf24" : "#dc2626"
    } }, bPct, "%"));
  })))));
};
const AnalyticsClubStatsImpl = ({ rounds, S }) => {
  const allShots = rounds.filter((r) => r.isComplete && r.inputMode === "detail" && r.holeData).flatMap((r) => Object.values(r.holeData).flatMap((h) => h.shots || [])).filter((s) => s.quality !== void 0 && s.categoryKey !== "putt" && s.club);
  if (allShots.length === 0) return /* @__PURE__ */ React.createElement(StatsLockedCard, { S, title: "\u30AF\u30E9\u30D6\u5225 \u25CB/\xD7\u7387", desc: "\u8A73\u7D30\u30E2\u30FC\u30C9\u3067\u4F7F\u7528\u30AF\u30E9\u30D6\u3092\u8A18\u9332\u3059\u308B\u3068\u3001\u30AF\u30E9\u30D6\u3054\u3068\u306E\u30CA\u30A4\u30B9\u30B7\u30E7\u30C3\u30C8\u7387\uFF08\u25CB\u7387\u30FB\xD7\u7387\uFF09\u304C\u898B\u3089\u308C\u307E\u3059\u3002" });
  const clubMap = {};
  allShots.forEach((s) => {
    const cid = normalizeClubId(s.club);
    if (!clubMap[cid]) clubMap[cid] = { total: 0, good: 0, bad: 0 };
    clubMap[cid].total += 1;
    if (s.quality === "\u25CB") clubMap[cid].good += 1;
    if (s.quality === "\xD7") clubMap[cid].bad += 1;
  });
  const clubOrder = CLUB_MASTER.map((c) => c.id);
  const rows = Object.entries(clubMap).map(([club, v]) => __spreadValues({ club }, v)).sort((a, b) => clubOrder.indexOf(a.club) - clubOrder.indexOf(b.club));
  if (rows.length === 0) return /* @__PURE__ */ React.createElement(StatsLockedCard, { S, title: "\u30AF\u30E9\u30D6\u5225 \u25CB/\xD7\u7387", desc: "\u8A73\u7D30\u30E2\u30FC\u30C9\u3067\u4F7F\u7528\u30AF\u30E9\u30D6\u3092\u8A18\u9332\u3059\u308B\u3068\u3001\u30AF\u30E9\u30D6\u3054\u3068\u306E\u30CA\u30A4\u30B9\u30B7\u30E7\u30C3\u30C8\u7387\uFF08\u25CB\u7387\u30FB\xD7\u7387\uFF09\u304C\u898B\u3089\u308C\u307E\u3059\u3002" });
  return /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30AF\u30E9\u30D6\u5225 \u25CB/\xD7\u7387\uFF08\u8A73\u7D30\u30E2\u30FC\u30C9\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { overflowX: "auto" } }, /* @__PURE__ */ React.createElement("table", { style: { width: "100%", borderCollapse: "collapse", fontSize: "11px", minWidth: "240px" } }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", { style: { borderBottom: "1px solid #e2e8f0" } }, ["\u30AF\u30E9\u30D6", "\u56DE\u6570", "\u25CB\u7387", "\xD7\u7387"].map((h) => /* @__PURE__ */ React.createElement("th", { key: h, style: { padding: "6px 4px", textAlign: "center", color: "#475569", fontWeight: "700", whiteSpace: "nowrap" } }, h)))), /* @__PURE__ */ React.createElement("tbody", null, rows.map((r, i) => {
    const gPct = Math.round(r.good / r.total * 100);
    const bPct = Math.round(r.bad / r.total * 100);
    return /* @__PURE__ */ React.createElement("tr", { key: i, style: { borderBottom: "1px solid rgba(255,255,255,0.04)" } }, /* @__PURE__ */ React.createElement("td", { style: { padding: "8px 4px", textAlign: "center", color: "#93c5fd", fontWeight: "800" } }, clubLabel(r.club)), /* @__PURE__ */ React.createElement("td", { style: { padding: "8px 4px", textAlign: "center", color: "#64748b" } }, r.total), /* @__PURE__ */ React.createElement("td", { style: {
      padding: "8px 4px",
      textAlign: "center",
      fontWeight: "800",
      color: gPct >= 60 ? "#16a34a" : gPct >= 30 ? "#fbbf24" : "#94a3b8"
    } }, gPct, "%"), /* @__PURE__ */ React.createElement("td", { style: {
      padding: "8px 4px",
      textAlign: "center",
      fontWeight: "800",
      color: bPct === 0 ? "#16a34a" : bPct <= 20 ? "#fbbf24" : "#dc2626"
    } }, bPct, "%"));
  })))));
};
const AnalyticsSegmentChartsImpl = ({ rounds, S }) => {
  const seg20 = calcSegmentAnalysis(rounds, 20);
  const seg5 = calcSegmentAnalysis(rounds, 5);
  if (!seg20) return null;
  const show20 = seg20.count >= 20;
  const labels = ["1-3", "4-6", "7-9", "10-12", "13-15", "16-18"];
  const C_BLUE = "#378ADD";
  const C_AMBER = "#EF9F27";
  const metrics = [
    { key: "parDiff", title: "\u5BFE\u30D1\u30FC\u30B9\u30B3\u30A2\uFF08\u533A\u9593\u5408\u8A08\uFF09", unit: "", decimals: 1, allowNeg: true, betterLow: true },
    { key: "gir", title: "\u30D1\u30FC\u30AA\u30F3\u7387", unit: "%", decimals: 0, allowNeg: false, fixed100: true, betterLow: false },
    { key: "rec", title: "\u30EA\u30AB\u30D0\u30EA\u30FC\u7387\uFF08\u52A0\u91CD\u5E73\u5747\uFF09", unit: "%", decimals: 0, allowNeg: false, fixed100: true, betterLow: false },
    { key: "putt", title: "\u30D1\u30C3\u30C8\u6570\uFF08\u533A\u9593\u5408\u8A08\uFF09", unit: "", decimals: 1, allowNeg: false, betterLow: true },
    { key: "teeBad", title: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\xD7\u7387", unit: "%", decimals: 0, allowNeg: false, fixed100: true, betterLow: true }
  ];
  const ARROW_LIFT = 6;
  const SegTrendArrow = ({ x1, y1, x2, y2, color }) => {
    const ly1 = y1 - ARROW_LIFT, ly2 = y2 - ARROW_LIFT;
    const ang = Math.atan2(ly2 - ly1, x2 - x1);
    const head = 5;
    const spread = 0.5;
    const hx1 = x2 - head * Math.cos(ang - spread);
    const hy1 = ly2 - head * Math.sin(ang - spread);
    const hx2 = x2 - head * Math.cos(ang + spread);
    const hy2 = ly2 - head * Math.sin(ang + spread);
    return /* @__PURE__ */ React.createElement("g", null, /* @__PURE__ */ React.createElement("line", { x1, y1: ly1, x2, y2: ly2, stroke: color, strokeWidth: "1.8", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("path", { d: `M${x2},${ly2} L${hx1.toFixed(1)},${hy1.toFixed(1)} L${hx2.toFixed(1)},${hy2.toFixed(1)} Z`, fill: color }));
  };
  const SegBar = ({ m }) => {
    const v20 = seg20.segments.map((s) => s[m.key]);
    const v5 = seg5 ? seg5.segments.map((s) => s[m.key]) : null;
    const all = [...show20 ? v20 : [], ...v5 || []];
    let yMin = m.allowNeg ? Math.min(0, ...all) : 0;
    let yMax = m.fixed100 ? 100 : Math.max(...all, 1);
    if (!m.fixed100) yMax = yMax * 1.15;
    if (yMax === yMin) yMax = yMin + 1;
    const W = 340, H = 150, padL = 30, padR = 10, padT = 10, padB = 24;
    const innerW = W - padL - padR, innerH = H - padT - padB;
    const yToPx = (v) => padT + innerH - (v - yMin) / (yMax - yMin) * innerH;
    const groupW = innerW / 6;
    const avg20 = v20.reduce((a, v) => a + v, 0) / v20.length;
    const avg20Px = yToPx(avg20);
    const avg5 = v5 ? v5.reduce((a, v) => a + v, 0) / v5.length : null;
    const avg5Px = avg5 != null ? yToPx(avg5) : null;
    const zeroPx = yMin < 0 && yMax > 0 ? yToPx(0) : null;
    return /* @__PURE__ */ React.createElement("div", { style: { marginTop: "12px", paddingTop: "12px", borderTop: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "700", color: "#1e293b", marginBottom: "4px" } }, m.title), /* @__PURE__ */ React.createElement("svg", { viewBox: `0 0 ${W} ${H}`, style: { width: "100%", height: "auto", display: "block" } }, [0, 0.5, 1].map((t, i) => {
      const val = yMin + (yMax - yMin) * t;
      const y = yToPx(val);
      return /* @__PURE__ */ React.createElement("g", { key: i }, /* @__PURE__ */ React.createElement("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: "#f1f5f9", strokeWidth: "1" }), /* @__PURE__ */ React.createElement("text", { x: padL - 4, y: y + 3, textAnchor: "end", fontSize: "8", fill: "#94a3b8" }, m.decimals === 1 ? val.toFixed(1) : Math.round(val)));
    }), zeroPx != null && /* @__PURE__ */ React.createElement("line", { x1: padL, y1: zeroPx, x2: W - padR, y2: zeroPx, stroke: "#cbd5e1", strokeWidth: "1" }), labels.map((lb, i) => {
      const gx = padL + groupW * i;
      const barCount = show20 ? 2 : 1;
      const gap = show20 ? groupW * 0.1 : 0;
      const usableW = groupW * 0.6;
      const bw = show20 ? (usableW - gap) / 2 : usableW;
      const startX = gx + groupW * 0.2;
      const base = zeroPx != null ? zeroPx : yToPx(yMin);
      const bars = [];
      let arrowEl = null;
      const x5 = show20 ? startX + bw + gap : startX;
      const x20 = startX;
      if (v5) {
        const y5 = yToPx(v5[i]);
        bars.push(/* @__PURE__ */ React.createElement("rect", { key: "b5", x: show20 ? x5 : startX, y: Math.min(y5, base), width: bw, height: Math.abs(base - y5), fill: C_AMBER, rx: "1.5" }));
      }
      if (show20) {
        const y20 = yToPx(v20[i]);
        bars.push(/* @__PURE__ */ React.createElement("rect", { key: "b20", x: x20, y: Math.min(y20, base), width: bw, height: Math.abs(base - y20), fill: C_BLUE, rx: "1.5" }));
        if (v5) {
          const diff = v5[i] - v20[i];
          if (Math.abs(diff) >= (m.decimals === 0 ? 0.5 : 0.05)) {
            const improved = m.betterLow ? diff < 0 : diff > 0;
            const ac = improved ? "#16a34a" : "#b91c1c";
            const x20c = x20 + bw / 2;
            const x5c = x5 + bw / 2;
            const fromY = yToPx(v20[i]);
            const toY = yToPx(v5[i]);
            arrowEl = /* @__PURE__ */ React.createElement(SegTrendArrow, { x1: x20c, y1: fromY, x2: x5c, y2: toY, color: ac });
          }
        }
      }
      return /* @__PURE__ */ React.createElement("g", { key: i }, bars, arrowEl, /* @__PURE__ */ React.createElement("text", { x: gx + groupW / 2, y: H - 8, textAnchor: "middle", fontSize: "8", fill: "#64748b" }, lb));
    }), show20 ? /* @__PURE__ */ React.createElement("line", { x1: padL, y1: avg20Px, x2: W - padR, y2: avg20Px, stroke: C_BLUE, strokeWidth: "1.3", strokeDasharray: "5 4", opacity: "0.8" }) : avg5Px != null && /* @__PURE__ */ React.createElement("line", { x1: padL, y1: avg5Px, x2: W - padR, y2: avg5Px, stroke: C_AMBER, strokeWidth: "1.3", strokeDasharray: "5 4", opacity: "0.8" })));
  };
  return /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "12px" } }, /* @__PURE__ */ React.createElement("div", { style: S.card({ padding: "12px 14px" }) }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", fontWeight: "700", color: "#64748b", marginBottom: "4px" } }, "3\u30DB\u30FC\u30EB\u533A\u9593\u5206\u6790"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginBottom: "10px" } }, "\u533A\u9593\u3054\u3068\u306B\u5F31\u70B9\u3092\u53EF\u8996\u5316\uFF0818H\u30E9\u30A6\u30F3\u30C9\u306E\u307F\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "12px", fontSize: "11px", color: "#64748b" } }, /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "12px", height: "12px", borderRadius: "2px", background: C_AMBER } }), "\u76F4\u8FD1", seg5 ? seg5.count : 0, "\u30E9\u30A6\u30F3\u30C9"), show20 && /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "12px", height: "12px", borderRadius: "2px", background: C_BLUE } }), "\u76F4\u8FD120\u30E9\u30A6\u30F3\u30C9"), show20 ? /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "16px", height: 0, borderTop: `2px dashed ${C_BLUE}` } }), "\u76F4\u8FD120\u30E9\u30A6\u30F3\u30C9\u5E73\u5747") : /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "16px", height: 0, borderTop: `2px dashed ${C_AMBER}` } }), "\u30E9\u30A6\u30F3\u30C9\u5E73\u5747")), show20 && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "12px", fontSize: "10px", color: "#94a3b8", marginTop: "6px" } }, /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "4px" } }, /* @__PURE__ */ React.createElement("svg", { width: "20", height: "10", viewBox: "0 0 20 10" }, /* @__PURE__ */ React.createElement("line", { x1: "2", y1: "5", x2: "15", y2: "5", stroke: "#16a34a", strokeWidth: "1.8", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("path", { d: "M18,5 L13,2.5 L13,7.5 Z", fill: "#16a34a" })), /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontWeight: "700" } }, "\u6539\u5584")), /* @__PURE__ */ React.createElement("span", { style: { display: "flex", alignItems: "center", gap: "4px" } }, /* @__PURE__ */ React.createElement("svg", { width: "20", height: "10", viewBox: "0 0 20 10" }, /* @__PURE__ */ React.createElement("line", { x1: "2", y1: "5", x2: "15", y2: "5", stroke: "#b91c1c", strokeWidth: "1.8", strokeLinecap: "round" }), /* @__PURE__ */ React.createElement("path", { d: "M18,5 L13,2.5 L13,7.5 Z", fill: "#b91c1c" })), /* @__PURE__ */ React.createElement("span", { style: { color: "#b91c1c", fontWeight: "700" } }, "\u60AA\u5316")), /* @__PURE__ */ React.createElement("span", null, "\u77E2\u5370\u306F 20R \u2192 \u76F4\u8FD15R \u306E\u5909\u5316")), metrics.map((m) => /* @__PURE__ */ React.createElement(SegBar, { key: m.key, m }))));
};
const ToastLayer = React.memo(function ToastLayer2({ toast, weather }) {
  return toast.visible ? /* @__PURE__ */ React.createElement("div", { style: {
    position: "fixed",
    top: "68px",
    left: "50%",
    transform: "translateX(-50%)",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    background: "#f0fdf4",
    border: "1px solid #86efac",
    borderRadius: "14px",
    padding: "8px 18px 8px 10px",
    zIndex: 9999,
    boxShadow: "0 8px 28px rgba(0,0,0,0.18)",
    textAlign: "left",
    maxWidth: "min(88vw, 320px)",
    transition: "opacity 0.3s ease",
    pointerEvents: "none"
  } }, (() => {
    const tc = toast.pose || rexyCostumeForWeather(weather);
    return REXY_IMAGES[tc] ? /* @__PURE__ */ React.createElement(RexyIcon, { costume: tc, size: 46, alt: "" }) : null;
  })(), /* @__PURE__ */ React.createElement("span", { style: { color: "#15803d", fontWeight: "700", fontSize: "15px", lineHeight: 1.4, whiteSpace: "pre-line" } }, toast.message)) : null;
});
const PinDistModal = React.memo(function PinDistModal2({ holeNumLabel, onSelect }) {
  return /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.72)", backdropFilter: "blur(6px)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 500, padding: "0 0 20px 0" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid rgba(96,165,250,0.3)", borderRadius: "20px 20px 16px 16px", padding: "20px 18px 24px", width: "100%", maxWidth: "420px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "15px", fontWeight: "800", color: "#1e293b" } }, "\u30AB\u30C3\u30D7\u307E\u3067\u306E\u8DDD\u96E2"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#475569", marginTop: "2px" } }, holeNumLabel, "\u756A\u30DB\u30FC\u30EB")), /* @__PURE__ */ React.createElement(
    "button",
    {
      style: { padding: "5px 12px", borderRadius: "8px", border: "1px solid #e2e8f0", background: "transparent", color: "#475569", fontSize: "12px", fontWeight: "700", cursor: "pointer" },
      onClick: () => onSelect(null)
    },
    "\u30B9\u30AD\u30C3\u30D7"
  )), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" } }, PIN_DIST_OPTIONS.map((opt) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: opt.id,
      onClick: () => onSelect(opt.label),
      style: {
        padding: "14px 8px",
        borderRadius: "10px",
        cursor: "pointer",
        border: "1px solid rgba(96,165,250,0.3)",
        background: "rgba(96,165,250,0.08)",
        color: "#93c5fd",
        fontSize: "14px",
        fontWeight: "800",
        textAlign: "center"
      }
    },
    opt.label
  )))));
});
const ExportModal = React.memo(function ExportModal2({ roundsCount, exportJson, onClose }) {
  return /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 600, padding: "16px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid rgba(96,165,250,0.3)", borderRadius: "16px", padding: "20px", width: "100%", maxWidth: "420px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "15px", fontWeight: "800", color: "#1e293b", marginBottom: "4px" } }, "\u30C7\u30FC\u30BF\u66F8\u304D\u51FA\u3057\uFF08", roundsCount, "\u4EF6\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#16a34a", fontWeight: "700", marginBottom: "8px" } }, "\u30C6\u30AD\u30B9\u30C8\u30A8\u30EA\u30A2\u3092\u30BF\u30C3\u30D7 \u2192 \u5168\u9078\u629E\u3055\u308C\u307E\u3059 \u2192 \u30B3\u30D4\u30FC\uFF08Ctrl+C / \u2318C\uFF09"), /* @__PURE__ */ React.createElement(
    "textarea",
    {
      readOnly: true,
      value: exportJson,
      onClick: (e) => e.target.select(),
      onFocus: (e) => e.target.select(),
      style: { width: "100%", height: "140px", background: "rgba(0,0,0,0.5)", border: "2px solid rgba(96,165,250,0.4)", borderRadius: "8px", color: "#93c5fd", fontSize: "10px", padding: "8px", resize: "none", boxSizing: "border-box", fontFamily: "monospace", cursor: "text" }
    }
  ), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "10px", display: "flex", justifyContent: "flex-end" } }, /* @__PURE__ */ React.createElement("button", { onClick: onClose, style: { padding: "10px 20px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.15)", background: "transparent", color: "#94a3b8", fontWeight: "700", fontSize: "13px", cursor: "pointer" } }, "\u9589\u3058\u308B"))));
});
const AnalyticsAIDiagnosis = React.memo(AnalyticsAIDiagnosisImpl);
const AnalyticsScoreChart = React.memo(AnalyticsScoreChartImpl);
const AnalyticsStats = React.memo(AnalyticsStatsImpl);
const StatsCompareImpl = ({ rounds, S }) => {
  const [cmpA, setCmpA] = React.useState({ venues: [], tee: "all", green: "all", period: "all" });
  const [cmpB, setCmpB] = React.useState({ venues: [], tee: "all", green: "all", period: "all" });
  const [openVenue, setOpenVenue] = React.useState(null);
  const completed = React.useMemo(() => [...rounds.filter((r) => r.isComplete && Object.keys(r.simpleHoleData || {}).length > 0)].sort((a, b) => dateToNum(b.date) - dateToNum(a.date)), [rounds]);
  const venueMasterById = React.useMemo(() => {
    const m = /* @__PURE__ */ new Map();
    if (typeof VENUES !== "undefined" && Array.isArray(VENUES)) VENUES.forEach((v) => m.set(v.id, v));
    return m;
  }, []);
  if (completed.length === 0) return null;
  const COMBO_RE = /[（(]\s*([^（）()]+?)\s*(?:→|⇒|->)\s*([^（）()]+?)\s*[）)]\s*$/;
  const cleanCourse = (c) => {
    const s = String(c || "").replace(COMBO_RE, "").trim();
    return s || "\uFF08\u30B3\u30FC\u30B9\u540D\u306A\u3057\uFF09";
  };
  const comboFromCourse = (r) => {
    const m = String(r.course || "").match(COMBO_RE);
    return m ? [m[1], m[2]] : null;
  };
  const comboOf = (r) => {
    const v = r.venueId ? venueMasterById.get(r.venueId) : null;
    if (!v || !Array.isArray(v.subCourses) || v.subCourses.length < 3) return null;
    const fb = comboFromCourse(r);
    const f = r.frontCourse || fb && fb[0];
    const b = r.backCourse || fb && fb[1];
    if (!f || !b) return null;
    if (f === b) return [f];
    const order = v.subCourses.map((c) => c.name);
    const idx = (n) => {
      const i = order.indexOf(n);
      return i < 0 ? 999 : i;
    };
    return [f, b].sort((x, y) => idx(x) - idx(y));
  };
  const shortSub = (n) => {
    const s = String(n).replace(/コース$/, "");
    return s || String(n);
  };
  const venueKeyOf = (r) => {
    const base = r.venueId ? "v:" + r.venueId : "c:" + cleanCourse(r.course);
    const p = comboOf(r);
    return p ? base + "|" + p.join(">") : base;
  };
  const venueLabelOf = (r) => {
    const c = cleanCourse(r.course);
    const p = comboOf(r);
    return p ? c + "\uFF08" + p.map(shortSub).join("\u30FB") + "\uFF09" : c;
  };
  const venueMap = /* @__PURE__ */ new Map();
  completed.forEach((r) => {
    const key = venueKeyOf(r);
    const cur = venueMap.get(key);
    if (cur) cur.count++;
    else venueMap.set(key, { key, label: venueLabelOf(r), count: 1 });
  });
  const venueOpts = [...venueMap.values()].sort((a, b) => b.count - a.count);
  const masterOf = (key) => venueMasterById.get(String(key).split("|")[0].replace(/^v:/, "")) || null;
  const optsFor = (cond, field) => {
    if (cond.venues.length !== 1) return [];
    const key = cond.venues[0];
    const v = masterOf(key);
    const defs = v ? field === "tee" ? v.tees : v.greens : null;
    const labelOf = (id) => {
      const d = defs && defs.find((x) => x.id === id);
      return d && (d.label || d.name) || id;
    };
    const m = /* @__PURE__ */ new Map();
    completed.forEach((r) => {
      if (venueKeyOf(r) !== key) return;
      const val = r[field];
      if (!val) return;
      const cur = m.get(val);
      if (cur) cur.count++;
      else m.set(val, { id: val, label: labelOf(val), count: 1 });
    });
    return [...m.values()].sort((a, b) => b.count - a.count);
  };
  const optLabel = (cond, field, id) => {
    const o = optsFor(cond, field).find((x) => x.id === id);
    return o ? o.label : id;
  };
  const years = [...new Set(completed.map((r) => (r.date || "").split("/")[0]).filter(Boolean))].sort((a, b) => Number(b) - Number(a));
  const today = /* @__PURE__ */ new Date();
  const monthsAgoNum = (m) => {
    const d = new Date(today.getFullYear(), today.getMonth() - m, today.getDate());
    return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate();
  };
  const matchCond = (r, cond) => {
    if (cond.venues.length > 0 && !cond.venues.includes(venueKeyOf(r))) return false;
    if (cond.tee !== "all" && r.tee !== cond.tee) return false;
    if (cond.green !== "all" && r.green !== cond.green) return false;
    if (cond.period !== "all") {
      const dn = dateToNum(r.date);
      if (cond.period === "1m") {
        if (dn < monthsAgoNum(1)) return false;
      } else if (cond.period === "3m") {
        if (dn < monthsAgoNum(3)) return false;
      } else if (cond.period === "6m") {
        if (dn < monthsAgoNum(6)) return false;
      } else if (cond.period === "1y") {
        if (dn < monthsAgoNum(12)) return false;
      } else if (/^y\d{4}$/.test(cond.period)) {
        if ((r.date || "").split("/")[0] !== cond.period.slice(1)) return false;
      }
    }
    return true;
  };
  const listA = completed.filter((r) => matchCond(r, cmpA));
  const listB = completed.filter((r) => matchCond(r, cmpB));
  const sA = calcRoundStats(listA);
  const sB = calcRoundStats(listB);
  const ddAvgOf = (list) => {
    const dd = calcDriverDistStats(list, Infinity);
    return dd.length > 0 ? Math.round(dd.reduce((a, r) => a + r.avg, 0) / dd.length) : null;
  };
  const ddA = ddAvgOf(listA);
  const ddB = ddAvgOf(listB);
  const fmt2 = (v) => v == null ? "\uFF0D" : String(v);
  const fmtPct = (v) => v == null ? "\uFF0D" : v + "%";
  const statDefs = [
    { label: "\u5E73\u5747\u30B9\u30B3\u30A2", get: (s) => fmt2(s.avgScore), color: "#16a34a", unit: "" },
    { label: "\u5E73\u5747\u30D1\u30C3\u30C8\u6570\uFF081H\uFF09", get: (s) => fmt2(s.avgPuttPerHole), color: "#94a3b8", unit: "\u6253" },
    { label: "\u5E73\u5747\u30C8\u30FC\u30BF\u30EB\u30D1\u30C3\u30C8\u6570\uFF0818H\uFF09", get: (s) => fmt2(s.avgTotalPutts), color: "#64748b", unit: "\u6253" },
    { label: "\u30D1\u30FC\u30AA\u30F3\u7387", get: (s) => fmtPct(s.girRate), color: "#fbbf24", unit: "" },
    { label: "\u5E73\u5747\u30D1\u30FC\u30AA\u30F3\u6570\uFF0818H\uFF09", get: (s) => fmt2(s.avgGIR) + " \u56DE", color: "#a78bfa", unit: "" },
    { label: "\u30DC\u30AE\u30FC\u30AA\u30F3\u7387", get: (s) => fmtPct(s.bogeyOnRate), color: "#38bdf8", unit: "" },
    { label: "\u5E73\u5747\u30DC\u30AE\u30FC\u30AA\u30F3\u6570\uFF0818H\uFF09", get: (s) => fmt2(s.avgBogeyOn) + " \u56DE", color: "#7dd3fc", unit: "" },
    { label: "\u30EA\u30AB\u30D0\u30EA\u30FC\u7387", get: (s) => fmtPct(s.recoveryRate), color: "#fb923c", unit: "" },
    { label: "\u30D1\u30FC\u30D6\u30EC\u30A4\u30AF\u7387", get: (s) => fmtPct(s.parBreakRate), color: "#f472b6", unit: "" },
    { label: "OB\u6570\uFF0818H\uFF09", get: (s) => fmt2(s.avgOB), color: "#dc2626", unit: "\u56DE" },
    { label: "\u30DA\u30CA\u30EB\u30C6\u30A3\u6570\uFF0818H\uFF09", get: (s) => fmt2(s.avgPenalty), color: "#b91c1c", unit: "\u56DE" }
  ];
  const periodLabel = (p) => p === "all" ? "\u3059\u3079\u3066" : p === "1m" ? "\u76F4\u8FD11\u30F6\u6708" : p === "3m" ? "\u76F4\u8FD13\u30F6\u6708" : p === "6m" ? "\u76F4\u8FD16\u30F6\u6708" : p === "1y" ? "\u76F4\u8FD11\u5E74" : p.slice(1) + "\u5E74";
  const venueLabel = (cond) => {
    const sel = venueOpts.filter((o) => cond.venues.includes(o.key));
    if (sel.length === 0) return "\u5168\u30B4\u30EB\u30D5\u5834";
    if (sel.length === 1) return sel[0].label;
    return sel[0].label + " \u4ED6" + (sel.length - 1) + "\u4EF6";
  };
  const condSummary = (c) => {
    const parts = [venueLabel(c)];
    if (c.tee !== "all") parts.push(optLabel(c, "tee", c.tee));
    if (c.green !== "all") parts.push(optLabel(c, "green", c.green));
    parts.push(periodLabel(c.period));
    return parts.join("\u30FB");
  };
  const toggleVenue = (cond, setter, key) => {
    const has = cond.venues.includes(key);
    const venues = has ? cond.venues.filter((k) => k !== key) : [...cond.venues, key];
    const keep = venues.length === 1 && cond.venues.length === 1 && venues[0] === cond.venues[0];
    setter(keep ? __spreadProps(__spreadValues({}, cond), { venues }) : __spreadProps(__spreadValues({}, cond), { venues, tee: "all", green: "all" }));
  };
  const selRows = [
    { tag: "A", cond: cmpA, setter: setCmpA, color: "#f59e0b" },
    { tag: "B", cond: cmpB, setter: setCmpB, color: "#0ea5e9" }
  ];
  const colHead = (color, cond, list, s) => /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color, fontWeight: "700", width: "84px", flexShrink: 0, textAlign: "right", lineHeight: 1.5, wordBreak: "break-all" } }, condSummary(cond), /* @__PURE__ */ React.createElement("br", null), "\uFF08", list.length, "R", s ? "" : "\u30FB\u8A72\u5F53\u306A\u3057", "\uFF09");
  return /* @__PURE__ */ React.createElement("div", { style: S.card({ marginBottom: "12px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "STATS\u6BD4\u8F03"), selRows.map(({ tag, cond, setter, color }) => /* @__PURE__ */ React.createElement("div", { key: tag, style: { marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", alignItems: "center" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", fontWeight: "800", color, flexShrink: 0, width: "14px", textAlign: "center" } }, tag), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      onClick: () => setOpenVenue(openVenue === tag ? null : tag),
      style: __spreadProps(__spreadValues({}, S.input), {
        flex: 1,
        minWidth: 0,
        fontSize: "12px",
        padding: "8px",
        textAlign: "left",
        cursor: "pointer",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "6px",
        borderColor: openVenue === tag ? color : void 0
      })
    },
    /* @__PURE__ */ React.createElement("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: cond.venues.length ? "#334155" : "#94a3b8" } }, venueLabel(cond)),
    /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#94a3b8", flexShrink: 0 } }, openVenue === tag ? "\u25B2" : "\u25BC")
  ), /* @__PURE__ */ React.createElement(
    "select",
    {
      value: cond.period,
      onChange: (e) => setter(__spreadProps(__spreadValues({}, cond), { period: e.target.value })),
      style: __spreadProps(__spreadValues({}, S.input), { width: "auto", flexShrink: 0, fontSize: "12px", padding: "8px" })
    },
    /* @__PURE__ */ React.createElement("option", { value: "all" }, "\u3059\u3079\u3066"),
    /* @__PURE__ */ React.createElement("option", { value: "1m" }, "\u76F4\u8FD11\u30F6\u6708"),
    /* @__PURE__ */ React.createElement("option", { value: "3m" }, "\u76F4\u8FD13\u30F6\u6708"),
    /* @__PURE__ */ React.createElement("option", { value: "6m" }, "\u76F4\u8FD16\u30F6\u6708"),
    /* @__PURE__ */ React.createElement("option", { value: "1y" }, "\u76F4\u8FD11\u5E74"),
    years.map((y) => /* @__PURE__ */ React.createElement("option", { key: y, value: "y" + y }, y, "\u5E74"))
  )), cond.venues.length === 1 && (optsFor(cond, "tee").length > 0 || optsFor(cond, "green").length > 0) && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", alignItems: "center", margin: "6px 0 0 20px" } }, /* @__PURE__ */ React.createElement(
    "select",
    {
      value: cond.tee,
      onChange: (e) => setter(__spreadProps(__spreadValues({}, cond), { tee: e.target.value })),
      style: __spreadProps(__spreadValues({}, S.input), { flex: 1, minWidth: 0, fontSize: "11px", padding: "7px" })
    },
    /* @__PURE__ */ React.createElement("option", { value: "all" }, "\u3059\u3079\u3066\u306E\u30C6\u30A3"),
    optsFor(cond, "tee").map((o) => /* @__PURE__ */ React.createElement("option", { key: o.id, value: o.id }, o.label, "\uFF08", o.count, "R\uFF09"))
  ), /* @__PURE__ */ React.createElement(
    "select",
    {
      value: cond.green,
      onChange: (e) => setter(__spreadProps(__spreadValues({}, cond), { green: e.target.value })),
      style: __spreadProps(__spreadValues({}, S.input), { flex: 1, minWidth: 0, fontSize: "11px", padding: "7px" })
    },
    /* @__PURE__ */ React.createElement("option", { value: "all" }, "\u3059\u3079\u3066\u306E\u30B0\u30EA\u30FC\u30F3"),
    optsFor(cond, "green").map((o) => /* @__PURE__ */ React.createElement("option", { key: o.id, value: o.id }, o.label, "\uFF08", o.count, "R\uFF09"))
  )), openVenue === tag && /* @__PURE__ */ React.createElement("div", { style: { margin: "6px 0 0 20px", border: "1px solid #e2e8f0", borderRadius: "8px", overflow: "hidden", background: "#fff" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 10px", borderBottom: "1px solid #e2e8f0", background: "#f8fafc" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#94a3b8" } }, cond.venues.length > 0 ? cond.venues.length + "\u4EF6\u9078\u629E\u4E2D" : "\u672A\u9078\u629E\uFF1D\u5168\u30B4\u30EB\u30D5\u5834"), cond.venues.length > 0 && /* @__PURE__ */ React.createElement(
    "span",
    {
      onClick: () => setter(__spreadProps(__spreadValues({}, cond), { venues: [], tee: "all", green: "all" })),
      style: { fontSize: "10px", color: "#0ea5e9", fontWeight: "700", cursor: "pointer" }
    },
    "\u9078\u629E\u3092\u30AF\u30EA\u30A2"
  )), /* @__PURE__ */ React.createElement("div", { style: { maxHeight: "220px", overflowY: "auto" } }, venueOpts.map((o, i) => /* @__PURE__ */ React.createElement("label", { key: o.key, style: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "9px 10px",
    cursor: "pointer",
    borderBottom: i < venueOpts.length - 1 ? "1px solid #f1f5f9" : "none"
  } }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "checkbox",
      checked: cond.venues.includes(o.key),
      onChange: () => toggleVenue(cond, setter, o.key),
      style: { width: "16px", height: "16px", flexShrink: 0, accentColor: color }
    }
  ), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", flex: 1, minWidth: 0, color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, o.label), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#94a3b8", flexShrink: 0 } }, o.count, "R"))))))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "flex-end", gap: "8px", padding: "8px 0 4px", borderBottom: "1px solid rgba(226,232,240,0.5)" } }, /* @__PURE__ */ React.createElement("span", { style: { flex: 1, minWidth: 0 } }), colHead("#f59e0b", cmpA, listA, sA), colHead("#0ea5e9", cmpB, listB, sB)), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "0px" } }, statDefs.map((row, i) => /* @__PURE__ */ React.createElement("div", { key: i, style: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "8px",
    padding: "9px 0",
    borderBottom: i < statDefs.length - 1 ? "1px solid #e2e8f0" : "none"
  } }, /* @__PURE__ */ React.createElement("span", { style: { flex: 1, minWidth: 0, fontSize: "12px", color: "#94a3b8", fontWeight: "500", lineHeight: "1.4" } }, row.label), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "15px", fontWeight: "700", color: "#f59e0b", width: "84px", flexShrink: 0, textAlign: "right" } }, sA ? row.get(sA) : "\uFF0D", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "500", marginLeft: "1px", color: "#64748b" } }, sA ? row.unit : "")), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "15px", fontWeight: "800", color: row.color, width: "84px", flexShrink: 0, textAlign: "right" } }, sB ? row.get(sB) : "\uFF0D", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "500", marginLeft: "1px" } }, sB ? row.unit : ""))))), (ddA != null || ddB != null) && /* @__PURE__ */ React.createElement("div", { style: { borderTop: "1px solid #e2e8f0", paddingTop: "10px", marginTop: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#94a3b8", fontWeight: "500", flex: 1, minWidth: 0 } }, /* @__PURE__ */ React.createElement("span", null, "\u5E73\u5747\u30C9\u30E9\u30A4\u30D3\u30F3\u30B0\u30C7\u30A3\u30B9\u30BF\u30F3\u30B9")), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "15px", fontWeight: "700", color: "#f59e0b", width: "84px", flexShrink: 0, textAlign: "right" } }, ddA != null ? ddA : "\uFF0D", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "500", marginLeft: "1px", color: "#64748b" } }, "Y")), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "15px", fontWeight: "800", color: "#16a34a", width: "84px", flexShrink: 0, textAlign: "right" } }, ddB != null ? ddB : "\uFF0D", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "500", marginLeft: "2px", color: "#64748b" } }, "Y")))), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#94a3b8", marginTop: "8px", lineHeight: "1.5" } }, /* @__PURE__ */ React.createElement("div", null, "\u203BA\u3068B\u306E\u6761\u4EF6\uFF08\u30B4\u30EB\u30D5\u5834\u30FB\u671F\u9593\uFF09\u3092\u5909\u3048\u3066\u540C\u3058\u7D71\u8A08\u9805\u76EE\u3092\u6BD4\u8F03\u3067\u304D\u307E\u3059"), /* @__PURE__ */ React.createElement("div", null, "\u203B\u30B4\u30EB\u30D5\u5834\u6B04\u3092\u30BF\u30C3\u30D7\u3059\u308B\u3068\u4E00\u89A7\u304C\u958B\u304D\u3001\u8907\u6570\u9078\u629E\u3067\u304D\u307E\u3059\uFF08\u672A\u9078\u629E\uFF1D\u5168\u30B4\u30EB\u30D5\u5834\uFF09"), /* @__PURE__ */ React.createElement("div", null, "\u203B\u30B4\u30EB\u30D5\u5834\u30921\u3064\u3060\u3051\u9078\u3076\u3068\u3001\u305D\u306E\u30B3\u30FC\u30B9\u3067\u8A18\u9332\u306E\u3042\u308B\u30C6\u30A3\u30FB\u30B0\u30EA\u30FC\u30F3\u3092\u6307\u5B9A\u3067\u304D\u307E\u3059"), /* @__PURE__ */ React.createElement("div", null, "\u203B\u5404\u7D71\u8A08\u306E\u5B9A\u7FA9\u306F\u4E0A\u306EStats\u3068\u540C\u3058\u3002\u8A72\u5F53\u30E9\u30A6\u30F3\u30C9\u304C\u306A\u3044\u6761\u4EF6\u306F\u300C\u8A72\u5F53\u306A\u3057\u300D\u3068\u8868\u793A\u3055\u308C\u307E\u3059")));
};
const StatsCompare = React.memo(StatsCompareImpl);
const AnalyticsPuttStats = React.memo(AnalyticsPuttStatsImpl);
const AnalyticsDistanceStats = React.memo(AnalyticsDistanceStatsImpl);
const AnalyticsClubStats = React.memo(AnalyticsClubStatsImpl);
const AnalyticsSegmentCharts = React.memo(AnalyticsSegmentChartsImpl);
const ManualView = React.memo(ManualViewImpl);
function GolfTracker() {
  var _a, _b, _c, _d, _e, _f, _g, _h, _i;
  const [view, setView] = useState("home");
  const [inputMode, setInputMode] = useState("detail");
  const [simpleHoleData, setSimpleHoleData] = useState({});
  const [rounds, setRounds] = useState([]);
  const [importedTestData, setImportedTestData] = useState([]);
  const [roundSearch, setRoundSearch] = useState("");
  const [roundPeriod, setRoundPeriod] = useState("all");
  const [roundListLimit, setRoundListLimit] = useState(20);
  const [dataMgmtOpen, setDataMgmtOpen] = useState(false);
  const [storageLoaded, setStorageLoaded] = useState(false);
  const cleanExitRef = useRef(false);
  const [currentRound, setCurrentRound] = useState(null);
  useEffect(() => {
    if (!currentRound) setInputMode("detail");
  }, [currentRound]);
  const [currentHole, setCurrentHole] = useState(1);
  const [holePars, setHolePars] = useState(Array(18).fill(4));
  const [holeData, setHoleData] = useState({});
  const [showExtraPenaltyModal, setShowExtraPenaltyModal] = useState(false);
  const [extraPenaltyDraft, setExtraPenaltyDraft] = useState(0);
  const [showShotForm, setShowShotForm] = useState(false);
  const [showNewRound, setShowNewRound] = useState(false);
  const [showDiscardWarning, setShowDiscardWarning] = useState(false);
  const [showHcpWarning, setShowHcpWarning] = useState(false);
  const BUY_LINK_URL = "https://note.com/yostvt/n/n1b365d1d69da";
  const DETAIL_FREE_LIMIT = 3;
  const DETAIL_PRICE_LABEL = "\xA5500";
  const UNLOCK_CODES = ["SCRX-EZ6U-98QV"];
  const [detailUnlocked, setDetailUnlocked] = useState(false);
  const [exportUnlocked, setExportUnlocked] = useState(false);
  const [exportText, setExportText] = useState(null);
  const [showDetailPaywall, setShowDetailPaywall] = useState(false);
  const [unlockInput, setUnlockInput] = useState("");
  const [unlockError, setUnlockError] = useState("");
  useEffect(() => {
    try {
      if (ScrxStorage.getItem("golf_detail_unlocked") === "1") setDetailUnlocked(true);
    } catch (_) {
    }
    try {
      if (ScrxStorage.getItem("golf_export_unlocked") === "1") setExportUnlocked(true);
    } catch (_) {
    }
  }, []);
  const [shotDetailRid, setShotDetailRid] = useState(null);
  const [shotListRids, setShotListRids] = useState(/* @__PURE__ */ new Set());
  const [expandedMemos, setExpandedMemos] = useState(/* @__PURE__ */ new Set());
  const [scoreDisplayMode, setScoreDisplayMode] = useState("symbol");
  const [courseName, setCourseName] = useState("");
  const [showYardage, setShowYardage] = useState(false);
  const [setupStep, setSetupStep] = useState(0);
  const [selectedVenue, setSelectedVenue] = useState(null);
  const [venueSearch, setVenueSearch] = useState("");
  const [venueDropdownOpen, setVenueDropdownOpen] = useState(false);
  const [venueTab, setVenueTab] = useState("fav");
  const [geoPos, setGeoPos] = useState(null);
  const [geoStatus, setGeoStatus] = useState("idle");
  const requestGeo = () => {
    if (!navigator.geolocation) {
      setGeoStatus("error");
      return;
    }
    setGeoStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoStatus("ok");
      },
      () => {
        setGeoStatus("error");
      },
      { enableHighAccuracy: false, timeout: 1e4, maximumAge: 6e4 }
    );
  };
  const [selectedCourseA, setSelectedCourseA] = useState(null);
  const [selectedCourseB, setSelectedCourseB] = useState(null);
  const [selectedGreen, setSelectedGreen] = useState(null);
  const [selectedTee, setSelectedTee] = useState(null);
  useEffect(() => {
    if (showNewRound && selectedVenue) {
      requestAnimationFrame(() => {
        const b = document.getElementById("course-select-section");
        if (b) b.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [showNewRound, selectedVenue]);
  const [selectedWeather, setSelectedWeather] = useState("sunny");
  const [selectedWind, setSelectedWind] = useState(0);
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = /* @__PURE__ */ new Date();
    return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
  });
  const [editingRoundId, setEditingRoundId] = useState(null);
  const [editDate, setEditDate] = useState("");
  const [editWeather, setEditWeather] = useState("sunny");
  const [editWind, setEditWind] = useState(0);
  const [editMemo, setEditMemo] = useState("");
  const [editGreen, setEditGreen] = useState(null);
  const [editTee, setEditTee] = useState(null);
  const [showRoundSettings, setShowRoundSettings] = useState(false);
  const [rsDraft, setRsDraft] = useState(null);
  const editingExisting = !!(currentRound && rounds.some((x) => x.id === currentRound.id));
  const TRASH_KEY = "golf_rounds_trash";
  const DAILY_BACKUP_KEY = "golf_rounds_daily_backup";
  const readTrash = () => {
    try {
      const raw = ScrxStorage.getItem(TRASH_KEY);
      const p = raw ? JSON.parse(raw) : [];
      return Array.isArray(p) ? p : [];
    } catch (_) {
      return [];
    }
  };
  const writeTrash = (list) => {
    try {
      ScrxStorage.setItem(TRASH_KEY, JSON.stringify(list.slice(0, 5)));
    } catch (_) {
    }
  };
  const readDailyBackup = () => {
    try {
      const raw = ScrxStorage.getItem(DAILY_BACKUP_KEY);
      const p = raw ? JSON.parse(raw) : null;
      return p && p.date && Array.isArray(p.rounds) ? p : null;
    } catch (_) {
      return null;
    }
  };
  const BACKUP_GENS_KEY = "golf_rounds_backups";
  const MAX_BACKUP_GENS = 2;
  const readBackupGens = () => {
    try {
      const raw = ScrxStorage.getItem(BACKUP_GENS_KEY);
      const p = raw ? JSON.parse(raw) : null;
      if (Array.isArray(p)) return p.filter((b) => b && b.date && Array.isArray(b.rounds));
    } catch (_) {
    }
    const legacy = readDailyBackup();
    return legacy ? [{ date: legacy.date, savedAt: 0, rounds: legacy.rounds }] : [];
  };
  const [trash, setTrash] = useState([]);
  const [dailyBackup, setDailyBackup] = useState(null);
  const [backupGens, setBackupGens] = useState([]);
  const todayStr = () => {
    const d = /* @__PURE__ */ new Date();
    return d.getFullYear() + "/" + String(d.getMonth() + 1).padStart(2, "0") + "/" + String(d.getDate()).padStart(2, "0");
  };
  const saveBackupSnapshot = (list) => {
    if (!Array.isArray(list)) return;
    const today = todayStr();
    const gens = readBackupGens();
    const rest = gens.filter((b) => b.date !== today);
    const next = [{ date: today, savedAt: Date.now(), rounds: list }, ...rest].slice(0, MAX_BACKUP_GENS);
    try {
      ScrxStorage.setItem(BACKUP_GENS_KEY, JSON.stringify(next));
      try {
        ScrxStorage.removeItem(DAILY_BACKUP_KEY);
      } catch (_) {
      }
      setBackupGens(next);
      setDailyBackup(next[0]);
    } catch (_) {
      try {
        const min = [{ date: today, savedAt: Date.now(), rounds: list }];
        ScrxStorage.setItem(BACKUP_GENS_KEY, JSON.stringify(min));
        setBackupGens(min);
        setDailyBackup(min[0]);
      } catch (__) {
        showToast("\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\u306E\u4FDD\u5B58\u306B\u5931\u6557\u3057\u307E\u3057\u305F\uFF08\u7A7A\u304D\u5BB9\u91CF\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\uFF09", "basic7");
      }
    }
  };
  const storageUsageKB = () => {
    try {
      return ScrxStorage.usageKB();
    } catch (_) {
      return null;
    }
  };
  const storageQuotaKB = () => {
    try {
      return ScrxStorage.quotaKB();
    } catch (_) {
      return 5120;
    }
  };
  const CLEANABLE_KEYS = ["golf_test_data", "golf_rounds_broken_backup", "golf_rounds_daily_backup"];
  const cleanableKB = () => {
    try {
      let bytes = 0;
      CLEANABLE_KEYS.forEach((k) => {
        const v = ScrxStorage.getItem(k);
        if (v) bytes += (k.length + v.length) * 2;
      });
      return Math.round(bytes / 1024);
    } catch (_) {
      return 0;
    }
  };
  const [cleanupTick, setCleanupTick] = useState(0);
  const runCleanup = () => {
    const kb = cleanableKB();
    if (kb <= 0) {
      showToast("\u524A\u9664\u3067\u304D\u308B\u4E00\u6642\u30C7\u30FC\u30BF\u306F\u3042\u308A\u307E\u305B\u3093", "basic7");
      return;
    }
    if (!window.confirm("\u4F7F\u3044\u7D42\u308F\u3063\u305F\u4E00\u6642\u30C7\u30FC\u30BF\uFF08\u7D04" + kb.toLocaleString() + " KB\uFF09\u3092\u524A\u9664\u3057\u3066\u7A7A\u304D\u5BB9\u91CF\u3092\u5897\u3084\u3057\u307E\u3059\u3002\n\u203B\u30E9\u30A6\u30F3\u30C9\u8A18\u9332\u30FB\u81EA\u52D5\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\u30FB\u30D7\u30ED\u30D5\u30A3\u30FC\u30EB\u306F\u524A\u9664\u3055\u308C\u307E\u305B\u3093")) return;
    CLEANABLE_KEYS.forEach((k) => {
      try {
        ScrxStorage.removeItem(k);
      } catch (_) {
      }
    });
    setCleanupTick((t) => t + 1);
    showToast("\u4E00\u6642\u30C7\u30FC\u30BF\u3092\u524A\u9664\u3057\u307E\u3057\u305F\uFF08\u7D04" + kb.toLocaleString() + " KB\uFF09", "basic10");
  };
  useEffect(() => {
    if (storageLoaded) setTrash(readTrash());
  }, [storageLoaded]);
  useEffect(() => {
    if (!storageLoaded) return;
    const gens = readBackupGens();
    const today = todayStr();
    if (gens.length > 0 && gens[0].date === today) {
      setBackupGens(gens);
      setDailyBackup(gens[0]);
      return;
    }
    saveBackupSnapshot(rounds);
  }, [storageLoaded]);
  const [showHcDefs, setShowHcDefs] = useState(false);
  const [showFocusEdit, setShowFocusEdit] = useState(false);
  const [focusDraft, setFocusDraft] = useState("");
  const [focusExpanded, setFocusExpanded] = useState(false);
  const [savedClubs, setSavedClubs] = useState([]);
  const [showHcpHint, setShowHcpHint] = useState(false);
  const [ocrStep, setOcrStep] = useState(null);
  const [ocrProgress, setOcrProgress] = useState("");
  const [ocrError, setOcrError] = useState("");
  const [ocr, setOcr] = useState(null);
  const [ocrEditField, setOcrEditField] = useState(null);
  const [ocrSel, setOcrSel] = useState(null);
  const [ocrDoneInfo, setOcrDoneInfo] = useState(null);
  const ocrFileRef = React.useRef(null);
  const [profile, setProfile] = useState({ nickname: "", bestScore: null, targetHcp: null, manualHcp: null, hcpMode: "auto", favoriteVenues: [], driveFrom: null, driveTo: null, focusNote: "" });
  const [profileEdit, setProfileEdit] = useState(null);
  const [toast, setToast] = useState({ message: "", visible: false, pose: null });
  const toastTimerRef = React.useRef(null);
  const announcedRef = React.useRef(/* @__PURE__ */ new Set());
  const prevHcpRef = React.useRef(void 0);
  const hcpInitializedRef = React.useRef(false);
  const showToast = (message, pose = null) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, visible: true, pose });
    toastTimerRef.current = setTimeout(() => setToast({ message: "", visible: false, pose: null }), 2800);
  };
  const scoreToast = (score, par2) => {
    const diff = score - par2;
    const w = currentRound ? currentRound.weather : null;
    if (diff <= -3) showToast("\u30A2\u30EB\u30D0\u30C8\u30ED\u30B9\uFF01\uFF01\u307E\u3055\u304B\u3053\u306E\u76EE\u3067\u898B\u3089\u308C\u308B\u3068\u306F\u601D\u308F\u306A\u304B\u3063\u305F\u3088\uFF5E", rexyPoseWeather("basic3", w));
    else if (diff === -2) showToast("\u30A4\u30FC\u30B0\u30EB\uFF01\uFF01Rexy\u611F\u6FC0\uFF01", rexyPoseWeather("basic3", w));
    else if (diff === -1) showToast("\u3084\u3063\u305F\u30FC\u30FC\u30FC\uFF01\u30CA\u30A4\u30B9\u30D0\u30FC\u30C7\u30A3\uFF01\u3059\u3054\u3044\u3088\uFF5E", rexyPoseWeather("basic1", w));
    else if (diff === 0) showToast("\u30CA\u30A4\u30B9\u30D1\u30FC\uFF01\u3053\u306E\u8ABF\u5B50\uFF01", rexyPoseWeather("basic4", w));
  };
  const saveProfile = (p) => {
    if (p && hasExportMarker(p.nickname)) {
      try {
        ScrxStorage.setItem("golf_export_unlocked", "1");
      } catch (_) {
      }
      setExportUnlocked(true);
      p = __spreadProps(__spreadValues({}, p), { nickname: stripExportMarker(p.nickname) });
    }
    setProfile(p);
  };
  useEffect(() => {
    if (!storageLoaded) return;
    try {
      ScrxStorage.setItem("golf_profile", JSON.stringify(profile));
    } catch (_) {
    }
  }, [profile, storageLoaded]);
  useEffect(() => {
    let __cancelled = false;
    const __boot = () => {
      if (__cancelled) return;
      let localStorageHadProfile = false;
      try {
        const raw = ScrxStorage.getItem("golf_clubs");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setSavedClubs(parsed);
        }
      } catch (_) {
      }
      let localStorageHadRounds = false;
      try {
        const raw = ScrxStorage.getItem("golf_rounds");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            localStorageHadRounds = true;
            const migrated = parsed.map((r) => {
              const base = __spreadProps(__spreadValues({}, r), { shots: r.shots || [] });
              if (base.inputMode === "detail" && Object.keys(base.simpleHoleData || {}).length === 0 && base.holeData) {
                return __spreadProps(__spreadValues({}, base), { simpleHoleData: deriveSimpleHoleData(base.holeData, base.holePars) });
              }
              return base;
            });
            setRounds(migrated);
          }
        }
      } catch (_) {
        try {
          const broken = ScrxStorage.getItem("golf_rounds");
          if (broken) ScrxStorage.setItem("golf_rounds_broken_backup", broken);
        } catch (__) {
        }
      }
      try {
        const raw = ScrxStorage.getItem("golf_current_round");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.currentRound) {
            setCurrentRound(parsed.currentRound);
            setInputMode(parsed.inputMode || "simple");
            setHolePars(parsed.holePars || Array(18).fill(4));
            setCurrentHole(parsed.currentHole || 1);
            if (parsed.inputMode === "simple") {
              setSimpleHoleData(parsed.simpleHoleData || {});
            } else {
              setHoleData(stripEditSnaps(parsed.holeData || {}));
            }
            if (parsed.roundGoal) setRoundGoal(parsed.roundGoal);
            setView("round");
          }
        }
      } catch (_) {
      }
      try {
        const raw = ScrxStorage.getItem("golf_profile");
        if (raw) {
          let parsed = JSON.parse(raw);
          if (hasExportMarker(parsed.nickname)) {
            try {
              ScrxStorage.setItem("golf_export_unlocked", "1");
            } catch (_) {
            }
            setExportUnlocked(true);
            parsed = __spreadProps(__spreadValues({}, parsed), { nickname: stripExportMarker(parsed.nickname) });
            try {
              ScrxStorage.setItem("golf_profile", JSON.stringify(parsed));
            } catch (_) {
            }
          }
          setProfile((p) => __spreadValues(__spreadValues({}, p), parsed));
          const name = parsed.nickname ? parsed.nickname + "\u3055\u3093\uFF01" : "";
          setTimeout(() => showToast(greetingByTime(parsed.nickname), isNightNow() ? "night" : "basic7"), 700);
          localStorageHadProfile = true;
        }
      } catch (_) {
      }
      (async () => {
        try {
          const result = await Promise.resolve({ value: ScrxStorage.getItem("golf_profile") });
          if (!localStorageHadProfile) {
            if (result && result.value) {
              const parsed = JSON.parse(result.value);
              setProfile((p) => __spreadValues(__spreadValues({}, p), parsed));
              const name = parsed.nickname ? parsed.nickname + "\u3055\u3093\uFF01" : "";
              setTimeout(() => showToast(greetingByTime(parsed.nickname), isNightNow() ? "night" : "basic7"), 700);
            } else {
              setTimeout(() => showToast(greetingByTime(), isNightNow() ? "night" : "basic7"), 700);
            }
          }
        } catch (_) {
          if (!localStorageHadProfile) setTimeout(() => showToast(greetingByTime(), isNightNow() ? "night" : "basic7"), 700);
        }
        try {
          const result = await Promise.resolve({ value: ScrxStorage.getItem("golf_clubs") });
          if (result && result.value) {
            const parsed = JSON.parse(result.value);
            if (Array.isArray(parsed)) {
              setSavedClubs((prev) => prev.length === 0 ? parsed : prev);
            }
          }
        } catch (_) {
        }
        if (!localStorageHadRounds) {
          try {
            const result = await Promise.resolve({ value: ScrxStorage.getItem("golf_rounds") });
            if (result && result.value) {
              const parsed = JSON.parse(result.value);
              if (Array.isArray(parsed)) {
                const migrated = parsed.map((r) => {
                  const base = __spreadProps(__spreadValues({}, r), { shots: r.shots || [] });
                  if (base.inputMode === "detail" && Object.keys(base.simpleHoleData || {}).length === 0 && base.holeData) {
                    return __spreadProps(__spreadValues({}, base), { simpleHoleData: deriveSimpleHoleData(base.holeData, base.holePars) });
                  }
                  return base;
                });
                setRounds((prev) => prev.length === 0 ? migrated : prev);
              }
            }
          } catch (_) {
          }
        }
        try {
          const result = await Promise.resolve({ value: ScrxStorage.getItem("golf_test_data") });
          if (result && result.value) {
            const parsed = JSON.parse(result.value);
            if (Array.isArray(parsed)) {
              const migrated = parsed.map((r) => {
                const base = __spreadProps(__spreadValues({}, r), { shots: r.shots || [] });
                if (base.inputMode === "detail" && Object.keys(base.simpleHoleData || {}).length === 0 && base.holeData) {
                  return __spreadProps(__spreadValues({}, base), { simpleHoleData: deriveSimpleHoleData(base.holeData, base.holePars) });
                }
                return base;
              });
              setImportedTestData(migrated);
            }
          }
        } catch (_) {
        }
      })();
      setStorageLoaded(true);
    };
    try {
      ScrxStorage.init().then(__boot).catch(__boot);
    } catch (_) {
      __boot();
    }
    return () => {
      __cancelled = true;
    };
  }, []);
  const [roundMemo, setRoundMemo] = useState("");
  const [selectedOpt, setSelectedOpt] = useState(null);
  const [selectedClub, setSelectedClub] = useState(null);
  const [shotNote, setShotNote] = useState("");
  const [pendingOptId, setPendingOptId] = useState(null);
  const [pendingBadSub, setPendingBadSub] = useState(false);
  const [pendingClubId, setPendingClubId] = useState(null);
  const [pendingDistStep, setPendingDistStep] = useState(false);
  const [newResultId, setNewResultId] = useState(null);
  const [newBadSubId, setNewBadSubId] = useState(null);
  const [newDir, setNewDir] = useState(null);
  const [approachDistVal, setApproachDistVal] = useState(100);
  const [puttDistVal, setPuttDistVal] = useState(5);
  const [teeDistOverride, setTeeDistOverride] = useState(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcInput, setCalcInput] = useState("");
  const [showPinDistStep, setShowPinDistStep] = useState(false);
  const par = holePars[currentHole - 1];
  const hd = holeData[currentHole] || { shots: [], state: initialCategory(par), done: false };
  const currentCategory = hd.done ? null : hd.state;
  const currentCatDef = currentCategory ? CATEGORIES[currentCategory] : null;
  const totalStrokes = hd.shots.reduce((s, sh) => s + sh.shotCount, 0) + (hd.extraPenalty || 0);
  const holeScore = hd.shots.reduce((s, sh) => s + sh.score, 0);
  const allHoleShots = Object.values(holeData).flatMap((h) => h.shots);
  const totalScore = allHoleShots.reduce((s, sh) => s + sh.score, 0);
  const totalStrk = allHoleShots.reduce((s, sh) => s + sh.shotCount, 0) + Object.values(holeData).reduce((a, h) => a + (h.extraPenalty || 0), 0);
  const autoSelectPutterClub = (nextCat) => {
    if (nextCat === "putt" && savedClubs.includes("PT")) {
      setSelectedClub("PT");
    } else {
      setSelectedClub(null);
    }
  };
  const openShotForm = () => {
    setSelectedOpt(null);
    setSelectedClub(null);
    setPendingOptId(null);
    setPendingBadSub(false);
    setPendingClubId(null);
    setPendingDistStep(false);
    setNewResultId(null);
    setNewBadSubId(null);
    setNewDir(null);
    setApproachDistVal(100);
    setPuttDistVal(5);
    setTeeDistOverride(null);
    setCalcOpen(false);
    setCalcInput("");
    setShotNote("");
    const pf = undoPrefillRef.current;
    if (pf && pf.hole === currentHole && pf.n === hd.shots.length) applyShotPrefill(pf.shot, pf.pinM);
    undoPrefillRef.current = null;
    setShowShotForm(true);
  };
  const recordShot = (optId, clubId = null, remainDist = null, pinDistLabel = null, remainDistRaw = null, pinDistMeters = null) => {
    let opt;
    const SUB_IDS = ["bad_bunker", "bad_1pen", "bad_ob"];
    if (SUB_IDS.includes(optId)) {
      const subList = BAD_SUB_OPTIONS[currentCategory] || BAD_SUB_OPTIONS.approach;
      opt = subList.find((o) => o.id === optId);
    } else {
      opt = currentCatDef == null ? void 0 : currentCatDef.options.find((o) => o.id === optId);
    }
    if (!opt) return;
    const totalShotCount = opt.shotCount + (opt.penaltyCount || 0);
    const shot = __spreadValues({
      id: Date.now(),
      hole: currentHole,
      par,
      categoryKey: currentCategory,
      optionId: opt.id,
      optionLabel: opt.label,
      quality: opt.quality || null,
      subType: opt.subType || void 0,
      score: opt.score || 0,
      shotCount: totalShotCount,
      penaltyCount: opt.penaltyCount || 0,
      color: opt.color,
      club: clubId,
      remainDist: remainDist || null,
      remainDistRaw: remainDistRaw != null ? remainDistRaw : null,
      note: shotNote
    }, newDir && newDir !== "NONE" && (currentCategory === "tee" || currentCategory === "approach") && (opt.id === "ok" || SUB_IDS.includes(opt.id)) ? { dir: newDir } : {});
    const nextShotNum = totalStrokes + totalShotCount + 1;
    let nextState;
    if (opt.nextState === "done") {
      nextState = "done";
    } else if (opt.nextState === "_sub") {
      nextState = "approach";
    } else {
      nextState = categoryForState(opt.nextState);
    }
    undoPrefillRef.current = null;
    const edCur = holeData[currentHole];
    const ed = edCur && edCur._edit;
    if (ed) {
      const flowSame = shotNextCat(ed.orig) === nextState;
      if (!flowSame && ed.tail.length > 0) {
        if (!window.confirm(`\u3053\u306E\u4FEE\u6B63\u3067${ed.idx + 1}\u6253\u76EE\u306E\u6B21\u306E\u30B7\u30E7\u30C3\u30C8\u306E\u7A2E\u985E\u304C\u5909\u308F\u308B\u305F\u3081\u3001\u5F8C\u7D9A\u306E${ed.tail.length}\u30B9\u30C8\u30ED\u30FC\u30AF\u3092\u524A\u9664\u3057\u307E\u3059\u3002\u3088\u308D\u3057\u3044\u3067\u3059\u304B\uFF1F`)) return;
      }
      const edShot = __spreadProps(__spreadValues({}, shot), { id: ed.orig.id });
      const newShots = [...edCur.shots || [], edShot, ...flowSame ? ed.tail : []];
      const st = recomputeHoleState(newShots);
      const isPutt = currentCategory === "putt";
      setHoleData((prev) => {
        var _a2;
        return __spreadProps(__spreadValues({}, prev), {
          [currentHole]: {
            shots: newShots,
            state: st,
            done: st === "done",
            pinDist: isPutt ? pinDistLabel != null ? pinDistLabel : void 0 : flowSame ? ed.snap.pinDist : void 0,
            pinDistM: isPutt ? pinDistMeters != null ? pinDistMeters : void 0 : flowSame ? ed.snap.pinDistM : void 0,
            extraPenalty: (_a2 = prev[currentHole]) == null ? void 0 : _a2.extraPenalty
          }
        });
      });
      resetShotFormState();
      if (st === "done" || flowSame) setShowShotForm(false);
      setTimeout(() => showToast("\u30B9\u30C8\u30ED\u30FC\u30AF\u3092\u4FEE\u6B63\u3057\u307E\u3057\u305F", "basic10"), 150);
      return;
    }
    setHoleData((prev) => {
      var _a2, _b2, _c2, _d2;
      return __spreadProps(__spreadValues({}, prev), {
        [currentHole]: {
          shots: [...((_a2 = prev[currentHole]) == null ? void 0 : _a2.shots) || [], shot],
          state: nextState,
          done: nextState === "done",
          pinDist: pinDistLabel != null ? pinDistLabel : (_b2 = prev[currentHole]) == null ? void 0 : _b2.pinDist,
          pinDistM: pinDistMeters != null ? pinDistMeters : (_c2 = prev[currentHole]) == null ? void 0 : _c2.pinDistM,
          extraPenalty: (_d2 = prev[currentHole]) == null ? void 0 : _d2.extraPenalty
        }
      });
    });
    setPendingOptId(null);
    setPendingBadSub(false);
    setPendingClubId(null);
    setPendingDistStep(false);
    setSelectedClub(null);
    setNewResultId(null);
    setNewBadSubId(null);
    setNewDir(null);
    setApproachDistVal(100);
    setPuttDistVal(5);
    setTeeDistOverride(null);
    setCalcOpen(false);
    setCalcInput("");
    if (shot.categoryKey === "tee" && shot.subType === "ob") {
      const nextNum = 4 + (hd.extraPenalty || 0);
      setTimeout(() => showToast(`\u6B21\u306F${nextNum}\u6253\u76EE\u304B\u3089\u5165\u529B\u3057\u3066\u306D`, rexyPoseWeather("basic9", currentRound ? currentRound.weather : null)), 300);
    }
    if (nextState === "done") {
      setShowShotForm(false);
      const finalStrokes = totalStrokes + totalShotCount;
      const holeNum = currentHole;
      setTimeout(() => scoreToast(finalStrokes, par), 200);
      if (currentCategory === "putt") {
        if (pinDistLabel) {
          if (holeNum < holePars.length) {
            setTimeout(() => setCurrentHole((h) => h + 1), 900);
          }
        } else {
          setTimeout(() => setShowPinDistStep(true), 400);
        }
      } else {
        if (holeNum < holePars.length) {
          setTimeout(() => setCurrentHole((h) => h + 1), 900);
        }
      }
    } else {
      setSelectedOpt(null);
      setShotNote("");
    }
  };
  const savePinDistAndAdvance = (dist) => {
    setShowPinDistStep(false);
    if (dist !== null) {
      setHoleData((prev) => __spreadProps(__spreadValues({}, prev), {
        [currentHole]: __spreadProps(__spreadValues({}, prev[currentHole]), { pinDist: dist })
      }));
    }
    if (currentHole < holePars.length) {
      setTimeout(() => setCurrentHole((h) => h + 1), 200);
    }
  };
  const undoPrefillRef = useRef(null);
  const SHOT_SUB_IDS = ["bad_bunker", "bad_1pen", "bad_ob"];
  const shotOptOf = (sh) => {
    var _a2;
    if (!sh) return null;
    let o = (_a2 = CATEGORIES[sh.categoryKey]) == null ? void 0 : _a2.options.find((x) => x.id === sh.optionId);
    if (!o) {
      const sl = BAD_SUB_OPTIONS[sh.categoryKey] || BAD_SUB_OPTIONS.approach;
      o = sl == null ? void 0 : sl.find((x) => x.id === sh.optionId);
    }
    return o || null;
  };
  const shotNextCat = (sh) => {
    const o = shotOptOf(sh);
    if (!o) return null;
    return o.nextState === "done" ? "done" : categoryForState(o.nextState);
  };
  const recomputeHoleState = (shots) => {
    let st = initialCategory(par);
    for (const sh of shots) {
      const nc = shotNextCat(sh);
      if (!nc) continue;
      st = nc;
      if (nc === "done") break;
    }
    return st;
  };
  const resetShotFormState = () => {
    setSelectedOpt(null);
    setSelectedClub(null);
    setPendingOptId(null);
    setPendingBadSub(false);
    setPendingClubId(null);
    setPendingDistStep(false);
    setNewResultId(null);
    setNewBadSubId(null);
    setNewDir(null);
    setApproachDistVal(100);
    setPuttDistVal(5);
    setTeeDistOverride(null);
    setCalcOpen(false);
    setCalcInput("");
    setShotNote("");
  };
  const applyShotPrefill = (sh, pinM) => {
    if (!sh) return;
    const isSub = SHOT_SUB_IDS.includes(sh.optionId);
    setNewResultId(isSub ? "bad" : sh.optionId);
    setNewBadSubId(isSub ? sh.optionId : null);
    const miss = (sh.categoryKey === "tee" || sh.categoryKey === "approach") && (sh.optionId === "ok" || isSub);
    setNewDir(sh.dir || (miss ? "NONE" : null));
    setSelectedClub(sh.club || null);
    setShotNote(sh.note || "");
    if (sh.categoryKey === "tee") {
      const venue = (currentRound == null ? void 0 : currentRound.venueId) ? VENUES.find((v) => v.id === currentRound.venueId) : null;
      const allH = venue ? getRoundHoles(currentRound) : [];
      const hInfo = allH[currentHole - 1];
      const autoY = venue && hInfo ? venue.getYardage(hInfo, currentRound.green, currentRound.tee) : null;
      setTeeDistOverride(sh.remainDistRaw != null && sh.remainDistRaw !== autoY ? sh.remainDistRaw : null);
    } else if (sh.categoryKey === "approach") {
      setApproachDistVal(sh.remainDistRaw != null ? sh.remainDistRaw : 100);
    } else if (sh.categoryKey === "putt") {
      setPuttDistVal(pinM != null ? pinM : 5);
    }
    setCalcOpen(false);
    setCalcInput("");
  };
  const startShotEdit = (idx) => {
    const cur = holeData[currentHole];
    if (!cur || !Array.isArray(cur.shots) || !cur.shots[idx] || cur._edit) return;
    const snap = __spreadValues({}, cur);
    const prefix = cur.shots.slice(0, idx);
    const orig = cur.shots[idx];
    const tail = cur.shots.slice(idx + 1);
    const st = recomputeHoleState(prefix);
    setHoleData((p) => __spreadProps(__spreadValues({}, p), { [currentHole]: { shots: prefix, state: st === "done" ? initialCategory(par) : st, done: false, pinDist: cur.pinDist, pinDistM: cur.pinDistM, extraPenalty: cur.extraPenalty, _edit: { snap, idx, tail, orig } } }));
    resetShotFormState();
    applyShotPrefill(orig, cur.pinDistM);
    undoPrefillRef.current = null;
    setShowShotForm(true);
  };
  const cancelShotEdit = () => {
    const cur = holeData[currentHole];
    if (cur && cur._edit && cur._edit.snap) {
      const snap = cur._edit.snap;
      setHoleData((p) => __spreadProps(__spreadValues({}, p), { [currentHole]: snap }));
    }
    resetShotFormState();
    setShowShotForm(false);
  };
  const undoLastShot = () => {
    var _a2;
    const shots = hd.shots;
    if (!shots.length) return;
    const prev = shots.slice(0, -1);
    setPendingOptId(null);
    setPendingBadSub(false);
    setPendingClubId(null);
    setPendingDistStep(false);
    setSelectedClub(null);
    setNewResultId(null);
    setNewBadSubId(null);
    setNewDir(null);
    setApproachDistVal(100);
    setPuttDistVal(5);
    setTeeDistOverride(null);
    setCalcOpen(false);
    setCalcInput("");
    let state = initialCategory(par);
    const SUB_IDS = ["bad_bunker", "bad_1pen", "bad_ob"];
    for (const sh of prev) {
      let opt = (_a2 = CATEGORIES[sh.categoryKey]) == null ? void 0 : _a2.options.find((o) => o.id === sh.optionId);
      if (!opt) {
        const subList = BAD_SUB_OPTIONS[sh.categoryKey] || BAD_SUB_OPTIONS.approach;
        opt = subList == null ? void 0 : subList.find((o) => o.id === sh.optionId);
      }
      if (!opt) continue;
      if (opt.nextState === "done") {
        state = "done";
        break;
      }
      state = categoryForState(opt.nextState);
    }
    setHoleData((p) => {
      var _a3;
      return __spreadProps(__spreadValues({}, p), { [currentHole]: { shots: prev, state, done: state === "done", pinDist: void 0, extraPenalty: (_a3 = p[currentHole]) == null ? void 0 : _a3.extraPenalty } });
    });
    const removed = shots[shots.length - 1];
    undoPrefillRef.current = { hole: currentHole, n: prev.length, shot: removed, pinM: hd.pinDistM };
    applyShotPrefill(removed, hd.pinDistM);
  };
  const canRecordNew = (() => {
    if (!currentCatDef) return false;
    if (currentCategory === "putt") return !!newResultId;
    if (!newResultId) return false;
    if (newResultId === "bad" && !newBadSubId) return false;
    if (newResultId !== "cupin" && !selectedClub) return false;
    if ((currentCategory === "tee" || currentCategory === "approach") && (newResultId === "ok" || newResultId === "bad" && newBadSubId) && !newDir) return false;
    return true;
  })();
  const handleRecordNew = () => {
    if (!canRecordNew) return;
    const finalOptId = newBadSubId != null ? newBadSubId : newResultId;
    let distLabel = null;
    let distRaw = null;
    if (currentCategory === "tee") {
      const venue = (currentRound == null ? void 0 : currentRound.venueId) ? VENUES.find((v) => v.id === currentRound.venueId) : null;
      const allH = venue ? getRoundHoles(currentRound) : [];
      const hInfo = allH[currentHole - 1];
      const autoY = venue && hInfo ? venue.getYardage(hInfo, currentRound.green, currentRound.tee) : null;
      distRaw = teeDistOverride != null ? teeDistOverride : autoY;
      distLabel = distToLabel(distRaw);
    } else if (currentCategory === "approach") {
      distRaw = approachDistVal;
      distLabel = distToLabel(distRaw);
    }
    const pinDistLabel = currentCategory === "putt" ? metersToPinDistLabel(puttDistVal) : null;
    recordShot(finalOptId, selectedClub, distLabel, pinDistLabel, distRaw, currentCategory === "putt" ? puttDistVal : null);
  };
  const applyUnlockCode = () => {
    const code = unlockInput.trim().toUpperCase();
    if (UNLOCK_CODES.map((c) => c.toUpperCase()).includes(code)) {
      setDetailUnlocked(true);
      try {
        ScrxStorage.setItem("golf_detail_unlocked", "1");
      } catch (_) {
      }
      setShowDetailPaywall(false);
      setUnlockInput("");
      setUnlockError("");
      showToast("\u8A73\u7D30\u30E2\u30FC\u30C9\u89E3\u9664\u3042\u308A\u304C\u3068\u3046\uFF01Rexy\u3082\u3082\u3063\u3068\u304C\u3093\u3070\u308B\u306D\uFF01", "basic4");
    } else {
      setUnlockError("\u30B3\u30FC\u30C9\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093");
    }
  };
  const startRound = () => {
    if (!selectedVenue || selectedCourseA === null || selectedCourseB === null || !selectedGreen || !selectedTee) return;
    if (inputMode === "detail" && !detailUnlocked && rounds.filter((r) => r.inputMode === "detail").length >= DETAIL_FREE_LIMIT) {
      setUnlockInput("");
      setUnlockError("");
      setShowDetailPaywall(true);
      return;
    }
    if (effectiveHcp === null) {
      setShowHcpWarning(true);
      return;
    }
    if (currentRound) {
      setShowDiscardWarning(true);
      return;
    }
    doStartRound();
  };
  const doStartRound = () => {
    if (!selectedVenue || selectedCourseA === null || selectedCourseB === null || !selectedGreen || !selectedTee) return;
    const venue = VENUES.find((v) => v.id === selectedVenue);
    const frontSC = venue.subCourses[selectedCourseA];
    const is9H = selectedCourseB === "none";
    const backSC = is9H ? null : venue.subCourses[selectedCourseB];
    const pars = is9H ? frontSC.holes.map((h) => h.par) : [...frontSC.holes, ...backSC.holes].map((h) => h.par);
    const teeKey = selectedTee;
    const greenKey = selectedGreen;
    const label = is9H ? `${venue.name}\uFF08${frontSC.name}\u30FB9H\uFF09` : venue.subCourses.length === 1 ? venue.name : frontSC.name === backSC.name ? `${venue.name}\uFF08${frontSC.name}\xD72\uFF09` : `${venue.name}\uFF08${frontSC.name}\u2192${backSC.name}\uFF09`;
    const frontHoleNums = frontSC.holes.map((h) => h.hole);
    const backHoleNums = is9H ? [] : backSC.holes.map((h) => h.hole);
    const __newRound = {
      id: Date.now(),
      course: label,
      date: selectedDate,
      venueId: selectedVenue,
      frontCourse: frontSC.name,
      backCourse: is9H ? null : backSC.name,
      is9H,
      totalHoles: pars.length,
      green: greenKey,
      tee: teeKey,
      weather: selectedWeather,
      wind: selectedWind,
      clubs: savedClubs,
      frontHoleNums,
      backHoleNums,
      memo: roundMemo.trim().slice(0, 20),
      goal: roundGoal.type && inputMode === "detail" ? { type: roundGoal.type, target: roundGoal.target } : null,
      hcp: effectiveHcp != null ? effectiveHcp : null
    };
    setCurrentRound(__newRound);
    const __target = computeTargetScore(__newRound);
    if (__target != null) setTimeout(() => showToast(`\u4ECA\u65E5\u306F${__target}\u3092\u76EE\u6A19\u306B\u304C\u3093\u3070\u308D\u3046\uFF01`, rexyPoseWeather("basic4", selectedWeather)), 400);
    setHoleData({});
    setSimpleHoleData({});
    setCurrentHole(1);
    setHolePars(pars);
    setView("round");
    setShowNewRound(false);
    setShowDiscardWarning(false);
    setSetupStep(0);
    setSelectedVenue(null);
    setSelectedCourseA(null);
    setSelectedCourseB(null);
    setSelectedGreen(null);
    setSelectedTee(null);
    setRoundMemo("");
    setVenueSearch("");
    setRoundGoal({ type: null, target: 1 });
  };
  const openRoundSettings = () => {
    var _a2;
    if (!currentRound || !currentRound.venueId) return;
    setRsDraft({
      frontCourse: currentRound.frontCourse,
      backCourse: currentRound.backCourse || null,
      green: currentRound.green,
      tee: currentRound.tee,
      weather: currentRound.weather || "sunny",
      wind: (_a2 = currentRound.wind) != null ? _a2 : 0
    });
    setShowRoundSettings(true);
  };
  const applyRoundSettings = () => {
    var _a2;
    if (!currentRound || !rsDraft) return;
    const frontChanged = rsDraft.frontCourse !== currentRound.frontCourse;
    const backChanged = (rsDraft.backCourse || null) !== (currentRound.backCourse || null);
    if (frontChanged || backChanged) {
      const src = inputMode === "simple" ? simpleHoleData : holeData;
      const entered = Object.keys(src || {}).filter((k) => {
        const hi = parseInt(k, 10);
        const v = src[k];
        const has = inputMode === "simple" ? v && v.score != null : v && Array.isArray(v.shots) && v.shots.length > 0;
        if (!has) return false;
        return frontChanged && hi <= 9 || backChanged && hi >= 10;
      }).length;
      if (entered > 0 && !window.confirm(`${entered}\u30DB\u30FC\u30EB\u306E\u5165\u529B\u304C\u3042\u308A\u307E\u3059\u3002\u30D1\u30FC\u304C\u5909\u308F\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u304C\u5909\u66F4\u3057\u307E\u3059\u304B\uFF1F`)) return;
    }
    const res = applyRoundSettingsChange(currentRound, inputMode === "detail" ? holeData : null, rsDraft);
    if (!res) {
      showToast("\u8A2D\u5B9A\u3092\u5909\u66F4\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F", "basic7");
      return;
    }
    setCurrentRound(__spreadProps(__spreadValues({}, res.round), { weather: rsDraft.weather || res.round.weather, wind: (_a2 = rsDraft.wind) != null ? _a2 : res.round.wind }));
    setHolePars(res.holePars);
    if (inputMode === "detail" && res.holeData) setHoleData(res.holeData);
    if (inputMode === "simple" && res.courseChanged) {
      setSimpleHoleData((prev) => {
        const n = __spreadValues({}, prev);
        Object.keys(n).forEach((k) => {
          const p = res.holePars[parseInt(k, 10) - 1];
          if (n[k] && n[k].par != null && p != null && n[k].par !== p) n[k] = __spreadProps(__spreadValues({}, n[k]), { par: p });
        });
        return n;
      });
    }
    setShowRoundSettings(false);
    showToast("\u30E9\u30A6\u30F3\u30C9\u8A2D\u5B9A\u3092\u5909\u66F4\u3057\u307E\u3057\u305F", "basic10");
  };
  const [roundGoal, setRoundGoal] = useState({ type: null, target: 1 });
  useEffect(() => {
    if (!storageLoaded) return;
    try {
      ScrxStorage.setItem("golf_clubs", JSON.stringify(savedClubs));
    } catch (_) {
    }
  }, [savedClubs, storageLoaded]);
  useEffect(() => {
    if (!storageLoaded) return;
    try {
      ScrxStorage.setItem("golf_rounds", JSON.stringify(rounds));
      saveBackupSnapshot(rounds);
    } catch (_) {
      showToast("\u4FDD\u5B58\u306B\u5931\u6557\u3057\u307E\u3057\u305F\uFF08\u7A7A\u304D\u5BB9\u91CF\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\uFF09", "basic7");
    }
  }, [rounds, storageLoaded]);
  useEffect(() => {
    if (!storageLoaded) return;
    try {
      if (!currentRound) {
        if (cleanExitRef.current) {
          (() => {
            try {
              ScrxStorage.removeItem("golf_current_round_last");
            } catch (_) {
            }
          })();
          cleanExitRef.current = false;
        } else {
          (() => {
            try {
              const last = ScrxStorage.getItem("golf_current_round");
              if (last) ScrxStorage.setItem("golf_current_round_last", last);
            } catch (_) {
            }
          })();
        }
        (() => {
          try {
            ScrxStorage.removeItem("golf_current_round");
          } catch (_) {
          }
        })();
        return;
      }
      const payload = { currentRound, inputMode, holePars, currentHole, holeData, simpleHoleData, roundGoal };
      (() => {
        try {
          ScrxStorage.setItem("golf_current_round", JSON.stringify(payload));
        } catch (_) {
          showToast("\u5165\u529B\u4E2D\u30C7\u30FC\u30BF\u306E\u4FDD\u5B58\u306B\u5931\u6557\u3057\u307E\u3057\u305F\uFF08\u7A7A\u304D\u5BB9\u91CF\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\uFF09", "basic7");
        }
      })();
    } catch (_) {
    }
  }, [currentRound, inputMode, holePars, currentHole, holeData, simpleHoleData, roundGoal, storageLoaded]);
  const finishRound = () => {
    var _a2, _b2;
    const holeDataState__ = holeData;
    const upsertRound = (rec) => setRounds((prev) => {
      const idx = prev.findIndex((x) => x.id === rec.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = rec;
        return next;
      }
      return [rec, ...prev];
    });
    let totalScore2 = 0;
    let isComplete = false;
    const courseName2 = (currentRound == null ? void 0 : currentRound.course) || "";
    const roundWeather = (currentRound == null ? void 0 : currentRound.weather) || null;
    const existingRec = (rounds || []).find((x) => x.id === (currentRound == null ? void 0 : currentRound.id));
    const frozenHcp = existingRec !== void 0 ? (_a2 = existingRec.hcp) != null ? _a2 : null : (_b2 = currentRound == null ? void 0 : currentRound.hcp) != null ? _b2 : effectiveHcp;
    if (inputMode === "simple") {
      const completedHoles = Object.keys(simpleHoleData).length;
      const allRequired = Object.entries(simpleHoleData).every(([, h]) => h.teeEval && h.approachEval);
      isComplete = completedHoles >= holePars.length && allRequired;
      totalScore2 = Object.values(simpleHoleData).reduce((a, h) => a + (h.score || 0), 0);
      upsertRound(__spreadProps(__spreadValues({}, currentRound), { shots: [], holePars: [...holePars], simpleHoleData: __spreadValues({}, simpleHoleData), inputMode: "simple", isComplete, hcp: frozenHcp }));
      cleanExitRef.current = true;
      setCurrentRound(null);
      setSimpleHoleData({});
    } else {
      const holeData2 = stripEditSnaps(holeDataState__);
      const shots = Object.values(holeData2).flatMap((h) => h.shots);
      const completedHoles = Object.values(holeData2).filter((h) => h.done).length;
      isComplete = completedHoles >= holePars.length;
      totalScore2 = Object.values(holeData2).reduce((a, h) => a + h.shots.reduce((s, sh) => s + sh.shotCount, 0) + (h.extraPenalty || 0), 0);
      const derivedSimple = deriveSimpleHoleData(holeData2, holePars);
      upsertRound(__spreadProps(__spreadValues({}, currentRound), { shots, holePars: [...holePars], holeData: __spreadValues({}, holeData2), simpleHoleData: derivedSimple, inputMode: "detail", isComplete, hcp: frozenHcp }));
      cleanExitRef.current = true;
      setCurrentRound(null);
      setHoleData({});
    }
    if (isComplete && totalScore2 > 0 && (profile.bestScore === null || totalScore2 < profile.bestScore)) {
      saveProfile(__spreadProps(__spreadValues({}, profile), { bestScore: totalScore2 }));
      setTimeout(() => showToast("\u3084\u3063\u305F\u30FC\u30FC\u30FC\uFF01\u30D9\u30B9\u30C8\u66F4\u65B0\u3060\u3088\uFF01\uFF01Rexy\u3001\u672C\u5F53\u306B\u3046\u308C\u3057\u3044\uFF01", rexyPoseWeather("basic1", roundWeather)), 400);
    } else {
      showToast("\u304A\u3064\u304B\u308C\u3055\u307E\uFF01\u4ECA\u65E5\u3082\u697D\u3057\u304B\u3063\u305F\uFF01", isWetWeather(roundWeather) ? "rain2" : "basic4");
    }
    setView("home");
  };
  const ocrOpenPicker = () => {
    setOcrError("");
    if (ocrFileRef.current) {
      ocrFileRef.current.value = "";
      ocrFileRef.current.click();
    }
  };
  const ocrHandleFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setOcrError("");
    setOcrProgress("\u753B\u50CF\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026");
    setOcrStep("detecting");
    setView("ocr");
    try {
      const ex = await ocrRunExtraction(file, { onProgress: (m) => setOcrProgress(m) });
      if (!ex || ex.fmt === "UNSUPPORTED") {
        setOcrError("\u5BFE\u5FDC\u5F62\u5F0F\u306E\u753B\u50CF\u3067\u306F\u3042\u308A\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\uFF08\u7E26\uFF1A\u4E0A\u4E0B\u306BTotal\u884C\uFF0F\u6A2A\u5411\u304D\uFF09\u306E\u753B\u9762\u3092\u64AE\u5F71\u30FB\u30B9\u30AF\u30B7\u30E7\u3057\u305F\u753B\u50CF\u3092\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002" + (ex && ex.debug ? "\n\uFF3B\u5224\u5B9A: " + ex.debug + "\uFF3D" : ""));
        return;
      }
      const venueId = ocrMatchVenue(ex.courseName, VENUES);
      const venue = venueId ? VENUES.find((v) => v.id === venueId) : null;
      const applyTee = (arr) => arr.map((h) => __spreadProps(__spreadValues({}, h), { teeEval: ocrDeriveTee(ex.fmt, h.par, h.fwKeepOk, h.oneOnOk) }));
      const built = ocrBuildRound({
        fmt: ex.fmt,
        courseName: ex.courseName,
        venue,
        greenText: ex.greenText,
        teeText: ex.teeText,
        totalYard: ex.totalYard,
        frontCourseName: ex.frontCourseName,
        backCourseName: ex.backCourseName,
        front: applyTee(ex.front || []),
        back: applyTee(ex.back || [])
      });
      const wx = ocrMapWeather(ex.weatherText);
      const wd = ocrMapWind(ex.windText);
      const dt = ocrParseDate(ex.dateText);
      const setup = {
        date: dt || selectedDate,
        dateSrc: dt ? "\u753B\u50CF\u304B\u3089" : "\u672C\u65E5\uFF08\u65E2\u5B9A\uFF09",
        tee: built.tee,
        teeSrc: built.matched ? ex.teeText ? "\u753B\u50CF\u306B\u8A18\u8F09" : built.teeInfer ? "\u8DDD\u96E2\u304B\u3089\u5224\u5B9A" : "\u672A\u5224\u5B9A" : "\u2014",
        teeUncertain: !!(built.teeInfer && built.teeInfer.uncertain),
        green: built.green,
        greenSrc: venue ? venue.greens && venue.greens.length === 1 ? "1\u30B0\u30EA\u30FC\u30F3\u81EA\u52D5" : ex.greenText ? "\u753B\u50CF\u306B\u8A18\u8F09" : "\u65E2\u5B9A" : "\u2014",
        weather: ex.fmt === "F2" ? "sunny" : wx.value,
        // F2は天気記載なし→既定。F1/F3は画像から
        weatherSrc: ex.fmt === "F2" ? "\u65E2\u5B9A\uFF08\u8981\u5165\u529B\uFF09" : wx.found ? "\u753B\u50CF\u304B\u3089" : "\u65E2\u5B9A\uFF08\u8981\u5165\u529B\uFF09",
        wind: ex.fmt === "F2" ? 0 : wd.value,
        // F2は風記載なし→既定。F1/F3は画像から
        windSrc: ex.fmt === "F2" ? "\u65E2\u5B9A\uFF08\u8981\u5165\u529B\uFF09" : wd.found ? wd.uncertain ? "\u753B\u50CF\u304B\u3089\u63A8\u5B9A\uFF08\u8981\u78BA\u8A8D\uFF09" : "\u753B\u50CF\u304B\u3089" : "\u65E2\u5B9A\uFF08\u8981\u5165\u529B\uFF09",
        edited: {}
      };
      setOcr({ built, setup, venueId, meta: { fmt: ex.fmt, courseName: ex.courseName, totalYard: ex.totalYard, teeText: ex.teeText, greenText: ex.greenText, frontCourseName: ex.frontCourseName, backCourseName: ex.backCourseName, ocrDebug: ex.ocrDebug } });
      setOcrStep("setup");
    } catch (err) {
      setOcrError(err && err.message || "\u753B\u50CF\u306E\u89E3\u6790\u306B\u5931\u6557\u3057\u307E\u3057\u305F\u3002");
    } finally {
      ocrTerminateWorker();
    }
  };
  const ocrCancel = () => {
    setOcr(null);
    setOcrStep(null);
    setOcrError("");
    setOcrProgress("");
    setOcrEditField(null);
    setOcrSel(null);
    setOcrDoneInfo(null);
    setView("home");
  };
  const ocrBackToData = () => {
    var _a2, _b2;
    setOcr(null);
    setOcrStep(null);
    setOcrError("");
    setOcrProgress("");
    setOcrEditField(null);
    setOcrSel(null);
    setOcrDoneInfo(null);
    setProfileEdit(__spreadProps(__spreadValues({}, profile), { driveFrom: (_a2 = profile.driveFrom) != null ? _a2 : 180, driveTo: (_b2 = profile.driveTo) != null ? _b2 : 230 }));
    setView("profile");
    try {
      window.scrollTo(0, 0);
    } catch (e) {
    }
    requestAnimationFrame(function() {
      try {
        window.scrollTo(0, 0);
      } catch (e) {
      }
    });
  };
  const ocrSetSetup = (patch, editedKeys = []) => {
    setOcr((prev) => {
      if (!prev) return prev;
      const edited = __spreadValues({}, prev.setup.edited);
      editedKeys.forEach((k) => {
        edited[k] = true;
      });
      return __spreadProps(__spreadValues({}, prev), { setup: __spreadProps(__spreadValues(__spreadValues({}, prev.setup), patch), { edited }) });
    });
  };
  const ocrSetBuilt = (patch) => setOcr((prev) => prev ? __spreadProps(__spreadValues({}, prev), { built: __spreadValues(__spreadValues({}, prev.built), patch) }) : prev);
  const ocrStepCell = (hole, key, delta) => {
    setOcr((prev) => {
      if (!prev) return prev;
      const shd = __spreadValues({}, prev.built.simpleHoleData);
      const cur = __spreadValues({}, shd[hole] || {});
      const base = cur[key] == null ? key === "putts" ? 2 : cur.par || 4 : cur[key];
      cur[key] = Math.max(key === "putts" ? 0 : 1, base + delta);
      shd[hole] = cur;
      return __spreadProps(__spreadValues({}, prev), { built: __spreadProps(__spreadValues({}, prev.built), { simpleHoleData: shd }) });
    });
  };
  const ocrCycleEval = (hole, key) => {
    setOcr((prev) => {
      if (!prev) return prev;
      const shd = __spreadValues({}, prev.built.simpleHoleData);
      const cur = __spreadValues({}, shd[hole] || {});
      if (key === "teeEval") {
        const seq = ["\u25CB", "\u25B3", "\xD7"];
        cur.teeEval = seq[(seq.indexOf(cur.teeEval || "\u25CB") + 1) % 3];
      } else {
        const seq = ["\u7121", "\u25CB", "\u25B3", "\xD7"];
        cur.approachEval = seq[(seq.indexOf(cur.approachEval || "\u7121") + 1) % 4];
      }
      shd[hole] = cur;
      return __spreadProps(__spreadValues({}, prev), { built: __spreadProps(__spreadValues({}, prev.built), { simpleHoleData: shd }) });
    });
    setOcrSel(null);
  };
  const ocrUpdateHole = (hole, patch) => {
    setOcr((prev) => {
      if (!prev) return prev;
      const shd = __spreadValues({}, prev.built.simpleHoleData);
      shd[hole] = __spreadValues(__spreadValues({}, shd[hole] || {}), patch);
      return __spreadProps(__spreadValues({}, prev), { built: __spreadProps(__spreadValues({}, prev.built), { simpleHoleData: shd }) });
    });
  };
  const ocrRegister = () => {
    if (!ocr) return;
    const b = ocr.built, su = ocr.setup;
    const venue = ocr.venueId ? VENUES.find((v) => v.id === ocr.venueId) : null;
    const courseLabel = venue ? b.frontCourse === b.backCourse ? `${venue.name}\uFF08${b.frontCourse}\xD72\uFF09` : `${venue.name}\uFF08${b.frontCourse}\u2192${b.backCourse}\uFF09` : b.course || "\uFF08\u30B3\u30FC\u30B9\u672A\u8A2D\u5B9A\uFF09";
    const shd = {};
    Object.entries(b.simpleHoleData).forEach(([h, d]) => {
      shd[h] = {
        par: d.par,
        score: d.score,
        putts: d.putts,
        ob: d.ob || 0,
        penalty: d.penalty || 0,
        bunker: d.bunker || 0,
        teeEval: d.teeEval || "good",
        secondEval: d.secondEval || null,
        thirdEval: d.thirdEval || null,
        approachEval: d.approachEval || "none"
      };
    });
    const completedHoles = Object.keys(shd).length;
    const allRequired = Object.values(shd).every((h) => h.score != null && h.putts != null && h.teeEval && h.approachEval);
    const isComplete = completedHoles >= b.holePars.length && allRequired;
    const totalScore2 = Object.values(shd).reduce((a, h) => a + (h.score || 0), 0);
    const totalPutts = Object.values(shd).reduce((a, h) => a + (h.putts || 0), 0);
    const allPutts = Object.values(shd).every((h) => h.putts != null);
    const newRound = {
      id: Date.now(),
      course: courseLabel,
      date: su.date,
      venueId: ocr.venueId || null,
      frontCourse: b.frontCourse,
      backCourse: b.backCourse,
      is9H: false,
      totalHoles: b.holePars.length,
      green: su.green || null,
      tee: su.tee || null,
      weather: su.weather,
      wind: su.wind,
      clubs: [],
      frontHoleNums: b.frontHoleNums,
      backHoleNums: b.backHoleNums,
      memo: "",
      goal: null,
      shots: [],
      holePars: [...b.holePars],
      simpleHoleData: shd,
      inputMode: "simple",
      isComplete,
      hcp: effectiveHcp,
      importedFrom: "ocr"
    };
    setRounds((prev) => [newRound, ...prev]);
    if (isComplete && totalScore2 > 0 && (profile.bestScore === null || totalScore2 < profile.bestScore)) {
      saveProfile(__spreadProps(__spreadValues({}, profile), { bestScore: totalScore2 }));
    }
    setOcrDoneInfo({ course: courseLabel, date: su.date, totalScore: totalScore2, totalPutts, allPutts, isComplete });
    setOcrStep("done");
    setOcrSel(null);
    setOcrEditField(null);
    try {
      window.scrollTo(0, 0);
    } catch (e) {
    }
    requestAnimationFrame(function() {
      try {
        window.scrollTo(0, 0);
      } catch (e) {
      }
    });
  };
  const ocrRebindVenue = (newVenueId) => {
    setOcr((prev) => {
      if (!prev) return prev;
      const b = prev.built;
      const venue = newVenueId ? VENUES.find((v) => v.id === newVenueId) : null;
      const front = b.frontHoleNums.map((dh, i) => {
        const d = b.simpleHoleData[i + 1] || {};
        return { dispHole: dh, par: d.par, score: d.score, putts: d.putts, teeEval: d.teeEval || "\u25CB" };
      });
      const back = b.backHoleNums.map((dh, i) => {
        const d = b.simpleHoleData[10 + i] || {};
        return { dispHole: dh, par: d.par, score: d.score, putts: d.putts, teeEval: d.teeEval || "\u25CB" };
      });
      const built = ocrBuildRound({
        fmt: prev.meta.fmt,
        courseName: prev.meta.courseName,
        venue,
        greenText: prev.meta.greenText,
        teeText: prev.meta.teeText,
        totalYard: prev.meta.totalYard,
        frontCourseName: prev.meta.frontCourseName,
        backCourseName: prev.meta.backCourseName,
        front,
        back
      });
      const su = __spreadValues({}, prev.setup);
      su.tee = built.tee;
      su.green = built.green;
      su.teeSrc = venue ? built.teeInfer ? "\u8DDD\u96E2\u304B\u3089\u5224\u5B9A" : prev.meta.teeText ? "\u753B\u50CF\u306B\u8A18\u8F09" : "\u672A\u5224\u5B9A" : "\u2014";
      su.greenSrc = venue ? venue.greens && venue.greens.length === 1 ? "1\u30B0\u30EA\u30FC\u30F3\u81EA\u52D5" : "\u65E2\u5B9A" : "\u2014";
      su.edited = __spreadProps(__spreadValues({}, su.edited), { course: true });
      return __spreadProps(__spreadValues({}, prev), { built, venueId: newVenueId || null, setup: su });
    });
    setOcrEditField(null);
    setVenueSearch("");
  };
  const ocrSetHalfCourse = (which, name) => {
    setOcr((prev) => {
      if (!prev) return prev;
      const built = __spreadValues({}, prev.built);
      if (which === "front") built.frontCourse = name;
      else built.backCourse = name;
      const edited = __spreadValues({}, prev.setup.edited);
      edited[which] = true;
      return __spreadProps(__spreadValues({}, prev), { built, setup: __spreadProps(__spreadValues({}, prev.setup), { edited }) });
    });
    setOcrEditField(null);
  };
  const resumeRound = (r) => {
    if (currentRound) {
      if (currentRound.id === r.id) {
        setView("round");
        return;
      }
      showToast("\u8A18\u9332\u4E2D\u306E\u30E9\u30A6\u30F3\u30C9\u304C\u3042\u308A\u307E\u3059\u3002\u5148\u306B\u7D42\u4E86\u307E\u305F\u306F\u4E2D\u6B62\u3057\u3066\u304F\u3060\u3055\u3044", "basic7");
      return;
    }
    setCurrentRound({
      id: r.id,
      course: r.course,
      date: r.date,
      venueId: r.venueId,
      frontCourse: r.frontCourse,
      backCourse: r.backCourse,
      green: r.green,
      tee: r.tee,
      weather: r.weather,
      wind: r.wind,
      memo: r.memo || "",
      frontHoleNums: r.frontHoleNums || null,
      backHoleNums: r.backHoleNums || null,
      goal: r.goal || null
    });
    setInputMode(r.inputMode || "detail");
    if (r.inputMode === "simple") {
      setSimpleHoleData(r.simpleHoleData || {});
      setHoleData({});
    } else {
      setHoleData(r.holeData || {});
      setSimpleHoleData({});
    }
    setHolePars(r.holePars || Array(18).fill(4));
    const resumeHoleCount = (r.holePars || Array(18).fill(4)).length;
    const firstIncomplete = Array.from({ length: resumeHoleCount }, (_, i) => i + 1).find(
      (h) => {
        var _a2, _b2, _c2;
        return r.inputMode === "simple" ? !((_a2 = r.simpleHoleData) == null ? void 0 : _a2[h]) : !((_c2 = (_b2 = r.holeData) == null ? void 0 : _b2[h]) == null ? void 0 : _c2.done);
      }
    );
    setCurrentHole(firstIncomplete || 1);
    setView("round");
  };
  const cancelResumeEdit = () => {
    cleanExitRef.current = true;
    setCurrentRound(null);
    setHoleData({});
    setSimpleHoleData({});
    setView("home");
  };
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [expandedRounds, setExpandedRounds] = useState(/* @__PURE__ */ new Set());
  const [pendingFinish, setPendingFinish] = useState(false);
  useEffect(() => {
    if (pendingFinish) {
      setPendingFinish(false);
      finishRound();
    }
  }, [simpleHoleData, pendingFinish]);
  const [finishConfirm, setFinishConfirm] = useState(null);
  const [skipConfirm, setSkipConfirm] = useState(null);
  const handleDetailFinishClick = () => {
    const allHoles = Array.from({ length: holePars.length }, (_, i) => i + 1);
    const incomplete = allHoles.filter((h) => {
      var _a2;
      return !((_a2 = holeData[h]) == null ? void 0 : _a2.done);
    });
    if (incomplete.length > 0) {
      setFinishConfirm({ type: "incomplete", incompleteHoles: incomplete });
    } else {
      setFinishConfirm({ type: "ok" });
    }
  };
  const deleteRound = (id) => {
    const target = rounds.find((r) => r.id === id);
    if (target) {
      const next = [{ round: target, deletedAt: Date.now() }, ...readTrash()].slice(0, 5);
      writeTrash(next);
      setTrash(next);
    }
    setRounds((prev) => prev.filter((r) => r.id !== id));
    setConfirmDeleteId(null);
    showToast("\u524A\u9664\u3057\u307E\u3057\u305F\uFF08\u30DE\u30A4\u30DA\u30FC\u30B8\u304B\u3089\u5FA9\u5143\u3067\u304D\u307E\u3059\uFF09", "basic7");
  };
  const restoreFromTrash = (idx) => {
    const entry = trash[idx];
    if (!entry || !entry.round) return;
    const exists = rounds.some((r) => r.id === entry.round.id);
    const restored = exists ? __spreadProps(__spreadValues({}, entry.round), { id: Date.now() }) : entry.round;
    setRounds((prev) => [restored, ...prev]);
    const next = trash.filter((_, i) => i !== idx);
    writeTrash(next);
    setTrash(next);
    showToast("\u30E9\u30A6\u30F3\u30C9\u3092\u5FA9\u5143\u3057\u307E\u3057\u305F", "basic10");
  };
  const readLastCurrentRound = () => {
    try {
      const raw = ScrxStorage.getItem("golf_current_round_last");
      const p = raw ? JSON.parse(raw) : null;
      if (!p || !p.currentRound) return null;
      const rid = p.currentRound.id;
      if (rid != null && (rounds || []).some((r) => r.id === rid)) {
        (() => {
          try {
            ScrxStorage.removeItem("golf_current_round_last");
          } catch (_) {
          }
        })();
        return null;
      }
      return p;
    } catch (_) {
      return null;
    }
  };
  const restoreLastCurrentRound = () => {
    const p = readLastCurrentRound();
    if (!p) return;
    const nm = p.currentRound && p.currentRound.course || "\u8A18\u9332";
    if (!window.confirm("\u4E2D\u65AD\u3055\u308C\u305F\u5165\u529B\u4E2D\u30C7\u30FC\u30BF\uFF08" + nm + "\uFF09\u3092\u5FA9\u5143\u3057\u307E\u3059\u3002\u73FE\u5728\u5165\u529B\u4E2D\u306E\u8A18\u9332\u304C\u3042\u308C\u3070\u7F6E\u304D\u63DB\u308F\u308A\u307E\u3059\u3002\u3088\u308D\u3057\u3044\u3067\u3059\u304B\uFF1F")) return;
    setCurrentRound(p.currentRound);
    setInputMode(p.inputMode || "simple");
    setHolePars(p.holePars || Array(18).fill(4));
    setCurrentHole(p.currentHole || 1);
    if (p.inputMode === "simple") setSimpleHoleData(p.simpleHoleData || {});
    else setHoleData(stripEditSnaps(p.holeData || {}));
    if (p.roundGoal) setRoundGoal(p.roundGoal);
    setView("round");
    showToast("\u5165\u529B\u4E2D\u30C7\u30FC\u30BF\u3092\u5FA9\u5143\u3057\u307E\u3057\u305F", "basic10");
  };
  const restoreFromDailyBackup = (gen) => {
    const bk = gen && gen.rounds ? gen : readBackupGens()[0] || readDailyBackup();
    if (!bk) return;
    if (!window.confirm(bk.date + " \u306E\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\uFF08" + bk.rounds.length + "\u4EF6\uFF09\u3067\u73FE\u5728\u306E\u30C7\u30FC\u30BF\uFF08" + rounds.length + "\u4EF6\uFF09\u3092\u7F6E\u304D\u63DB\u3048\u307E\u3059\u3002\u3088\u308D\u3057\u3044\u3067\u3059\u304B\uFF1F\n\u203B\u73FE\u5728\u306E\u30C7\u30FC\u30BF\u306F\u30B4\u30DF\u7BB1\uFF08\u6700\u65B05\u4EF6\uFF09\u306B\u9000\u907F\u3055\u308C\u307E\u3059")) return;
    const now = Date.now();
    const next = [...rounds.map((r) => ({ round: r, deletedAt: now })), ...readTrash()].slice(0, 5);
    writeTrash(next);
    setTrash(next);
    setRounds(bk.rounds);
    showToast("\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\u304B\u3089\u5FA9\u5143\u3057\u307E\u3057\u305F", "basic10");
  };
  const [importMsg, setImportMsg] = useState(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportJson, setExportJson] = useState("");
  const handleExport = () => {
    const payload = { version: 1, exportedAt: (/* @__PURE__ */ new Date()).toISOString(), rounds };
    setExportJson(JSON.stringify(payload));
    setShowExportModal(true);
  };
  const handleImport = (e) => {
    var _a2;
    const file = (_a2 = e.target.files) == null ? void 0 : _a2[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      var _a3;
      try {
        const parsed = JSON.parse(ev.target.result);
        const imported = (_a3 = parsed.rounds) != null ? _a3 : Array.isArray(parsed) ? parsed : null;
        if (!Array.isArray(imported)) throw new Error("\u30D5\u30A9\u30FC\u30DE\u30C3\u30C8\u4E0D\u6B63");
        const migrated = imported.map((r) => {
          const base = __spreadProps(__spreadValues({}, r), { shots: r.shots || [] });
          if (base.inputMode === "detail" && Object.keys(base.simpleHoleData || {}).length === 0 && base.holeData) {
            return __spreadProps(__spreadValues({}, base), { simpleHoleData: deriveSimpleHoleData(base.holeData, base.holePars) });
          }
          return base;
        });
        setRounds((prev) => {
          const existingIds = new Set(prev.map((r) => r.id));
          const newRounds = migrated.filter((r) => !existingIds.has(r.id));
          return [...prev, ...newRounds];
        });
        setImportMsg({ type: "ok", text: `${imported.length}\u4EF6\u3092\u8AAD\u307F\u8FBC\u307F\u307E\u3057\u305F\uFF08\u91CD\u8907\u306F\u9664\u5916\uFF09` });
      } catch (err) {
        setImportMsg({ type: "error", text: "\u8AAD\u307F\u8FBC\u307F\u5931\u6557\uFF1A\u6B63\u3057\u3044\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\u30D5\u30A1\u30A4\u30EB\u304B\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044" });
      }
      e.target.value = "";
      setTimeout(() => setImportMsg(null), 4e3);
    };
    reader.readAsText(file);
  };
  const [pasteImportText, setPasteImportText] = useState("");
  const handlePasteImport = () => {
    var _a2;
    try {
      const parsed = JSON.parse(pasteImportText.trim());
      const imported = (_a2 = parsed.rounds) != null ? _a2 : Array.isArray(parsed) ? parsed : null;
      if (!Array.isArray(imported)) throw new Error("\u30D5\u30A9\u30FC\u30DE\u30C3\u30C8\u4E0D\u6B63");
      const migrated = imported.map((r) => {
        const base = __spreadProps(__spreadValues({}, r), { shots: r.shots || [] });
        if (base.inputMode === "detail" && Object.keys(base.simpleHoleData || {}).length === 0 && base.holeData) {
          return __spreadProps(__spreadValues({}, base), { simpleHoleData: deriveSimpleHoleData(base.holeData, base.holePars) });
        }
        return base;
      });
      setRounds((prev) => {
        const existingIds = new Set(prev.map((r) => r.id));
        const newRounds = migrated.filter((r) => !existingIds.has(r.id));
        return [...newRounds, ...prev];
      });
      setImportMsg({ type: "ok", text: `${imported.length}\u4EF6\u3092\u8AAD\u307F\u8FBC\u307F\u307E\u3057\u305F\uFF08\u91CD\u8907\u306F\u9664\u5916\uFF09` });
      setPasteImportText("");
    } catch (err) {
      setImportMsg({ type: "error", text: "\u8AAD\u307F\u8FBC\u307F\u5931\u6557\uFF1A\u6B63\u3057\u3044JSON\u304B\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044" });
    }
    setTimeout(() => setImportMsg(null), 4e3);
  };
  const getDisplayHoleNum = (holeKey) => {
    var _a2, _b2;
    if (!currentRound) return holeKey;
    const fNums = currentRound.frontHoleNums || [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const bNums = currentRound.backHoleNums || [10, 11, 12, 13, 14, 15, 16, 17, 18];
    const fLen = fNums.length;
    if (holeKey >= 1 && holeKey <= fLen) return (_a2 = fNums[holeKey - 1]) != null ? _a2 : holeKey;
    if (holeKey > fLen) return (_b2 = bNums[holeKey - fLen - 1]) != null ? _b2 : holeKey;
    return holeKey;
  };
  const setPar = (h, p) => {
    setHolePars((prev) => {
      const a = [...prev];
      a[h - 1] = p;
      return a;
    });
    setHoleData((prev) => {
      const next = __spreadValues({}, prev);
      delete next[h];
      return next;
    });
  };
  const aggRounds = useMemo(() => rounds.filter((r) => !r.excluded), [rounds]);
  const handicap = useMemo(() => {
    const completed = [...aggRounds.filter((r) => {
      var _a2, _b2;
      return r.isComplete && ((_b2 = (_a2 = r.holePars) == null ? void 0 : _a2.length) != null ? _b2 : 18) >= 18;
    })].sort((a, b) => dateToNum(b.date) - dateToNum(a.date));
    if (completed.length < 3) return null;
    const target = completed.slice(0, 20);
    const diffs = target.map((r) => {
      let totalScore2 = 0;
      let totalPar = 0;
      const shd = r.simpleHoleData || {};
      const shdKeys = Object.keys(shd);
      if (shdKeys.length > 0) {
        totalScore2 = Object.values(shd).reduce((a, h) => a + (h.score || 0), 0);
        totalPar = shdKeys.reduce((a, k) => a + ((r.holePars || [])[parseInt(k) - 1] || 4), 0);
      } else if (r.inputMode !== "simple") {
        const shots = r.shots || [];
        totalScore2 = shots.reduce((a, s) => a + s.shotCount, 0);
        totalPar = (r.holePars || Array(18).fill(4)).reduce((a, p) => a + p, 0);
      }
      if (!totalPar || !totalScore2) return null;
      const proExp = computeRoundProExp(r);
      if (proExp == null) return null;
      const scratch = proExp + 3.1;
      return { diff: totalScore2 - scratch, score: totalScore2, par: totalPar, proExp, scratch, date: r.date, course: r.course, id: r.id };
    }).filter(Boolean);
    if (diffs.length < 3) return null;
    const sorted = [...diffs].sort((a, b) => a.diff - b.diff);
    const topN = Math.max(1, Math.round(sorted.length * 0.4));
    const top = sorted.slice(0, topN);
    const avgDiff = top.reduce((a, d) => a + d.diff, 0) / top.length;
    const hcp = Math.round(avgDiff * 0.96 * 10) / 10;
    return {
      hcp,
      roundCount: diffs.length,
      usedCount: topN,
      avgDiff: Math.round(avgDiff * 10) / 10,
      bestDiff: Math.round(sorted[0].diff * 10) / 10,
      worstDiff: Math.round(sorted[sorted.length - 1].diff * 10) / 10,
      allDiffs: sorted,
      top
    };
  }, [aggRounds]);
  const effectiveHcp = useMemo(() => {
    var _a2;
    const m = profile.manualHcp !== null && profile.manualHcp !== void 0 ? profile.manualHcp : null;
    const mode = (_a2 = profile.hcpMode) != null ? _a2 : "auto";
    if (mode === "manual") {
      return m !== null ? m : handicap !== null ? handicap.hcp : null;
    }
    if (handicap !== null) return handicap.hcp;
    return m;
  }, [handicap, profile.manualHcp, profile.hcpMode]);
  const avgDrive = useMemo(() => {
    const f = profile.driveFrom, t = profile.driveTo;
    const fn = f != null && f !== "" ? Number(f) : null;
    const tn = t != null && t !== "" ? Number(t) : null;
    if (fn != null && tn != null) return Math.round((fn + tn) / 2);
    if (fn != null) return fn;
    if (tn != null) return tn;
    return null;
  }, [profile.driveFrom, profile.driveTo]);
  const growthPoints = useMemo(() => buildGrowthPoints(aggRounds), [aggRounds]);
  const hcpHintShownRef = useRef(false);
  useEffect(() => {
    if (!storageLoaded || hcpHintShownRef.current) return;
    hcpHintShownRef.current = true;
    if (effectiveHcp === null) {
      const showT = setTimeout(() => setShowHcpHint(true), 900);
      const hideT = setTimeout(() => setShowHcpHint(false), 5400);
      return () => {
        clearTimeout(showT);
        clearTimeout(hideT);
      };
    }
  }, [storageLoaded, effectiveHcp]);
  useEffect(() => {
    if (effectiveHcp !== null && showHcpHint) setShowHcpHint(false);
  }, [effectiveHcp, showHcpHint]);
  useEffect(() => {
    var _a2;
    const curr = (_a2 = handicap == null ? void 0 : handicap.hcp) != null ? _a2 : null;
    if (!hcpInitializedRef.current) {
      prevHcpRef.current = curr;
      hcpInitializedRef.current = true;
      return;
    }
    if (curr !== null && curr !== prevHcpRef.current) {
      const target = profile.targetHcp;
      const prev = prevHcpRef.current;
      if (target != null && prev != null && curr < prev && curr <= target) {
        setTimeout(() => showToast(`\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u304C${curr}\u306B\u306A\u3063\u305F\u3088\uFF01\u304A\u3081\u3067\u3068\u3046\uFF01\uFF01`, "basic1"), 1e3);
      }
    }
    prevHcpRef.current = curr;
  }, [handicap == null ? void 0 : handicap.hcp]);
  const S = useMemo(() => ({
    app: { minHeight: "100vh", background: "#f8fafc", fontFamily: "'Noto Sans JP',sans-serif", color: "#1e293b" },
    header: { background: "#ffffff", borderBottom: "1px solid #e2e8f0", padding: "calc(env(safe-area-inset-top) + 13px) 16px 13px", display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, zIndex: 100, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" },
    logo: { fontSize: "17px", fontWeight: "800", background: "linear-gradient(90deg,#16a34a,#3b82f6)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" },
    navBtn: (a) => ({ padding: "5px 11px", borderRadius: "20px", border: "none", cursor: "pointer", fontSize: "12px", fontWeight: "600", background: a ? "rgba(22,163,74,0.12)" : "transparent", color: a ? "#16a34a" : "#94a3b8" }),
    page: { padding: "16px 14px", maxWidth: "480px", margin: "0 auto" },
    card: (extra = {}) => __spreadValues({ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "13px", padding: "16px", marginBottom: "12px", boxShadow: "0 1px 4px rgba(0,0,0,0.05)" }, extra),
    btn: (v = "primary") => __spreadValues(__spreadValues(__spreadValues(__spreadValues(__spreadValues({
      padding: "10px 18px",
      borderRadius: "9px",
      border: "none",
      cursor: "pointer",
      fontWeight: "700",
      fontSize: "13px"
    }, v === "primary" && { background: "linear-gradient(135deg,#f59e0b,#ea580c)", color: "#ffffff", boxShadow: "0 3px 10px rgba(245,158,11,0.30)" }), v === "secondary" && { background: "#f1f5f9", color: "#475569", border: "1px solid #e2e8f0" }), v === "danger" && { background: "rgba(220,38,38,0.08)", color: "#dc2626", border: "1px solid rgba(220,38,38,0.30)" }), v === "ghost" && { background: "transparent", color: "#94a3b8", padding: "5px 9px", fontSize: "12px" }), v === "undo" && { background: "rgba(245,158,11,0.10)", color: "#d97706", border: "1px solid rgba(245,158,11,0.30)", padding: "8px 14px", fontSize: "12px" }),
    input: { width: "100%", padding: "10px 13px", borderRadius: "8px", border: "1px solid #e2e8f0", background: "#ffffff", color: "#1e293b", fontSize: "16px", outline: "none", boxSizing: "border-box" },
    lbl: { fontSize: "10px", fontWeight: "700", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: "8px", display: "block" },
    modal: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.50)", backdropFilter: "blur(6px)", display: "flex", alignItems: "flex-end", zIndex: 200 },
    modalBox: { background: "#ffffff", borderRadius: "18px 18px 0 0", padding: "20px 16px 36px", width: "100%", maxWidth: "480px", margin: "0 auto", border: "1px solid #e2e8f0", maxHeight: "88vh", overflowY: "auto" },
    pill: (c) => ({ padding: "2px 8px", borderRadius: "20px", background: `${c}20`, color: c, fontSize: "10px", fontWeight: "700" }),
    optBtn: (sel, col) => {
      const c = COLOR_MAP[col] || COLOR_MAP.gray;
      return { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 13px", borderRadius: "9px", border: sel ? `1.5px solid ${c.border}` : "1px solid #e2e8f0", background: sel ? c.bg : "#f8fafc", cursor: "pointer", marginBottom: "7px" };
    }
  }), []);
  const RoundSetupForm = () => {
    var _a2, _b2;
    const venue = VENUES.find((v) => v.id === selectedVenue);
    const canStart = selectedVenue && selectedCourseA !== null && selectedCourseB !== null && selectedGreen && selectedTee;
    const selRow = (items, val, setter, colorSel = "#16a34a") => /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } }, items.map((it, i) => {
      var _a3, _b3, _c2;
      const key = (_b3 = (_a3 = it.id) != null ? _a3 : it.name) != null ? _b3 : i;
      const active = val === (it.id !== void 0 ? it.id : i);
      return /* @__PURE__ */ React.createElement("button", { key, onClick: () => setter(it.id !== void 0 ? it.id : i), style: {
        padding: it.muted ? "6px 10px" : "8px 12px",
        borderRadius: "8px",
        cursor: "pointer",
        fontWeight: it.muted && !active ? "600" : "700",
        fontSize: it.muted ? "11px" : "12px",
        border: active ? `2px solid ${colorSel}` : "1px solid #e2e8f0",
        background: active ? `${colorSel}20` : it.muted ? "transparent" : "#f8fafc",
        color: active ? colorSel : it.muted ? "#94a3b8" : "#64748b"
      } }, (_c2 = it.label) != null ? _c2 : it.name);
    }));
    const onClose = () => {
      setShowNewRound(false);
      setSetupStep(0);
      setSelectedVenue(null);
      setSelectedCourseA(null);
      setSelectedCourseB(null);
      setSelectedGreen(null);
      setSelectedTee(null);
      setSelectedWeather("sunny");
      setSelectedWind(0);
      setVenueSearch("");
    };
    const selectVenue = (vid) => {
      const v = VENUES.find((x) => x.id === vid);
      setSelectedVenue(vid);
      setVenueSearch(v.name);
      setVenueDropdownOpen(false);
      setSelectedGreen(v.greens[0].id);
      setSelectedTee(v.tees[0].id);
      if (vid === "sobu_sobu") {
        setSelectedCourseA(0);
        setSelectedCourseB(1);
      } else if (vid === "sobu_kita") {
        setSelectedCourseA(0);
        setSelectedCourseB(0);
      } else {
        setSelectedCourseA(0);
        setSelectedCourseB(v.subCourses.length > 1 ? 1 : 0);
      }
    };
    return /* @__PURE__ */ React.createElement("div", { style: S.card({ border: "1px solid rgba(52,211,153,0.22)", marginBottom: "18px" }) }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "800", fontSize: "15px" } }, "\u30E9\u30A6\u30F3\u30C9\u8A2D\u5B9A"), /* @__PURE__ */ React.createElement("button", { style: S.btn("ghost"), onClick: onClose }, "\u2715")), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u5165\u529B\u30E2\u30FC\u30C9"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px" } }, [
      { id: "detail", label: "\u8A73\u7D30\u30E2\u30FC\u30C9", desc: "\u30B7\u30E7\u30C3\u30C8\u5358\u4F4D\u3067\u8A18\u9332" },
      { id: "simple", label: "\u7C21\u6613\u30E2\u30FC\u30C9", desc: "\u30B9\u30B3\u30A2\u30FB\u8A55\u4FA1\u306E\u307F" }
    ].map((m) => /* @__PURE__ */ React.createElement("button", { key: m.id, onClick: () => setInputMode(m.id), style: {
      flex: 1,
      padding: "10px 8px",
      borderRadius: "9px",
      cursor: "pointer",
      textAlign: "center",
      border: inputMode === m.id ? "2px solid #34d399" : "1px solid #e2e8f0",
      background: inputMode === m.id ? "rgba(22,163,74,0.10)" : "#f8fafc",
      color: inputMode === m.id ? "#16a34a" : "#64748b"
    } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "700", fontSize: "13px" } }, m.label), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", opacity: 0.7, marginTop: "2px" } }, m.desc))))), inputMode === "detail" && (detailUnlocked ? /* @__PURE__ */ React.createElement("div", { style: { marginTop: "-6px", marginBottom: "14px", fontSize: "11px", color: "#16a34a", fontWeight: "700" } }, "\u2713 \u8A73\u7D30\u30E2\u30FC\u30C9\uFF1A\u89E3\u9664\u6E08\u307F\uFF08\u7121\u5236\u9650\uFF09") : (() => {
      const used = rounds.filter((r) => r.inputMode === "detail").length;
      const remain = Math.max(0, DETAIL_FREE_LIMIT - used);
      return /* @__PURE__ */ React.createElement("div", { style: { marginTop: "-6px", marginBottom: "14px", fontSize: "11px", fontWeight: "700", color: remain > 0 ? "#0ea5e9" : "#d97706" } }, remain > 0 ? `\u8A73\u7D30\u30E2\u30FC\u30C9\u306F\u7121\u6599\u3067\u3042\u3068 ${remain} \u30E9\u30A6\u30F3\u30C9\u767B\u9332\u3067\u304D\u307E\u3059` : `\u7121\u6599\u304A\u8A66\u3057\uFF08${DETAIL_FREE_LIMIT}\u30E9\u30A6\u30F3\u30C9\uFF09\u306F\u7D42\u4E86 \u30FB ${DETAIL_PRICE_LABEL}\u3067\u8A73\u7D30\u30E2\u30FC\u30C9\u304C\u4F7F\u3048\u307E\u3059\uFF08\u304A\u8A66\u3057\u8CA9\u58F2\u4E2D\uFF09`);
    })()), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30B4\u30EB\u30D5\u5834"), (() => {
      const favIds = profile.favoriteVenues || [];
      const favVenues = VENUES.filter((v) => favIds.includes(v.id)).sort((a, b) => favIds.indexOf(a.id) - favIds.indexOf(b.id));
      const venueRow = (v) => {
        if (/^[A-Za-z0-9]/.test(v.name)) return 10;
        const norm = {
          \u30AC: "\u30AB",
          \u30AE: "\u30AD",
          \u30B0: "\u30AF",
          \u30B2: "\u30B1",
          \u30B4: "\u30B3",
          \u30B6: "\u30B5",
          \u30B8: "\u30B7",
          \u30BA: "\u30B9",
          \u30BC: "\u30BB",
          \u30BE: "\u30BD",
          \u30C0: "\u30BF",
          \u30C2: "\u30C1",
          \u30C5: "\u30C4",
          \u30C7: "\u30C6",
          \u30C9: "\u30C8",
          \u30D0: "\u30CF",
          \u30D3: "\u30D2",
          \u30D6: "\u30D5",
          \u30D9: "\u30D8",
          \u30DC: "\u30DB",
          \u30D1: "\u30CF",
          \u30D4: "\u30D2",
          \u30D7: "\u30D5",
          \u30DA: "\u30D8",
          \u30DD: "\u30DB",
          \u30A1: "\u30A2",
          \u30A3: "\u30A4",
          \u30A5: "\u30A6",
          \u30A7: "\u30A8",
          \u30A9: "\u30AA",
          \u30F4: "\u30A6",
          \u30F5: "\u30AB",
          \u30F6: "\u30B1",
          \u30C3: "\u30C4",
          \u30E3: "\u30E4",
          \u30E5: "\u30E6",
          \u30E7: "\u30E8",
          \u30EE: "\u30EF"
        };
        const map = {
          \u30A2: 0,
          \u30A4: 0,
          \u30A6: 0,
          \u30A8: 0,
          \u30AA: 0,
          \u30AB: 1,
          \u30AD: 1,
          \u30AF: 1,
          \u30B1: 1,
          \u30B3: 1,
          \u30B5: 2,
          \u30B7: 2,
          \u30B9: 2,
          \u30BB: 2,
          \u30BD: 2,
          \u30BF: 3,
          \u30C1: 3,
          \u30C4: 3,
          \u30C6: 3,
          \u30C8: 3,
          \u30CA: 4,
          \u30CB: 4,
          \u30CC: 4,
          \u30CD: 4,
          \u30CE: 4,
          \u30CF: 5,
          \u30D2: 5,
          \u30D5: 5,
          \u30D8: 5,
          \u30DB: 5,
          \u30DE: 6,
          \u30DF: 6,
          \u30E0: 6,
          \u30E1: 6,
          \u30E2: 6,
          \u30E4: 7,
          \u30E6: 7,
          \u30E8: 7,
          \u30E9: 8,
          \u30EA: 8,
          \u30EB: 8,
          \u30EC: 8,
          \u30ED: 8,
          \u30EF: 9,
          \u30F2: 9,
          \u30F3: 9
        };
        const c = norm[v.reading[0]] || v.reading[0];
        return map[c] !== void 0 ? map[c] : 10;
      };
      const rowLabel = ["\u3042\u884C", "\u304B\u884C", "\u3055\u884C", "\u305F\u884C", "\u306A\u884C", "\u306F\u884C", "\u307E\u884C", "\u3084\u884C", "\u3089\u884C", "\u308F\u884C", "\u82F1\u6570"];
      const sorted = [...VENUES].sort((a, b) => {
        const ra = venueRow(a);
        const rb = venueRow(b);
        if (ra !== rb) return ra - rb;
        return ra === 10 ? a.name.localeCompare(b.name) : a.reading.localeCompare(b.reading);
      });
      const groups = [];
      let lastRow = -1;
      sorted.forEach((v) => {
        const row = venueRow(v);
        if (row !== lastRow) {
          groups.push({ label: rowLabel[row], venues: [] });
          lastRow = row;
        }
        groups[groups.length - 1].venues.push(v);
      });
      const existingRows = groups.map((g) => g.label);
      const nearVenues = geoPos ? VENUES.filter((v) => typeof v.lat === "number" && typeof v.lng === "number").map((v) => ({ v, d: haversineKm(geoPos.lat, geoPos.lng, v.lat, v.lng) })).sort((a, b) => a.d - b.d).slice(0, 15) : [];
      const VenueItem = ({ v }) => /* @__PURE__ */ React.createElement("button", { key: v.id, onClick: () => selectVenue(v.id), style: {
        width: "100%",
        textAlign: "left",
        padding: "10px 12px",
        background: v.id === selectedVenue ? "rgba(22,163,74,0.08)" : "transparent",
        border: "none",
        borderBottom: "1px solid #f1f5f9",
        cursor: "pointer",
        fontSize: "13px",
        fontWeight: v.id === selectedVenue ? "700" : "400",
        color: v.id === selectedVenue ? "#16a34a" : "#1e293b",
        display: "flex",
        alignItems: "center",
        gap: "8px",
        WebkitTapHighlightColor: "transparent"
      } }, v.id === selectedVenue ? /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontSize: "12px", width: "16px" } }, "\u2713") : /* @__PURE__ */ React.createElement("span", { style: { width: "16px" } }), /* @__PURE__ */ React.createElement("span", { style: { flex: 1 } }, v.name));
      return /* @__PURE__ */ React.createElement("div", { style: { border: "1px solid #e2e8f0", borderRadius: "12px", overflow: "hidden", background: "#ffffff" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", borderBottom: "1px solid #e2e8f0", background: "#f8fafc" } }, [["fav", `\u304A\u6C17\u306B\u5165\u308A\uFF08${favVenues.length}\uFF09`], ["aiueo", "\u4E94\u5341\u97F3\u9806"], ["near", "\u4ED8\u8FD1\u306E\u30B4\u30EB\u30D5\u5834"]].map(([key, label]) => /* @__PURE__ */ React.createElement("button", { key, onClick: () => {
        setVenueTab(key);
        if (key === "near" && !geoPos && geoStatus !== "loading") requestGeo();
      }, style: {
        flex: 1,
        padding: "9px 4px",
        border: "none",
        cursor: "pointer",
        fontSize: "12px",
        fontWeight: "700",
        background: "transparent",
        color: venueTab === key ? "#16a34a" : "#94a3b8",
        borderBottom: venueTab === key ? "2px solid #16a34a" : "2px solid transparent",
        WebkitTapHighlightColor: "transparent"
      } }, label))), /* @__PURE__ */ React.createElement("div", { "data-venue-scroll": true, style: { maxHeight: "260px", overflowY: "auto", WebkitOverflowScrolling: "touch" } }, venueTab === "fav" ? favVenues.length === 0 ? /* @__PURE__ */ React.createElement("div", { style: { padding: "24px 16px", textAlign: "center", color: "#94a3b8", fontSize: "12px", lineHeight: 1.7 } }, "\u304A\u6C17\u306B\u5165\u308A\u304C\u672A\u767B\u9332\u3067\u3059", /* @__PURE__ */ React.createElement("br", null), "\u30DE\u30A4\u30DA\u30FC\u30B8\u3067\u767B\u9332\u3057\u3066\u304F\u3060\u3055\u3044") : favVenues.map((v) => /* @__PURE__ */ React.createElement(VenueItem, { key: v.id, v })) : venueTab === "near" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", borderBottom: "1px solid #f1f5f9", background: "#f8fafc" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "800", color: "#94a3b8", letterSpacing: "0.05em" } }, "\u73FE\u5728\u5730\u304B\u3089\u8FD1\u3044\u9806\uFF08\u6700\u592715\u4EF6\uFF09"), /* @__PURE__ */ React.createElement("button", { onClick: () => requestGeo(), style: {
        padding: "3px 7px",
        borderRadius: "6px",
        border: "1px solid #e2e8f0",
        background: "#ffffff",
        color: "#64748b",
        fontSize: "11px",
        cursor: "pointer",
        fontWeight: "600",
        WebkitTapHighlightColor: "transparent"
      } }, "\u{1F4CD}\u518D\u53D6\u5F97")), geoStatus === "loading" || geoStatus === "idle" && !geoPos ? /* @__PURE__ */ React.createElement("div", { style: { padding: "24px 16px", textAlign: "center", color: "#94a3b8", fontSize: "12px" } }, "\u73FE\u5728\u5730\u3092\u53D6\u5F97\u4E2D\u2026") : geoStatus === "error" && !geoPos ? /* @__PURE__ */ React.createElement("div", { style: { padding: "24px 16px", textAlign: "center", color: "#94a3b8", fontSize: "12px", lineHeight: 1.7 } }, "\u4F4D\u7F6E\u60C5\u5831\u304C\u5229\u7528\u3067\u304D\u307E\u305B\u3093\u3002", /* @__PURE__ */ React.createElement("br", null), "\u8A2D\u5B9A\u3092\u3054\u78BA\u8A8D\u304F\u3060\u3055\u3044") : nearVenues.map(({ v, d }) => /* @__PURE__ */ React.createElement("div", { key: v.id, style: { display: "flex", alignItems: "stretch" } }, /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0 } }, /* @__PURE__ */ React.createElement(VenueItem, { v })), /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, padding: "0 12px", fontSize: "11px", fontWeight: "700", color: "#64748b", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center" } }, (d < 10 ? d.toFixed(1) : String(Math.round(d))) + "km")))) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "4px", padding: "8px 10px", borderBottom: "1px solid #f1f5f9", background: "#f8fafc" } }, existingRows.map((label) => /* @__PURE__ */ React.createElement("button", { key: label, onClick: () => {
        const el = document.getElementById(`venue-row-${label}`);
        if (el) {
          const c = el.closest("[data-venue-scroll]");
          if (c) {
            c.scrollTop += el.getBoundingClientRect().top - c.getBoundingClientRect().top;
          } else {
            el.scrollIntoView({ block: "start" });
          }
        }
      }, style: {
        padding: "3px 7px",
        borderRadius: "6px",
        border: "1px solid #e2e8f0",
        background: "#ffffff",
        color: "#64748b",
        fontSize: "11px",
        cursor: "pointer",
        fontWeight: "600",
        WebkitTapHighlightColor: "transparent"
      } }, label))), groups.map((g) => /* @__PURE__ */ React.createElement("div", { key: g.label }, /* @__PURE__ */ React.createElement("div", { id: `venue-row-${g.label}`, style: { padding: "4px 12px", fontSize: "10px", fontWeight: "800", color: "#94a3b8", background: "#f8fafc", letterSpacing: "0.05em", borderBottom: "1px solid #f1f5f9" } }, g.label), g.venues.map((v) => /* @__PURE__ */ React.createElement(VenueItem, { key: v.id, v })))))));
    })()), venue && /* @__PURE__ */ React.createElement("div", { id: "course-select-section", style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, venue.subCourses.length === 1 ? "\u30B3\u30FC\u30B9" : "\u524D\u534A\u30B3\u30FC\u30B9"), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "10px" } }, selRow(venue.subCourses.map((c, i) => ({ id: i, label: c.name })), selectedCourseA, (idx) => {
      setSelectedCourseA(idx);
      if (selectedCourseB === null) {
        const n = venue.subCourses.length;
        if (n === 2) {
          setSelectedCourseB(idx === 0 ? 1 : 0);
        } else if (n === 4) {
          setSelectedCourseB(idx % 2 === 0 ? idx + 1 : idx - 1);
        }
      }
      if (!selectedGreen && venue.greens.length > 0) setSelectedGreen(venue.greens[0].id);
    }, "#34d399")), venue.subCourses.length > 1 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u5F8C\u534A\u30B3\u30FC\u30B9"), selRow([...venue.subCourses.map((c, i) => ({ id: i, label: c.name })), { id: "none", label: "\u5F8C\u534A\u306A\u3057\uFF089H\uFF09", muted: true }], selectedCourseB, (idx) => {
      setSelectedCourseB(idx);
      if (!selectedGreen && venue.greens.length > 0) setSelectedGreen(venue.greens[0].id);
    }, "#60a5fa"))), venue && selectedCourseA !== null && selectedCourseB !== null && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u4F7F\u7528\u30B0\u30EA\u30FC\u30F3"), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "10px" } }, selRow(venue.greens, selectedGreen, setSelectedGreen, "#34d399")), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30C6\u30A3\u30FC"), selRow(venue.tees, selectedTee, setSelectedTee, "#fbbf24")), venue && selectedGreen && selectedTee && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u65E5\u4ED8"), /* @__PURE__ */ React.createElement("input", { type: "date", value: selectedDate.replace(/\//g, "-"), onChange: (e) => {
      if (e.target.value) setSelectedDate(e.target.value.replace(/-/g, "/"));
    }, style: __spreadProps(__spreadValues({}, S.input), { colorScheme: "dark" }) })), venue && selectedGreen && selectedTee && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u5929\u6C17"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", marginBottom: "12px" } }, [{ id: "sunny", label: "\u2600\uFE0F \u6674\u308C" }, { id: "cloudy", label: "\u2601\uFE0F \u66C7\u308A" }, { id: "rainy", label: "\u{1F327}\uFE0F \u96E8" }, { id: "snowy", label: "\u2744\uFE0F \u96EA" }].map((w) => /* @__PURE__ */ React.createElement("button", { key: w.id, onClick: () => setSelectedWeather(w.id), style: { flex: 1, padding: "8px 4px", borderRadius: "8px", cursor: "pointer", fontWeight: "600", fontSize: "12px", border: selectedWeather === w.id ? "2px solid #16a34a" : "1px solid #e2e8f0", background: selectedWeather === w.id ? "rgba(14,165,233,0.12)" : "#f8fafc", color: selectedWeather === w.id ? "#0ea5e9" : "#64748b" } }, w.label))), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u98A8\u306E\u5F37\u3055"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "5px" } }, [{ val: 0, sub: "0\u301C1" }, { val: 1, sub: "1\u301C3" }, { val: 2, sub: "3\u301C5" }, { val: 3, sub: "5\u301C8" }, { val: 4, sub: "8\u301C12" }, { val: 5, sub: "12\u301C" }].map((w) => /* @__PURE__ */ React.createElement("button", { key: w.val, onClick: () => setSelectedWind(w.val), style: { flex: 1, padding: "8px 2px", borderRadius: "8px", cursor: "pointer", fontWeight: "700", fontSize: "13px", border: selectedWind === w.val ? "2px solid #fbbf24" : "1px solid #e2e8f0", background: selectedWind === w.val ? "rgba(251,191,36,0.15)" : "#f8fafc", color: selectedWind === w.val ? "#fbbf24" : "#64748b", display: "flex", flexDirection: "column", alignItems: "center", gap: "1px" } }, /* @__PURE__ */ React.createElement("span", null, w.val), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "600", opacity: 0.75, whiteSpace: "nowrap", lineHeight: 1.2, textAlign: "center" } }, w.sub, /* @__PURE__ */ React.createElement("br", null), "m/s"))))), venue && selectedGreen && selectedTee && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30E9\u30A6\u30F3\u30C9\u30E1\u30E2\uFF08\u4EFB\u610F\u30FB20\u6587\u5B57\u4EE5\u5185\uFF09"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        inputMode: "text",
        enterKeyHint: "done",
        style: __spreadValues({}, S.input),
        placeholder: "\u4F8B\uFF1A\u521D\u30E9\u30A6\u30F3\u30C9\u3001\u98A8\u5F37\u3081...",
        value: roundMemo,
        maxLength: 20,
        onChange: (e) => setRoundMemo(e.target.value.slice(0, 20))
      }
    ), /* @__PURE__ */ React.createElement("div", { style: { textAlign: "right", fontSize: "11px", color: roundMemo.length >= 20 ? "#ef4444" : "#475569", marginTop: "3px" } }, roundMemo.length, "/20")), inputMode === "detail" && venue && selectedGreen && selectedTee && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u4ECA\u65E5\u306E\u76EE\u6A19\uFF08\u4EFB\u610F\u30FB1\u3064\u9078\u629E\uFF09"), /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => setRoundGoal({ type: null, target: 1 }),
        style: {
          width: "100%",
          padding: "9px 12px",
          borderRadius: "9px",
          cursor: "pointer",
          border: roundGoal.type === null ? "2px solid rgba(22,163,74,0.6)" : "1px solid #e2e8f0",
          background: roundGoal.type === null ? "rgba(22,163,74,0.08)" : "#f8fafc",
          color: roundGoal.type === null ? "#16a34a" : "#94a3b8",
          fontWeight: "600",
          fontSize: "12px",
          textAlign: "left",
          marginBottom: "6px"
        }
      },
      "\u76EE\u6A19\u3092\u8A2D\u5B9A\u3057\u306A\u3044"
    ), (() => {
      const frontSC = venue.subCourses[selectedCourseA];
      const is9HGoal = selectedCourseB === "none";
      const backSC = is9HGoal ? null : venue.subCourses[selectedCourseB];
      const allPars = frontSC && is9HGoal ? frontSC.holes.map((h) => h.par) : frontSC && backSC ? [...frontSC.holes, ...backSC.holes].map((h) => h.par) : Array(18).fill(4);
      const par45Max = allPars.filter((p) => p >= 4).length;
      return GOAL_TYPES.map((g) => {
        const sel = roundGoal.type === g.id;
        const maxVal = g.id === "tee" ? par45Max : allPars.length;
        return /* @__PURE__ */ React.createElement("div", { key: g.id, style: { marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "8px" } }, /* @__PURE__ */ React.createElement(
          "button",
          {
            onClick: () => setRoundGoal((prev) => {
              var _a3;
              return {
                type: g.id,
                target: sel ? Math.min(prev.target, maxVal) : Math.min((_a3 = GOAL_DEFAULT_TARGET[g.id]) != null ? _a3 : 3, maxVal)
              };
            }),
            style: {
              flex: 1,
              padding: "9px 12px",
              borderRadius: "9px",
              cursor: "pointer",
              border: sel ? "2px solid rgba(245,158,11,0.6)" : "1px solid #e2e8f0",
              background: sel ? "rgba(245,158,11,0.08)" : "#f8fafc",
              color: sel ? "#d97706" : "#475569",
              fontWeight: "700",
              fontSize: "12px",
              textAlign: "left",
              display: "flex",
              alignItems: "center",
              gap: "6px"
            }
          },
          /* @__PURE__ */ React.createElement("span", null, g.label)
        ), sel && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 } }, /* @__PURE__ */ React.createElement(
          "button",
          {
            onClick: () => setRoundGoal((prev) => __spreadProps(__spreadValues({}, prev), { target: Math.max(1, prev.target - 1) })),
            style: { width: "30px", height: "30px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "#f8fafc", color: "#475569", cursor: "pointer", fontWeight: "800", fontSize: "16px" }
          },
          "\u2212"
        ), /* @__PURE__ */ React.createElement("span", { style: { minWidth: "28px", textAlign: "center", fontWeight: "800", fontSize: "15px", color: "#d97706" } }, roundGoal.target), /* @__PURE__ */ React.createElement(
          "button",
          {
            onClick: () => setRoundGoal((prev) => __spreadProps(__spreadValues({}, prev), { target: Math.min(maxVal, prev.target + 1) })),
            style: { width: "30px", height: "30px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "#f8fafc", color: "#475569", cursor: "pointer", fontWeight: "800", fontSize: "16px" }
          },
          "\uFF0B"
        ), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#94a3b8", fontWeight: "600" } }, "H"))));
      });
    })()), canStart && venue && /* @__PURE__ */ React.createElement("div", { style: { background: "rgba(52,211,153,0.07)", border: "1px solid rgba(52,211,153,0.2)", borderRadius: "8px", padding: "10px 12px", marginBottom: "14px", fontSize: "12px", color: "#94a3b8" } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "700", color: "#16a34a", marginBottom: "4px" } }, venue.name), /* @__PURE__ */ React.createElement("div", null, "\u524D\u534A\uFF1A", venue.subCourses[selectedCourseA].name, selectedCourseB === "none" ? " / \u5F8C\u534A\uFF1A\u306A\u3057\uFF089H\uFF09" : ` / \u5F8C\u534A\uFF1A${venue.subCourses[selectedCourseB].name}`), /* @__PURE__ */ React.createElement("div", null, "\u30B0\u30EA\u30FC\u30F3\uFF1A", venue.greens.length > 1 ? (_a2 = venue.greens.find((g) => g.id === selectedGreen)) == null ? void 0 : _a2.label : venue.greens[0].label, " / \u30C6\u30A3\u30FC\uFF1A", (_b2 = venue.tees.find((t) => t.id === selectedTee)) == null ? void 0 : _b2.label), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "3px" } }, "\u65E5\u4ED8\uFF1A", selectedDate.replace(/(\d{4})\/(\d{2})\/(\d{2})/, (_, y, m, d) => `${y}/${+m}/${+d}`), "\u5929\u6C17\uFF1A", { "sunny": "\u2600\uFE0F\u6674\u308C", "cloudy": "\u2601\uFE0F\u66C7\u308A", "rainy": "\u{1F327}\uFE0F\u96E8", "snowy": "\u2744\uFE0F\u96EA" }[selectedWeather], "\u98A8\uFF1A", ["0\u301C1m/s", "1\u301C3m/s", "3\u301C5m/s", "5\u301C8m/s", "8\u301C12m/s", "12m/s\u301C"][selectedWind], "\uFF08", selectedWind, "\uFF09")), /* @__PURE__ */ React.createElement("button", { id: "round-start-btn", style: __spreadProps(__spreadValues({}, S.btn("primary")), { width: "100%", opacity: canStart ? 1 : 0.35, cursor: canStart ? "pointer" : "not-allowed" }), onClick: startRound, disabled: !canStart }, "\u30E9\u30A6\u30F3\u30C9\u958B\u59CB"));
  };
  const RoundCard = ({ r, teeRates }) => {
    const shots_ = r.shots || [];
    const tot = Math.round(shots_.reduce((s, sh) => s + sh.score, 0) * 10) / 10;
    const strk = shots_.reduce((s, sh) => s + sh.shotCount, 0);
    const holeNums = [...new Set(shots_.map((s) => s.hole))].sort((a, b) => a - b);
    const holeStats = holeNums.map((h) => {
      var _a2;
      const hs = shots_.filter((s) => s.hole === h);
      const par2 = ((_a2 = hs[0]) == null ? void 0 : _a2.par) || 4;
      const totalS = hs.reduce((a, s) => a + s.shotCount, 0);
      const diff = totalS - par2;
      const putts = hs.filter((s) => s.categoryKey === "putt").reduce((a, s) => a + s.shotCount, 0);
      const ob = hs.filter((s) => s.optionId === "ob").length;
      const pond = hs.filter((s) => s.optionId === "pond").length;
      const bunker = hs.filter((s) => s.optionId === "bunker").length;
      const evalSc = Math.round(hs.reduce((a, s) => a + s.score, 0) * 10) / 10;
      const { sym, color: symColor } = scoreDiffSymbol(diff);
      return { h, par: par2, totalS, diff, putts, ob, pond, bunker, evalSc, sym, symColor };
    });
    const frontStats = holeStats.filter((h) => h.h <= 9);
    const backStats = holeStats.filter((h) => h.h >= 10);
    const frontStrk = frontStats.reduce((a, h) => a + h.totalS, 0);
    const backStrk = backStats.reduce((a, h) => a + h.totalS, 0);
    const frontPar = frontStats.reduce((a, h) => a + h.par, 0);
    const backPar = backStats.reduce((a, h) => a + h.par, 0);
    const totalPar = frontPar + backPar;
    const ScoreRow = ({ stats, label, halfStrk, halfPar }) => /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "4px", marginBottom: "4px", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#475569", fontWeight: "700", width: "28px" } }, label), stats.map(({ h, par: par2, sym, symColor, totalS, putts }) => /* @__PURE__ */ React.createElement("div", { key: h, style: { display: "flex", flexDirection: "column", alignItems: "center", minWidth: "26px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#94a3b8", lineHeight: 1 } }, "P", par2), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "15px", color: symColor, lineHeight: 1, fontWeight: "700" } }, sym), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#64748b", lineHeight: 1 } }, totalS), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "8px", color: "#94a3b8", lineHeight: 1 } }, putts > 0 ? `${putts}P` : ""))), halfStrk > 0 && /* @__PURE__ */ React.createElement("div", { style: { marginLeft: "4px", padding: "2px 7px", background: "#f8fafc", borderRadius: "6px", textAlign: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "800", color: halfStrk - halfPar >= 0 ? "#f97316" : "#34d399" } }, halfStrk, halfStrk - halfPar >= 0 ? `(+${halfStrk - halfPar})` : `(${halfStrk - halfPar})`), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "8px", color: "#475569" } }, "\u5C0F\u8A08"))));
    const isCollapsed = !expandedRounds.has(r.id);
    const toggleCollapse = () => setExpandedRounds((prev) => {
      const next = new Set(prev);
      if (next.has(r.id)) next.delete(r.id);
      else next.add(r.id);
      return next;
    });
    const hasSimpleData_ = Object.keys(r.simpleHoleData || {}).length > 0;
    const sa = hasSimpleData_ ? (() => {
      var _a2;
      try {
        return calcAnalytics(r, r.excluded ? 0 : (_a2 = r.hcp) != null ? _a2 : null, teeRates, avgDrive);
      } catch (e) {
        return null;
      }
    })() : null;
    const venue_ = VENUES.find((v) => v.id === r.venueId);
    const teeLabel_ = venue_ && venue_.tees ? (venue_.tees.find((t) => t.id === r.tee) || {}).label : null;
    const greenLabel_ = venue_ && venue_.greens ? (venue_.greens.find((g) => g.id === r.green) || {}).label : null;
    let totalYd_ = null;
    if (venue_ && typeof venue_.getYardage === "function") {
      try {
        const yds_ = getRoundHoles(r).map((h) => h ? venue_.getYardage(h, r.green, r.tee) : null).filter((y) => y > 0);
        if (yds_.length) totalYd_ = yds_.reduce((a, b) => a + b, 0);
      } catch (e) {
      }
    }
    return /* @__PURE__ */ React.createElement("div", { key: r.id, id: "rc-" + r.id, style: S.card() }, (() => {
      const isSimple = r.inputMode === "simple";
      return /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: isCollapsed ? "0px" : "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0 } }, /* @__PURE__ */ React.createElement(
        "div",
        {
          onClick: toggleCollapse,
          style: { display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", userSelect: "none" }
        },
        /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "700", fontSize: "13px" } }, r.course),
        r.excluded && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", padding: "1px 6px", borderRadius: "10px", background: "#f1f5f9", color: "#94a3b8", fontWeight: "700", border: "1px solid #e2e8f0", whiteSpace: "nowrap" } }, "\u96C6\u8A08\u5BFE\u8C61\u5916"),
        /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", padding: "1px 6px", borderRadius: "10px", background: isSimple ? "rgba(251,191,36,0.15)" : "rgba(96,165,250,0.15)", color: isSimple ? "#fbbf24" : "#60a5fa", fontWeight: "700" } }, isSimple ? "\u7C21\u6613" : "\u8A73\u7D30"),
        /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#f59e0b", marginLeft: "2px", fontWeight: "700" } }, isCollapsed ? "\u25B6" : "\u25BC")
      ), /* @__PURE__ */ React.createElement(
        "div",
        {
          onClick: () => {
            var _a2, _b2, _c2;
            setEditingRoundId(r.id);
            setEditDate(r.date || "");
            setEditWeather(r.weather || "sunny");
            setEditWind((_a2 = r.wind) != null ? _a2 : 0);
            setEditGreen((_b2 = r.green) != null ? _b2 : null);
            setEditTee((_c2 = r.tee) != null ? _c2 : null);
            setEditMemo(r.memo || "");
          },
          style: { color: "#94a3b8", fontSize: "11px", marginTop: "2px", display: "flex", gap: "8px", cursor: "pointer", textDecoration: "underline dotted", textUnderlineOffset: "2px" }
        },
        /* @__PURE__ */ React.createElement("span", null, r.date),
        r.weather && /* @__PURE__ */ React.createElement("span", null, { "sunny": "\u2600\uFE0F", "cloudy": "\u2601\uFE0F", "rainy": "\u{1F327}\uFE0F", "snowy": "\u2744\uFE0F" }[r.weather]),
        r.wind !== void 0 && /* @__PURE__ */ React.createElement("span", { style: { color: "#475569" } }, ["0\u301C1m/s", "1\u301C3m/s", "3\u301C5m/s", "5\u301C8m/s", "8\u301C12m/s", "12m/s\u301C"][r.wind], "\uFF08", r.wind, "\uFF09"),
        /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#94a3b8" } }, "\u270E")
      ), (teeLabel_ || greenLabel_ || totalYd_) && /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#64748b", marginTop: "4px", display: "flex", gap: "10px", flexWrap: "wrap" } }, teeLabel_ && /* @__PURE__ */ React.createElement("span", null, teeLabel_), greenLabel_ && /* @__PURE__ */ React.createElement("span", null, greenLabel_), totalYd_ && /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "700", color: "#475569" } }, totalYd_.toLocaleString(), "Y")), r.memo ? /* @__PURE__ */ React.createElement(
        "div",
        {
          onClick: () => {
            var _a2, _b2, _c2;
            setEditingRoundId(r.id);
            setEditDate(r.date || "");
            setEditWeather(r.weather || "sunny");
            setEditWind((_a2 = r.wind) != null ? _a2 : 0);
            setEditGreen((_b2 = r.green) != null ? _b2 : null);
            setEditTee((_c2 = r.tee) != null ? _c2 : null);
            setEditMemo(r.memo || "");
          },
          style: { fontSize: "10px", color: "#94a3b8", marginTop: "3px", cursor: "pointer", textDecoration: "underline dotted", textUnderlineOffset: "2px" }
        },
        r.memo,
        " ",
        /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px" } }, "\u270E")
      ) : /* @__PURE__ */ React.createElement(
        "div",
        {
          onClick: () => {
            var _a2, _b2, _c2;
            setEditingRoundId(r.id);
            setEditDate(r.date || "");
            setEditWeather(r.weather || "sunny");
            setEditWind((_a2 = r.wind) != null ? _a2 : 0);
            setEditGreen((_b2 = r.green) != null ? _b2 : null);
            setEditTee((_c2 = r.tee) != null ? _c2 : null);
            setEditMemo("");
          },
          style: { fontSize: "10px", color: "#0ea5e9", marginTop: "3px", cursor: "pointer", fontWeight: "700" }
        },
        "\uFF0B \u30E1\u30E2\u3092\u8FFD\u52A0"
      ), r.goal && r.inputMode === "detail" && r.holeData && (() => {
        const progress = calcGoalProgress(r.holeData, r.holePars || Array(18).fill(4), r.goal);
        const goalDef = GOAL_TYPES.find((g) => g.id === r.goal.type);
        if (!goalDef) return null;
        const achieved = progress >= r.goal.target;
        return /* @__PURE__ */ React.createElement("div", { style: {
          display: "inline-flex",
          alignItems: "center",
          gap: "5px",
          marginTop: "4px",
          padding: "2px 8px",
          borderRadius: "12px",
          background: achieved ? "rgba(22,163,74,0.10)" : "rgba(14,165,233,0.08)",
          border: `1px solid ${achieved ? "rgba(22,163,74,0.30)" : "rgba(14,165,233,0.25)"}`
        } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "700", color: achieved ? "#16a34a" : "#0ea5e9" } }, goalDef.label, " ", progress, "/", r.goal.target, "H"), achieved && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#16a34a", fontWeight: "800" } }, "\u2705"));
      })()), /* @__PURE__ */ React.createElement("div", { style: { textAlign: "right", flexShrink: 0, marginLeft: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" } }, currentRound && currentRound.id === r.id ? /* @__PURE__ */ React.createElement(
        "button",
        {
          onClick: () => setView("round"),
          style: { padding: "5px 12px", borderRadius: "20px", border: "1px solid rgba(14,165,233,0.5)", background: "rgba(14,165,233,0.12)", color: "#0ea5e9", fontSize: "11px", fontWeight: "700", cursor: "pointer" }
        },
        "\u270F\uFE0F \u4FEE\u6B63\u4E2D"
      ) : !r.isComplete ? /* @__PURE__ */ React.createElement(
        "button",
        {
          onClick: () => resumeRound(r),
          disabled: !!currentRound,
          style: { padding: "5px 12px", borderRadius: "20px", border: "1px solid rgba(251,191,36,0.5)", background: "rgba(251,191,36,0.12)", color: "#fbbf24", fontSize: "11px", fontWeight: "700", cursor: currentRound ? "not-allowed" : "pointer", opacity: currentRound ? 0.35 : 1 }
        },
        "\u270F\uFE0F \u5165\u529B\u4E2D"
      ) : /* @__PURE__ */ React.createElement(
        "button",
        {
          onClick: () => resumeRound(r),
          disabled: !!currentRound,
          style: { padding: "5px 12px", borderRadius: "20px", border: "1px solid rgba(148,163,184,0.4)", background: "rgba(148,163,184,0.08)", color: "#94a3b8", fontSize: "11px", fontWeight: "700", cursor: currentRound ? "not-allowed" : "pointer", opacity: currentRound ? 0.35 : 1 }
        },
        "\u{1F58A} \u4FEE\u6B63"
      )), sa ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "20px", color: sa.totalScore - sa.totalPar >= 0 ? "#f97316" : "#16a34a" } }, sa.totalScore), /* @__PURE__ */ React.createElement("div", { style: { color: "#94a3b8", fontSize: "9px" } }, "(", sa.totalScore - sa.totalPar >= 0 ? "+" : "", sa.totalScore - sa.totalPar, ")")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "20px", color: scoreColor(tot) } }, fmt(tot)), /* @__PURE__ */ React.createElement("div", { style: { color: "#94a3b8", fontSize: "9px" } }, "\u8A55\u4FA1\u30B9\u30B3\u30A2")), window.ScoreShareButton && r.isComplete && React.createElement(window.ScoreShareButton, { r, totalScore: sa ? sa.totalScore : Math.round(tot) }))), !isCollapsed && /* @__PURE__ */ React.createElement(React.Fragment, null, sa && /* @__PURE__ */ React.createElement("div", { style: { borderTop: "1px solid #e2e8f0", paddingTop: "10px" } }, (() => {
        const shd = r.simpleHoleData || {};
        const frontHoles = Array.from({ length: 9 }, (_, i) => i + 1).filter((h) => shd[h]);
        const backHoles = Array.from({ length: 9 }, (_, i) => i + 10).filter((h) => shd[h]);
        const frontScore = frontHoles.reduce((a, h) => {
          var _a2;
          return a + (((_a2 = shd[h]) == null ? void 0 : _a2.score) || 0);
        }, 0);
        const backScore = backHoles.reduce((a, h) => {
          var _a2;
          return a + (((_a2 = shd[h]) == null ? void 0 : _a2.score) || 0);
        }, 0);
        const frontPar2 = frontHoles.reduce((a, h) => {
          var _a2;
          return a + (((_a2 = r.holePars) == null ? void 0 : _a2[h - 1]) || 4);
        }, 0);
        const backPar2 = backHoles.reduce((a, h) => {
          var _a2;
          return a + (((_a2 = r.holePars) == null ? void 0 : _a2[h - 1]) || 4);
        }, 0);
        const frontLabel = r.frontCourse || "\u524D\u534A";
        const backLabel = r.backCourse || "\u5F8C\u534A";
        const sign = (d) => (d >= 0 ? "+" : "") + d;
        const items = [];
        if (frontHoles.length) items.push(`${frontLabel}\uFF1A${frontScore}\uFF08${sign(frontScore - frontPar2)}\uFF09`);
        if (backHoles.length) items.push(`${backLabel}\uFF1A${backScore}\uFF08${sign(backScore - backPar2)}\uFF09`);
        return /* @__PURE__ */ React.createElement("div", { style: { padding: "8px 10px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "6px", fontSize: "12px", color: "#1e293b", fontWeight: "700", textAlign: "center", marginBottom: "8px" } }, items.join("\u3000"));
      })(), (() => {
        const shd = r.simpleHoleData || {};
        const pars = r.holePars || Array(18).fill(4);
        const isTeeOk = (v) => v === "fw" || v === "good" || v === "\u25CB";
        const teeRateByPar = (par2) => {
          const target = Object.entries(shd).filter(([h, d]) => (pars[parseInt(h) - 1] || 4) === par2 && (d == null ? void 0 : d.teeEval));
          if (!target.length) return null;
          const ok = target.filter(([, d]) => isTeeOk(d.teeEval)).length;
          return Math.round(ok / target.length * 100);
        };
        const p5 = teeRateByPar(5), p4 = teeRateByPar(4), p3 = teeRateByPar(3);
        const allHoles = Object.entries(shd).filter(([, d]) => (d == null ? void 0 : d.score) != null);
        const girHoles = allHoles.filter(([h, d]) => (d.score || 0) - (d.putts || 0) <= (pars[parseInt(h) - 1] || 4) - 2);
        const girRate = allHoles.length > 0 ? Math.round(girHoles.length / allHoles.length * 100) : null;
        const bogeyOnHoles = allHoles.filter(([h, d]) => (d.score || 0) - (d.putts || 0) <= (pars[parseInt(h) - 1] || 4) - 1);
        const bogeyOnRate = allHoles.length > 0 ? Math.round(bogeyOnHoles.length / allHoles.length * 100) : null;
        const rateColor = (v) => v == null ? "#94a3b8" : v >= 60 ? "#16a34a" : v >= 30 ? "#fbbf24" : "#dc2626";
        const cell = (label, val) => /* @__PURE__ */ React.createElement("span", { style: { color: "#475569" } }, label, " ", /* @__PURE__ */ React.createElement("span", { style: { color: rateColor(val), fontWeight: "700" } }, val != null ? `${val}%` : "\u2212"));
        return /* @__PURE__ */ React.createElement("div", { style: { paddingTop: "6px", borderTop: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", fontSize: "11px", marginBottom: "5px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#475569", fontWeight: "600" } }, "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u6210\u529F\u7387"), cell("Par5", p5), cell("Par4", p4), cell("Par3", p3)), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", fontSize: "11px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#475569", fontWeight: "600" } }, "\u30D1\u30FC\u30AA\u30F3\u7387"), /* @__PURE__ */ React.createElement("span", { style: { color: rateColor(girRate), fontWeight: "700" } }, girRate != null ? `${girRate}%` : "\u2212"), /* @__PURE__ */ React.createElement("span", { style: { color: "#e2e8f0" } }, "|"), /* @__PURE__ */ React.createElement("span", { style: { color: "#475569", fontWeight: "600" } }, "\u30DC\u30AE\u30FC\u30AA\u30F3\u7387"), /* @__PURE__ */ React.createElement("span", { style: { color: rateColor(bogeyOnRate), fontWeight: "700" } }, bogeyOnRate != null ? `${bogeyOnRate}%` : "\u2212")));
      })(), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginTop: "5px", paddingTop: "5px", fontSize: "11px", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#475569", fontWeight: "600" } }, "\u30D1\u30C3\u30C8 ", /* @__PURE__ */ React.createElement("span", { style: { color: "#1e293b", fontWeight: "700" } }, sa.totalPutts)), /* @__PURE__ */ React.createElement("span", { style: { color: "#475569", fontWeight: "600" } }, "OB ", /* @__PURE__ */ React.createElement("span", { style: { color: sa.totalOB > 0 ? "#b91c1c" : "#e2e8f0", fontWeight: "700" } }, sa.totalOB)), /* @__PURE__ */ React.createElement("span", { style: { color: "#475569", fontWeight: "600" } }, "\u30DA\u30CA\u30EB\u30C6\u30A3 ", /* @__PURE__ */ React.createElement("span", { style: { color: sa.totalPen > 0 ? "#b91c1c" : "#e2e8f0", fontWeight: "700" } }, sa.totalPen)), /* @__PURE__ */ React.createElement("span", { style: { color: "#475569", fontWeight: "600" } }, "\u30D0\u30F3\u30AB\u30FC ", /* @__PURE__ */ React.createElement("span", { style: { color: sa.totalBunker > 0 ? "#fbbf24" : "#e2e8f0", fontWeight: "700" } }, sa.totalBunker))), /* @__PURE__ */ React.createElement(
        "button",
        {
          onClick: (e) => {
            const _btn = e.currentTarget;
            const _before = _btn.getBoundingClientRect().top;
            setShotDetailRid(shotDetailRid === r.rid ? null : r.rid);
            requestAnimationFrame(() => {
              try {
                const _d2 = _btn.getBoundingClientRect().top - _before;
                if (Math.abs(_d2) > 1) window.scrollBy(0, _d2);
              } catch (_) {
              }
            });
          },
          style: { padding: "4px 12px", borderRadius: "20px", border: "none", background: "linear-gradient(135deg,#f59e0b,#ea580c)", color: "#ffffff", fontSize: "10px", fontWeight: "700", cursor: "pointer", whiteSpace: "nowrap", boxShadow: "0 2px 6px rgba(245,158,11,0.30)" }
        },
        "\u30DB\u30FC\u30EB\u30D0\u30A4\u30DB\u30FC\u30EB"
      )), shotDetailRid === r.rid && (() => {
        const shd = r.simpleHoleData || {};
        const pars = r.holePars || Array(18).fill(4);
        const evalLabel = (v, isApproach = false) => {
          if (v === "\u25CB" || v === "good") return "\u25CB";
          if (v === "\u25B3" || v === "fair") return "\u25B3";
          if (v === "\xD7" || v === "bad") return "\xD7";
          if (v === "\u7121" || v === "none") return isApproach ? "\uFF0D" : "\u7121";
          return "\uFF0D";
        };
        const evalColor = (v) => v === "\u25CB" || v === "good" ? "#15803d" : v === "\u25B3" || v === "fair" ? "#a16207" : v === "\xD7" || v === "bad" ? "#475569" : "#94a3b8";
        const successRate = (holes, key) => {
          const valid = holes.filter((h) => {
            var _a2, _b2, _c2;
            return ((_a2 = shd[h]) == null ? void 0 : _a2[key]) && ((_b2 = shd[h]) == null ? void 0 : _b2[key]) !== "\u7121" && ((_c2 = shd[h]) == null ? void 0 : _c2[key]) !== "none";
          });
          if (!valid.length) return "\uFF0D";
          const ok = valid.filter((h) => {
            var _a2, _b2;
            return ((_a2 = shd[h]) == null ? void 0 : _a2[key]) === "\u25CB" || ((_b2 = shd[h]) == null ? void 0 : _b2[key]) === "good";
          }).length;
          return `${Math.round(ok / valid.length * 100)}%`;
        };
        const rows = [
          { label: "Par", key: null, isEval: false, render: (h) => pars[h - 1] || 4, color: () => "#94a3b8", totalFn: null },
          { label: "\u30B9\u30B3\u30A2", key: "score", isEval: false, render: (h) => {
            var _a2;
            const v = (_a2 = shd[h]) == null ? void 0 : _a2.score;
            if (v == null) return "\uFF0D";
            if (scoreDisplayMode === "symbol") return scoreDiffSymbol(v - (pars[h - 1] || 4)).sym;
            return v;
          }, color: (h) => {
            var _a2;
            const v = (_a2 = shd[h]) == null ? void 0 : _a2.score;
            if (v == null) return "#94a3b8";
            return scoreDiffSymbol(v - (pars[h - 1] || 4)).color;
          }, totalFn: (holes) => holes.reduce((a, h) => {
            var _a2;
            return a + (((_a2 = shd[h]) == null ? void 0 : _a2.score) || 0);
          }, 0) },
          { label: "\u30D1\u30C3\u30C8\u6570", key: "putts", isEval: false, render: (h) => {
            var _a2, _b2;
            return (_b2 = (_a2 = shd[h]) == null ? void 0 : _a2.putts) != null ? _b2 : "\uFF0D";
          }, color: (h) => {
            var _a2;
            return (((_a2 = shd[h]) == null ? void 0 : _a2.putts) || 0) >= 3 ? "#dc2626" : "#e2e8f0";
          }, totalFn: (holes) => holes.reduce((a, h) => {
            var _a2;
            return a + (((_a2 = shd[h]) == null ? void 0 : _a2.putts) || 0);
          }, 0) },
          { label: "OB", key: "ob", isEval: false, render: (h) => {
            var _a2;
            return ((_a2 = shd[h]) == null ? void 0 : _a2.ob) || "\uFF0D";
          }, color: (h) => {
            var _a2;
            return (((_a2 = shd[h]) == null ? void 0 : _a2.ob) || 0) > 0 ? "#dc2626" : "#475569";
          }, totalFn: (holes) => holes.reduce((a, h) => {
            var _a2;
            return a + (((_a2 = shd[h]) == null ? void 0 : _a2.ob) || 0);
          }, 0) },
          { label: "\u30DA\u30CA\u30EB\u30C6\u30A3", key: "penalty", isEval: false, render: (h) => {
            var _a2;
            return ((_a2 = shd[h]) == null ? void 0 : _a2.penalty) || "\uFF0D";
          }, color: (h) => {
            var _a2;
            return (((_a2 = shd[h]) == null ? void 0 : _a2.penalty) || 0) > 0 ? "#dc2626" : "#475569";
          }, totalFn: (holes) => holes.reduce((a, h) => {
            var _a2;
            return a + (((_a2 = shd[h]) == null ? void 0 : _a2.penalty) || 0);
          }, 0) },
          { label: "\u30D0\u30F3\u30AB\u30FC", key: "bunker", isEval: false, render: (h) => {
            var _a2;
            return ((_a2 = shd[h]) == null ? void 0 : _a2.bunker) || "\uFF0D";
          }, color: (h) => {
            var _a2;
            return (((_a2 = shd[h]) == null ? void 0 : _a2.bunker) || 0) > 0 ? "#fbbf24" : "#475569";
          }, totalFn: (holes) => holes.reduce((a, h) => {
            var _a2;
            return a + (((_a2 = shd[h]) == null ? void 0 : _a2.bunker) || 0);
          }, 0) },
          { label: "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8", key: "teeEval", isEval: true, render: (h) => {
            var _a2;
            return evalLabel((_a2 = shd[h]) == null ? void 0 : _a2.teeEval);
          }, color: (h) => {
            var _a2;
            return evalColor((_a2 = shd[h]) == null ? void 0 : _a2.teeEval);
          }, totalFn: (holes) => successRate(holes, "teeEval") }
        ];
        const front = r.frontCourse || "\u524D\u534A";
        const back = r.backCourse || "\u5F8C\u534A";
        const _fNums = r.frontHoleNums || Array.from({ length: 9 }, (_, i) => i + 1);
        const _bNums = r.backHoleNums || Array.from({ length: 9 }, (_, i) => i + 10);
        const sections = [
          { label: front, keys: Array.from({ length: 9 }, (_, i) => i + 1).filter((h) => shd[h]), nums: _fNums },
          { label: back, keys: Array.from({ length: 9 }, (_, i) => i + 10).filter((h) => shd[h]), nums: _bNums }
        ].filter((s) => s.keys.length > 0);
        return /* @__PURE__ */ React.createElement("div", { style: { marginTop: "10px", overflowX: "auto" } }, sections.map((sec) => /* @__PURE__ */ React.createElement("div", { key: sec.label, style: { marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", fontWeight: "700", color: "#0ea5e9", marginBottom: "4px" } }, sec.label), /* @__PURE__ */ React.createElement("table", { style: { borderCollapse: "collapse", fontSize: "10px", width: "100%" } }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", { style: { padding: "3px 5px", color: "#475569", fontWeight: "700", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", whiteSpace: "nowrap" } }, "\u30DB\u30FC\u30EB"), sec.keys.map((h, i) => /* @__PURE__ */ React.createElement("td", { key: h, style: { padding: "3px 4px", textAlign: "center", color: "#0ea5e9", fontWeight: "700", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" } }, (sec.nums || sec.keys)[i])), /* @__PURE__ */ React.createElement("td", { style: { padding: "3px 5px", textAlign: "center", color: "#94a3b8", fontWeight: "700", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" } }, "\u8A08"))), /* @__PURE__ */ React.createElement("tbody", null, rows.map((row, ri) => {
          const totalVal = row.totalFn ? row.totalFn(sec.keys) : null;
          const totalColor = row.isEval ? "#16a34a" : "#94a3b8";
          const isScoreRow = row.key === "score";
          return /* @__PURE__ */ React.createElement("tr", { key: row.label, style: { background: ri % 2 === 0 ? "rgba(255,255,255,0.02)" : "transparent" } }, /* @__PURE__ */ React.createElement(
            "td",
            {
              onClick: isScoreRow ? () => setScoreDisplayMode((m) => m === "number" ? "symbol" : "number") : void 0,
              style: __spreadValues({
                padding: "3px 5px",
                color: isScoreRow ? "#0ea5e9" : "#64748b",
                fontWeight: "600",
                whiteSpace: "nowrap",
                borderRight: "1px solid #e2e8f0"
              }, isScoreRow && { cursor: "pointer", userSelect: "none" })
            },
            row.label,
            isScoreRow && /* @__PURE__ */ React.createElement("span", { style: { marginLeft: "3px", fontSize: "9px", opacity: 0.75 } }, "\u21C4")
          ), sec.keys.map((h) => /* @__PURE__ */ React.createElement("td", { key: h, style: { padding: "3px 4px", textAlign: "center", color: row.color(h), fontWeight: "700" } }, row.render(h))), /* @__PURE__ */ React.createElement("td", { style: { padding: "3px 4px", textAlign: "center", color: totalColor, fontWeight: "700", borderLeft: "1px solid #e2e8f0", fontSize: row.isEval ? "9px" : "10px" } }, totalVal !== null ? totalVal === 0 ? "\uFF0D" : totalVal : ""));
        }))))));
      })(), r.goal && r.inputMode === "detail" && r.holeData && (() => {
        const progress = calcGoalProgress(r.holeData, r.holePars || Array(18).fill(4), r.goal);
        const goalDef = GOAL_TYPES.find((g) => g.id === r.goal.type);
        if (!goalDef) return null;
        const achieved = progress >= r.goal.target;
        const pct = r.goal.target > 0 ? Math.round(progress / r.goal.target * 100) : 0;
        return /* @__PURE__ */ React.createElement("div", { style: {
          marginTop: "10px",
          padding: "12px 14px",
          borderRadius: "10px",
          background: achieved ? "rgba(22,163,74,0.07)" : "rgba(14,165,233,0.06)",
          border: `1px solid ${achieved ? "rgba(22,163,74,0.25)" : "rgba(14,165,233,0.20)"}`
        } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", color: achieved ? "#16a34a" : "#0ea5e9" } }, "\u76EE\u6A19\u9054\u6210\u5EA6"), achieved && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", color: "#16a34a", marginLeft: "auto" } }, "\u2705 \u9054\u6210\uFF01")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "8px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#475569", flex: 1 } }, goalDef.label), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "14px", fontWeight: "800", color: achieved ? "#16a34a" : "#0ea5e9" } }, progress, " / ", r.goal.target, "H")), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "8px", height: "5px", background: "#e2e8f0", borderRadius: "3px", overflow: "hidden" } }, /* @__PURE__ */ React.createElement("div", { style: {
          height: "100%",
          width: `${Math.min(100, pct)}%`,
          background: achieved ? "#16a34a" : "#0ea5e9",
          borderRadius: "3px",
          transition: "width 0.3s"
        } })), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#94a3b8", marginTop: "4px", textAlign: "right" } }, pct, "%", !achieved && ` \uFF08\u76EE\u6A19\u307E\u3067\u3042\u3068${r.goal.target - progress}H\uFF09`));
      })(), r.isComplete && sa && sa.holeCount >= 9 && (r.excluded || r.hcp != null ? /* @__PURE__ */ React.createElement(
        AiDiagnosisPanel,
        {
          sa,
          shd: r.simpleHoleData || {},
          hcp: r.excluded ? 0 : r.hcp,
          rounds: aggRounds,
          roundId: r.id,
          teeRates,
          trendHcp: r.excluded ? 0 : effectiveHcp
        }
      ) : /* @__PURE__ */ React.createElement("div", { style: { marginTop: "10px", padding: "10px 12px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", display: "flex", alignItems: "center", gap: "8px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#64748b" } }, "HCP\u672A\u767B\u9332\u306E\u305F\u3081\u5206\u6790\u4E0D\u80FD\u3067\u3059\uFF08\u30DE\u30A4\u30DA\u30FC\u30B8\u3067HCP\u3092\u8A2D\u5B9A\u3057\u3066\u304B\u3089\u8A18\u9332\u3059\u308B\u3068\u5229\u7528\u3067\u304D\u307E\u3059\uFF09"))))));
    })(), !isCollapsed && holeStats.length > 0 && !sa && /* @__PURE__ */ React.createElement("div", { style: { borderTop: "1px solid #e2e8f0", paddingTop: "10px", overflowX: "auto" } }, frontStats.length > 0 && /* @__PURE__ */ React.createElement(ScoreRow, { stats: frontStats, label: "\u524D\u534A", halfStrk: frontStrk, halfPar: frontPar }), backStats.length > 0 && /* @__PURE__ */ React.createElement(ScoreRow, { stats: backStats, label: "\u5F8C\u534A", halfStrk: backStrk, halfPar: backPar }), (() => {
      const totalPutts = holeStats.reduce((a, h) => a + h.putts, 0);
      const totalOb = holeStats.reduce((a, h) => a + h.ob, 0);
      const totalPond = holeStats.reduce((a, h) => a + h.pond, 0);
      const totalBunker = holeStats.reduce((a, h) => a + h.bunker, 0);
      return /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "6px", borderTop: "1px solid #e2e8f0", fontSize: "11px", flexWrap: "wrap", gap: "4px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#475569" } }, "\u5408\u8A08 ", /* @__PURE__ */ React.createElement("span", { style: { color: "#1e293b", fontWeight: "800" } }, strk), " (", strk - totalPar >= 0 ? "+" : "", strk - totalPar, ")"), /* @__PURE__ */ React.createElement("span", { style: { color: "#475569" } }, "\u30D1\u30C3\u30C8 ", /* @__PURE__ */ React.createElement("span", { style: { color: "#1e293b", fontWeight: "700" } }, totalPutts)), /* @__PURE__ */ React.createElement("span", { style: { color: "#475569" } }, "OB ", /* @__PURE__ */ React.createElement("span", { style: { color: totalOb > 0 ? "#b91c1c" : "#e2e8f0", fontWeight: "700" } }, totalOb)), /* @__PURE__ */ React.createElement("span", { style: { color: "#475569" } }, "\u30DA\u30CA\u30EB\u30C6\u30A3 ", /* @__PURE__ */ React.createElement("span", { style: { color: totalPond > 0 ? "#b91c1c" : "#e2e8f0", fontWeight: "700" } }, totalPond)), /* @__PURE__ */ React.createElement("span", { style: { color: "#475569" } }, "\u30D0\u30F3\u30AB\u30FC ", /* @__PURE__ */ React.createElement("span", { style: { color: totalBunker > 0 ? "#fbbf24" : "#e2e8f0", fontWeight: "700" } }, totalBunker))), /* @__PURE__ */ React.createElement("span", { style: S.pill(scoreColor(tot)) }, fmt(tot), "pt"));
    })()), !isCollapsed && r.inputMode === "detail" && r.holeData && DetailShotList({ r, S, open: shotListRids.has(r.id), onToggle: () => setShotListRids((prev) => {
      const n = new Set(prev);
      if (n.has(r.id)) n.delete(r.id);
      else n.add(r.id);
      return n;
    }), expandedMemos, onToggleMemo: (k) => setExpandedMemos((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    }), exportUnlocked, onExport: () => {
      const tsv = buildRoundTSV(r);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tsv).then(() => showToast("\u30B3\u30D4\u30FC\u3057\u307E\u3057\u305F\uFF01", "basic10")).catch(() => {
        });
      } catch (_) {
      }
      setExportText(tsv);
    } }), !isCollapsed && /* @__PURE__ */ React.createElement("div", { style: { marginTop: "10px", paddingTop: "10px", borderTop: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" } }, /* @__PURE__ */ React.createElement(
      "div",
      {
        onClick: () => setRounds((prev) => prev.map((x) => x.id === r.id ? __spreadProps(__spreadValues({}, x), { excluded: !x.excluded }) : x)),
        style: { display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", userSelect: "none" }
      },
      /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "700", color: r.excluded ? "#475569" : "#94a3b8" } }, "\u96C6\u8A08\u9664\u5916"),
      /* @__PURE__ */ React.createElement("div", { style: { width: "40px", height: "24px", borderRadius: "12px", background: r.excluded ? "#64748b" : "#e2e8f0", position: "relative", transition: "background 0.2s", flexShrink: 0 } }, /* @__PURE__ */ React.createElement("div", { style: { position: "absolute", top: "2px", left: r.excluded ? "18px" : "2px", width: "20px", height: "20px", borderRadius: "50%", background: "#ffffff", boxShadow: "0 1px 3px rgba(0,0,0,0.25)", transition: "left 0.2s" } }))
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => setConfirmDeleteId(r.id),
        style: { padding: "5px 14px", borderRadius: "20px", border: "1px solid rgba(239,68,68,0.3)", background: "rgba(239,68,68,0.06)", color: "#dc2626", fontSize: "11px", fontWeight: "700", cursor: "pointer" }
      },
      "\u524A\u9664"
    )), !isCollapsed && /* @__PURE__ */ React.createElement(
      "div",
      {
        onClick: () => {
          toggleCollapse();
          requestAnimationFrame(() => {
            try {
              const el = document.getElementById("rc-" + r.id);
              if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
            } catch (_) {
            }
          });
        },
        style: { marginTop: "10px", paddingTop: "10px", borderTop: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "center", gap: "5px", cursor: "pointer", userSelect: "none", color: "#64748b", fontSize: "12px", fontWeight: "700" }
      },
      /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#f59e0b" } }, "\u25B2"),
      "\u9589\u3058\u308B"
    ), editingRoundId === r.id && /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.50)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300, padding: "20px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid rgba(96,165,250,0.3)", borderRadius: "16px", padding: "24px 20px", maxWidth: "320px", width: "100%" } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "14px", marginBottom: "16px", color: "#1e293b" } }, "\u30E9\u30A6\u30F3\u30C9\u60C5\u5831\u3092\u5909\u66F4"), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u65E5\u4ED8"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "date",
        value: editDate.replace(/\//g, "-"),
        onChange: (e) => {
          if (e.target.value) setEditDate(e.target.value.replace(/-/g, "/"));
        },
        style: __spreadProps(__spreadValues({}, S.input), { marginBottom: "14px", colorScheme: "dark" })
      }
    ), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u5929\u6C17"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", marginBottom: "14px" } }, [{ id: "sunny", label: "\u2600\uFE0F" }, { id: "cloudy", label: "\u2601\uFE0F" }, { id: "rainy", label: "\u{1F327}\uFE0F" }, { id: "snowy", label: "\u2744\uFE0F" }].map((w) => /* @__PURE__ */ React.createElement("button", { key: w.id, onClick: () => setEditWeather(w.id), style: {
      flex: 1,
      padding: "8px",
      borderRadius: "8px",
      cursor: "pointer",
      fontSize: "18px",
      border: editWeather === w.id ? "2px solid #16a34a" : "1px solid #e2e8f0",
      background: editWeather === w.id ? "rgba(14,165,233,0.12)" : "#f8fafc"
    } }, w.label))), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u98A8\u306E\u5F37\u3055"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "5px", marginBottom: "20px" } }, [{ v: 0, s: "0\u301C1" }, { v: 1, s: "1\u301C3" }, { v: 2, s: "3\u301C5" }, { v: 3, s: "5\u301C8" }, { v: 4, s: "8\u301C12" }, { v: 5, s: "12\u301C" }].map((w) => /* @__PURE__ */ React.createElement("button", { key: w.v, onClick: () => setEditWind(w.v), style: {
      flex: 1,
      padding: "6px 2px",
      borderRadius: "7px",
      cursor: "pointer",
      fontWeight: "700",
      fontSize: "12px",
      border: editWind === w.v ? "2px solid #fbbf24" : "1px solid #e2e8f0",
      background: editWind === w.v ? "rgba(251,191,36,0.15)" : "#f8fafc",
      color: editWind === w.v ? "#fbbf24" : "#64748b",
      display: "flex",
      flexDirection: "column",
      alignItems: "center"
    } }, /* @__PURE__ */ React.createElement("span", null, w.v), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "600", opacity: 0.75, whiteSpace: "nowrap", lineHeight: 1.2, textAlign: "center" } }, w.s, /* @__PURE__ */ React.createElement("br", null), "m/s")))), (() => {
      const ev = r.venueId ? VENUES.find((v) => v.id === r.venueId) : null;
      if (!ev) return null;
      const eBtn = (sel) => ({ flex: 1, minWidth: "70px", padding: "8px 4px", borderRadius: "8px", cursor: "pointer", fontWeight: "700", fontSize: "12px", border: sel ? "2px solid #16a34a" : "1px solid #e2e8f0", background: sel ? "rgba(22,163,74,0.10)" : "#f8fafc", color: "#1e293b" });
      return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30B0\u30EA\u30FC\u30F3"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", marginBottom: "14px", flexWrap: "wrap" } }, ev.greens.map((g) => /* @__PURE__ */ React.createElement("button", { key: g.id, onClick: () => setEditGreen(g.id), style: eBtn(editGreen === g.id) }, g.label))), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30C6\u30A3\u30FC"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", marginBottom: "14px", flexWrap: "wrap" } }, ev.tees.map((t) => /* @__PURE__ */ React.createElement("button", { key: t.id, onClick: () => setEditTee(t.id), style: eBtn(editTee === t.id) }, t.label))));
    })(), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30E9\u30A6\u30F3\u30C9\u30E1\u30E2\uFF08\u4EFB\u610F\u30FB20\u6587\u5B57\u4EE5\u5185\uFF09"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: editMemo,
        placeholder: "\u4F8B\uFF1A\u5DE6\u306B\u5F15\u3063\u639B\u3051\u305F",
        onChange: (e) => setEditMemo(e.target.value.slice(0, 20)),
        style: __spreadProps(__spreadValues({}, S.input), { marginBottom: "6px" })
      }
    ), /* @__PURE__ */ React.createElement("div", { style: { textAlign: "right", fontSize: "11px", color: editMemo.length >= 20 ? "#ef4444" : "#475569", marginBottom: "18px" } }, editMemo.length, "/20"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px" } }, /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => setEditingRoundId(null),
        style: { flex: 1, padding: "10px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f1f5f9", color: "#475569", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
      },
      "\u30AD\u30E3\u30F3\u30BB\u30EB"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => {
          setRounds((prev) => prev.map((x) => {
            if (x.id !== r.id) return x;
            let base = x;
            if (x.venueId && (editGreen != null && editGreen !== x.green || editTee != null && editTee !== x.tee)) {
              const res = applyRoundSettingsChange(x, x.holeData || null, { green: editGreen != null ? editGreen : x.green, tee: editTee != null ? editTee : x.tee });
              if (res) {
                base = __spreadValues({}, res.round);
                if (res.holeData) {
                  base.holeData = res.holeData;
                  base.shots = Object.values(res.holeData).flatMap((h) => h && h.shots || []);
                }
              }
            }
            return __spreadProps(__spreadValues({}, base), { date: editDate, weather: editWeather, wind: editWind, memo: editMemo.trim().slice(0, 20) });
          }));
          setEditingRoundId(null);
        },
        style: { flex: 1, padding: "10px", borderRadius: "9px", border: "none", background: "linear-gradient(135deg,#34d399,#60a5fa)", color: "#f8fafc", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
      },
      "\u4FDD\u5B58"
    )))), confirmDeleteId === r.id && /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.50)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300, padding: "20px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid rgba(239,68,68,0.4)", borderRadius: "16px", padding: "24px 20px", maxWidth: "320px", width: "100%", textAlign: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "15px", marginBottom: "8px", color: "#1e293b" } }, r.course), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#94a3b8", marginBottom: "6px" } }, r.date), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "13px", color: "#dc2626", fontWeight: "700", marginBottom: "20px", padding: "10px", background: "#fef2f2", borderRadius: "8px" } }, "\u767B\u9332\u3055\u308C\u305F\u30B9\u30B3\u30A2\u306F\u5143\u306B\u623B\u305B\u307E\u305B\u3093"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px" } }, /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => setConfirmDeleteId(null),
        style: { flex: 1, padding: "10px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f1f5f9", color: "#475569", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
      },
      "\u30AD\u30E3\u30F3\u30BB\u30EB"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => deleteRound(r.id),
        style: { flex: 1, padding: "10px", borderRadius: "9px", background: "rgba(220,38,38,0.10)", color: "#dc2626", fontWeight: "700", fontSize: "13px", cursor: "pointer", border: "1px solid rgba(239,68,68,0.4)" }
      },
      "\u524A\u9664\u3059\u308B"
    )))));
  };
  return /* @__PURE__ */ React.createElement("div", { style: S.app }, /* @__PURE__ */ React.createElement("div", { style: S.header }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "7px" } }, /* @__PURE__ */ React.createElement("button", { onClick: () => setView("home"), style: { display: "inline-block", lineHeight: 0, verticalAlign: "middle", background: "none", border: "none", padding: 0, cursor: "pointer", borderRadius: "6px", outline: "none" }, title: "\u30DB\u30FC\u30E0" }, /* @__PURE__ */ React.createElement("img", { src: "data:image/png;base64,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", style: { width: "28px", height: "28px", borderRadius: "6px", display: "block" }, alt: "icon" })), /* @__PURE__ */ React.createElement("button", { onClick: () => setView("home"), title: "\u30DB\u30FC\u30E0", style: { background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: "15px", fontWeight: "800", color: "#16a34a", letterSpacing: "0.02em", lineHeight: 1, whiteSpace: "nowrap" } }, "\u30B9\u30B3\u30EC\u30DC"), detailUnlocked ? /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", fontWeight: "800", color: "#16a34a", background: "rgba(22,163,74,0.10)", border: "1px solid rgba(22,163,74,0.30)", borderRadius: "20px", padding: "2px 7px" } }, "PRO") : /* @__PURE__ */ React.createElement("button", { onClick: () => {
    setUnlockInput("");
    setUnlockError("");
    setShowDetailPaywall(true);
  }, style: { fontSize: "9px", fontWeight: "800", color: "#0ea5e9", background: "rgba(14,165,233,0.10)", border: "1px solid rgba(14,165,233,0.30)", borderRadius: "20px", padding: "2px 7px", cursor: "pointer" } }, "\u7121\u6599\u7248")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "3px" } }, currentRound && /* @__PURE__ */ React.createElement("button", { style: S.navBtn(view === "round"), onClick: () => setView("round") }, "\u8A18\u9332\u4E2D"), /* @__PURE__ */ React.createElement("button", { style: S.navBtn(view === "analytics"), onClick: () => setView("analytics") }, "\u5206\u6790"), /* @__PURE__ */ React.createElement("button", { style: S.navBtn(view === "clubs"), onClick: () => setView("clubs") }, "STATS"), /* @__PURE__ */ React.createElement("button", { style: S.navBtn(view === "manual"), onClick: () => setView("manual") }, "\u4F7F\u3044\u65B9"), (() => {
    const hcpUnset = effectiveHcp === null;
    return /* @__PURE__ */ React.createElement("div", { style: { position: "relative", display: "inline-flex" } }, /* @__PURE__ */ React.createElement("style", null, `@keyframes hcpPulse{0%{box-shadow:0 0 0 0 rgba(14,165,233,0.45)}70%{box-shadow:0 0 0 7px rgba(14,165,233,0)}100%{box-shadow:0 0 0 0 rgba(14,165,233,0)}}.hcp-pulse{animation:hcpPulse 2s ease-out infinite}@keyframes hcpHintIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}.hcp-hint{animation:hcpHintIn .3s ease both}`), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: hcpUnset ? "hcp-pulse" : void 0,
        style: __spreadValues(__spreadProps(__spreadValues({}, S.navBtn(view === "profile")), { padding: "5px 9px" }), hcpUnset ? { background: "rgba(14,165,233,0.12)", color: "#0ea5e9", borderRadius: "20px" } : {}),
        onClick: () => {
          var _a2, _b2;
          setShowHcpHint(false);
          setView("profile");
          setProfileEdit(__spreadProps(__spreadValues({}, profile), { driveFrom: (_a2 = profile.driveFrom) != null ? _a2 : 180, driveTo: (_b2 = profile.driveTo) != null ? _b2 : 230 }));
        }
      },
      "\u{1F464}"
    ), hcpUnset && /* @__PURE__ */ React.createElement("span", { style: { position: "absolute", top: "-1px", right: "-1px", width: "8px", height: "8px", borderRadius: "50%", background: "#dc2626", border: "1.5px solid #ffffff", pointerEvents: "none" } }), hcpUnset && showHcpHint && /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "hcp-hint",
        onClick: () => {
          var _a2, _b2;
          setShowHcpHint(false);
          setView("profile");
          setProfileEdit(__spreadProps(__spreadValues({}, profile), { driveFrom: (_a2 = profile.driveFrom) != null ? _a2 : 180, driveTo: (_b2 = profile.driveTo) != null ? _b2 : 230 }));
        },
        style: { position: "absolute", top: "36px", right: 0, background: "#0ea5e9", color: "#ffffff", fontSize: "11px", fontWeight: "600", padding: "7px 11px", borderRadius: "8px", whiteSpace: "nowrap", boxShadow: "0 3px 10px rgba(14,165,233,0.35)", cursor: "pointer", zIndex: 50 }
      },
      /* @__PURE__ */ React.createElement("span", { style: { position: "absolute", top: "-5px", right: "14px", width: "10px", height: "10px", background: "#0ea5e9", transform: "rotate(45deg)" } }),
      "\u30CF\u30F3\u30C7\u30A3\u3092\u8A2D\u5B9A\u3057\u3066\u5206\u6790\u3092\u5145\u5B9F \u203A"
    ));
  })())), /* @__PURE__ */ React.createElement("div", { style: S.page }, view === "home" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "20px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "3px", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("img", { src: LOGO_SRC, alt: "ScoRExolution\uFF08\u30B9\u30B3\u30EC\u30DC\uFF09", style: { height: "30px", width: "auto", display: "block" } }), detailUnlocked ? /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "800", color: "#16a34a", background: "rgba(22,163,74,0.10)", border: "1px solid rgba(22,163,74,0.30)", borderRadius: "20px", padding: "2px 9px" } }, "PRO \u89E3\u9664\u6E08\u307F") : /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "800", color: "#0ea5e9", background: "rgba(14,165,233,0.10)", border: "1px solid rgba(14,165,233,0.30)", borderRadius: "20px", padding: "2px 9px" } }, "\u7121\u6599\u7248")), rounds.length > 0 && (REXY_IMAGES.basic7 ? /* @__PURE__ */ React.createElement("div", { style: { marginTop: "8px" } }, /* @__PURE__ */ React.createElement(RexyBubble, { costume: isNightNow() ? "night" : "basic7", size: 64 }, profile.nickname ? /* @__PURE__ */ React.createElement(React.Fragment, null, "\u3053\u3093\u306B\u3061\u306F\u3001", profile.nickname, "\u3055\u3093\uFF01", /* @__PURE__ */ React.createElement("br", null)) : null, "\u4ECA\u65E5\u3082\u4E00\u7DD2\u306B\u697D\u3057\u3082\u3046\uFF01")) : profile.nickname ? /* @__PURE__ */ React.createElement("p", { style: { color: "#16a34a", fontSize: "13px", fontWeight: "600", marginBottom: "3px" } }, "\u3053\u3093\u306B\u3061\u306F\u3001", profile.nickname, "\u3055\u3093\uFF01") : null)), handicap ? /* @__PURE__ */ React.createElement("div", { style: S.card({ border: "1px solid rgba(96,165,250,0.25)", marginBottom: "18px", background: "#eff6ff" }) }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "flex-end", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("button", { onClick: () => setShowHcDefs(!showHcDefs), style: { padding: "2px 8px", borderRadius: "12px", border: "1px solid #e2e8f0", background: showHcDefs ? "#e2e8f0" : "#f1f5f9", color: "#64748b", fontSize: "9px", fontWeight: "700", cursor: "pointer", whiteSpace: "nowrap" }, "aria-label": "\u7528\u8A9E\u306E\u5B9A\u7FA9\u3092\u8868\u793A/\u975E\u8868\u793A" }, "\u2139 \u7528\u8A9E")), (() => {
    var _a2;
    const scores = (handicap.allDiffs || []).map((d) => d.score).filter(Boolean).sort((a, b) => a - b);
    const allScores = rounds.filter((r) => r.isComplete).map((r) => Object.values(r.simpleHoleData || {}).reduce((a, h) => a + (h.score || 0), 0)).filter((v) => v > 0);
    const bestFromData = allScores.length > 0 ? Math.min(...allScores) : null;
    const bestFromProfile = (_a2 = profile.bestScore) != null ? _a2 : null;
    const best = bestFromData != null && bestFromProfile != null ? Math.min(bestFromData, bestFromProfile) : bestFromData != null ? bestFromData : bestFromProfile;
    const avg = scores.length > 0 ? Math.round(scores.reduce((a, v) => a + v, 0) / scores.length * 10) / 10 : null;
    const median = scores.length > 0 ? scores.length % 2 === 0 ? Math.round((scores[scores.length / 2 - 1] + scores[scores.length / 2]) / 2 * 10) / 10 : scores[Math.floor(scores.length / 2)] : null;
    const items = [
      { label: "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\uFF08\u53C2\u8003\u5024\uFF09", value: (handicap.hcp >= 0 ? "+" : "") + handicap.hcp, color: "#0ea5e9" },
      { label: "\u30D9\u30B9\u30C8\u30B9\u30B3\u30A2", value: best, color: "#16a34a" },
      { label: "\u5E73\u5747", value: avg, color: "#64748b" },
      { label: "\u4E2D\u592E\u5024", value: median, color: "#94a3b8" }
    ];
    return /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0px" } }, items.map(({ label, value, color }, i) => /* @__PURE__ */ React.createElement("div", { key: label, style: {
      textAlign: "center",
      padding: "8px 4px",
      borderRight: i % 2 === 0 ? "1px solid #e2e8f0" : "none",
      borderBottom: i < 2 ? "1px solid #e2e8f0" : "none"
    } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "32px", fontWeight: "800", color, lineHeight: 1 } }, value != null ? value : "\uFF0D"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", fontWeight: "700", color: "#94a3b8", marginTop: "4px", whiteSpace: "nowrap" } }, label))));
  })(), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#94a3b8", marginTop: "6px", textAlign: "center" } }, "\u203B\u30B3\u30FC\u30B9\u96E3\u6613\u5EA6\u88DC\u6B63\u6E08\u307F"), showHcDefs && /* @__PURE__ */ React.createElement("div", { style: { marginTop: "8px", fontSize: "9px", color: "#94a3b8", fontStyle: "italic", lineHeight: 1.7 } }, "\u203B\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\uFF1A\u5DEE\u5206\u5E73\u5747\u65B9\u5F0F\u306B\u3088\u308B\u53C2\u8003\u5024\u3002\u516C\u5F0F\u3068\u306F\u7570\u306A\u308A\u307E\u3059", /* @__PURE__ */ React.createElement("br", null), "\u203B\u30D9\u30B9\u30C8\u30B9\u30B3\u30A2\uFF1A\u5168\u8A18\u9332\u30E9\u30A6\u30F3\u30C9\u3068\u30DE\u30A4\u30DA\u30FC\u30B8\u81EA\u5DF1\u7533\u544A\u306E\u3046\u3061\u5C0F\u3055\u3044\u65B9", /* @__PURE__ */ React.createElement("br", null), "\u203B\u5E73\u5747\u30FB\u4E2D\u592E\u5024\uFF1A\u76F4\u8FD120\u30E9\u30A6\u30F3\u30C9\u304B\u3089\u7B97\u51FA")) : rounds.filter((r) => r.isComplete).length > 0 ? /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, S.card({ marginBottom: "18px", border: "1px solid rgba(96,165,250,0.15)" })), { fontSize: "12px", color: "#475569", textAlign: "center", padding: "12px" }) }, "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u7B97\u51FA\u306B\u306F18H\u5B8C\u4E86\u30E9\u30A6\u30F3\u30C9\u304C3\u4EF6\u4EE5\u4E0A\u5FC5\u8981\u3067\u3059\uFF08\u73FE\u5728 ", rounds.filter((r) => r.isComplete).length, "\u4EF6\uFF09") : null, !showNewRound ? /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "10px", marginBottom: "18px" } }, (() => {
    const focus = buildTodayFocus(aggRounds, effectiveHcp, avgDrive);
    const note = (profile.focusNote || "").trim();
    return /* @__PURE__ */ React.createElement("div", { style: { background: "#fffbeb", border: "1px solid rgba(245,158,11,0.30)", borderRadius: "12px", padding: "13px 14px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "700", color: "#b45309", letterSpacing: "0.04em", marginBottom: "10px" } }, "\u4ECA\u65E5\u306E\u8AB2\u984C"), focus && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "12px", alignItems: "center", marginBottom: "12px" } }, /* @__PURE__ */ React.createElement(RexyIcon, { costume: "balt04", size: 64, alt: "", style: { flexShrink: 0 } }), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0, fontSize: "13px", color: "#1e293b", lineHeight: 1.65 } }, "\u4ECA\u65E5\u306E\u8AB2\u984C\u306F ", /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "800", color: "#dc2626" } }, focus.label), "\u3002", focus.advice)), /* @__PURE__ */ React.createElement("div", { style: focus ? { borderTop: "1px dashed rgba(245,158,11,0.35)", paddingTop: "10px" } : {} }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#94a3b8", fontWeight: "700", marginBottom: "6px" } }, "\u6C17\u3092\u4ED8\u3051\u305F\u3044\u3053\u3068\uFF08\u30E1\u30E2\uFF09"), note ? /* @__PURE__ */ React.createElement("div", { onClick: () => {
      setFocusDraft(profile.focusNote || "");
      setShowFocusEdit(true);
    }, style: { display: "flex", alignItems: "center", gap: "8px", background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "9px 11px", cursor: "pointer" } }, /* @__PURE__ */ React.createElement("span", { style: { flex: 1, minWidth: 0, fontSize: "12.5px", color: "#1e293b" } }, note), /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, fontSize: "12px", color: "#94a3b8" } }, "\u270E")) : /* @__PURE__ */ React.createElement("div", { onClick: () => {
      setFocusDraft("");
      setShowFocusEdit(true);
    }, style: { fontSize: "12px", color: "#0ea5e9", fontWeight: "700", cursor: "pointer" } }, "\uFF0B \u4ECA\u65E5\u6C17\u3092\u4ED8\u3051\u305F\u3044\u3053\u3068\u3092\u66F8\u304F")));
  })(), growthPoints.length > 0 && /* @__PURE__ */ React.createElement("div", { style: { background: "#f0fdf4", border: "1px solid rgba(22,163,74,0.30)", borderRadius: "12px", padding: "13px 14px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", fontWeight: "700", color: "#15803d", letterSpacing: "0.04em" } }, "\u6210\u9577\u3057\u3066\u3044\u308B\u70B9"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", color: "#94a3b8" } }, "STATS\u306E\u6539\u5584\u50BE\u5411\u304B\u3089")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "12px", alignItems: "flex-start" } }, /* @__PURE__ */ React.createElement(RexyIcon, { costume: "balt06", size: 64, alt: "", style: { flexShrink: 0 } }), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0 } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#15803d", lineHeight: 1.5, marginBottom: "9px" } }, "\u6700\u8FD1\u3050\u3093\u3050\u3093\u4F38\u3073\u3066\u308B\u3088\uFF01\u3053\u306E\u8ABF\u5B50\uFF01"), growthPoints.map((g, i) => /* @__PURE__ */ React.createElement("div", { key: i, style: { display: "flex", alignItems: "center", gap: "8px", marginBottom: i < growthPoints.length - 1 ? "7px" : 0 } }, /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, width: "18px", height: "18px", borderRadius: "50%", background: "#16a34a", color: "#fff", fontSize: "11px", fontWeight: "800", display: "flex", alignItems: "center", justifyContent: "center" } }, "\u2191"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12.5px", color: "#1e293b", lineHeight: 1.5 } }, g)))))), /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("primary")), { width: "100%", padding: "14px", position: "sticky", bottom: "calc(env(safe-area-inset-bottom) + 12px)", zIndex: 40, boxShadow: "0 6px 20px rgba(245,158,11,0.40)" }), onClick: () => {
    setShowNewRound(true);
    setSetupStep(0);
  } }, "\uFF0B \u65B0\u3057\u3044\u30E9\u30A6\u30F3\u30C9\u3092\u958B\u59CB"), showFocusEdit && /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.50)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300, padding: "20px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid rgba(245,158,11,0.3)", borderRadius: "16px", padding: "22px 20px", maxWidth: "340px", width: "100%" } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "14px", marginBottom: "4px", color: "#1e293b" } }, "\u4ECA\u65E5\u6C17\u3092\u4ED8\u3051\u305F\u3044\u3053\u3068"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#94a3b8", marginBottom: "12px" } }, "\u30E9\u30A6\u30F3\u30C9\u4E2D\u306E\u30B9\u30B3\u30A2\u767B\u9332\u753B\u9762\u306B\u3082\u8868\u793A\u3055\u308C\u307E\u3059\uFF0840\u6587\u5B57\u4EE5\u5185\uFF09"), /* @__PURE__ */ React.createElement("textarea", { value: focusDraft, onChange: (e) => setFocusDraft(e.target.value.slice(0, 40)), placeholder: "\u4F8B\uFF1A3\u30D1\u30C3\u30C8\u3092\u6E1B\u3089\u3059\u30021st\u30D1\u30C3\u30C8\u306F\u5BC4\u305B\u512A\u5148", style: __spreadProps(__spreadValues({}, S.input), { height: "72px", resize: "none", marginBottom: "6px" }) }), /* @__PURE__ */ React.createElement("div", { style: { textAlign: "right", fontSize: "11px", color: focusDraft.length >= 40 ? "#ef4444" : "#475569", marginBottom: "16px" } }, focusDraft.length, "/40"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px" } }, /* @__PURE__ */ React.createElement("button", { onClick: () => setShowFocusEdit(false), style: { flex: 1, padding: "10px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f1f5f9", color: "#475569", fontWeight: "700", fontSize: "13px", cursor: "pointer" } }, "\u30AD\u30E3\u30F3\u30BB\u30EB"), /* @__PURE__ */ React.createElement("button", { onClick: () => {
    setProfile((p) => __spreadProps(__spreadValues({}, p), { focusNote: focusDraft.trim().slice(0, 40) }));
    setShowFocusEdit(false);
  }, style: { flex: 1, padding: "10px", borderRadius: "9px", border: "none", background: "linear-gradient(135deg,#f59e0b,#ea580c)", color: "#fff", fontWeight: "800", fontSize: "13px", cursor: "pointer" } }, "\u4FDD\u5B58")))), false, false) : RoundSetupForm(), rounds.length === 0 ? /* @__PURE__ */ React.createElement("div", { style: S.card({ padding: "24px 18px" }) }, REXY_IMAGES.basic10 ? /* @__PURE__ */ React.createElement(RexyBubble, { costume: "basic10", size: 72 }, "\u4E00\u7DD2\u306B\u30E9\u30A6\u30F3\u30C9\u3092\u958B\u59CB\u3057\u3088\u3046\uFF01") : /* @__PURE__ */ React.createElement("p", { style: { fontWeight: "700", color: "#94a3b8", textAlign: "center" } }, "\u307E\u3060\u30E9\u30A6\u30F3\u30C9\u304C\u3042\u308A\u307E\u305B\u3093")) : (() => {
    const teeRates = calcHistoricalTeeRates(rounds);
    const normKana = (s) => (s || "").toLowerCase().replace(/[ぁ-ん]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));
    const q = normKana(roundSearch.trim());
    const today = /* @__PURE__ */ new Date();
    const monthsAgoNum = (m) => {
      const d = new Date(today.getFullYear(), today.getMonth() - m, today.getDate());
      return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate();
    };
    const years = [...new Set(rounds.map((r) => (r.date || "").split("/")[0]).filter(Boolean))].sort((a, b) => Number(b) - Number(a));
    const filtered = [...rounds].sort((a, b) => dateToNum(b.date) - dateToNum(a.date)).filter((r) => {
      if (q) {
        const v = r.venueId ? VENUES.find((x) => x.id === r.venueId) : null;
        const hay = normKana(r.course || "") + "|" + normKana(v && v.reading || "");
        if (hay.indexOf(q) === -1) return false;
      }
      if (roundPeriod !== "all") {
        const dn = dateToNum(r.date);
        if (roundPeriod === "1m") {
          if (dn < monthsAgoNum(1)) return false;
        } else if (roundPeriod === "3m") {
          if (dn < monthsAgoNum(3)) return false;
        } else if (roundPeriod === "6m") {
          if (dn < monthsAgoNum(6)) return false;
        } else if (roundPeriod === "1y") {
          if (dn < monthsAgoNum(12)) return false;
        } else if (/^y\d{4}$/.test(roundPeriod)) {
          if ((r.date || "").split("/")[0] !== roundPeriod.slice(1)) return false;
        }
      }
      return true;
    });
    const visibleRounds = filtered.slice(0, roundListLimit);
    const remainingCount = filtered.length - visibleRounds.length;
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", marginBottom: "12px" } }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: roundSearch,
        placeholder: "\u30B3\u30FC\u30B9\u540D\u3067\u691C\u7D22",
        onChange: (e) => {
          setRoundSearch(e.target.value);
          setRoundListLimit(20);
        },
        style: __spreadProps(__spreadValues({}, S.input), { flex: 1, minWidth: 0 })
      }
    ), /* @__PURE__ */ React.createElement(
      "select",
      {
        value: roundPeriod,
        onChange: (e) => {
          setRoundPeriod(e.target.value);
          setRoundListLimit(20);
        },
        style: __spreadProps(__spreadValues({}, S.input), { width: "auto", flexShrink: 0 })
      },
      /* @__PURE__ */ React.createElement("option", { value: "all" }, "\u3059\u3079\u3066"),
      /* @__PURE__ */ React.createElement("option", { value: "1m" }, "\u76F4\u8FD11\u30F6\u6708"),
      /* @__PURE__ */ React.createElement("option", { value: "3m" }, "\u76F4\u8FD13\u30F6\u6708"),
      /* @__PURE__ */ React.createElement("option", { value: "6m" }, "\u76F4\u8FD16\u30F6\u6708"),
      /* @__PURE__ */ React.createElement("option", { value: "1y" }, "\u76F4\u8FD11\u5E74"),
      years.map((y) => /* @__PURE__ */ React.createElement("option", { key: y, value: "y" + y }, y, "\u5E74"))
    )), filtered.length === 0 ? /* @__PURE__ */ React.createElement("div", { style: S.card({ padding: "24px 18px" }) }, /* @__PURE__ */ React.createElement("p", { style: { fontWeight: "700", color: "#94a3b8", textAlign: "center" } }, "\u8A72\u5F53\u3059\u308B\u30E9\u30A6\u30F3\u30C9\u304C\u3042\u308A\u307E\u305B\u3093")) : /* @__PURE__ */ React.createElement(React.Fragment, null, visibleRounds.map((r) => /* @__PURE__ */ React.createElement(RoundCardErrorBoundary, { key: r.id }, RoundCard({ r, teeRates }))), remainingCount > 0 && /* @__PURE__ */ React.createElement(
      "button",
      {
        style: __spreadProps(__spreadValues({}, S.btn("secondary")), { width: "100%", padding: "10px" }),
        onClick: () => setRoundListLimit((n) => n + 20)
      },
      "\u3082\u3063\u3068\u898B\u308B\uFF08\u6B8B\u308A",
      remainingCount,
      "\u4EF6\uFF09"
    )));
  })()), view === "ocr" && ocrStep && (() => {
    var _a2, _b2;
    const venue = ocr && ocr.venueId ? VENUES.find((v) => v.id === ocr.venueId) : null;
    const WMAP = { sunny: "\u2600\uFE0F \u6674\u308C", cloudy: "\u2601\uFE0F \u66C7\u308A", rainy: "\u{1F327}\uFE0F \u96E8", snowy: "\u2744\uFE0F \u96EA" };
    const WINDLAB = ["0\u301C1m/s", "2\u301C3m/s", "4\u301C5m/s", "6\u301C8m/s", "9\u301C12m/s", "13m/s\u301C"];
    const badgeOk = { fontSize: "10.5px", fontWeight: "700", color: "#16a34a", background: "rgba(22,163,74,0.10)", border: "1px solid rgba(22,163,74,0.30)", borderRadius: "20px", padding: "2px 8px", marginLeft: "6px" };
    const badgeWarn = { fontSize: "10.5px", fontWeight: "700", color: "#b45309", background: "rgba(245,158,11,0.10)", border: "1px solid rgba(245,158,11,0.30)", borderRadius: "20px", padding: "2px 8px", marginLeft: "6px" };
    const modeBadge = { fontSize: "11px", fontWeight: "700", color: "#16a34a", background: "rgba(22,163,74,0.10)", border: "1px solid rgba(22,163,74,0.30)", borderRadius: "20px", padding: "4px 11px", display: "inline-block", marginBottom: "12px" };
    const srcSpan = (t) => t ? /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10.5px", color: "#94a3b8", fontWeight: 400, marginLeft: "6px" } }, "\uFF08", t, "\uFF09") : null;
    if (ocrStep === "detecting") {
      return /* @__PURE__ */ React.createElement("div", { style: { padding: "36px 6px", textAlign: "center" } }, !ocrError ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { width: "44px", height: "44px", border: "4px solid #f1f5f9", borderTopColor: "#f59e0b", borderRadius: "50%", margin: "0 auto 18px", animation: "ocrsp 0.8s linear infinite" } }), /* @__PURE__ */ React.createElement("p", { style: { color: "#64748b", fontSize: "14px" } }, "\u753B\u50CF\u3092\u89E3\u6790\u4E2D\u2026"), /* @__PURE__ */ React.createElement("p", { style: { marginTop: "8px", fontSize: "13px", fontWeight: "700", color: "#16a34a" } }, ocrProgress), /* @__PURE__ */ React.createElement("p", { style: { marginTop: "14px", fontSize: "11px", color: "#94a3b8", lineHeight: 1.7 } }, "\u521D\u56DE\u306FOCR\u30C7\u30FC\u30BF\u306E\u53D6\u5F97\u306B\u6570\u5341\u79D2\u304B\u304B\u308B\u5834\u5408\u304C\u3042\u308A\u307E\u3059"), /* @__PURE__ */ React.createElement("style", null, "@keyframes ocrsp{to{transform:rotate(360deg);}}")) : /* @__PURE__ */ React.createElement("div", { style: S.card({ textAlign: "left" }) }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "15px", fontWeight: "800", marginBottom: "8px", color: "#1e293b" } }, "\u53D6\u308A\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "13px", color: "#64748b", lineHeight: 1.7, marginBottom: "16px", whiteSpace: "pre-line" } }, ocrError), /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("primary")), { width: "100%", marginBottom: "8px" }), onClick: ocrOpenPicker }, "\u5225\u306E\u753B\u50CF\u3092\u9078\u3076"), /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("secondary")), { width: "100%" }), onClick: ocrCancel }, "\u30DB\u30FC\u30E0\u306B\u623B\u308B"), /* @__PURE__ */ React.createElement("input", { ref: ocrFileRef, type: "file", accept: "image/*", style: { display: "none" }, onChange: ocrHandleFile })));
    }
    if (!ocr) return null;
    const b = ocr.built, su = ocr.setup;
    const teeLabel = venue ? (venue.tees.find((t) => t.id === su.tee) || {}).label || "\u672A\u5224\u5B9A" : "\u2014\uFF08\u30DE\u30B9\u30BF\u672A\u767B\u9332\uFF09";
    const greenLabel = venue ? (venue.greens.find((g) => g.id === su.green) || {}).label || "\u2014" : "\u2014";
    const sheet = ocrEditField ? (() => {
      const close = () => {
        setOcrEditField(null);
      };
      let title = "", body = null;
      if (ocrEditField === "course") {
        title = "\u30B3\u30FC\u30B9\u3092\u9078\u629E";
        const q = (venueSearch || "").trim();
        const list = q ? VENUES.filter((v) => v.name.indexOf(q) >= 0 || (v.reading || "").indexOf(q) >= 0).slice(0, 12) : VENUES.slice(0, 8);
        body = /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("input", { value: venueSearch, onChange: (e) => setVenueSearch(e.target.value), placeholder: "\u30B3\u30FC\u30B9\u540D\u3067\u691C\u7D22", style: __spreadProps(__spreadValues({}, S.input), { marginBottom: "8px" }) }), /* @__PURE__ */ React.createElement("div", { style: { maxHeight: "240px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "6px" } }, ocr.meta.courseName && /* @__PURE__ */ React.createElement("button", { onClick: () => ocrRebindVenue(null), style: { textAlign: "left", padding: "10px 12px", borderRadius: "8px", border: "1px solid #e2e8f0", background: !ocr.venueId ? "rgba(245,158,11,0.10)" : "#f8fafc", cursor: "pointer", fontWeight: "700", fontSize: "13px", color: "#b45309" } }, "\u753B\u50CF\u306E\u30B3\u30FC\u30B9\u540D\u306E\u307E\u307E\u767B\u9332\uFF08", ocr.meta.courseName || "\u4E0D\u660E", "\uFF09"), list.map((v) => /* @__PURE__ */ React.createElement("button", { key: v.id, onClick: () => ocrRebindVenue(v.id), style: { textAlign: "left", padding: "10px 12px", borderRadius: "8px", border: "1px solid #e2e8f0", background: ocr.venueId === v.id ? "rgba(22,163,74,0.10)" : "#f8fafc", cursor: "pointer", fontWeight: "700", fontSize: "13px", color: "#1e293b" } }, v.name))));
      } else if (ocrEditField === "front" || ocrEditField === "back") {
        title = ocrEditField === "front" ? "\u524D\u534A\u30B3\u30FC\u30B9" : "\u5F8C\u534A\u30B3\u30FC\u30B9";
        const cur = ocrEditField === "front" ? b.frontCourse : b.backCourse;
        body = /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } }, (venue ? venue.subCourses : []).map((sc) => /* @__PURE__ */ React.createElement("button", { key: sc.name, onClick: () => ocrSetHalfCourse(ocrEditField, sc.name), style: { flex: 1, minWidth: "80px", padding: "12px", borderRadius: "9px", border: cur === sc.name ? "2px solid #16a34a" : "1px solid #e2e8f0", background: cur === sc.name ? "rgba(22,163,74,0.10)" : "#f8fafc", cursor: "pointer", fontWeight: "700", fontSize: "13px" } }, sc.name)));
      } else if (ocrEditField === "date") {
        title = "\u65E5\u4ED8";
        const iso = su.date.split("/").map((x, i) => i ? x.padStart(2, "0") : x).join("-");
        body = /* @__PURE__ */ React.createElement("input", { type: "date", defaultValue: iso, onChange: (e) => {
          const v = e.target.value;
          if (v) {
            const p = v.split("-");
            ocrSetSetup({ date: `${p[0]}/${p[1]}/${p[2]}` }, ["date"]);
          }
        }, style: __spreadValues({}, S.input) });
      } else if (ocrEditField === "tee") {
        title = "\u30C6\u30A3\u30FC\u3092\u9078\u629E";
        body = venue ? /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } }, venue.tees.map((t) => /* @__PURE__ */ React.createElement("button", { key: t.id, onClick: () => {
          ocrSetSetup({ tee: t.id }, ["tee"]);
          setOcrEditField(null);
        }, style: { flex: 1, minWidth: "90px", padding: "12px", borderRadius: "9px", border: su.tee === t.id ? "2px solid #16a34a" : "1px solid #e2e8f0", background: su.tee === t.id ? "rgba(22,163,74,0.10)" : "#f8fafc", cursor: "pointer", fontWeight: "700", fontSize: "12px" } }, t.label))) : /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#64748b" } }, "\u30DE\u30B9\u30BF\u672A\u767B\u9332\u306E\u30B3\u30FC\u30B9\u306E\u305F\u3081\u30C6\u30A3\u30FC\u9078\u629E\u306F\u3067\u304D\u307E\u305B\u3093\u3002");
      } else if (ocrEditField === "green") {
        title = "\u30B0\u30EA\u30FC\u30F3\u3092\u9078\u629E";
        body = venue ? /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } }, venue.greens.map((g) => /* @__PURE__ */ React.createElement("button", { key: g.id, onClick: () => {
          ocrSetSetup({ green: g.id }, ["green"]);
          setOcrEditField(null);
        }, style: { flex: 1, minWidth: "90px", padding: "12px", borderRadius: "9px", border: su.green === g.id ? "2px solid #16a34a" : "1px solid #e2e8f0", background: su.green === g.id ? "rgba(22,163,74,0.10)" : "#f8fafc", cursor: "pointer", fontWeight: "700", fontSize: "12px" } }, g.label))) : /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#64748b" } }, "\u30DE\u30B9\u30BF\u672A\u767B\u9332\u306E\u30B3\u30FC\u30B9\u306E\u305F\u3081\u30B0\u30EA\u30FC\u30F3\u9078\u629E\u306F\u3067\u304D\u307E\u305B\u3093\u3002");
      } else if (ocrEditField === "weather") {
        title = "\u5929\u6C17\u3092\u9078\u629E";
        body = /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px" } }, [["sunny", "\u2600\uFE0F \u6674\u308C"], ["cloudy", "\u2601\uFE0F \u66C7\u308A"], ["rainy", "\u{1F327}\uFE0F \u96E8"], ["snowy", "\u2744\uFE0F \u96EA"]].map(([id, lab]) => /* @__PURE__ */ React.createElement("button", { key: id, onClick: () => {
          ocrSetSetup({ weather: id }, ["weather"]);
          setOcrEditField(null);
        }, style: { flex: 1, padding: "10px 4px", borderRadius: "8px", border: su.weather === id ? "2px solid #16a34a" : "1px solid #e2e8f0", background: su.weather === id ? "rgba(14,165,233,0.12)" : "#f8fafc", cursor: "pointer", fontWeight: "600", fontSize: "12px", color: su.weather === id ? "#0ea5e9" : "#64748b" } }, lab)));
      } else if (ocrEditField === "wind") {
        title = "\u98A8\u3092\u9078\u629E";
        body = /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "5px" } }, WINDLAB.map((lab, i) => /* @__PURE__ */ React.createElement("button", { key: i, onClick: () => {
          ocrSetSetup({ wind: i }, ["wind"]);
          setOcrEditField(null);
        }, style: { flex: 1, padding: "10px 2px", borderRadius: "8px", border: su.wind === i ? "2px solid #fbbf24" : "1px solid #e2e8f0", background: su.wind === i ? "rgba(251,191,36,0.15)" : "#f8fafc", cursor: "pointer", fontWeight: "700", fontSize: "11px", color: su.wind === i ? "#b45309" : "#64748b" } }, lab.replace("m/s", ""))));
      }
      return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { onClick: close, style: { position: "fixed", inset: 0, background: "rgba(15,23,42,0.30)", zIndex: 190 } }), /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", left: 0, right: 0, bottom: 0, background: "#ffffff", borderRadius: "18px 18px 0 0", padding: "18px 16px calc(env(safe-area-inset-bottom) + 24px)", zIndex: 200, maxWidth: "480px", margin: "0 auto", boxShadow: "0 -6px 24px rgba(0,0,0,0.18)" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "13px", fontWeight: "800", color: "#1e293b", marginBottom: "12px" } }, title), body));
    })() : null;
    if (ocrStep === "setup") {
      const field = (label, valNode, onEdit, editable) => /* @__PURE__ */ React.createElement("div", { style: { background: "#fff", border: "1px solid #e2e8f0", borderRadius: "11px", padding: "11px 13px", marginBottom: "9px", display: "flex", alignItems: "center" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#64748b", width: "82px", flex: "none" } }, label), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "14px", fontWeight: "700", flex: 1, color: "#1e293b" } }, valNode), editable !== false && /* @__PURE__ */ React.createElement("span", { onClick: onEdit, style: { fontSize: "11px", color: "#0ea5e9", fontWeight: "700", cursor: "pointer", padding: "4px 2px" } }, "\u7DE8\u96C6"));
      const courseBadge = b.matched ? /* @__PURE__ */ React.createElement("span", { style: badgeOk }, su.edited.course ? "\u30DE\u30B9\u30BF\u4E00\u81F4\uFF08\u624B\u52D5\u9078\u629E\uFF09" : "\u30DE\u30B9\u30BF\u4E00\u81F4") : su.edited.course ? /* @__PURE__ */ React.createElement("span", { style: badgeWarn }, "\u624B\u52D5") : /* @__PURE__ */ React.createElement("span", { style: badgeWarn }, "\u753B\u50CF\u306E\u30B3\u30FC\u30B9\u540D\u3067\u767B\u9332");
      return /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: modeBadge }, "\u{1F4F7} \u30E9\u30A6\u30F3\u30C9\u8A2D\u5B9A\uFF08\u8AAD\u307F\u53D6\u308A\u5185\u5BB9\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { border: "1px solid #ef4444", background: "rgba(239,68,68,0.06)", borderRadius: "8px", padding: "8px 10px", margin: "8px 0", fontSize: "10px", color: "#b91c1c", lineHeight: 1.65 } }, "\u203B\u672C\u30A2\u30D7\u30EA\u306E\u30C6\u30AD\u30B9\u30C8\u62BD\u51FA\uFF08OCR\uFF09\u6A5F\u80FD\u306F\u6280\u8853\u7684\u306A\u5236\u9650\u306B\u3088\u308A\u8AA4\u8A8D\u8B58\u304C\u767A\u751F\u3059\u308B\u5834\u5408\u304C\u3042\u308A\u307E\u3059\u3002\u51FA\u529B\u3055\u308C\u305F\u5185\u5BB9\u306B\u3064\u3044\u3066\u306F\u5FC5\u305A\u30E6\u30FC\u30B6\u30FC\u69D8\u306B\u3066\u6700\u7D42\u78BA\u8A8D\u306E\u4E0A\u3001\u767B\u9332\u3092\u884C\u3063\u3066\u304F\u3060\u3055\u3044\u3002"), field("\u30B3\u30FC\u30B9", /* @__PURE__ */ React.createElement(React.Fragment, null, b.course || "\uFF08\u672A\u8A2D\u5B9A\uFF09", courseBadge), () => {
        setVenueSearch("");
        setOcrEditField("course");
      }, true), field("\u524D\u534A\u30B3\u30FC\u30B9", /* @__PURE__ */ React.createElement(React.Fragment, null, b.frontCourse, srcSpan(su.edited.front ? "\u624B\u52D5" : "\u753B\u50CF\u306E\u524D\u5F8C\u534A\u304B\u3089")), () => setOcrEditField("front"), b.matched), field("\u5F8C\u534A\u30B3\u30FC\u30B9", /* @__PURE__ */ React.createElement(React.Fragment, null, b.backCourse, srcSpan(su.edited.back ? "\u624B\u52D5" : "\u753B\u50CF\u306E\u524D\u5F8C\u534A\u304B\u3089")), () => setOcrEditField("back"), b.matched), field("\u65E5\u4ED8", /* @__PURE__ */ React.createElement(React.Fragment, null, su.date, srcSpan(su.edited.date ? "\u624B\u52D5" : su.dateSrc)), () => setOcrEditField("date"), true), field("\u30C6\u30A3\u30FC", /* @__PURE__ */ React.createElement(React.Fragment, null, teeLabel, srcSpan(su.edited.tee ? "\u624B\u52D5" : su.teeUncertain ? "\u8DDD\u96E2\u5224\u5B9A\uFF08\u8981\u78BA\u8A8D\uFF09" : su.teeSrc)), () => setOcrEditField("tee"), true), field("\u30B0\u30EA\u30FC\u30F3", /* @__PURE__ */ React.createElement(React.Fragment, null, greenLabel, srcSpan(su.edited.green ? "\u624B\u52D5" : su.greenSrc)), () => setOcrEditField("green"), true), field("\u5929\u6C17", /* @__PURE__ */ React.createElement(React.Fragment, null, WMAP[su.weather], srcSpan(su.edited.weather ? "\u624B\u52D5" : su.weatherSrc)), () => setOcrEditField("weather"), true), field("\u98A8", /* @__PURE__ */ React.createElement(React.Fragment, null, WINDLAB[su.wind], srcSpan(su.edited.wind ? "\u624B\u52D5" : su.windSrc)), () => setOcrEditField("wind"), true), field("\u30E2\u30FC\u30C9", /* @__PURE__ */ React.createElement(React.Fragment, null, "\u7C21\u6613\u30E2\u30FC\u30C9"), null, false), /* @__PURE__ */ React.createElement("div", { style: { height: "6px" } }), /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("primary")), { width: "100%", padding: "14px" }), onClick: () => {
        setOcrStep("score");
        setOcrSel(null);
        try {
          window.scrollTo(0, 0);
        } catch (e) {
        }
      } }, "\u6B21\u3078\uFF1A\u30B9\u30B3\u30A2\u767B\u9332"), /* @__PURE__ */ React.createElement("div", { style: { height: "10px" } }), /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("secondary")), { width: "100%" }), onClick: ocrBackToData }, "\u6700\u521D\u306B\u623B\u308B"), SHOW_OCR_DEBUG && ocr.meta && ocr.meta.ocrDebug && /* @__PURE__ */ React.createElement("div", { style: { marginTop: "12px", background: "#0f172a", color: "#e2e8f0", borderRadius: "10px", padding: "12px", fontSize: "10px", lineHeight: 1.5, fontFamily: "monospace", overflowX: "auto", wordBreak: "break-all" } }, /* @__PURE__ */ React.createElement("button", { onClick: (e) => {
        var d = ocr.meta.ocrDebug;
        var text = [
          "\u{1F527} OCR\u8A3A\u65AD v5 [" + d.engine + "] ver." + APP_VERSION,
          "\u753B\u50CF: " + d.imgWH + " / words: " + d.wordsCount + " / fmt: " + d.fmt,
          "\u30B3\u30FC\u30B9\u540D: " + d.courseName,
          "\u691C\u51FA\u884CY(" + (d.rowYs || []).length + "\u884C):",
          (d.rowYs || []).join(", "),
          "\u524D\u534A par:score:putt:",
          (d.frontScores || []).join(" "),
          "10\u756A\u884C \u53F3\u5074\u5217word(x\u5EA7\u6A19,%):",
          (d.puttWords || []).join(" "),
          "\u5F8C\u534A par:score:putt:",
          (d.backScores || []).join(" "),
          "\u5F8C\u534A\u30D1\u30C3\u30C8\u30BB\u30EB tokens(@x%, s=symbol):",
          (d.puttCellsBack || []).join("  "),
          "\u5F8C\u534A \u8A73\u7D30\u5217 tokens(@x%, s=symbol):",
          (d.detailColsBack || []).join("  "),
          "\u8A73\u7D30\u5217\u30D8\u30C3\u30C0\u30FC tokens(@x%):",
          (d.detailHeader || []).join("  "),
          "\u5168\u884C\u30B0\u30EA\u30C3\u30C9(y%: tok@x%, s=symbol):",
          (d.gridRows || []).join("\n")
        ].join("\n");
        var btn = e.currentTarget;
        var ok = function() {
          btn.textContent = "\u30B3\u30D4\u30FC\u3057\u307E\u3057\u305F \u2713";
          setTimeout(function() {
            btn.textContent = "\u{1F4CB} \u8A3A\u65AD\u3092\u5168\u30B3\u30D4\u30FC";
          }, 1800);
        };
        var fallback = function() {
          try {
            var ta = document.createElement("textarea");
            ta.value = text;
            ta.style.position = "fixed";
            ta.style.top = "0";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            ta.setSelectionRange(0, text.length);
            document.execCommand("copy");
            document.body.removeChild(ta);
            ok();
          } catch (err) {
            btn.textContent = "\u30B3\u30D4\u30FC\u4E0D\u53EF\uFF08\u624B\u52D5\u9078\u629E\u3057\u3066\u304F\u3060\u3055\u3044\uFF09";
          }
        };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(ok, fallback);
          } else {
            fallback();
          }
        } catch (err) {
          fallback();
        }
      }, style: { width: "100%", marginBottom: "8px", padding: "8px", borderRadius: "8px", border: "1px solid #334155", background: "#1e293b", color: "#93c5fd", fontWeight: "700", fontSize: "11px", cursor: "pointer" } }, "\u{1F4CB} \u8A3A\u65AD\u3092\u5168\u30B3\u30D4\u30FC"), /* @__PURE__ */ React.createElement("div", { style: { color: "#fbbf24", fontWeight: "700", marginBottom: "6px" } }, "\u{1F527} OCR\u8A3A\u65AD v5 [", ocr.meta.ocrDebug.engine, "] ver.", APP_VERSION), /* @__PURE__ */ React.createElement("div", null, "\u753B\u50CF: ", ocr.meta.ocrDebug.imgWH, " / words: ", ocr.meta.ocrDebug.wordsCount, " / fmt: ", ocr.meta.ocrDebug.fmt), /* @__PURE__ */ React.createElement("div", null, "\u30B3\u30FC\u30B9\u540D: ", ocr.meta.ocrDebug.courseName), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "4px", color: "#7dd3fc" } }, "\u691C\u51FA\u884CY(", (ocr.meta.ocrDebug.rowYs || []).length, "\u884C):"), /* @__PURE__ */ React.createElement("div", null, (ocr.meta.ocrDebug.rowYs || []).join(", ") || "(\u306A\u3057)"), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "4px", color: "#7dd3fc" } }, "\u524D\u534A par:score:putt:"), /* @__PURE__ */ React.createElement("div", null, (ocr.meta.ocrDebug.frontScores || []).join(" ")), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "4px", color: "#fca5a5" } }, "10\u756A\u884C \u53F3\u5074\u5217word(x\u5EA7\u6A19,%):"), /* @__PURE__ */ React.createElement("div", { style: { color: "#fca5a5" } }, (ocr.meta.ocrDebug.puttWords || []).join(" ")), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "4px", color: "#7dd3fc" } }, "\u5F8C\u534A par:score:putt:"), /* @__PURE__ */ React.createElement("div", null, (ocr.meta.ocrDebug.backScores || []).join(" ")), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "4px", color: "#fca5a5" } }, "\u5F8C\u534A\u30D1\u30C3\u30C8\u30BB\u30EB tokens(@x%, s=symbol):"), /* @__PURE__ */ React.createElement("div", { style: { color: "#fca5a5" } }, (ocr.meta.ocrDebug.puttCellsBack || []).join("  ")), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "4px", color: "#fcd34d" } }, "\u5F8C\u534A \u8A73\u7D30\u5217 tokens(@x%, s=symbol):"), /* @__PURE__ */ React.createElement("div", { style: { color: "#fcd34d" } }, (ocr.meta.ocrDebug.detailColsBack || []).join("  ")), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "4px", color: "#86efac" } }, "\u8A73\u7D30\u5217\u30D8\u30C3\u30C0\u30FC tokens(@x%):"), /* @__PURE__ */ React.createElement("div", { style: { color: "#86efac" } }, (ocr.meta.ocrDebug.detailHeader || []).join("  ")), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "4px", color: "#a5b4fc" } }, "\u5168\u884C\u30B0\u30EA\u30C3\u30C9(y%: tok@x%, s=symbol):"), (ocr.meta.ocrDebug.gridRows || []).map((r, i) => /* @__PURE__ */ React.createElement("div", { key: i, style: { color: "#a5b4fc" } }, r))), sheet);
    }
    if (ocrStep === "score") {
      const OX = [
        { v: "good", label: "\u25CB", color: "#34d399" },
        { v: "fair", label: "\u25B3", color: "#fbbf24" },
        { v: "bad", label: "\xD7", color: "#f87171" }
      ];
      const OXN = [...OX, { v: "none", label: "\u7121", color: "#64748b" }];
      const EvalBtn = ({ current, onChange, labels }) => /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "4px" } }, labels.map((l) => /* @__PURE__ */ React.createElement("button", { key: l.v, onClick: () => onChange(current === l.v ? null : l.v), style: {
        width: "38px",
        height: "38px",
        borderRadius: "8px",
        cursor: "pointer",
        fontWeight: "800",
        fontSize: "15px",
        border: current === l.v ? `2px solid ${l.color}` : "1px solid #e2e8f0",
        background: current === l.v ? `${l.color}22` : "#fff",
        color: current === l.v ? l.color : "#475569"
      } }, l.label)));
      const NumInput = ({ val, onChange, min = 0, max = 20 }) => /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" } }, /* @__PURE__ */ React.createElement("button", { onClick: () => onChange(Math.max(min, (val || 0) - 1)), style: { width: "40px", height: "40px", borderRadius: "10px", border: "1.5px solid #cbd5e1", background: "#f1f5f9", color: "#0f172a", cursor: "pointer", fontSize: "22px", fontWeight: "800" } }, "\u2212"), /* @__PURE__ */ React.createElement("span", { style: { minWidth: "30px", textAlign: "center", fontWeight: "800", fontSize: "22px", color: "#1e293b" } }, val == null ? "\u2014" : val), /* @__PURE__ */ React.createElement("button", { onClick: () => onChange(Math.min(max, (val == null ? min : val) + 1)), style: { width: "40px", height: "40px", borderRadius: "10px", border: "1.5px solid #cbd5e1", background: "#f1f5f9", color: "#0f172a", cursor: "pointer", fontSize: "22px", fontWeight: "800" } }, "\uFF0B"));
      const evLabel = { good: "\u25CB", fair: "\u25B3", bad: "\xD7", none: "\u7121", fw: "\u25CB", rough: "\u25B3", miss: "\xD7", bunker: "\u30D0\u30F3", onepen: "\u30EF\u30F3", ob: "OB" };
      const evColor = { good: "#16a34a", fair: "#b45309", bad: "#dc2626", none: "#94a3b8", fw: "#16a34a", rough: "#b45309", miss: "#dc2626", bunker: "#fb923c", onepen: "#a78bfa", ob: "#ef4444" };
      const cellBase = { margin: "0 3px", textAlign: "center", fontSize: "15px", fontWeight: "800", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "6px 0", background: "#fff" };
      const renderGrid = (keys, label) => {
        let ss = 0, ps = 0, pn = 0;
        keys.forEach((k) => {
          const d = b.simpleHoleData[k] || {};
          ss += d.score || 0;
          if (d.putts != null) {
            ps += d.putts;
            pn++;
          }
        });
        return /* @__PURE__ */ React.createElement("div", { style: { background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", overflow: "hidden", marginBottom: "12px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "42px 1fr 1fr 1fr 1fr", background: "#f1f5f9", padding: "7px 8px" } }, ["H", "\u30B9\u30B3\u30A2", "\u30D1\u30C3\u30C8", "\u30C6\u30A3", "\u30A2\u30D7"].map((h, i) => /* @__PURE__ */ React.createElement("div", { key: i, style: { textAlign: i === 0 ? "left" : "center", fontSize: "10px", color: "#64748b", fontWeight: "700" } }, h))), keys.map((k) => {
          const d = b.simpleHoleData[k] || {};
          const dispHole = (k <= 9 ? b.frontHoleNums[k - 1] : b.backHoleNums[k - 10]) || k;
          const scoreColor2 = d.score == null ? "#94a3b8" : scoreDiffSymbol(d.score - (d.par || 4)).color;
          const puttEmpty = d.putts == null;
          const sel = ocrSel && ocrSel.hole === k;
          const obpb = [d.ob ? "OB" + d.ob : "", d.penalty ? "P" + d.penalty : "", d.bunker ? "B" + d.bunker : ""].filter(Boolean).join(" ");
          return /* @__PURE__ */ React.createElement("button", { key: k, onClick: () => setOcrSel({ hole: k }), style: { display: "grid", gridTemplateColumns: "42px 1fr 1fr 1fr 1fr", alignItems: "center", padding: "7px 8px", width: "100%", textAlign: "left", background: sel ? "rgba(245,158,11,0.10)" : "#fff", border: "none", borderTop: "1px solid #e2e8f0", cursor: "pointer" } }, /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "800", fontSize: "14px" } }, dispHole), /* @__PURE__ */ React.createElement("span", { style: { display: "block", fontSize: "9px", color: "#94a3b8" } }, "P", d.par, obpb ? " " + obpb : "")), /* @__PURE__ */ React.createElement("span", { style: __spreadProps(__spreadValues({}, cellBase), { color: scoreColor2 }) }, d.score == null ? "\u2014" : d.score), /* @__PURE__ */ React.createElement("span", { style: __spreadValues(__spreadProps(__spreadValues({}, cellBase), { color: puttEmpty ? "#b45309" : "#1e293b" }), puttEmpty ? { borderColor: "rgba(251,191,36,0.55)", background: "rgba(251,191,36,0.08)" } : {}) }, puttEmpty ? "\u2014" : d.putts), /* @__PURE__ */ React.createElement("span", { style: __spreadProps(__spreadValues({}, cellBase), { color: evColor[d.teeEval] || "#16a34a" }) }, evLabel[d.teeEval] || "\u25CB"), /* @__PURE__ */ React.createElement("span", { style: __spreadProps(__spreadValues({}, cellBase), { color: evColor[d.approachEval] || "#94a3b8" }) }, evLabel[d.approachEval] || "\u7121"));
        }), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "42px 1fr 1fr 1fr 1fr", padding: "7px 8px", background: "#f1f5f9", fontWeight: "800", fontSize: "12px", borderTop: "1px solid #e2e8f0", color: "#64748b" } }, /* @__PURE__ */ React.createElement("div", { style: { textAlign: "left" } }, label), /* @__PURE__ */ React.createElement("div", { style: { textAlign: "center" } }, ss), /* @__PURE__ */ React.createElement("div", { style: { textAlign: "center" } }, pn ? ps : "\u2014"), /* @__PURE__ */ React.createElement("div", null), /* @__PURE__ */ React.createElement("div", null)));
      };
      const frontKeys = b.frontHoleNums.map((_, i) => i + 1);
      const backKeys = b.backHoleNums.map((_, i) => 10 + i);
      const ed = ocrSel ? b.simpleHoleData[ocrSel.hole] || {} : null;
      const edPar = ed ? ed.par || 4 : 4;
      const edDispHole = ocrSel ? (ocrSel.hole <= 9 ? b.frontHoleNums[ocrSel.hole - 1] : b.backHoleNums[ocrSel.hole - 10]) || ocrSel.hole : "";
      const upd = (patch) => ocrUpdateHole(ocrSel.hole, patch);
      return /* @__PURE__ */ React.createElement("div", { style: { paddingBottom: "150px" } }, /* @__PURE__ */ React.createElement("div", { style: modeBadge }, "\u{1F4F7} \u30B9\u30B3\u30A2\u767B\u9332\uFF08\u8AAD\u307F\u53D6\u308A\u5185\u5BB9\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#0369a1", background: "rgba(14,165,233,0.08)", border: "1px solid rgba(14,165,233,0.30)", borderRadius: "10px", padding: "9px 11px", marginBottom: "12px", lineHeight: 1.6 } }, "\u30DB\u30FC\u30EB\u3092\u30BF\u30C3\u30D7\u3059\u308B\u3068\u3001\u7C21\u6613\u30E2\u30FC\u30C9\u3068\u540C\u3058\u5165\u529B\u30AB\u30FC\u30C9\u304C\u958B\u304D\u3001\u30B9\u30B3\u30A2\u30FB\u30D1\u30C3\u30C8\u30FBOB\u30FB\u30DA\u30CA\u30EB\u30C6\u30A3\u30FB\u30D0\u30F3\u30AB\u30FC\u30FB\u30B7\u30E7\u30C3\u30C8\u8A55\u4FA1\u3092\u307E\u3068\u3081\u3066\u4FEE\u6B63\u3067\u304D\u307E\u3059\u3002"), /* @__PURE__ */ React.createElement("div", { style: { border: "1px solid #ef4444", background: "rgba(239,68,68,0.06)", borderRadius: "8px", padding: "8px 10px", marginBottom: "12px", fontSize: "10px", color: "#b91c1c", lineHeight: 1.65 } }, "\u203B\u672C\u30A2\u30D7\u30EA\u306E\u30C6\u30AD\u30B9\u30C8\u62BD\u51FA\uFF08OCR\uFF09\u6A5F\u80FD\u306F\u6280\u8853\u7684\u306A\u5236\u9650\u306B\u3088\u308A\u8AA4\u8A8D\u8B58\u304C\u767A\u751F\u3059\u308B\u5834\u5408\u304C\u3042\u308A\u307E\u3059\u3002\u51FA\u529B\u3055\u308C\u305F\u5185\u5BB9\u306B\u3064\u3044\u3066\u306F\u5FC5\u305A\u30E6\u30FC\u30B6\u30FC\u69D8\u306B\u3066\u6700\u7D42\u78BA\u8A8D\u306E\u4E0A\u3001\u767B\u9332\u3092\u884C\u3063\u3066\u304F\u3060\u3055\u3044\u3002"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "700", color: "#64748b", margin: "4px 2px 6px" } }, "\u524D\u534A\uFF08", b.frontCourse, "\uFF09 ", b.frontHoleNums[0], "\u301C", b.frontHoleNums[b.frontHoleNums.length - 1], "\u756A"), renderGrid(frontKeys, "\u524D\u534A"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "700", color: "#64748b", margin: "4px 2px 6px" } }, "\u5F8C\u534A\uFF08", b.backCourse, "\uFF09 ", b.backHoleNums[0], "\u301C", b.backHoleNums[b.backHoleNums.length - 1], "\u756A"), renderGrid(backKeys, "\u5F8C\u534A"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#94a3b8", lineHeight: 1.7, margin: "0 2px 12px" } }, "\u5404\u884C\u3092\u30BF\u30C3\u30D7\u2192\u30AB\u30FC\u30C9\u3067\u5168\u9805\u76EE\u3092\u4FEE\u6B63\u3002H\u306E\u4E0B\u306EOB/P(\u30DA\u30CA)/B(\u30D0\u30F3\u30AB\u30FC)\u306F\u4EF6\u6570\u3002\u9EC4\u8272\u306E\u30D1\u30C3\u30C8\u306F\u672A\u5165\u529B\uFF08\u8981\u624B\u5165\u529B\uFF09\u3002"), /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("primary")), { width: "100%", padding: "14px" }), onClick: ocrRegister }, "\u7C21\u6613\u30E2\u30FC\u30C9\u3067\u767B\u9332"), /* @__PURE__ */ React.createElement("div", { style: { height: "10px" } }), /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("secondary")), { width: "100%" }), onClick: () => {
        setOcrStep("setup");
        setOcrSel(null);
        try {
          window.scrollTo(0, 0);
        } catch (e) {
        }
      } }, "\u8A2D\u5B9A\u306B\u623B\u308B"), ocrSel && ed && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { onClick: () => setOcrSel(null), style: { position: "fixed", inset: 0, background: "rgba(15,23,42,0.35)", zIndex: 180 } }), /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: 0, width: "100%", maxWidth: "480px", boxSizing: "border-box", background: "#fff", borderTopLeftRadius: "18px", borderTopRightRadius: "18px", padding: "16px 16px calc(20px + env(safe-area-inset-bottom))", boxShadow: "0 -8px 28px rgba(0,0,0,0.25)", zIndex: 200, maxHeight: "86vh", overflowY: "auto" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "16px", color: "#1e293b" } }, edDispHole, "\u756A ", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#64748b", fontWeight: "700" } }, "Par", edPar)), /* @__PURE__ */ React.createElement("button", { onClick: () => setOcrSel(null), style: { border: 0, background: "#f1f5f9", borderRadius: "8px", padding: "6px 12px", fontWeight: "800", color: "#475569", cursor: "pointer" } }, "\u9589\u3058\u308B")), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30B9\u30B3\u30A2\uFF08\u6253\u6570\uFF09"), /* @__PURE__ */ React.createElement(NumInput, { val: (_a2 = ed.score) != null ? _a2 : edPar, min: 1, max: 20, onChange: (v) => {
        var _a3;
        const mp = Math.max(0, v - 1);
        upd(__spreadValues({ score: v }, ((_a3 = ed.putts) != null ? _a3 : 0) > mp ? { putts: mp } : {}));
      } })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30D1\u30C3\u30C8\u6570"), /* @__PURE__ */ React.createElement(NumInput, { val: ed.putts, min: 0, max: Math.max(0, ((_b2 = ed.score) != null ? _b2 : edPar) - 1), onChange: (v) => upd({ putts: v }) }))), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px", marginBottom: "14px" } }, [{ key: "ob", label: "OB" }, { key: "penalty", label: "\u30DA\u30CA\u30EB\u30C6\u30A3" }, { key: "bunker", label: "\u30D0\u30F3\u30AB\u30FC" }].map(({ key, label }) => /* @__PURE__ */ React.createElement("div", { key }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, label), /* @__PURE__ */ React.createElement(NumInput, { val: ed[key], min: 0, max: 5, onChange: (v) => upd({ [key]: v }) })))), /* @__PURE__ */ React.createElement(ShotEvalEditor, { par: edPar, data: ed, onChange: upd, S, adjustCounts: true }))), sheet);
    }
    if (ocrStep === "done" && ocrDoneInfo) {
      const di = ocrDoneInfo;
      return /* @__PURE__ */ React.createElement("div", { style: { textAlign: "center", padding: "44px 20px" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "64px", height: "64px", borderRadius: "50%", background: "rgba(22,163,74,0.12)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "34px", color: "#16a34a", margin: "0 auto 16px" } }, "\u2713"), /* @__PURE__ */ React.createElement("div", { style: modeBadge }, "\u7C21\u6613\u30E2\u30FC\u30C9\u3067\u767B\u9332\u3057\u307E\u3057\u305F"), /* @__PURE__ */ React.createElement("h2", { style: { fontSize: "18px", margin: "0 0 10px", color: "#1e293b" } }, "\u767B\u9332\u5B8C\u4E86"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", color: "#64748b", lineHeight: 1.8 } }, di.course, "\u30FB", di.date, /* @__PURE__ */ React.createElement("br", null), "\u5408\u8A08 ", /* @__PURE__ */ React.createElement("b", { style: { color: "#1e293b" } }, di.totalScore), di.allPutts ? /* @__PURE__ */ React.createElement(React.Fragment, null, "\uFF08\u30D1\u30C3\u30C8 ", /* @__PURE__ */ React.createElement("b", { style: { color: "#1e293b" } }, di.totalPutts), "\uFF09") : "\uFF08\u30D1\u30C3\u30C8\u306F\u4E00\u90E8\u672A\u5165\u529B\uFF09", !di.isComplete && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("span", { style: { color: "#b45309", fontSize: "12px" } }, "\u203B \u672A\u5165\u529B\u306E\u9805\u76EE\u304C\u3042\u308B\u305F\u3081\u8A18\u9332\uFF08\u672A\u5B8C\u4E86\uFF09\u3068\u3057\u3066\u4FDD\u5B58\u3057\u307E\u3057\u305F"))), /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("primary")), { marginTop: "22px", padding: "12px 28px" }), onClick: ocrCancel }, "\u30DB\u30FC\u30E0\u306B\u623B\u308B"));
    }
    return null;
  })(), view === "round" && currentRound && inputMode === "simple" && (() => {
    var _a2, _b2;
    const shd = simpleHoleData[currentHole] || {};
    const setShd = (patch) => setSimpleHoleData((prev) => __spreadProps(__spreadValues({}, prev), {
      [currentHole]: __spreadValues(__spreadValues({}, prev[currentHole] || {}), patch)
    }));
    const moveToHole = (nextHole) => {
      setSimpleHoleData((prev) => {
        const h = prev[currentHole] || {};
        const needsSave = h.score == null || h.putts === void 0;
        if (!needsSave) return prev;
        return __spreadProps(__spreadValues({}, prev), { [currentHole]: __spreadProps(__spreadValues({}, h), {
          score: h.score == null ? par : h.score,
          putts: h.putts === void 0 ? 0 : h.putts
        }) });
      });
      setCurrentHole(nextHole);
    };
    const simpleTotalScore = Object.values(simpleHoleData).reduce((a, h) => a + (h.score || 0), 0);
    const simpleTotalPar = holePars.slice(0, Math.max(...Object.keys(simpleHoleData).map(Number), 0)).reduce((a, p) => a + p, 0);
    const simpleRecKeys = Object.keys(simpleHoleData).filter((k) => {
      var _a3;
      return ((_a3 = simpleHoleData[k]) == null ? void 0 : _a3.score) != null;
    });
    const simpleRecCount = simpleRecKeys.length;
    const simpleRecPar = simpleRecKeys.reduce((a, k) => a + (holePars[+k - 1] || 4), 0);
    const simpleRecDiff = simpleTotalScore - simpleRecPar;
    const simpleTotalPutts = Object.values(simpleHoleData).reduce((a, h) => a + (h.putts || 0), 0);
    const EvalBtn = ({ val, current, onChange, labels }) => /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "4px" } }, labels.map((l) => /* @__PURE__ */ React.createElement("button", { key: l.v, onClick: () => onChange(current === l.v ? null : l.v), style: {
      width: "36px",
      height: "36px",
      borderRadius: "8px",
      cursor: "pointer",
      fontWeight: "800",
      fontSize: "14px",
      border: current === l.v ? `2px solid ${l.color}` : "1px solid rgba(255,255,255,0.1)",
      background: current === l.v ? `${l.color}25` : "rgba(255,255,255,0.04)",
      color: current === l.v ? l.color : "#475569"
    } }, l.label)));
    const OX = [
      { v: "good", label: "\u25CB", color: "#34d399" },
      { v: "fair", label: "\u25B3", color: "#fbbf24" },
      { v: "bad", label: "\xD7", color: "#f87171" }
    ];
    const OXN = [...OX, { v: "none", label: "\u7121", color: "#64748b" }];
    const NumInput = ({ val, onChange, min = 0, max = 10 }) => /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: "3px" } }, /* @__PURE__ */ React.createElement("button", { onClick: () => onChange(Math.max(min, (val || 0) - 1)), style: { boxSizing: "border-box", width: "32px", height: "32px", borderRadius: "8px", border: "1.5px solid #cbd5e1", background: "#f1f5f9", color: "#0f172a", cursor: "pointer", fontSize: "20px", fontWeight: "800", lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 2px rgba(15,23,42,0.10)" } }, "\u2212"), /* @__PURE__ */ React.createElement("span", { style: { minWidth: "26px", textAlign: "center", fontWeight: "800", fontSize: "20px", color: "#1e293b" } }, val || 0), /* @__PURE__ */ React.createElement("button", { onClick: () => onChange(Math.min(max, (val || 0) + 1)), style: { boxSizing: "border-box", width: "32px", height: "32px", borderRadius: "8px", border: "1.5px solid #cbd5e1", background: "#f1f5f9", color: "#0f172a", cursor: "pointer", fontSize: "20px", fontWeight: "800", lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 2px rgba(15,23,42,0.10)" } }, "\uFF0B"));
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { onClick: currentRound.venueId ? openRoundSettings : void 0, style: { cursor: currentRound.venueId ? "pointer" : "default" } }, /* @__PURE__ */ React.createElement("h2", { style: { fontSize: "16px", fontWeight: "800" } }, (currentRound.course || "").replace(/（[^）]*）\s*$/, "") || currentRound.course, currentRound.venueId && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#0ea5e9", fontWeight: "700", marginLeft: "6px" } }, "\u270F\uFE0F \u8A2D\u5B9A")), /* @__PURE__ */ React.createElement("p", { style: { color: "#94a3b8", fontSize: "11px", marginTop: "1px" } }, simpleRecCount, "\u30DB\u30FC\u30EB\u8A18\u9332\u6E08\u307F\u3000\u5408\u8A08 ", /* @__PURE__ */ React.createElement("span", { style: { color: "#1e293b", fontWeight: "700" } }, simpleTotalScore), "\u6253", simpleRecCount > 0 && /* @__PURE__ */ React.createElement("span", { style: { color: scoreDiffSymbol(simpleRecDiff).color } }, "\uFF08", simpleRecDiff >= 0 ? "+" : "", simpleRecDiff, "\uFF09"), (() => {
      const __t = computeTargetScore(currentRound);
      return __t != null ? /* @__PURE__ */ React.createElement("span", { style: { marginLeft: "6px", color: "#0ea5e9", fontWeight: "700" } }, "\u76EE\u6A19 ", __t) : null;
    })())), editingExisting && /* @__PURE__ */ React.createElement("button", { style: S.btn("secondary"), onClick: cancelResumeEdit, title: "\u4FEE\u6B63\u3092\u53CD\u6620\u305B\u305A\u5143\u306B\u623B\u3059" }, "\u2715 \u4E2D\u6B62"), /* @__PURE__ */ React.createElement("button", { style: S.btn("danger"), onClick: () => {
      setSimpleHoleData((prev) => {
        const h = prev[currentHole] || {};
        const needsSave = h.score == null || h.putts === void 0;
        if (!needsSave) return prev;
        return __spreadProps(__spreadValues({}, prev), { [currentHole]: __spreadProps(__spreadValues({}, h), {
          score: h.score == null ? par : h.score,
          putts: h.putts === void 0 ? 0 : h.putts
        }) });
      });
      setTimeout(() => {
        setSimpleHoleData((prev) => {
          const allHoles = [...Array.from({ length: 9 }, (_, i) => i + 1), ...Array.from({ length: 9 }, (_, i) => i + 10)];
          const incomplete = allHoles.filter((h) => {
            const hd2 = prev[h];
            if (!hd2 || hd2.score == null) return true;
            if (!hd2.teeEval) return true;
            if (!hd2.approachEval) return true;
            return false;
          });
          if (incomplete.length > 0) {
            setFinishConfirm({ type: "incomplete", incompleteHoles: incomplete });
          } else {
            setFinishConfirm({ type: "ok" });
          }
          return prev;
        });
      }, 50);
    } }, "\u7D42\u4E86")), /* @__PURE__ */ React.createElement("div", { style: S.card({ padding: "13px 14px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30DB\u30FC\u30EB\u9078\u629E"), (() => {
      const frontLabel = (currentRound == null ? void 0 : currentRound.frontCourse) || "\u524D\u534A";
      const backLabel = (currentRound == null ? void 0 : currentRound.backCourse) || "\u5F8C\u534A";
      const frontNums = (currentRound == null ? void 0 : currentRound.frontHoleNums) || [1, 2, 3, 4, 5, 6, 7, 8, 9];
      const backNums = (currentRound == null ? void 0 : currentRound.backHoleNums) || [10, 11, 12, 13, 14, 15, 16, 17, 18];
      return [
        { label: frontLabel, keys: [1, 2, 3, 4, 5, 6, 7, 8, 9], nums: frontNums },
        { label: backLabel, keys: [10, 11, 12, 13, 14, 15, 16, 17, 18], nums: backNums }
      ].map((row, ri) => {
        const halfDiff = row.keys.reduce((a, h) => {
          const hd2 = simpleHoleData[h];
          if ((hd2 == null ? void 0 : hd2.score) == null) return a;
          return a + (hd2.score - (holePars[h - 1] || 4));
        }, 0);
        const halfDoneCount = row.keys.filter((h) => {
          var _a3;
          return ((_a3 = simpleHoleData[h]) == null ? void 0 : _a3.score) != null;
        }).length;
        return /* @__PURE__ */ React.createElement("div", { key: ri, style: { marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "700", color: "#475569" } }, row.label), halfDoneCount > 0 && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", fontWeight: "900", color: halfDiff < 0 ? "#ef4444" : halfDiff === 0 ? "#16a34a" : "#f97316" } }, halfDiff > 0 ? "+" : "", halfDiff)), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between" } }, row.keys.map((h, i) => {
          var _a3;
          const hh = simpleHoleData[h];
          const active = currentHole === h;
          const done = (hh == null ? void 0 : hh.score) != null;
          const diff = done ? hh.score - (holePars[h - 1] || 4) : null;
          const { sym, color: symColor } = diff !== null ? scoreDiffSymbol(diff) : { sym: "", color: "#94a3b8" };
          const dispNum = (_a3 = row.nums[i]) != null ? _a3 : h;
          return /* @__PURE__ */ React.createElement("button", { key: h, onClick: () => setCurrentHole(h), style: {
            width: "33px",
            height: done ? "44px" : "33px",
            borderRadius: "7px",
            cursor: "pointer",
            border: active ? "2px solid #34d399" : done ? `1px solid ${symColor}55` : "1px solid #e2e8f0",
            background: active ? "rgba(52,211,153,0.18)" : done ? `${symColor}11` : "#f8fafc",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "1px",
            padding: "2px 0"
          } }, /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "700", fontSize: "11px", color: active ? "#16a34a" : done ? symColor : "#334155", lineHeight: 1 } }, dispNum), done && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", color: symColor, lineHeight: 1 } }, sym));
        })));
      });
    })()), (profile.focusNote || "").trim() && /* @__PURE__ */ React.createElement("div", { onClick: () => setFocusExpanded((v) => !v), style: { display: "flex", alignItems: focusExpanded ? "flex-start" : "center", gap: "8px", background: "#fffbeb", border: "1px solid rgba(245,158,11,0.30)", borderRadius: "8px", padding: "8px 11px", marginBottom: "10px", cursor: "pointer" } }, /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, fontSize: "10px", fontWeight: "800", color: "#b45309" } }, "\u91CD\u70B9"), /* @__PURE__ */ React.createElement("span", { style: __spreadValues({ flex: 1, minWidth: 0, fontSize: "12px", color: "#b45309" }, focusExpanded ? { whiteSpace: "normal", lineHeight: 1.6 } : { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }) }, profile.focusNote), /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, fontSize: "11px", color: "#d97706" } }, focusExpanded ? "\u25B2" : "\u25BC")), /* @__PURE__ */ React.createElement("div", { style: S.card({ border: "1px solid rgba(52,211,153,0.15)" }) }, (() => {
      var _a3, _b3;
      const venue = (currentRound == null ? void 0 : currentRound.venueId) ? VENUES.find((v) => v.id === currentRound.venueId) : null;
      const allHoles = venue ? getRoundHoles(currentRound) : [];
      const hInfo = allHoles[currentHole - 1] || null;
      const yard = venue && hInfo ? venue.getYardage(hInfo, currentRound.green, currentRound.tee) : null;
      const teeLabel = ((_a3 = venue == null ? void 0 : venue.tees.find((t) => t.id === currentRound.tee)) == null ? void 0 : _a3.label) || "";
      const greenLabel = ((_b3 = venue == null ? void 0 : venue.greens.find((g) => g.id === currentRound.green)) == null ? void 0 : _b3.label) || "";
      return /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "700", fontSize: "15px" } }, getDisplayHoleNum(currentHole), "\u756A"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "5px" } }, [3, 4, 5].map((p) => /* @__PURE__ */ React.createElement("button", { key: p, onClick: () => setPar(currentHole, p), style: {
        padding: "3px 11px",
        borderRadius: "7px",
        cursor: "pointer",
        fontWeight: "700",
        fontSize: "13px",
        border: par === p ? "1.5px solid #16a34a" : "1px solid #e2e8f0",
        background: par === p ? "rgba(22,163,74,0.10)" : "#f8fafc",
        color: par === p ? "#0ea5e9" : "#94a3b8"
      } }, "Par", p))), hInfo && /* @__PURE__ */ React.createElement("span", { style: { color: "#475569", fontWeight: "500", fontSize: "10px" } }, "HC", hInfo.hdcp)), yard && /* @__PURE__ */ React.createElement("div", { style: { marginTop: "5px", fontSize: "10px" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#d97706", fontWeight: "700" } }, [greenLabel, teeLabel].filter(Boolean).join("\u3000"), " ", yard, "y")));
    })(), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30B9\u30B3\u30A2\uFF08\u6253\u6570\uFF09"), /* @__PURE__ */ React.createElement(NumInput, { val: (_a2 = shd.score) != null ? _a2 : par, onChange: (v) => {
      var _a3;
      const maxPutts = Math.max(0, v - 1);
      const currentPutts = (_a3 = shd.putts) != null ? _a3 : 0;
      setShd(__spreadValues({ score: v }, currentPutts > maxPutts ? { putts: maxPutts } : {}));
    }, min: 1, max: 20 })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30D1\u30C3\u30C8\u6570"), /* @__PURE__ */ React.createElement(NumInput, { val: shd.putts, onChange: (v) => setShd({ putts: v }), min: 0, max: Math.max(0, ((_b2 = shd.score) != null ? _b2 : par) - 1) }))), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px", marginBottom: "14px" } }, [
      { key: "ob", label: "OB" },
      { key: "penalty", label: "\u30DA\u30CA\u30EB\u30C6\u30A3" },
      { key: "bunker", label: "\u30D0\u30F3\u30AB\u30FC" }
    ].map(({ key, label }) => /* @__PURE__ */ React.createElement("div", { key }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, label), /* @__PURE__ */ React.createElement(NumInput, { val: shd[key], onChange: (v) => setShd({ [key]: v }), min: 0, max: 5 })))), /* @__PURE__ */ React.createElement(ShotEvalEditor, { par, data: shd, onChange: setShd, S, showRequired: true }), /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)", width: "100%", maxWidth: "480px", boxSizing: "border-box", background: "#ffffff", borderTop: "1px solid #e2e8f0", padding: "8px 14px calc(8px + env(safe-area-inset-bottom))", boxShadow: "0 -2px 10px rgba(0,0,0,0.08)", zIndex: 90 } }, (() => {
      const firstHole = 1;
      const lastHole = 18;
      const _frontLastHole = 9;
      const _backFirstHole = 10;
      return /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px" } }, currentHole !== firstHole && /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("secondary")), { flex: 1 }), onClick: () => {
        if (currentHole === _backFirstHole) {
          setCurrentHole(_frontLastHole);
        } else {
          setCurrentHole(currentHole - 1);
        }
      } }, "\u2039 \u524D\u306E\u30DB\u30FC\u30EB"), currentHole !== lastHole ? /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("primary")), { flex: 1 }), onClick: () => {
        var _a3;
        const nextHole = currentHole === _frontLastHole ? _backFirstHole : currentHole + 1;
        if (!shd.teeEval || !shd.approachEval) {
          setSkipConfirm({ nextHole });
          return;
        }
        const sc = (_a3 = shd.score) != null ? _a3 : par;
        scoreToast(sc, par);
        moveToHole(nextHole);
      } }, "\u6B21\u306E\u30DB\u30FC\u30EB \u203A") : /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("danger")), { flex: 1 }), onClick: () => {
        setSimpleHoleData((prev) => {
          const h = prev[currentHole] || {};
          const needsSave = h.score == null || h.putts === void 0;
          if (!needsSave) return prev;
          return __spreadProps(__spreadValues({}, prev), { [currentHole]: __spreadProps(__spreadValues({}, h), {
            score: h.score == null ? par : h.score,
            putts: h.putts === void 0 ? 0 : h.putts
          }) });
        });
        setTimeout(() => {
          setSimpleHoleData((prev) => {
            const allHoles = [...Array.from({ length: 9 }, (_, i) => i + 1), ...Array.from({ length: 9 }, (_, i) => i + 10)];
            const incomplete = allHoles.filter((h) => {
              const hd2 = prev[h];
              if (!hd2 || hd2.score == null) return true;
              if (!hd2.teeEval) return true;
              if (!hd2.approachEval) return true;
              return false;
            });
            if (incomplete.length > 0) {
              setFinishConfirm({ type: "incomplete", incompleteHoles: incomplete });
            } else {
              setFinishConfirm({ type: "ok" });
            }
            return prev;
          });
        }, 50);
      } }, "\u7D42\u4E86"));
    })())), /* @__PURE__ */ React.createElement("div", { style: { height: "92px" }, "aria-hidden": "true" }), skipConfirm && /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.50)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300, padding: "20px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid rgba(251,191,36,0.4)", borderRadius: "16px", padding: "24px 20px", maxWidth: "320px", width: "100%", textAlign: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "28px", marginBottom: "10px" } }, "\u26A0\uFE0F"), /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "15px", color: "#1e293b", marginBottom: "6px" } }, "\u30B7\u30E7\u30C3\u30C8\u8A55\u4FA1\u304C\u672A\u5165\u529B\u3067\u3059"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#64748b", lineHeight: 1.6, marginBottom: "18px" } }, "\u3053\u306E\u30DB\u30FC\u30EB\u306E\u30C6\u30A3\uFF0F\u30A2\u30D7\u30ED\u30FC\u30C1\u8A55\u4FA1\u304C\u672A\u5165\u529B\u3067\u3059\u3002\u5165\u529B\u305B\u305A\u306B\u6B21\u306E\u30DB\u30FC\u30EB\u3078\u9032\u307F\u307E\u3059\u304B\uFF1F"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px" } }, /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => setSkipConfirm(null),
        style: { flex: 1, padding: "11px", borderRadius: "9px", border: "none", background: "linear-gradient(135deg,#f59e0b,#ea580c)", color: "#ffffff", fontWeight: "800", fontSize: "13px", cursor: "pointer", boxShadow: "0 3px 10px rgba(245,158,11,0.30)" }
      },
      "OK"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => {
          var _a3;
          const nh = skipConfirm.nextHole;
          setSkipConfirm(null);
          const sc = (_a3 = shd.score) != null ? _a3 : par;
          scoreToast(sc, par);
          moveToHole(nh);
        },
        style: { flex: 1, padding: "11px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f1f5f9", color: "#475569", fontWeight: "800", fontSize: "13px", cursor: "pointer" }
      },
      "\u30B9\u30AD\u30C3\u30D7"
    )))));
  })(), view === "round" && currentRound && inputMode === "detail" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("div", { onClick: currentRound.venueId ? openRoundSettings : void 0, style: { cursor: currentRound.venueId ? "pointer" : "default" } }, /* @__PURE__ */ React.createElement("h2", { style: { fontSize: "16px", fontWeight: "800" } }, (currentRound.course || "").replace(/（[^）]*）\s*$/, "") || currentRound.course), /* @__PURE__ */ React.createElement("p", { style: { color: "#94a3b8", fontSize: "11px", marginTop: "1px", display: "flex", gap: "8px", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("span", null, (() => {
    const doneEntries = Object.entries(holeData).filter(([, hd2]) => hd2.done);
    const doneCount = doneEntries.length;
    const totalParDone = doneEntries.reduce((a, [hKey]) => a + (holePars[parseInt(hKey) - 1] || 4), 0);
    const diff = totalStrk - totalParDone;
    return /* @__PURE__ */ React.createElement(React.Fragment, null, doneCount, "\u30DB\u30FC\u30EB\u8A18\u9332\u6E08\u307F\u3000\u5408\u8A08 ", /* @__PURE__ */ React.createElement("span", { style: { color: "#1e293b", fontWeight: "700" } }, totalStrk), "\u6253", doneCount > 0 && totalParDone > 0 && /* @__PURE__ */ React.createElement("span", { style: { color: diff < 0 ? "#ef4444" : diff === 0 ? "#16a34a" : "#f97316", fontWeight: "700" } }, "\uFF08", diff > 0 ? "+" : "", diff, "\uFF09"));
  })()))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px" } }, (() => {
    const ep = hd.extraPenalty || 0;
    const baseStyle = {
      border: "none",
      borderRadius: "8px",
      padding: "6px 9px",
      fontSize: "12px",
      fontWeight: "700",
      cursor: "pointer",
      whiteSpace: "nowrap"
    };
    const style = ep > 0 ? __spreadProps(__spreadValues({}, baseStyle), { background: "#b91c1c", color: "#ffffff" }) : __spreadProps(__spreadValues({}, baseStyle), { background: "#fee2e2", color: "#b91c1c" });
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        style,
        onClick: () => {
          setExtraPenaltyDraft(hd.extraPenalty || 0);
          setShowExtraPenaltyModal(true);
        },
        title: "\u305D\u306E\u4ED6\u30DA\u30CA\u30EB\u30C6\u30A3\u3092\u52A0\u7B97"
      },
      "\u26A0\uFE0F ",
      ep > 0 ? `+${ep}` : "+\u30DA\u30CA"
    );
  })(), currentRound.venueId && /* @__PURE__ */ React.createElement("button", { style: S.btn("secondary"), onClick: () => setShowYardage((v) => !v) }, "\u8DDD\u96E2"), editingExisting && /* @__PURE__ */ React.createElement("button", { style: S.btn("secondary"), onClick: cancelResumeEdit, title: "\u4FEE\u6B63\u3092\u53CD\u6620\u305B\u305A\u5143\u306B\u623B\u3059" }, "\u2715 \u4E2D\u6B62"), /* @__PURE__ */ React.createElement("button", { style: S.btn("danger"), onClick: handleDetailFinishClick }, "\u7D42\u4E86"))), (() => {
    var _a2, _b2;
    const venue = VENUES.find((v) => v.id === currentRound.venueId);
    if (!venue) return null;
    const greenLabel = ((_a2 = venue.greens.find((g) => g.id === currentRound.green)) == null ? void 0 : _a2.label) || currentRound.green;
    const teeLabel = ((_b2 = venue.tees.find((t) => t.id === currentRound.tee)) == null ? void 0 : _b2.label) || currentRound.tee;
    return /* @__PURE__ */ React.createElement("div", { onClick: openRoundSettings, title: "\u30E9\u30A6\u30F3\u30C9\u8A2D\u5B9A\u306E\u5909\u66F4", style: S.card({ padding: "10px 14px", marginBottom: "10px", cursor: "pointer" }) }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "12px", flexWrap: "wrap", fontSize: "11px", alignItems: "center" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#64748b" } }, "\u524D\u534A: ", /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontWeight: "700" } }, currentRound.frontCourse)), /* @__PURE__ */ React.createElement("span", { style: { color: "#64748b" } }, "\u5F8C\u534A: ", /* @__PURE__ */ React.createElement("span", { style: { color: "#0ea5e9", fontWeight: "700" } }, currentRound.backCourse)), /* @__PURE__ */ React.createElement("span", { style: { color: "#64748b" } }, "\u30B0\u30EA\u30FC\u30F3: ", /* @__PURE__ */ React.createElement("span", { style: { color: "#d97706", fontWeight: "700" } }, greenLabel)), /* @__PURE__ */ React.createElement("span", { style: { color: "#64748b" } }, "\u30C6\u30A3\u30FC: ", /* @__PURE__ */ React.createElement("span", { style: { color: "#1e293b", fontWeight: "700" } }, teeLabel)), (() => {
      const __t = computeTargetScore(currentRound);
      return __t != null ? /* @__PURE__ */ React.createElement("span", { style: { color: "#64748b" } }, "\u76EE\u6A19: ", /* @__PURE__ */ React.createElement("span", { style: { color: "#0ea5e9", fontWeight: "700" } }, __t)) : null;
    })(), /* @__PURE__ */ React.createElement("span", { style: { marginLeft: "auto", fontSize: "10px", color: "#0ea5e9", fontWeight: "700" } }, "\u270F\uFE0F \u5909\u66F4")));
  })(), showYardage && (() => {
    var _a2;
    const venue = VENUES.find((v) => v.id === currentRound.venueId);
    if (!venue) return null;
    const allHoles = getRoundHoles(currentRound);
    if (!allHoles.length) return null;
    const green = currentRound.green;
    const tee = currentRound.tee;
    const teeLabel = ((_a2 = venue.tees.find((t) => t.id === tee)) == null ? void 0 : _a2.label) || tee;
    return /* @__PURE__ */ React.createElement("div", { style: S.card({ padding: "12px 10px", marginBottom: "10px" }) }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("label", { style: __spreadProps(__spreadValues({}, S.lbl), { margin: 0 }) }, "\u30E4\u30FC\u30C7\u30FC\u30B8\u8868\uFF08", teeLabel, "\uFF09"), /* @__PURE__ */ React.createElement("button", { style: S.btn("ghost"), onClick: () => setShowYardage(false) }, "\u2715")), /* @__PURE__ */ React.createElement("table", { style: { width: "100%", borderCollapse: "collapse", fontSize: "12px" } }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", { style: { color: "#475569" } }, ["H", "Par", "HDCP", "\u8DDD\u96E2(Y)"].map((h) => /* @__PURE__ */ React.createElement("th", { key: h, style: { padding: "5px 4px", textAlign: "center", borderBottom: "1px solid #e2e8f0", fontWeight: "700" } }, h)))), /* @__PURE__ */ React.createElement("tbody", null, allHoles.map((h, i) => {
      const yard = venue.getYardage(h, green, tee);
      const isActive = i + 1 === currentHole;
      const isFront = i < 9;
      const dispHoleNum = getDisplayHoleNum(i + 1);
      return /* @__PURE__ */ React.createElement(
        "tr",
        {
          key: i,
          onClick: () => setCurrentHole(i + 1),
          style: { background: isActive ? "rgba(22,163,74,0.10)" : i % 2 === 0 ? "rgba(255,255,255,0.015)" : "transparent", cursor: "pointer" }
        },
        /* @__PURE__ */ React.createElement("td", { style: { padding: "5px 4px", textAlign: "center", fontWeight: isActive ? "800" : "600", color: isActive ? "#16a34a" : isFront ? "#0ea5e9" : "#a78bfa" } }, dispHoleNum),
        /* @__PURE__ */ React.createElement("td", { style: { padding: "5px 4px", textAlign: "center", color: "#1e293b", fontWeight: "700" } }, h.par),
        /* @__PURE__ */ React.createElement("td", { style: { padding: "5px 4px", textAlign: "center", color: "#64748b" } }, h.hdcp),
        /* @__PURE__ */ React.createElement("td", { style: { padding: "5px 4px", textAlign: "center", color: "#fbbf24", fontWeight: "700" } }, yard != null ? yard : "\u2014")
      );
    }), /* @__PURE__ */ React.createElement("tr", { style: { borderTop: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("td", { colSpan: 3, style: { padding: "5px 4px", textAlign: "center", color: "#64748b", fontWeight: "700", fontSize: "10px" } }, "TOTAL"), /* @__PURE__ */ React.createElement("td", { style: { padding: "5px 4px", textAlign: "center", color: "#fbbf24", fontWeight: "800" } }, allHoles.reduce((s, h) => s + (venue.getYardage(h, green, tee) || 0), 0), "Y")))), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "9px", color: "#94a3b8", marginTop: "6px" } }, "\u884C\u3092\u30BF\u30C3\u30D7\u3067\u30DB\u30FC\u30EB\u79FB\u52D5"));
  })(), /* @__PURE__ */ React.createElement("div", { style: S.card({ padding: "13px 14px" }) }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30DB\u30FC\u30EB\u9078\u629E"), [{ label: (currentRound == null ? void 0 : currentRound.frontCourse) || "\u524D\u534A", holes: [1, 2, 3, 4, 5, 6, 7, 8, 9] }, { label: (currentRound == null ? void 0 : currentRound.backCourse) || "\u5F8C\u534A", holes: [10, 11, 12, 13, 14, 15, 16, 17, 18] }].map((row, ri) => {
    const halfDiff = row.holes.reduce((a, h) => {
      const hInfo = holeData[h];
      if (!(hInfo == null ? void 0 : hInfo.done)) return a;
      const strokes = hInfo.shots.reduce((s, sh) => s + sh.shotCount, 0) + (hInfo.extraPenalty || 0);
      return a + (strokes - (holePars[h - 1] || 4));
    }, 0);
    const halfDoneCount = row.holes.filter((h) => {
      var _a2;
      return (_a2 = holeData[h]) == null ? void 0 : _a2.done;
    }).length;
    return /* @__PURE__ */ React.createElement("div", { key: ri, style: { marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "700", color: "#475569" } }, row.label), halfDoneCount > 0 && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", fontWeight: "900", color: halfDiff < 0 ? "#ef4444" : halfDiff === 0 ? "#16a34a" : "#f97316" } }, halfDiff > 0 ? "+" : "", halfDiff)), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between" } }, row.holes.map((h) => {
      const hInfo = holeData[h] || { shots: [], done: false };
      const active = currentHole === h;
      const hasDone = hInfo.done;
      const hasAny = hInfo.shots.length > 0;
      const strokes = hInfo.shots.reduce((a, s) => a + s.shotCount, 0) + (hInfo.extraPenalty || 0);
      const hPar = holePars[h - 1] || 4;
      const diff = hasDone ? strokes - hPar : null;
      const { sym, color: symColor } = diff !== null ? scoreDiffSymbol(diff) : { sym: "", color: "#94a3b8" };
      return /* @__PURE__ */ React.createElement("button", { key: h, onClick: () => setCurrentHole(h), style: {
        width: "33px",
        height: hasDone ? "44px" : "33px",
        borderRadius: "7px",
        cursor: "pointer",
        border: active ? "2px solid #34d399" : hasDone ? `1px solid ${symColor}55` : hasAny ? "1px solid rgba(251,191,36,0.4)" : "1px solid #e2e8f0",
        background: active ? "rgba(52,211,153,0.18)" : hasDone ? `${symColor}11` : hasAny ? "rgba(251,191,36,0.07)" : "#f8fafc",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "1px",
        padding: "2px 0"
      } }, /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "700", fontSize: "11px", color: active ? "#16a34a" : hasDone ? symColor : hasAny ? "#fbbf24" : "#334155", lineHeight: 1 } }, getDisplayHoleNum(h)), hasDone && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", fontWeight: "800", color: symColor, lineHeight: 1 } }, sym));
    })));
  })), (profile.focusNote || "").trim() && /* @__PURE__ */ React.createElement("div", { onClick: () => setFocusExpanded((v) => !v), style: { display: "flex", alignItems: focusExpanded ? "flex-start" : "center", gap: "8px", background: "#fffbeb", border: "1px solid rgba(245,158,11,0.30)", borderRadius: "8px", padding: "8px 11px", margin: "10px 0", cursor: "pointer" } }, /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, fontSize: "10px", fontWeight: "800", color: "#b45309" } }, "\u91CD\u70B9"), /* @__PURE__ */ React.createElement("span", { style: __spreadValues({ flex: 1, minWidth: 0, fontSize: "12px", color: "#b45309" }, focusExpanded ? { whiteSpace: "normal", lineHeight: 1.6 } : { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }) }, profile.focusNote), /* @__PURE__ */ React.createElement("span", { style: { flexShrink: 0, fontSize: "11px", color: "#d97706" } }, focusExpanded ? "\u25B2" : "\u25BC")), /* @__PURE__ */ React.createElement("div", { style: S.card({ border: `1px solid ${hd.done ? "rgba(22,163,74,0.25)" : "rgba(245,158,11,0.35)"}`, background: hd.done ? "#f0fdf4" : "#ffffff" }) }, (() => {
    var _a2, _b2;
    const venue = (currentRound == null ? void 0 : currentRound.venueId) ? VENUES.find((v) => v.id === currentRound.venueId) : null;
    const allHoles = venue ? getRoundHoles(currentRound) : [];
    const hInfo = allHoles[currentHole - 1] || null;
    const yard = venue && hInfo ? venue.getYardage(hInfo, currentRound.green, currentRound.tee) : null;
    const teeLabel = ((_a2 = venue == null ? void 0 : venue.tees.find((t) => t.id === currentRound.tee)) == null ? void 0 : _a2.label) || "";
    const greenLabel = ((_b2 = venue == null ? void 0 : venue.greens.find((g) => g.id === currentRound.green)) == null ? void 0 : _b2.label) || "";
    return /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "12px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "700", fontSize: "14px" } }, getDisplayHoleNum(currentHole), "\u756A"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "4px" } }, [3, 4, 5].map((p) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: p,
        onClick: () => setPar(currentHole, p),
        style: {
          padding: "2px 8px",
          borderRadius: "6px",
          cursor: "pointer",
          fontWeight: "700",
          fontSize: "12px",
          border: par === p ? "1.5px solid #16a34a" : "1px solid #e2e8f0",
          background: par === p ? "rgba(22,163,74,0.10)" : "#f8fafc",
          color: par === p ? "#0ea5e9" : "#94a3b8"
        }
      },
      "Par",
      p
    ))), hInfo && /* @__PURE__ */ React.createElement("span", { style: { color: "#475569", fontWeight: "500", fontSize: "10px" } }, "HC", hInfo.hdcp)), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", alignItems: "center" } }, totalStrokes > 0 ? (() => {
      const diff = totalStrokes - par;
      const { sym, color: symColor } = scoreDiffSymbol(diff);
      return /* @__PURE__ */ React.createElement("div", { style: { textAlign: "right", lineHeight: 1 } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "baseline", gap: "3px", justifyContent: "flex-end" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "26px", fontWeight: "900", color: "#1e293b" } }, totalStrokes), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#94a3b8", fontWeight: "600" } }, "\u6253")), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "13px", fontWeight: "800", color: symColor, textAlign: "right", marginTop: "1px" } }, diff > 0 ? "+" : "", diff));
    })() : /* @__PURE__ */ React.createElement("div", { style: { textAlign: "right", lineHeight: 1 } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "baseline", gap: "3px", justifyContent: "flex-end" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "26px", fontWeight: "900", color: "#cbd5e1" } }, "0"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#94a3b8", fontWeight: "600" } }, "\u6253"))), hd.done && /* @__PURE__ */ React.createElement("span", { style: S.pill("#16a34a") }, "\u2713 \u5B8C\u4E86"), hd.done && /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => startShotEdit(hd.shots.length - 1),
        style: { padding: "2px 9px", borderRadius: "20px", background: "rgba(245,158,11,0.10)", color: "#d97706", border: "1px solid rgba(245,158,11,0.30)", fontSize: "11px", fontWeight: "700", cursor: "pointer" }
      },
      "\u4FEE\u6B63"
    ))), yard && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px", marginTop: "5px", fontSize: "10px", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("span", { style: { color: "#d97706", fontWeight: "700" } }, [greenLabel, teeLabel].filter(Boolean).join("\u3000"), " ", yard, "y")));
  })(), hd.shots.map((s, i) => {
    const c = COLOR_MAP[s.color] || COLOR_MAP.gray;
    return /* @__PURE__ */ React.createElement("div", { key: s.id, onClick: () => startShotEdit(i), role: "button", title: "\u30BF\u30C3\u30D7\u3067\u4FEE\u6B63", style: { display: "flex", alignItems: "center", gap: "9px", padding: "9px 11px", borderRadius: "8px", background: "#f8fafc", border: "1px solid #e2e8f0", marginBottom: "6px", cursor: "pointer" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "22px", height: "22px", borderRadius: "50%", background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "10px", fontWeight: "800", color: "#64748b", flexShrink: 0 } }, hd.shots.slice(0, i).reduce((a, sh) => a + sh.shotCount, i > 0 ? 1 + (hd.extraPenalty || 0) : 1)), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0 } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" } }, (() => {
      const dTxt = s.categoryKey === "putt" ? hd.pinDistM != null ? hd.pinDistM + "m" : hd.pinDist ? String(hd.pinDist).replace("m\u4EE5\u5185", "m").replace("m\u8D85", "m+") : null : s.remainDistRaw != null ? s.remainDistRaw + "Y" : s.remainDist;
      return dTxt ? /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", fontWeight: "700", color: "#d97706", background: "rgba(251,191,36,0.1)", padding: "1px 6px", borderRadius: "4px" } }, dTxt) : null;
    })(), (s.club || s.categoryKey === "putt") && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", fontWeight: "700", color: "#0ea5e9", background: "rgba(14,165,233,0.12)", padding: "1px 6px", borderRadius: "4px" } }, s.club ? clubLabel(s.club) : "PT"), /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "800", fontSize: "13px", color: c.text } }, s.optionLabel), s.dir && SHOT_DIR_LABEL[s.dir] && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "700", color: "#a16207", background: "rgba(161,98,7,0.08)", border: "1px solid rgba(234,179,8,0.45)", padding: "0 6px", borderRadius: "4px", display: "inline-flex", alignItems: "center", gap: "3px" } }, /* @__PURE__ */ React.createElement("svg", { width: "10", height: "10", viewBox: "0 0 14 14", style: { transform: "rotate(" + ((SHOT_DIR_GRID.find((g) => g.k === s.dir) || {}).deg || 0) + "deg)" }, "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "M7 12 L7 2 M3 6 L7 2 L11 6", stroke: "currentColor", strokeWidth: "2", fill: "none", strokeLinecap: "round", strokeLinejoin: "round" })), SHOT_DIR_LABEL[s.dir])), s.penaltyCount > 0 && /* @__PURE__ */ React.createElement("div", { style: { color: "#b91c1c", fontSize: "10px" } }, "\uFF08+", s.penaltyCount, "\u7F70\u30FB\u8A08", s.shotCount, "\u6253\u6D88\u8CBB\uFF09"), s.shotCount > 1 && !s.penaltyCount && s.categoryKey === "putt" && /* @__PURE__ */ React.createElement("div", { style: { color: "#475569", fontSize: "10px" } }, "\uFF08", s.shotCount, "\u6253\u5206\uFF09"), s.note && /* @__PURE__ */ React.createElement("div", { style: { color: "#94a3b8", fontSize: "10px" } }, s.note)), /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true", style: { flexShrink: 0, fontSize: "11px", color: "#cbd5e1" } }, "\u270E"));
  }), hd.shots.length === 0 && /* @__PURE__ */ React.createElement("p", { style: { color: "#1e293b", fontSize: "12px", textAlign: "center", padding: "10px 0" } }, "\u3053\u306E\u30DB\u30FC\u30EB\u306F\u307E\u3060\u8A18\u9332\u304C\u3042\u308A\u307E\u305B\u3093"), (hd.extraPenalty || 0) > 0 && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "9px", padding: "9px 11px", borderRadius: "8px", background: "rgba(185,28,28,0.06)", border: "1px solid rgba(185,28,28,0.25)", marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { width: "22px", height: "22px", borderRadius: "50%", background: "rgba(185,28,28,0.10)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "11px", flexShrink: 0 } }, "\u26A0\uFE0F"), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0 } }, /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "700", fontSize: "13px", color: "#b91c1c" } }, "\u305D\u306E\u4ED6\u30DA\u30CA\u30EB\u30C6\u30A3"), /* @__PURE__ */ React.createElement("div", { style: { color: "#b91c1c", fontSize: "10px" } }, "\uFF08+", hd.extraPenalty, "\u7F70\u6253\uFF09")), /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "13px", color: "#b91c1c" } }, "\xD7")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", marginTop: "10px" } }, !hd.done && currentCatDef ? /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: openShotForm,
      style: {
        flex: 1,
        padding: "12px 16px",
        borderRadius: "10px",
        border: "1px solid rgba(251,191,36,0.35)",
        background: "rgba(251,191,36,0.08)",
        cursor: "pointer",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center"
      }
    },
    /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", color: "#fbbf24", fontWeight: "700" } }, "\u6B21: ", currentCatDef.label),
    /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#94a3b8", fontWeight: "600" } }, totalStrokes + 1, "\u6253\u76EE \u203A")
  ) : hd.done ? /* @__PURE__ */ React.createElement(React.Fragment, null, currentHole > 1 && /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("secondary")), { padding: "10px 14px", fontSize: "12px" }), onClick: () => setCurrentHole((h) => h - 1) }, "\u2039 \u524D\u306E\u30DB\u30FC\u30EB"), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, textAlign: "center", padding: "12px", color: "#16a34a", fontSize: "13px", fontWeight: "700" } }, "\u30DB\u30FC\u30EB\u5B8C\u4E86"), currentHole < holePars.length ? /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("primary")), { padding: "10px 14px", fontSize: "12px" }), onClick: () => setCurrentHole((h) => h + 1) }, "\u6B21\u306E\u30DB\u30FC\u30EB \u203A") : /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("danger")), { padding: "10px 18px", fontSize: "13px", fontWeight: "800" }), onClick: handleDetailFinishClick }, "\u30E9\u30A6\u30F3\u30C9\u7D42\u4E86")) : null, !hd.done && hd.shots.length > 0 && /* @__PURE__ */ React.createElement("button", { style: S.btn("undo"), onClick: undoLastShot }, "\u21A9 \u53D6\u6D88"))), showExtraPenaltyModal && /* @__PURE__ */ React.createElement(
    "div",
    {
      style: {
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(15,23,42,0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 300,
        padding: "16px"
      },
      onClick: () => setShowExtraPenaltyModal(false)
    },
    /* @__PURE__ */ React.createElement(
      "div",
      {
        style: {
          background: "#ffffff",
          borderRadius: "14px",
          padding: "20px 18px",
          width: "100%",
          maxWidth: "300px",
          boxShadow: "0 8px 24px rgba(0,0,0,0.18)"
        },
        onClick: (e) => e.stopPropagation()
      },
      /* @__PURE__ */ React.createElement("div", { style: { textAlign: "center", marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "15px", fontWeight: "800", color: "#1e293b" } }, "\u26A0\uFE0F \u305D\u306E\u4ED6\u30DA\u30CA\u30EB\u30C6\u30A3"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginTop: "4px" } }, "Hole ", getDisplayHoleNum(currentHole), "\uFF08Par ", par, "\uFF09\u306B\u52A0\u7B97\u3059\u308B\u7F70\u6253\u6570")),
      /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: "18px", margin: "20px 0 14px" } }, /* @__PURE__ */ React.createElement(
        "button",
        {
          style: {
            background: "#f1f5f9",
            border: "1.5px solid #cbd5e1",
            borderRadius: "50%",
            width: "44px",
            height: "44px",
            fontSize: "22px",
            fontWeight: "800",
            color: "#0f172a",
            cursor: extraPenaltyDraft > 0 ? "pointer" : "not-allowed",
            opacity: extraPenaltyDraft > 0 ? 1 : 0.4,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxSizing: "border-box"
          },
          disabled: extraPenaltyDraft <= 0,
          onClick: () => setExtraPenaltyDraft((v) => Math.max(0, v - 1))
        },
        "\u2212"
      ), /* @__PURE__ */ React.createElement("div", { style: { textAlign: "center", minWidth: "76px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "36px", fontWeight: "800", color: extraPenaltyDraft > 0 ? "#b91c1c" : "#94a3b8", lineHeight: 1 } }, extraPenaltyDraft > 0 ? `+${extraPenaltyDraft}` : "0"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#94a3b8", marginTop: "4px" } }, "\u6253\u7F70")), /* @__PURE__ */ React.createElement(
        "button",
        {
          style: {
            background: "#f1f5f9",
            border: "1.5px solid #cbd5e1",
            borderRadius: "50%",
            width: "44px",
            height: "44px",
            fontSize: "22px",
            fontWeight: "800",
            color: "#0f172a",
            cursor: extraPenaltyDraft < 9 ? "pointer" : "not-allowed",
            opacity: extraPenaltyDraft < 9 ? 1 : 0.4,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxSizing: "border-box"
          },
          disabled: extraPenaltyDraft >= 9,
          onClick: () => setExtraPenaltyDraft((v) => Math.min(9, v + 1))
        },
        "\uFF0B"
      )),
      /* @__PURE__ */ React.createElement("div", { style: { background: "#fffbeb", border: "0.5px solid rgba(245,158,11,0.30)", borderRadius: "8px", padding: "8px 10px", marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10.5px", color: "#92400e", lineHeight: 1.5 } }, "\u9023\u7D9AOB\u30FB\u7A7A\u632F\u308A\u30FB\u8AA4\u7403\u306A\u3069\u3001\u901A\u5E38\u306E\u30B7\u30E7\u30C3\u30C8\u8A18\u9332\u306B\u542B\u307E\u308C\u306A\u3044\u7F70\u6253\u3092\u52A0\u7B97\u3057\u307E\u3059\u30020\u306B\u3059\u308B\u3068\u53D6\u308A\u6D88\u3057\u306B\u306A\u308A\u307E\u3059\u3002")),
      /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px" } }, /* @__PURE__ */ React.createElement(
        "button",
        {
          style: { flex: 1, background: "#f1f5f9", border: "none", borderRadius: "8px", padding: "11px 0", fontSize: "13px", fontWeight: "700", color: "#475569", cursor: "pointer" },
          onClick: () => setShowExtraPenaltyModal(false)
        },
        "\u30AD\u30E3\u30F3\u30BB\u30EB"
      ), /* @__PURE__ */ React.createElement(
        "button",
        {
          style: {
            flex: 1.4,
            background: "linear-gradient(135deg,#f59e0b,#ea580c)",
            border: "none",
            borderRadius: "8px",
            padding: "11px 0",
            fontSize: "13px",
            fontWeight: "700",
            color: "#ffffff",
            cursor: "pointer",
            boxShadow: "0 3px 10px rgba(245,158,11,0.30)"
          },
          onClick: () => {
            const val = Math.max(0, Math.min(9, extraPenaltyDraft | 0));
            setHoleData((prev) => {
              const existing = prev[currentHole] || { shots: [], state: initialCategory(par), done: false };
              return __spreadProps(__spreadValues({}, prev), { [currentHole]: __spreadProps(__spreadValues({}, existing), { extraPenalty: val }) });
            });
            setShowExtraPenaltyModal(false);
          }
        },
        "\u78BA\u5B9A"
      ))
    )
  )), view === "round" && currentRound && inputMode === "detail" && currentRound.goal && (() => {
    const goal = currentRound.goal;
    const goalDef = GOAL_TYPES.find((g) => g.id === goal.type);
    if (!goalDef) return null;
    const progress = calcGoalProgress(holeData, holePars, goal);
    const completed = Object.values(holeData).filter((hd2) => hd2.done).length;
    const achieved = progress >= goal.target;
    const remaining = goal.target - progress;
    const pct = goal.target > 0 ? Math.min(100, Math.round(progress / goal.target * 100)) : 0;
    return /* @__PURE__ */ React.createElement("div", { style: {
      background: achieved ? "rgba(22,163,74,0.07)" : "#ffffff",
      border: `1px solid ${achieved ? "rgba(22,163,74,0.30)" : "#e2e8f0"}`,
      borderRadius: "13px",
      padding: "14px 16px",
      marginTop: "4px",
      boxShadow: "0 1px 4px rgba(0,0,0,0.05)"
    } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", fontWeight: "800", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.08em" } }, "\u4ECA\u65E5\u306E\u76EE\u6A19"), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, height: "1px", background: "#e2e8f0" } }), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#94a3b8" } }, completed, "H\u5B8C\u4E86")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { flex: 1 } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "13px", fontWeight: "700", color: "#1e293b" } }, goalDef.label), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginTop: "1px" } }, "\u76EE\u6A19 ", /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "800", color: "#1e293b" } }, goal.target), " \u30DB\u30FC\u30EB")), /* @__PURE__ */ React.createElement("div", { style: { textAlign: "right" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "26px", fontWeight: "900", lineHeight: 1, color: achieved ? "#16a34a" : "#1e293b" } }, progress, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "14px", color: "#94a3b8", fontWeight: "600" } }, "/", goal.target)), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", marginTop: "2px" } }, achieved ? /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontWeight: "800" } }, "\u2705 \u9054\u6210\uFF01") : /* @__PURE__ */ React.createElement("span", { style: { color: "#64748b" } }, "\u3042\u3068 ", /* @__PURE__ */ React.createElement("span", { style: { color: "#f59e0b", fontWeight: "800" } }, remaining), "H")))), /* @__PURE__ */ React.createElement("div", { style: { height: "6px", background: "#f1f5f9", borderRadius: "3px", overflow: "hidden" } }, /* @__PURE__ */ React.createElement("div", { style: {
      height: "100%",
      width: `${pct}%`,
      background: achieved ? "linear-gradient(to right, #16a34a, #34d399)" : "linear-gradient(to right, #f59e0b, #ea580c)",
      borderRadius: "3px",
      transition: "width 0.4s ease"
    } })), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", color: "#94a3b8", marginTop: "3px", textAlign: "right" } }, pct, "%"));
  })(), showHcpWarning && /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 400, padding: "20px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid rgba(251,191,36,0.5)", borderRadius: "16px", padding: "24px 20px", maxWidth: "320px", width: "100%", textAlign: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "15px", color: "#1e293b", marginBottom: "8px" } }, "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7\u304C\u672A\u8A2D\u5B9A\u3067\u3059"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#64748b", marginBottom: "20px", lineHeight: 1.7 } }, "HCP\u3092\u8A2D\u5B9A\u3057\u3066\u304B\u3089\u30E9\u30A6\u30F3\u30C9\u3092\u8A18\u9332\u3059\u308B\u3068", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("span", { style: { color: "#0ea5e9", fontWeight: "700" } }, "AI\u8A3A\u65AD\u30FB5\u8981\u7D20\u5206\u6790"), "\u304C\u5229\u7528\u3067\u304D\u307E\u3059\u3002", /* @__PURE__ */ React.createElement("br", null), "\u3053\u306E\u307E\u307E\u958B\u59CB\u3057\u305F\u5834\u5408\u3001\u4ECA\u56DE\u306E\u30E9\u30A6\u30F3\u30C9\u306F", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("span", { style: { color: "#dc2626", fontWeight: "700" } }, "\u5206\u6790\u306A\u3057"), "\u3067\u8A18\u9332\u3055\u308C\u307E\u3059\u3002"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "8px" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => {
        var _a2, _b2;
        setShowHcpWarning(false);
        setShowNewRound(false);
        setView("profile");
        setProfileEdit(__spreadProps(__spreadValues({}, profile), { driveFrom: (_a2 = profile.driveFrom) != null ? _a2 : 180, driveTo: (_b2 = profile.driveTo) != null ? _b2 : 230 }));
      },
      style: { width: "100%", padding: "12px", borderRadius: "9px", border: "none", background: "linear-gradient(135deg,#0ea5e9,#0284c7)", color: "#fff", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
    },
    "\u30DE\u30A4\u30DA\u30FC\u30B8\u3067HCP\u3092\u8A2D\u5B9A\u3059\u308B"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => {
        setShowHcpWarning(false);
        if (currentRound) {
          setShowDiscardWarning(true);
          return;
        }
        doStartRound();
      },
      style: { width: "100%", padding: "11px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f8fafc", color: "#64748b", fontWeight: "600", fontSize: "12px", cursor: "pointer" }
    },
    "\u5206\u6790\u306A\u3057\u3067\u3053\u306E\u307E\u307E\u958B\u59CB\u3059\u308B"
  )))), showDiscardWarning && /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 400, padding: "20px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid rgba(239,68,68,0.4)", borderRadius: "16px", padding: "24px 20px", maxWidth: "320px", width: "100%", textAlign: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "32px", marginBottom: "12px" } }, "\u26A0\uFE0F"), /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "15px", color: "#1e293b", marginBottom: "8px" } }, "\u5165\u529B\u4E2D\u306E\u30E9\u30A6\u30F3\u30C9\u304C\u3042\u308A\u307E\u3059"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "13px", color: "#dc2626", fontWeight: "700", marginBottom: "6px", padding: "10px", background: "#fef2f2", borderRadius: "8px" } }, (currentRound == null ? void 0 : currentRound.course) || "\u5165\u529B\u4E2D\u306E\u30E9\u30A6\u30F3\u30C9"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#64748b", marginBottom: "20px" } }, "\u7834\u68C4\u3057\u3066\u65B0\u3057\u3044\u30E9\u30A6\u30F3\u30C9\u3092\u958B\u59CB\u3057\u307E\u3059\u304B\uFF1F", /* @__PURE__ */ React.createElement("br", null), "\u5165\u529B\u6E08\u307F\u306E\u30C7\u30FC\u30BF\u306F\u5931\u308F\u308C\u307E\u3059\u3002"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setShowDiscardWarning(false),
      style: { flex: 1, padding: "11px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f1f5f9", color: "#475569", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
    },
    "\u30AD\u30E3\u30F3\u30BB\u30EB"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => {
        cleanExitRef.current = true;
        setCurrentRound(null);
        setHoleData({});
        setSimpleHoleData({});
        doStartRound();
      },
      style: { flex: 1, padding: "11px", borderRadius: "9px", border: "none", background: "linear-gradient(135deg,#ef4444,#dc2626)", color: "#fff", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
    },
    "\u7834\u68C4\u3057\u3066\u958B\u59CB"
  )))), exportText != null && /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 430, padding: "20px" }, onClick: () => setExportText(null) }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "16px", padding: "18px 16px 16px", maxWidth: "440px", width: "100%" }, onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "14px", color: "#1e293b", marginBottom: "6px" } }, "\u30B9\u30C8\u30ED\u30FC\u30AF\u4E00\u89A7\uFF08\u30C6\u30AD\u30B9\u30C8\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", lineHeight: 1.6, marginBottom: "8px" } }, "\u30BF\u30D6\u533A\u5207\u308A\uFF08TSV\uFF09\u3067\u3059\u3002\u8868\u8A08\u7B97\u306B\u8CBC\u308B\u3068\u8868\u306B\u306A\u308A\u307E\u3059\u3002\u30B3\u30D4\u30FC\u304C\u52B9\u304B\u306A\u3044\u5834\u5408\u306F\u67A0\u5185\u3092\u9577\u62BC\u3057\u2192\u5168\u9078\u629E\u3067\u30B3\u30D4\u30FC\u3057\u3066\u304F\u3060\u3055\u3044\u3002"), /* @__PURE__ */ React.createElement("textarea", { readOnly: true, value: exportText, onFocus: (e) => e.target.select(), style: { width: "100%", height: "240px", fontSize: "11px", fontFamily: "monospace", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "8px", whiteSpace: "pre", overflow: "auto", boxSizing: "border-box", color: "#1e293b" } }), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", marginTop: "10px" } }, /* @__PURE__ */ React.createElement("button", { onClick: () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(exportText).then(() => showToast("\u30B3\u30D4\u30FC\u3057\u307E\u3057\u305F\uFF01", "basic10")).catch(() => {
      });
    } catch (_) {
    }
  }, style: { flex: 1, padding: "12px", borderRadius: "9px", border: "none", background: "linear-gradient(135deg,#f59e0b,#ea580c)", color: "#ffffff", fontWeight: "800", fontSize: "13px", cursor: "pointer" } }, "\u30B3\u30D4\u30FC"), /* @__PURE__ */ React.createElement("button", { onClick: () => setExportText(null), style: { flex: 1, padding: "12px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f1f5f9", color: "#475569", fontWeight: "700", fontSize: "13px", cursor: "pointer" } }, "\u9589\u3058\u308B")))), showDetailPaywall && /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 420, padding: "20px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid rgba(245,158,11,0.35)", borderRadius: "16px", padding: "22px 20px 20px", maxWidth: "340px", width: "100%" } }, /* @__PURE__ */ React.createElement("div", { style: { textAlign: "center", marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "15px", color: "#1e293b" } }, "\u8A73\u7D30\u30E2\u30FC\u30C9\u3092\u3082\u3063\u3068\u4F7F\u3046\u306B\u306F")), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#64748b", lineHeight: 1.7, marginBottom: "16px" } }, "\u8A73\u7D30\u30E2\u30FC\u30C9\u306F\u7121\u6599\u3067", DETAIL_FREE_LIMIT, "\u30E9\u30A6\u30F3\u30C9\u307E\u3067\u304A\u8A66\u3057\u3067\u304D\u3001", DETAIL_FREE_LIMIT + 1, "\u30E9\u30A6\u30F3\u30C9\u76EE\u4EE5\u964D\u306F", /* @__PURE__ */ React.createElement("span", { style: { color: "#d97706", fontWeight: "800" } }, DETAIL_PRICE_LABEL), "\u3067\u4F7F\u3048\u308B\u3088\u3046\u306B\u306A\u308A\u307E\u3059\uFF08\u304A\u8A66\u3057\u8CA9\u58F2\u4E2D\uFF09\u3002\u7C21\u6613\u30E2\u30FC\u30C9\u306F\u7121\u6599\u3067\u4F7F\u3044\u653E\u984C\u3067\u3059\u3002"), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => {
        try {
          window.open(BUY_LINK_URL, "_blank");
        } catch (_) {
        }
      },
      style: __spreadProps(__spreadValues({}, S.btn("primary")), { width: "100%", padding: "13px", marginBottom: "9px" })
    },
    DETAIL_PRICE_LABEL,
    "\u3067\u89E3\u9664\u3059\u308B\uFF08\u8CFC\u5165\uFF09"
  ), /* @__PURE__ */ React.createElement("div", { style: { borderTop: "1px solid #e2e8f0", paddingTop: "14px", marginBottom: "12px" } }, /* @__PURE__ */ React.createElement("label", { style: { fontSize: "11px", color: "#94a3b8", fontWeight: "700", display: "block", marginBottom: "6px" } }, "\u8CFC\u5165\u6E08\u307F\u306E\u65B9\uFF1A\u89E3\u9664\u30B3\u30FC\u30C9\u3092\u5165\u529B"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px" } }, /* @__PURE__ */ React.createElement(
    "input",
    {
      value: unlockInput,
      onChange: (e) => {
        setUnlockInput(e.target.value);
        setUnlockError("");
      },
      placeholder: "\u4F8B: SCRX-XXXX-XXXX",
      style: __spreadProps(__spreadValues({}, S.input), { flex: 1 })
    }
  ), /* @__PURE__ */ React.createElement("button", { onClick: applyUnlockCode, style: __spreadProps(__spreadValues({}, S.btn("secondary")), { whiteSpace: "nowrap" }) }, "\u9069\u7528")), unlockError && /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#dc2626", fontWeight: "700", marginTop: "6px" } }, unlockError)), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => {
        setShowDetailPaywall(false);
        setUnlockInput("");
        setUnlockError("");
      },
      style: { width: "100%", padding: "9px", border: "none", background: "transparent", color: "#94a3b8", fontWeight: "600", fontSize: "12px", cursor: "pointer" }
    },
    "\u9589\u3058\u308B"
  ))), finishConfirm && /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.50)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300, padding: "20px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: `1px solid ${finishConfirm.type === "ok" ? "rgba(52,211,153,0.4)" : "rgba(251,191,36,0.4)"}`, borderRadius: "16px", padding: "24px 20px", maxWidth: "320px", width: "100%", textAlign: "center" } }, finishConfirm.type === "ok" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "15px", color: "#e2e8f0", marginBottom: "16px" } }, "\u30B9\u30B3\u30A2\u3092\u767B\u9332\u3057\u307E\u3059"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setFinishConfirm(null),
      style: { flex: 1, padding: "11px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f1f5f9", color: "#475569", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
    },
    "\u30AD\u30E3\u30F3\u30BB\u30EB"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => {
        setFinishConfirm(null);
        if (inputMode === "simple") {
          setPendingFinish(true);
        } else {
          finishRound();
        }
      },
      style: { flex: 1, padding: "11px", borderRadius: "9px", border: "none", background: "linear-gradient(135deg,#34d399,#60a5fa)", color: "#f8fafc", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
    },
    "OK"
  ))) : finishConfirm.type === "abort" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "28px", marginBottom: "10px" } }, "\u{1F5D1}\uFE0F"), /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "15px", color: "#1e293b", marginBottom: "6px" } }, "\u672C\u5F53\u306B\u4E2D\u6B62\u3057\u307E\u3059\u304B\uFF1F"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#64748b", lineHeight: 1.6, marginBottom: "18px" } }, "\u5165\u529B\u4E2D\u306E\u30C7\u30FC\u30BF\u306F\u7834\u68C4\u3055\u308C\u307E\u3059\u3002"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setFinishConfirm(null),
      style: { flex: 1, padding: "11px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f1f5f9", color: "#475569", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
    },
    "\u623B\u308B"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => {
        setFinishConfirm(null);
        cleanExitRef.current = true;
        setCurrentRound(null);
        setSimpleHoleData({});
        setHoleData({});
        setView("home");
      },
      style: { flex: 1, padding: "11px", borderRadius: "9px", border: "none", background: "linear-gradient(135deg,#ef4444,#b91c1c)", color: "#ffffff", fontWeight: "800", fontSize: "13px", cursor: "pointer" }
    },
    "\u4E2D\u6B62\u3059\u308B"
  ))) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "28px", marginBottom: "10px" } }, "\u26A0\uFE0F"), /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "800", fontSize: "14px", color: "#fbbf24", marginBottom: "10px" } }, "\u672A\u5165\u529B\u306E\u30DB\u30FC\u30EB\u304C\u3042\u308A\u307E\u3059"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "6px", justifyContent: "center", marginBottom: "16px" } }, finishConfirm.incompleteHoles.map((h) => /* @__PURE__ */ React.createElement("span", { key: h, style: { padding: "4px 10px", borderRadius: "20px", background: "rgba(251,191,36,0.15)", color: "#fbbf24", fontSize: "13px", fontWeight: "700" } }, getDisplayHoleNum(h), "\u756A"))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setFinishConfirm({ type: "abort" }),
      style: { flex: 1, padding: "11px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f1f5f9", color: "#475569", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
    },
    "\u5165\u529B\u4E2D\u6B62"
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setFinishConfirm(null),
      style: { flex: 1, padding: "11px", borderRadius: "9px", border: "none", background: "linear-gradient(135deg,#34d399,#60a5fa)", color: "#f8fafc", fontWeight: "700", fontSize: "13px", cursor: "pointer" }
    },
    "OK"
  ))))), view === "analytics" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "18px" } }, /* @__PURE__ */ React.createElement("h2", { style: { fontSize: "21px", fontWeight: "800", marginBottom: "3px" } }, "\u30B9\u30B3\u30A2\u5206\u6790")), /* @__PURE__ */ React.createElement(AnalyticsRexyGreeting, { hasData: rounds.some((r) => r.isComplete) }), /* @__PURE__ */ React.createElement(AnalyticsAIDiagnosis, { rounds: aggRounds, avgDrive, effectiveHcp }), /* @__PURE__ */ React.createElement(AnalyticsScoreChart, { rounds: aggRounds, avgDrive, S, effectiveHcp }), /* @__PURE__ */ React.createElement(AnalyticsExpectedStrokes, { rounds: aggRounds, hcp: effectiveHcp, S, nickname: profile.nickname }), /* @__PURE__ */ React.createElement(AnalyticsSegmentCharts, { rounds: aggRounds, S })), view === "clubs" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("h2", { style: { fontSize: "21px", fontWeight: "800", marginBottom: "3px" } }, "STATS")), REXY_IMAGES.basic5 && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "18px" } }, /* @__PURE__ */ React.createElement(RexyBubble, { costume: "basic5", size: 64 }, "\u304F\u308F\u3057\u3044\u5206\u6790\u30C7\u30FC\u30BF\u3060\u3088\u3002\u305F\u304F\u3055\u3093\u8A18\u9332\u3059\u308B\u3068\u3001\u3082\u3063\u3068\u6B63\u78BA\u306B\u306A\u308B\u3088\uFF01")), /* @__PURE__ */ React.createElement(AnalyticsStats, { rounds: aggRounds, handicap, profile, S }), /* @__PURE__ */ React.createElement(StatsCompare, { rounds: aggRounds, S }), /* @__PURE__ */ React.createElement(AnalyticsPuttStats, { rounds: aggRounds, S }), /* @__PURE__ */ React.createElement(AnalyticsDistanceStats, { rounds: aggRounds, S }), /* @__PURE__ */ React.createElement(AnalyticsClubStats, { rounds: aggRounds, S })), view === "manual" && /* @__PURE__ */ React.createElement(ManualView, { DETAIL_FREE_LIMIT, DETAIL_PRICE_LABEL }), view === "profile" && profileEdit !== null && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "20px" } }, /* @__PURE__ */ React.createElement("h2", { style: { fontSize: "21px", fontWeight: "800", marginBottom: "3px" } }, "\u30DE\u30A4\u30DA\u30FC\u30B8")), currentRound && /* @__PURE__ */ React.createElement("div", { style: { background: "rgba(245,158,11,0.10)", border: "1px solid #f59e0b", borderRadius: "10px", padding: "10px 14px", marginBottom: "14px", fontSize: "12px", color: "#b45309", fontWeight: "600", lineHeight: 1.6 } }, "\u{1F512} \u8A18\u9332\u4E2D\u306F\u30DE\u30A4\u30DA\u30FC\u30B8\u3092\u5909\u66F4\u3067\u304D\u307E\u305B\u3093\u3002\u30E9\u30A6\u30F3\u30C9\u7D42\u4E86\u5F8C\u306B\u7DE8\u96C6\u3057\u3066\u304F\u3060\u3055\u3044\u3002"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "7px", margin: "0 2px 8px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "4px", height: "15px", background: "linear-gradient(135deg,#f59e0b,#ea580c)", borderRadius: "2px" } }), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "14px", fontWeight: "800", color: "#1e293b", letterSpacing: "0.04em" } }, "\u30D7\u30ED\u30D5\u30A3\u30FC\u30EB")), /* @__PURE__ */ React.createElement("div", { style: __spreadValues(__spreadValues({}, S.card({ marginBottom: "14px" })), currentRound ? { pointerEvents: "none", opacity: 0.55 } : {}) }, /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30CB\u30C3\u30AF\u30CD\u30FC\u30E0"), /* @__PURE__ */ React.createElement(
    "input",
    {
      style: S.input,
      placeholder: "\u4F8B\uFF1A\u30BF\u30A4\u30AC\u30FC",
      value: profileEdit.nickname,
      maxLength: 20,
      onChange: (e) => setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { nickname: e.target.value }))
    }
  )), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30D9\u30B9\u30C8\u30B9\u30B3\u30A2\uFF08\u6253\u6570\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { bestScore: Math.max(54, (p.bestScore || 72) - 1) })),
      style: { width: "36px", height: "36px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.15)", background: "#f8fafc", color: "#1e293b", cursor: "pointer", fontSize: "18px", fontWeight: "700" }
    },
    "\u2212"
  ), /* @__PURE__ */ React.createElement("span", { style: { minWidth: "48px", textAlign: "center", fontSize: "22px", fontWeight: "800", color: "#fbbf24" } }, (_a = profileEdit.bestScore) != null ? _a : "\u2212"), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { bestScore: Math.min(200, (p.bestScore || 71) + 1) })),
      style: { width: "36px", height: "36px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.15)", background: "#f8fafc", color: "#1e293b", cursor: "pointer", fontSize: "18px", fontWeight: "700" }
    },
    "\uFF0B"
  ), profileEdit.bestScore && /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { bestScore: null })),
      style: { padding: "4px 10px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "transparent", color: "#475569", cursor: "pointer", fontSize: "11px" }
    },
    "\u30AF\u30EA\u30A2"
  ))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7"), handicap && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "12px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginBottom: "8px" } }, "\u5206\u6790\u306B\u4F7F\u7528\u3059\u308B\u5024\u3092\u9078\u629E"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px" } }, [
    { key: "auto", label: "\u81EA\u52D5\u7B97\u51FA", desc: `${handicap.hcp}\uFF08${handicap.roundCount}R\uFF09` },
    { key: "manual", label: "\u270F\uFE0F \u624B\u5165\u529B", desc: profileEdit.manualHcp != null ? String(profileEdit.manualHcp) : "\u672A\u8A2D\u5B9A" }
  ].map(({ key, label, desc }) => {
    var _a2;
    const active = ((_a2 = profileEdit.hcpMode) != null ? _a2 : "auto") === key;
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        key,
        onClick: () => setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { hcpMode: key })),
        style: {
          flex: 1,
          padding: "10px 6px",
          borderRadius: "10px",
          cursor: "pointer",
          textAlign: "center",
          border: active ? "2px solid #f59e0b" : "1px solid #e2e8f0",
          background: active ? "rgba(245,158,11,0.08)" : "#f8fafc",
          transition: "all 0.15s"
        }
      },
      /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "700", color: active ? "#d97706" : "#64748b", marginBottom: "2px" } }, label),
      /* @__PURE__ */ React.createElement("div", { style: { fontSize: "16px", fontWeight: "800", color: active ? "#f59e0b" : "#94a3b8" } }, desc)
    );
  })), ((_b = profileEdit.hcpMode) != null ? _b : "auto") === "auto" ? /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#16a34a", marginTop: "6px" } }, "\u2713 \u904E\u53BB\u30E9\u30A6\u30F3\u30C9(", handicap.roundCount, "\u4EF6)\u304B\u3089\u81EA\u52D5\u7B97\u51FA\u3057\u305F ", /* @__PURE__ */ React.createElement("b", null, handicap.hcp), " \u3092\u5206\u6790\u306B\u4F7F\u7528") : /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#d97706", marginTop: "6px" } }, "\u2713 \u4E0B\u8A18\u3067\u8A2D\u5B9A\u3059\u308B\u624B\u5165\u529B\u5024\u3092\u5206\u6790\u306B\u4F7F\u7528")), /* @__PURE__ */ React.createElement("div", { style: { opacity: handicap && ((_c = profileEdit.hcpMode) != null ? _c : "auto") === "auto" ? 0.45 : 1 } }, !handicap && /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginBottom: "8px" } }, "\u30E9\u30A6\u30F3\u30C93\u4EF6\u672A\u6E80\u306E\u5834\u5408\u306B\u5206\u6790\u3067\u4F7F\u7528\u3055\u308C\u307E\u3059"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setProfileEdit((p) => {
        var _a2;
        return __spreadProps(__spreadValues({}, p), { manualHcp: Math.max(0, ((_a2 = p.manualHcp) != null ? _a2 : 20) - 1) });
      }),
      style: { width: "36px", height: "36px", borderRadius: "8px", border: "1px solid #e2e8f0", background: "#f8fafc", color: "#1e293b", cursor: "pointer", fontSize: "18px", fontWeight: "700" }
    },
    "\u2212"
  ), /* @__PURE__ */ React.createElement("span", { style: { minWidth: "48px", textAlign: "center", fontSize: "22px", fontWeight: "800", color: "#f59e0b" } }, (_d = profileEdit.manualHcp) != null ? _d : "\u2212"), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setProfileEdit((p) => {
        var _a2;
        return __spreadProps(__spreadValues({}, p), { manualHcp: Math.min(54, ((_a2 = p.manualHcp) != null ? _a2 : 19) + 1) });
      }),
      style: { width: "36px", height: "36px", borderRadius: "8px", border: "1px solid #e2e8f0", background: "#f8fafc", color: "#1e293b", cursor: "pointer", fontSize: "18px", fontWeight: "700" }
    },
    "\uFF0B"
  ), profileEdit.manualHcp != null && /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { manualHcp: null })),
      style: { padding: "4px 10px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "transparent", color: "#475569", cursor: "pointer", fontSize: "11px" }
    },
    "\u30AF\u30EA\u30A2"
  )))), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u76EE\u6A19\u30CF\u30F3\u30C7\u30A3\u30AD\u30E3\u30C3\u30D7"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setProfileEdit((p) => {
        var _a2;
        return __spreadProps(__spreadValues({}, p), { targetHcp: Math.max(0, ((_a2 = p.targetHcp) != null ? _a2 : 11) - 1) });
      }),
      style: { width: "36px", height: "36px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.15)", background: "#f8fafc", color: "#1e293b", cursor: "pointer", fontSize: "18px", fontWeight: "700" }
    },
    "\u2212"
  ), /* @__PURE__ */ React.createElement("span", { style: { minWidth: "48px", textAlign: "center", fontSize: "22px", fontWeight: "800", color: "#0ea5e9" } }, (_e = profileEdit.targetHcp) != null ? _e : "\u2212"), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setProfileEdit((p) => {
        var _a2;
        return __spreadProps(__spreadValues({}, p), { targetHcp: Math.min(54, ((_a2 = p.targetHcp) != null ? _a2 : 9) + 1) });
      }),
      style: { width: "36px", height: "36px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.15)", background: "#f8fafc", color: "#1e293b", cursor: "pointer", fontSize: "18px", fontWeight: "700" }
    },
    "\uFF0B"
  ), profileEdit.targetHcp != null && /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { targetHcp: null })),
      style: { padding: "4px 10px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "transparent", color: "#475569", cursor: "pointer", fontSize: "11px" }
    },
    "\u30AF\u30EA\u30A2"
  ))), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u98DB\u8DDD\u96E2"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginBottom: "10px" } }, "\u30C6\u30A3\u30B7\u30E7\u30C3\u30C8\u3067\u306E\u307E\u3042\u307E\u3042\u306E\u98DB\u8DDD\u96E2\u3068\u6700\u9AD8\u306E\u98DB\u8DDD\u96E2\u3092\u767B\u9332\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u7C21\u6613\u30E2\u30FC\u30C9\u306E\u5206\u6790\u306B\u4F7F\u7528\u3057\u307E\u3059\u3002"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement(
    DrumPicker,
    {
      value: (_f = profileEdit.driveFrom) != null ? _f : 180,
      min: 100,
      max: 395,
      step: 5,
      onChange: (v) => setProfileEdit((p) => {
        var _a2;
        const to = (_a2 = p.driveTo) != null ? _a2 : 230;
        return __spreadProps(__spreadValues({}, p), { driveFrom: v, driveTo: v >= to ? Math.min(400, v + 5) : to });
      })
    }
  ), /* @__PURE__ */ React.createElement("span", { style: { color: "#94a3b8", fontWeight: "700", fontSize: "16px", marginTop: "16px" } }, "\u301C"), /* @__PURE__ */ React.createElement(
    DrumPicker,
    {
      value: (_g = profileEdit.driveTo) != null ? _g : 230,
      min: 105,
      max: 400,
      step: 5,
      onChange: (v) => setProfileEdit((p) => {
        var _a2;
        const from = (_a2 = p.driveFrom) != null ? _a2 : 180;
        return __spreadProps(__spreadValues({}, p), { driveTo: v, driveFrom: v <= from ? Math.max(100, v - 5) : from });
      })
    }
  ), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "16px", marginLeft: "2px", textAlign: "center" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#94a3b8", fontWeight: "700" } }, "\u5E73\u5747"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "16px", color: "#16a34a", fontWeight: "800", whiteSpace: "nowrap" } }, Math.round((((_h = profileEdit.driveFrom) != null ? _h : 180) + ((_i = profileEdit.driveTo) != null ? _i : 230)) / 2), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", marginLeft: "1px" } }, "\u30E4\u30FC\u30C9")))))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "7px", margin: "0 2px 8px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "4px", height: "15px", background: "linear-gradient(135deg,#f59e0b,#ea580c)", borderRadius: "2px" } }), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "14px", fontWeight: "800", color: "#1e293b", letterSpacing: "0.04em" } }, "\u8A2D\u5B9A")), /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "16px", marginBottom: "18px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "15px", fontWeight: "800", color: "#1e293b", marginBottom: "10px" } }, "\u30AF\u30E9\u30D6\u8A2D\u5B9A"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", color: "#94a3b8" } }, "\u9078\u629E\u4E2D\uFF1A", /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontWeight: "800" } }, savedClubs.length), "\u672C"), savedClubs.length > 0 && /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => {
        setSavedClubs([]);
        try {
          (() => {
            try {
              ScrxStorage.setItem("golf_clubs", "[]");
            } catch (_) {
            }
          })();
        } catch (_) {
        }
      },
      style: { fontSize: "11px", color: "#475569", background: "transparent", border: "none", cursor: "pointer", textDecoration: "underline" }
    },
    "\u3059\u3079\u3066\u30AF\u30EA\u30A2"
  )), savedClubs.length > 0 && /* @__PURE__ */ React.createElement("div", { style: { background: "#f8fafc", borderRadius: "10px", padding: "12px", marginBottom: "12px" } }, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u9078\u629E\u4E2D\u306E\u30AF\u30E9\u30D6\u4E00\u89A7"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "5px", flexWrap: "wrap" } }, savedClubs.map((id) => {
    const c = CLUB_MASTER.find((x) => x.id === id);
    return c ? /* @__PURE__ */ React.createElement("span", { key: id, style: { padding: "3px 9px", borderRadius: "20px", background: "rgba(14,165,233,0.12)", color: "#0ea5e9", fontSize: "12px", fontWeight: "700" } }, c.label) : null;
  }))), CLUB_CATEGORIES.map((cat) => {
    const clubs = CLUB_MASTER.filter((c) => c.category === cat);
    const selectedInCat = clubs.filter((c) => savedClubs.includes(c.id)).length;
    return /* @__PURE__ */ React.createElement("div", { key: cat, style: { background: "#f8fafc", borderRadius: "10px", padding: "12px", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("label", { style: __spreadProps(__spreadValues({}, S.lbl), { margin: 0 }) }, cat), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#475569" } }, selectedInCat, "/", clubs.length)), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } }, clubs.map((c) => {
      const sel = savedClubs.includes(c.id);
      return /* @__PURE__ */ React.createElement(
        "button",
        {
          key: c.id,
          onClick: () => {
            const next = sel ? savedClubs.filter((x) => x !== c.id) : [...savedClubs, c.id];
            setSavedClubs(next);
            (() => {
              try {
                ScrxStorage.setItem("golf_clubs", JSON.stringify(next));
              } catch (_) {
              }
            })();
          },
          style: {
            padding: "7px 11px",
            borderRadius: "8px",
            cursor: "pointer",
            fontSize: "13px",
            fontWeight: "700",
            border: sel ? "2px solid #16a34a" : "1px solid #e2e8f0",
            background: sel ? "rgba(96,165,250,0.18)" : "#f8fafc",
            color: sel ? "#0ea5e9" : "#64748b",
            transition: "all 0.15s"
          }
        },
        c.label
      );
    })));
  }), /* @__PURE__ */ React.createElement("div", { style: { borderTop: "1px solid #f1f5f9", marginTop: "16px", paddingTop: "14px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "15px", fontWeight: "800", color: "#1e293b", marginBottom: "4px" } }, "\u304A\u6C17\u306B\u5165\u308A\u30B4\u30EB\u30D5\u5834\uFF08\u6700\u59275\u4EF6\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginBottom: "10px" } }, "\u30E9\u30A6\u30F3\u30C9\u8A2D\u5B9A\u306E\u300C\u304A\u6C17\u306B\u5165\u308A\u300D\u30BF\u30D6\u306B\u8868\u793A\u3055\u308C\u307E\u3059"), (profileEdit.favoriteVenues || []).length === 0 ? /* @__PURE__ */ React.createElement("div", { style: { padding: "12px", borderRadius: "10px", border: "1px dashed #e2e8f0", textAlign: "center", color: "#94a3b8", fontSize: "12px" } }, "\u672A\u767B\u9332\u3067\u3059") : /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "6px", marginBottom: "10px" } }, (profileEdit.favoriteVenues || []).map((vid, idx) => {
    const v = VENUES.find((x) => x.id === vid);
    if (!v) return null;
    return /* @__PURE__ */ React.createElement("div", { key: vid, style: { display: "flex", alignItems: "center", gap: "8px", padding: "9px 12px", borderRadius: "9px", background: "#f8fafc", border: "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#f59e0b", minWidth: "16px" } }, "\u2605"), /* @__PURE__ */ React.createElement("span", { style: { flex: 1, fontSize: "13px", color: "#1e293b", fontWeight: "500" } }, v.name), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "4px" } }, idx > 0 && /* @__PURE__ */ React.createElement("button", { onClick: () => {
      const arr = [...profileEdit.favoriteVenues || []];
      [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
      setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { favoriteVenues: arr }));
    }, style: { padding: "3px 8px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "#ffffff", color: "#64748b", cursor: "pointer", fontSize: "12px" } }, "\u2191"), idx < (profileEdit.favoriteVenues || []).length - 1 && /* @__PURE__ */ React.createElement("button", { onClick: () => {
      const arr = [...profileEdit.favoriteVenues || []];
      [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
      setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { favoriteVenues: arr }));
    }, style: { padding: "3px 8px", borderRadius: "6px", border: "1px solid #e2e8f0", background: "#ffffff", color: "#64748b", cursor: "pointer", fontSize: "12px" } }, "\u2193"), /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { favoriteVenues: (p.favoriteVenues || []).filter((x) => x !== vid) })),
        style: { padding: "3px 8px", borderRadius: "6px", border: "1px solid rgba(220,38,38,0.25)", background: "rgba(220,38,38,0.05)", color: "#dc2626", cursor: "pointer", fontSize: "12px", fontWeight: "700" }
      },
      "\u2715"
    )));
  })), (profileEdit.favoriteVenues || []).length < 5 && (() => {
    const venueRow = (v) => {
      if (/^[A-Za-z0-9]/.test(v.name)) return 10;
      const norm = {
        \u30AC: "\u30AB",
        \u30AE: "\u30AD",
        \u30B0: "\u30AF",
        \u30B2: "\u30B1",
        \u30B4: "\u30B3",
        \u30B6: "\u30B5",
        \u30B8: "\u30B7",
        \u30BA: "\u30B9",
        \u30BC: "\u30BB",
        \u30BE: "\u30BD",
        \u30C0: "\u30BF",
        \u30C2: "\u30C1",
        \u30C5: "\u30C4",
        \u30C7: "\u30C6",
        \u30C9: "\u30C8",
        \u30D0: "\u30CF",
        \u30D3: "\u30D2",
        \u30D6: "\u30D5",
        \u30D9: "\u30D8",
        \u30DC: "\u30DB",
        \u30D1: "\u30CF",
        \u30D4: "\u30D2",
        \u30D7: "\u30D5",
        \u30DA: "\u30D8",
        \u30DD: "\u30DB",
        \u30A1: "\u30A2",
        \u30A3: "\u30A4",
        \u30A5: "\u30A6",
        \u30A7: "\u30A8",
        \u30A9: "\u30AA",
        \u30F4: "\u30A6",
        \u30F5: "\u30AB",
        \u30F6: "\u30B1",
        \u30C3: "\u30C4",
        \u30E3: "\u30E4",
        \u30E5: "\u30E6",
        \u30E7: "\u30E8",
        \u30EE: "\u30EF"
      };
      const map = {
        \u30A2: 0,
        \u30A4: 0,
        \u30A6: 0,
        \u30A8: 0,
        \u30AA: 0,
        \u30AB: 1,
        \u30AD: 1,
        \u30AF: 1,
        \u30B1: 1,
        \u30B3: 1,
        \u30B5: 2,
        \u30B7: 2,
        \u30B9: 2,
        \u30BB: 2,
        \u30BD: 2,
        \u30BF: 3,
        \u30C1: 3,
        \u30C4: 3,
        \u30C6: 3,
        \u30C8: 3,
        \u30CA: 4,
        \u30CB: 4,
        \u30CC: 4,
        \u30CD: 4,
        \u30CE: 4,
        \u30CF: 5,
        \u30D2: 5,
        \u30D5: 5,
        \u30D8: 5,
        \u30DB: 5,
        \u30DE: 6,
        \u30DF: 6,
        \u30E0: 6,
        \u30E1: 6,
        \u30E2: 6,
        \u30E4: 7,
        \u30E6: 7,
        \u30E8: 7,
        \u30E9: 8,
        \u30EA: 8,
        \u30EB: 8,
        \u30EC: 8,
        \u30ED: 8,
        \u30EF: 9,
        \u30F2: 9,
        \u30F3: 9
      };
      const c = norm[v.reading[0]] || v.reading[0];
      return map[c] !== void 0 ? map[c] : 10;
    };
    const sorted = [...VENUES].filter((v) => !(profileEdit.favoriteVenues || []).includes(v.id)).sort((a, b) => {
      const ra = venueRow(a), rb = venueRow(b);
      if (ra !== rb) return ra - rb;
      return ra === 10 ? a.name.localeCompare(b.name) : a.reading.localeCompare(b.reading);
    });
    return /* @__PURE__ */ React.createElement("div", { style: { maxHeight: "180px", overflowY: "auto", WebkitOverflowScrolling: "touch", border: "1px solid #e2e8f0", borderRadius: "10px", background: "#ffffff" } }, sorted.map((v, i) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: v.id,
        onClick: () => setProfileEdit((p) => __spreadProps(__spreadValues({}, p), { favoriteVenues: [...p.favoriteVenues || [], v.id] })),
        style: {
          width: "100%",
          textAlign: "left",
          padding: "9px 12px",
          background: "transparent",
          border: "none",
          borderBottom: i < sorted.length - 1 ? "1px solid #f1f5f9" : "none",
          cursor: "pointer",
          fontSize: "13px",
          color: "#1e293b",
          display: "flex",
          alignItems: "center",
          gap: "8px",
          WebkitTapHighlightColor: "transparent"
        }
      },
      /* @__PURE__ */ React.createElement("span", { style: { color: "#16a34a", fontSize: "13px", fontWeight: "700" } }, "\uFF0B"),
      v.name
    )));
  })())), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "7px", margin: "0 2px 8px" } }, /* @__PURE__ */ React.createElement("span", { style: { width: "4px", height: "15px", background: "linear-gradient(135deg,#f59e0b,#ea580c)", borderRadius: "2px" } }), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "14px", fontWeight: "800", color: "#1e293b", letterSpacing: "0.04em" } }, "\u30C7\u30FC\u30BF")), /* @__PURE__ */ React.createElement("div", { style: { background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "16px", marginBottom: "18px" } }, /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "18px" } }, /* @__PURE__ */ React.createElement("input", { ref: ocrFileRef, type: "file", accept: "image/*", style: { display: "none" }, onChange: ocrHandleFile }), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: ocrOpenPicker,
      style: { display: "flex", alignItems: "center", gap: "12px", width: "100%", textAlign: "left", background: "#ffffff", border: "1.5px solid rgba(14,165,233,0.30)", borderRadius: "12px", padding: "13px", cursor: "pointer" }
    },
    /* @__PURE__ */ React.createElement("span", { style: { flex: 1 } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "14px", fontWeight: "700", display: "block", color: "#1e293b" } }, "\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\uFF08GORA/GDO\uFF09\u753B\u50CF\u304B\u3089\u767B\u9332"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11.5px", color: "#64748b" } }, "\u30B9\u30B3\u30A2\u30AB\u30FC\u30C9\u306E\u5199\u771F\u304B\u3089\u53D6\u308A\u8FBC\u307F\uFF08\u7C21\u6613\u30E2\u30FC\u30C9\uFF09")),
    /* @__PURE__ */ React.createElement("span", { style: { color: "#0ea5e9", fontWeight: "800", fontSize: "18px" } }, "\u203A")
  ), /* @__PURE__ */ React.createElement("div", { style: { border: "1px solid #ef4444", background: "rgba(239,68,68,0.06)", borderRadius: "8px", padding: "8px 10px", marginTop: "8px", fontSize: "10px", color: "#b91c1c", lineHeight: 1.65 } }, "\u203B\u672C\u30A2\u30D7\u30EA\u306E\u30C6\u30AD\u30B9\u30C8\u62BD\u51FA\uFF08OCR\uFF09\u6A5F\u80FD\u306F\u6280\u8853\u7684\u306A\u5236\u9650\u306B\u3088\u308A\u8AA4\u8A8D\u8B58\u304C\u767A\u751F\u3059\u308B\u5834\u5408\u304C\u3042\u308A\u307E\u3059\u3002\u51FA\u529B\u3055\u308C\u305F\u5185\u5BB9\u306B\u3064\u3044\u3066\u306F\u5FC5\u305A\u30E6\u30FC\u30B6\u30FC\u69D8\u306B\u3066\u6700\u7D42\u78BA\u8A8D\u306E\u4E0A\u3001\u767B\u9332\u3092\u884C\u3063\u3066\u304F\u3060\u3055\u3044\u3002")), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "28px", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => setDataMgmtOpen((o) => !o),
      "aria-expanded": dataMgmtOpen,
      style: {
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        background: "#ffffff",
        border: "1px solid #e2e8f0",
        borderRadius: "12px",
        padding: "14px 16px",
        cursor: "pointer",
        textAlign: "left",
        boxShadow: "0 1px 3px rgba(0,0,0,0.05)"
      }
    },
    /* @__PURE__ */ React.createElement("span", { style: { display: "flex", flexDirection: "column", gap: "2px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "18px", fontWeight: "800", color: "#1e293b" } }, "\u30B9\u30B3\u30A2\u30C7\u30FC\u30BF\u7BA1\u7406"), /* @__PURE__ */ React.createElement("span", { style: { color: "#64748b", fontSize: "11px" } }, "\u30C7\u30FC\u30BF\u306E\u66F8\u304D\u51FA\u3057\u30FB\u30A4\u30F3\u30DD\u30FC\u30C8\uFF08\u5FA9\u5143\uFF09\u203B\u6A5F\u7A2E\u5909\u66F4\u6642\u306E\u30C7\u30FC\u30BF\u5F15\u304D\u7D99\u304E\u306B\u4F7F\u7528")),
    /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true", style: {
      color: "#64748b",
      fontSize: "13px",
      fontWeight: "700",
      marginLeft: "10px",
      flexShrink: 0,
      transform: dataMgmtOpen ? "rotate(90deg)" : "rotate(0deg)",
      transition: "transform 0.18s ease"
    } }, "\u25B6")
  )), /* @__PURE__ */ React.createElement("div", { style: { background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.30)", borderRadius: "10px", padding: "10px 12px", marginBottom: "10px", fontSize: "11px", color: "#b45309", lineHeight: 1.6 } }, "\u26A0 \u30C7\u30FC\u30BF\u306F\u3053\u306E\u7AEF\u672B\u5185\u306B\u4FDD\u5B58\u3055\u308C\u3001\u30AF\u30E9\u30A6\u30C9\u306B\u306F\u4FDD\u5B58\u3055\u308C\u307E\u305B\u3093\u3002\u6A5F\u7A2E\u5909\u66F4\u3084\u30D6\u30E9\u30A6\u30B6\u306E\u30C7\u30FC\u30BF\u524A\u9664\u3067\u6D88\u3048\u308B\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002", /* @__PURE__ */ React.createElement("b", null, "\u6A5F\u7A2E\u5909\u66F4\u6642\u306F\u3053\u3053\u3067\u66F8\u304D\u51FA\u3057\uFF08\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\uFF09\u2192\u65B0\u3057\u3044\u7AEF\u672B\u3067\u30A4\u30F3\u30DD\u30FC\u30C8\uFF08\u5FA9\u5143\uFF09"), "\u3057\u3066\u304F\u3060\u3055\u3044\u3002"), dataMgmtOpen && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", { style: { color: "#475569", fontSize: "12px", marginBottom: "8px" } }, "\u30A2\u30D7\u30EA\u66F4\u65B0\u6642\u306F\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\u3092\u53D6\u3063\u3066\u304B\u3089\u3001\u30A4\u30F3\u30DD\u30FC\u30C8\u3067\u5FA9\u5143\u3057\u3066\u304F\u3060\u3055\u3044"), /* @__PURE__ */ React.createElement("div", { style: S.card() }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#1e293b", marginBottom: "4px" } }, "\u30C7\u30FC\u30BF\u66F8\u304D\u51FA\u3057"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginBottom: "12px", lineHeight: 1.6 } }, "\u30E9\u30A6\u30F3\u30C9\u30C7\u30FC\u30BF\u3092JSON\u3068\u3057\u3066\u8868\u793A\u3057\u307E\u3059\u3002\u30B3\u30D4\u30FC\u3057\u3066\u30C6\u30B9\u30C8\u30C7\u30FC\u30BF\u6295\u5165\u30C4\u30FC\u30EB\u306B\u8CBC\u308A\u4ED8\u3051\u3066\u304F\u3060\u3055\u3044\u3002"), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: handleExport,
      style: __spreadProps(__spreadValues({}, S.btn("primary")), { width: "100%", fontSize: "13px", padding: "12px" })
    },
    "JSON\u3092\u8868\u793A\u3059\u308B\uFF08",
    rounds.length,
    "\u4EF6\uFF09"
  )), /* @__PURE__ */ React.createElement("div", { style: S.card() }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#1e293b", marginBottom: "4px" } }, "\u30A4\u30F3\u30DD\u30FC\u30C8\uFF08\u5FA9\u5143\u30FB\u30C6\u30B9\u30C8\u30C7\u30FC\u30BF\u8AAD\u307F\u8FBC\u307F\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginBottom: "12px", lineHeight: 1.6 } }, "\u30C6\u30B9\u30C8\u30C7\u30FC\u30BF\u6295\u5165\u30C4\u30FC\u30EB\u3067\u751F\u6210\u3057\u305FJSON\u3092\u8CBC\u308A\u4ED8\u3051\u308B\u304B\u3001\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\u30D5\u30A1\u30A4\u30EB\u3092\u9078\u629E\u3057\u3066\u304F\u3060\u3055\u3044\u3002"), /* @__PURE__ */ React.createElement(
    "textarea",
    {
      value: pasteImportText,
      onChange: (e) => setPasteImportText(e.target.value),
      placeholder: "\u30C6\u30B9\u30C8\u30C7\u30FC\u30BF\u6295\u5165\u30C4\u30FC\u30EB\u306E\u6700\u7D42JSON\u3092\u3053\u3053\u306B\u8CBC\u308A\u4ED8\u3051...",
      style: {
        width: "100%",
        height: "80px",
        background: "rgba(0,0,0,0.4)",
        border: "1px solid rgba(96,165,250,0.25)",
        borderRadius: "8px",
        color: "#94a3b8",
        fontSize: "10px",
        padding: "8px",
        resize: "none",
        boxSizing: "border-box",
        fontFamily: "monospace",
        marginBottom: "8px"
      }
    }
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: handlePasteImport,
      disabled: !pasteImportText.trim(),
      style: __spreadProps(__spreadValues({}, S.btn("primary")), {
        width: "100%",
        fontSize: "13px",
        padding: "11px",
        marginBottom: "10px",
        opacity: pasteImportText.trim() ? 1 : 0.4,
        cursor: pasteImportText.trim() ? "pointer" : "not-allowed"
      })
    },
    "\u8CBC\u308A\u4ED8\u3051\u305FJSON\u3092\u8AAD\u307F\u8FBC\u3080"
  ), /* @__PURE__ */ React.createElement("label", { style: {
    display: "block",
    textAlign: "center",
    padding: "10px",
    background: "rgba(96,165,250,0.07)",
    border: "1px dashed rgba(96,165,250,0.25)",
    borderRadius: "8px",
    color: "#475569",
    fontWeight: "700",
    fontSize: "12px",
    cursor: "pointer"
  } }, "\u307E\u305F\u306F\u30D5\u30A1\u30A4\u30EB\u3092\u9078\u629E\u3057\u3066\u30A4\u30F3\u30DD\u30FC\u30C8", /* @__PURE__ */ React.createElement("input", { type: "file", accept: ".json", onChange: handleImport, style: { display: "none" } })), importMsg && /* @__PURE__ */ React.createElement("div", { style: {
    marginTop: "10px",
    padding: "10px 12px",
    borderRadius: "8px",
    fontSize: "12px",
    fontWeight: "700",
    background: importMsg.type === "ok" ? "rgba(22,163,74,0.12)" : "rgba(239,68,68,0.15)",
    color: importMsg.type === "ok" ? "#16a34a" : "#dc2626",
    border: `1px solid ${importMsg.type === "ok" ? "rgba(52,211,153,0.3)" : "rgba(239,68,68,0.3)"}`
  } }, importMsg.type === "ok" ? "\u2705 " : "\u274C ", importMsg.text)), /* @__PURE__ */ React.createElement("div", { style: S.card() }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#1e293b", marginBottom: "4px" } }, "\u524A\u9664\u3057\u305F\u30E9\u30A6\u30F3\u30C9\u306E\u5FA9\u5143"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginBottom: "10px", lineHeight: 1.6 } }, "\u524A\u9664\u3057\u305F\u30E9\u30A6\u30F3\u30C9\u3092\u6700\u65B05\u4EF6\u307E\u3067\u4E00\u6642\u4FDD\u7BA1\u3057\u3066\u3044\u307E\u3059\u3002\u300C\u5FA9\u5143\u300D\u3067\u4E00\u89A7\u306B\u623B\u305B\u307E\u3059\u3002"), trash.length === 0 ? /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#94a3b8" } }, "\u524A\u9664\u3055\u308C\u305F\u30E9\u30A6\u30F3\u30C9\u306F\u3042\u308A\u307E\u305B\u3093") : trash.map((t, i) => {
    const tr = t.round || {};
    const tTotal = (() => {
      try {
        const v = Object.values(tr.simpleHoleData || {}).reduce((a, h) => a + (h.score || 0), 0);
        return v > 0 ? v : null;
      } catch (_) {
        return null;
      }
    })();
    return /* @__PURE__ */ React.createElement("div", { key: String(tr.id || "t") + "_" + i, style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", padding: "8px 0", borderBottom: i < trash.length - 1 ? "1px solid #f1f5f9" : "none" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#475569", minWidth: 0 } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: "700", color: "#1e293b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, tr.course || "\uFF08\u30B3\u30FC\u30B9\u4E0D\u660E\uFF09"), /* @__PURE__ */ React.createElement("div", null, tr.date || "-", tTotal ? "\u3000\u30B9\u30B3\u30A2 " + tTotal : "")), /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: () => restoreFromTrash(i),
        style: { flexShrink: 0, padding: "7px 16px", borderRadius: "8px", border: "1px solid rgba(22,163,74,0.4)", background: "rgba(22,163,74,0.08)", color: "#16a34a", fontSize: "11px", fontWeight: "700", cursor: "pointer" }
      },
      "\u5FA9\u5143"
    ));
  })), /* @__PURE__ */ React.createElement("div", { style: S.card() }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#1e293b", marginBottom: "4px" } }, "\u81EA\u52D5\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\uFF08\u6700\u59272\u4E16\u4EE3\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginBottom: "8px", lineHeight: 1.6 } }, "\u30E9\u30A6\u30F3\u30C9\u3092\u8A18\u9332\u30FB\u4FEE\u6B63\u3059\u308B\u305F\u3073\u306B\u81EA\u52D5\u4FDD\u5B58\u3057\u307E\u3059\u3002\u65E5\u4ED8\u3054\u3068\u306B\u6700\u59272\u4E16\u4EE3\u307E\u3067\u6B8B\u308A\u307E\u3059\u3002"), (() => {
    const _tick = cleanupTick;
    const kb = storageUsageKB();
    if (kb == null) return null;
    const quota = storageQuotaKB();
    const pct = Math.min(100, Math.round(kb / quota * 100));
    const lvl = pct >= 90 ? { c: "#dc2626", t: "\u7A7A\u304D\u5BB9\u91CF\u304C\u308F\u305A\u304B\u3067\u3059\u3002\u53E4\u3044\u30E9\u30A6\u30F3\u30C9\u306E\u6574\u7406\u3084\u30C7\u30FC\u30BF\u66F8\u304D\u51FA\u3057\u3092\u304A\u3059\u3059\u3081\u3057\u307E\u3059" } : pct >= 70 ? { c: "#b45309", t: "\u4FDD\u5B58\u5BB9\u91CF\u304C\u5897\u3048\u3066\u3044\u307E\u3059\u3002\u3068\u304D\u3069\u304D\u30C7\u30FC\u30BF\u3092\u66F8\u304D\u51FA\u3057\u3066\u304F\u3060\u3055\u3044" } : { c: "#64748b", t: "" };
    return /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#94a3b8", fontWeight: "700" } }, "\u4FDD\u5B58\u5BB9\u91CF"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: lvl.c, fontWeight: "800" } }, kb.toLocaleString(), " KB / \u7D04", quota.toLocaleString(), " KB\uFF08", pct, "%\uFF09")), /* @__PURE__ */ React.createElement("div", { style: { height: "5px", background: "#f1f5f9", borderRadius: "3px", overflow: "hidden" } }, /* @__PURE__ */ React.createElement("div", { style: { width: pct + "%", height: "100%", background: lvl.c === "#64748b" ? "#94a3b8" : lvl.c, borderRadius: "3px" } })), lvl.t && /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: lvl.c, marginTop: "4px", lineHeight: 1.5 } }, lvl.t), cleanableKB() > 0 && /* @__PURE__ */ React.createElement(
      "button",
      {
        onClick: runCleanup,
        style: __spreadProps(__spreadValues({}, S.btn("secondary")), { width: "100%", fontSize: "11px", padding: "8px", marginTop: "8px" })
      },
      "\u4F7F\u3044\u7D42\u308F\u3063\u305F\u4E00\u6642\u30C7\u30FC\u30BF\u3092\u524A\u9664\uFF08\u7D04",
      cleanableKB().toLocaleString(),
      " KB\uFF09"
    ));
  })(), backupGens && backupGens.length > 0 ? backupGens.map((bk, i) => /* @__PURE__ */ React.createElement("div", { key: bk.date + "_" + i, style: { display: "flex", alignItems: "center", gap: "8px", padding: "8px 0", borderTop: i === 0 ? "none" : "1px solid #e2e8f0" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "11px", color: "#475569", fontWeight: "700", flex: 1, minWidth: 0 } }, bk.date.replace(/^\d+\/0?(\d+)\/0?(\d+)$/, "$1/$2"), "\uFF08", bk.rounds.length, "\u4EF6\uFF09", i === 0 ? "  \u6700\u65B0" : ""), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: () => restoreFromDailyBackup(bk),
      style: __spreadProps(__spreadValues({}, S.btn("secondary")), { fontSize: "11px", padding: "7px 12px", flexShrink: 0 })
    },
    "\u5FA9\u5143"
  ))) : /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#94a3b8" } }, "\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\u306F\u307E\u3060\u3042\u308A\u307E\u305B\u3093")), readLastCurrentRound() && /* @__PURE__ */ React.createElement("div", { style: S.card() }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "800", color: "#b45309", marginBottom: "4px" } }, "\u4E2D\u65AD\u3055\u308C\u305F\u8A18\u9332\u304C\u3042\u308A\u307E\u3059"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#64748b", marginBottom: "10px", lineHeight: 1.6 } }, (() => {
    const p = readLastCurrentRound();
    return (p.currentRound.course || "\u8A18\u9332") + "\uFF08" + (p.currentRound.date || "") + "\uFF09";
  })(), "\uFF1A\u5B8C\u4E86\u524D\u306B\u4E2D\u65AD\u3055\u308C\u305F\u5165\u529B\u4E2D\u30C7\u30FC\u30BF\u3092\u5FA9\u5143\u3067\u304D\u307E\u3059\u3002"), /* @__PURE__ */ React.createElement(
    "button",
    {
      onClick: restoreLastCurrentRound,
      style: __spreadProps(__spreadValues({}, S.btn("secondary")), { width: "100%", fontSize: "12px", padding: "10px" })
    },
    "\u5165\u529B\u4E2D\u30C7\u30FC\u30BF\u3092\u5FA9\u5143"
  )))), /* @__PURE__ */ React.createElement("div", { style: { height: "76px" } }), /* @__PURE__ */ React.createElement("div", { style: {
    position: "fixed",
    bottom: 0,
    left: "50%",
    transform: "translateX(-50%)",
    width: "100%",
    maxWidth: "480px",
    boxSizing: "border-box",
    background: "#ffffff",
    borderTop: "1px solid #e2e8f0",
    padding: "12px 16px calc(12px + env(safe-area-inset-bottom))",
    boxShadow: "0 -2px 10px rgba(0,0,0,0.08)",
    zIndex: 90
  } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      style: __spreadProps(__spreadValues({}, S.btn("primary")), { width: "100%", padding: "14px", fontSize: "14px" }),
      onClick: () => {
        if (currentRound) {
          window.alert("\u8A18\u9332\u4E2D\u306F\u30DE\u30A4\u30DA\u30FC\u30B8\u3092\u5909\u66F4\u3067\u304D\u307E\u305B\u3093\u3002\n\u30E9\u30A6\u30F3\u30C9\u7D42\u4E86\u5F8C\u306B\u5909\u66F4\u3057\u3066\u304F\u3060\u3055\u3044\u3002");
          return;
        }
        saveProfile(profileEdit);
        showToast("\u30DE\u30A4\u30DA\u30FC\u30B8\u3092\u4FDD\u5B58\u3057\u307E\u3057\u305F\uFF01", "basic10");
        setView("home");
      }
    },
    "\u2705 \u4FDD\u5B58\u3059\u308B"
  )))), showRoundSettings && currentRound && rsDraft && (() => {
    const rsVenue = VENUES.find((v) => v.id === currentRound.venueId);
    if (!rsVenue) return null;
    const rsBtn = (sel) => ({ flex: 1, minWidth: "80px", padding: "12px", borderRadius: "9px", border: sel ? "2px solid #16a34a" : "1px solid #e2e8f0", background: sel ? "rgba(22,163,74,0.10)" : "#f8fafc", cursor: "pointer", fontWeight: "700", fontSize: "12px", color: "#1e293b" });
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { onClick: () => setShowRoundSettings(false), style: { position: "fixed", inset: 0, background: "rgba(15,23,42,0.30)", zIndex: 190 } }), /* @__PURE__ */ React.createElement("div", { style: { position: "fixed", left: 0, right: 0, bottom: 0, background: "#ffffff", borderRadius: "18px 18px 0 0", padding: "18px 16px calc(env(safe-area-inset-bottom) + 24px)", zIndex: 200, maxWidth: "480px", margin: "0 auto", boxShadow: "0 -6px 24px rgba(0,0,0,0.18)", maxHeight: "80vh", overflowY: "auto" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "13px", fontWeight: "800", color: "#1e293b", marginBottom: "4px" } }, "\u30E9\u30A6\u30F3\u30C9\u8A2D\u5B9A\u306E\u5909\u66F4"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#94a3b8", marginBottom: "12px" } }, "\u5165\u529B\u6E08\u307F\u30B9\u30B3\u30A2\u306F\u4FDD\u6301\u3055\u308C\u307E\u3059\u3002\u30B3\u30FC\u30B9\u5909\u66F4\u6642\u306F\u30D1\u30FC\u30FB\u8DDD\u96E2\u3092\u65B0\u30B3\u30FC\u30B9\u3067\u518D\u69CB\u7BC9\u3057\u307E\u3059\u3002"), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u524D\u534A\u30B3\u30FC\u30B9"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" } }, rsVenue.subCourses.map((sc) => /* @__PURE__ */ React.createElement("button", { key: sc.name, onClick: () => setRsDraft((p) => __spreadProps(__spreadValues({}, p), { frontCourse: sc.name })), style: rsBtn(rsDraft.frontCourse === sc.name) }, sc.name))), currentRound.backCourse != null ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u5F8C\u534A\u30B3\u30FC\u30B9"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" } }, rsVenue.subCourses.map((sc) => /* @__PURE__ */ React.createElement("button", { key: sc.name, onClick: () => setRsDraft((p) => __spreadProps(__spreadValues({}, p), { backCourse: sc.name })), style: rsBtn(rsDraft.backCourse === sc.name) }, sc.name)))) : /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#94a3b8", marginBottom: "14px" } }, "9H\u30E9\u30A6\u30F3\u30C9\u306E\u305F\u3081\u5F8C\u534A\u30B3\u30FC\u30B9\u306F\u3042\u308A\u307E\u305B\u3093"), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30B0\u30EA\u30FC\u30F3"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" } }, rsVenue.greens.map((g) => /* @__PURE__ */ React.createElement("button", { key: g.id, onClick: () => setRsDraft((p) => __spreadProps(__spreadValues({}, p), { green: g.id })), style: rsBtn(rsDraft.green === g.id) }, g.label))), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u30C6\u30A3\u30FC"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" } }, rsVenue.tees.map((t) => /* @__PURE__ */ React.createElement("button", { key: t.id, onClick: () => setRsDraft((p) => __spreadProps(__spreadValues({}, p), { tee: t.id })), style: rsBtn(rsDraft.tee === t.id) }, t.label))), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u5929\u6C17"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px", marginBottom: "14px" } }, [{ id: "sunny", label: "\u2600\uFE0F \u6674\u308C" }, { id: "cloudy", label: "\u2601\uFE0F \u66C7\u308A" }, { id: "rainy", label: "\u{1F327}\uFE0F \u96E8" }, { id: "snowy", label: "\u2744\uFE0F \u96EA" }].map((w) => /* @__PURE__ */ React.createElement("button", { key: w.id, onClick: () => setRsDraft((p) => __spreadProps(__spreadValues({}, p), { weather: w.id })), style: __spreadProps(__spreadValues({}, rsBtn(rsDraft.weather === w.id)), { minWidth: 0, padding: "10px 4px", fontSize: "12px" }) }, w.label))), /* @__PURE__ */ React.createElement("label", { style: S.lbl }, "\u98A8\u306E\u5F37\u3055"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "5px", marginBottom: "18px" } }, [{ val: 0, sub: "0\u301C1" }, { val: 1, sub: "1\u301C3" }, { val: 2, sub: "3\u301C5" }, { val: 3, sub: "5\u301C8" }, { val: 4, sub: "8\u301C12" }, { val: 5, sub: "12\u301C" }].map((w) => /* @__PURE__ */ React.createElement("button", { key: w.val, onClick: () => setRsDraft((p) => __spreadProps(__spreadValues({}, p), { wind: w.val })), style: __spreadProps(__spreadValues({}, rsBtn(rsDraft.wind === w.val)), { minWidth: 0, padding: "8px 2px", display: "flex", flexDirection: "column", alignItems: "center", gap: "1px" }) }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", fontWeight: "700" } }, w.val), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "9px", fontWeight: "600", opacity: 0.75, whiteSpace: "nowrap" } }, w.sub, "m/s")))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px" } }, /* @__PURE__ */ React.createElement("button", { onClick: () => setShowRoundSettings(false), style: { flex: 1, padding: "12px", borderRadius: "9px", border: "1px solid #e2e8f0", background: "#f1f5f9", color: "#475569", fontWeight: "700", fontSize: "13px", cursor: "pointer" } }, "\u30AD\u30E3\u30F3\u30BB\u30EB"), /* @__PURE__ */ React.createElement("button", { onClick: applyRoundSettings, style: { flex: 1, padding: "12px", borderRadius: "9px", border: "none", background: "linear-gradient(135deg,#34d399,#60a5fa)", color: "#f8fafc", fontWeight: "700", fontSize: "13px", cursor: "pointer" } }, "\u5909\u66F4\u3092\u4FDD\u5B58"))));
  })(), showShotForm && currentCatDef && (() => {
    const teeVenue = (currentRound == null ? void 0 : currentRound.venueId) ? VENUES.find((v) => v.id === currentRound.venueId) : null;
    const teeAllH = teeVenue ? getRoundHoles(currentRound) : [];
    const teeHInfo = teeAllH[currentHole - 1];
    const teeAutoY = teeVenue && teeHInfo ? teeVenue.getYardage(teeHInfo, currentRound.green, currentRound.tee) : null;
    const teeDisplayY = teeDistOverride != null ? teeDistOverride : teeAutoY;
    const approachMax = teeAutoY != null ? teeAutoY : 300;
    const clubSet = savedClubs.length > 0 ? savedClubs : null;
    const filteredClubs = CLUB_MASTER.filter((c) => {
      if (currentCategory === "putt") return false;
      return !clubSet || clubSet.includes(c.id);
    });
    const badSubOpts = BAD_SUB_OPTIONS[currentCategory] || BAD_SUB_OPTIONS.approach;
    return /* @__PURE__ */ React.createElement("div", { style: S.modal, onClick: (e) => {
      if (e.target !== e.currentTarget) return;
      if (!calcOpen) {
        if (hd._edit) cancelShotEdit();
        else setShowShotForm(false);
      }
    } }, /* @__PURE__ */ React.createElement("style", null, SLIDER_CSS), /* @__PURE__ */ React.createElement("div", { style: __spreadProps(__spreadValues({}, S.modalBox), {
      padding: 0,
      display: "flex",
      flexDirection: "column",
      maxHeight: "calc(100vh - 60px)",
      overflowY: "hidden"
    }) }, /* @__PURE__ */ React.createElement("div", { style: { padding: "14px 16px 10px", borderBottom: "1px solid #e2e8f0", flexShrink: 0 } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "2px" } }, /* @__PURE__ */ React.createElement("h3", { style: { fontWeight: "800", fontSize: "15px", margin: 0 } }, getDisplayHoleNum(currentHole), "\u756A\u30DB\u30FC\u30EB\uFF08Par", par, "\uFF09"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px" } }, (() => {
      const ep = hd.extraPenalty || 0;
      return /* @__PURE__ */ React.createElement(
        "button",
        {
          style: {
            border: "none",
            borderRadius: "8px",
            padding: "5px 8px",
            fontSize: "11px",
            fontWeight: "700",
            cursor: "pointer",
            whiteSpace: "nowrap",
            background: ep > 0 ? "#b91c1c" : "#fee2e2",
            color: ep > 0 ? "#ffffff" : "#b91c1c"
          },
          onClick: () => {
            setExtraPenaltyDraft(hd.extraPenalty || 0);
            setShowExtraPenaltyModal(true);
          },
          title: "\u305D\u306E\u4ED6\u30DA\u30CA\u30EB\u30C6\u30A3\u3092\u52A0\u7B97"
        },
        "\u26A0\uFE0F ",
        ep > 0 ? `+${ep}` : "+\u30DA\u30CA"
      );
    })(), hd._edit ? /* @__PURE__ */ React.createElement("button", { style: __spreadProps(__spreadValues({}, S.btn("ghost")), { color: "#d97706", fontWeight: "700" }), onClick: cancelShotEdit }, "\u4FEE\u6B63\u3092\u53D6\u308A\u6D88\u3059") : hd.shots.length === 0 ? /* @__PURE__ */ React.createElement("button", { style: S.btn("ghost"), onClick: () => setShowShotForm(false) }, "\u30AD\u30E3\u30F3\u30BB\u30EB") : /* @__PURE__ */ React.createElement("button", { style: S.btn("ghost"), onClick: () => {
      undoLastShot();
    } }, "\u623B\u308B"))), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", color: "#fbbf24", fontWeight: "600" } }, totalStrokes + 1, "\u6253\u76EE \u2014 ", currentCatDef.label, hd._edit && /* @__PURE__ */ React.createElement("span", { style: { marginLeft: "6px", fontSize: "10px", fontWeight: "800", color: "#d97706", background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.35)", borderRadius: "4px", padding: "1px 6px" } }, "\u4FEE\u6B63\u4E2D"))), /* @__PURE__ */ React.createElement("div", { style: { flex: 1, overflowY: "auto", padding: "12px 16px 8px" } }, /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "700", color: "#94a3b8", marginBottom: "7px" } }, "\u6B8B\u308A\u8DDD\u96E2 ", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#f87171", fontWeight: "700", background: "rgba(239,68,68,0.1)", padding: "1px 5px", borderRadius: "4px", marginLeft: "4px" } }, "\u5FC5\u9808")), currentCategory === "tee" ? (
      /* ティ：電卓入力（自動取得＋上書き可） */
      /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement(
        "div",
        {
          onClick: () => {
            if (!calcOpen) {
              setCalcInput("");
              setCalcOpen(true);
            }
          },
          style: {
            background: calcOpen ? "rgba(96,165,250,0.15)" : "rgba(96,165,250,0.08)",
            border: calcOpen ? "1px solid rgba(96,165,250,0.6)" : "1px solid rgba(96,165,250,0.25)",
            borderRadius: "10px",
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            cursor: calcOpen ? "default" : "pointer",
            marginBottom: calcOpen ? "10px" : 0,
            transition: "all .15s"
          }
        },
        /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#475569", fontWeight: "600", marginBottom: "1px" } }, calcOpen ? "\u5165\u529B \u2192 \u2713\u78BA\u5B9A / \u2715\u30AD\u30E3\u30F3\u30BB\u30EB" : teeDistOverride ? "\u624B\u52D5\u5165\u529B\u6E08\u307F \u270F\uFE0F" : "\u81EA\u52D5\u53D6\u5F97 \u270F\uFE0F \u30BF\u30C3\u30D7\u3067\u4FEE\u6B63"), /* @__PURE__ */ React.createElement("div", { style: { fontSize: "24px", fontWeight: "800", color: "#60a5fa" } }, calcOpen ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", { style: { opacity: calcInput ? 1 : 0.35 } }, calcInput || "0"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", color: "#93c5fd" } }, " Y")) : /* @__PURE__ */ React.createElement(React.Fragment, null, teeDisplayY != null ? teeDisplayY : "\u2212", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", color: "#93c5fd" } }, teeDisplayY ? " Y" : "")))),
        !calcOpen && /* @__PURE__ */ React.createElement("span", { style: { fontSize: "16px", opacity: 0.35 } }, "\u270F\uFE0F")
      ), calcOpen && /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: "6px" } }, ["7", "8", "9", "\u232B", "4", "5", "6", "C", "1", "2", "3", "", "\u2715", "0", "", "\u2713"].map((k, i) => {
        const empty = k === "", confirm = k === "\u2713", cancel = k === "\u2715", del = k === "\u232B" || k === "C";
        const press = () => {
          if (k === "C") {
            setCalcInput("");
            return;
          }
          if (k === "\u232B") {
            setCalcInput((p) => p.slice(0, -1));
            return;
          }
          if (k === "\u2713") {
            const n = parseInt(calcInput || "0", 10);
            if (n > 0) setTeeDistOverride(n);
            setCalcOpen(false);
            return;
          }
          if (k === "\u2715") {
            setCalcInput("");
            setCalcOpen(false);
            return;
          }
          if (calcInput.length >= 4) return;
          setCalcInput((p) => p + k);
        };
        return /* @__PURE__ */ React.createElement("button", { key: i, disabled: empty, onClick: press, style: {
          padding: "13px 0",
          borderRadius: "8px",
          border: "none",
          fontSize: "15px",
          fontWeight: "800",
          cursor: empty ? "default" : "pointer",
          visibility: empty ? "hidden" : "visible",
          background: empty ? "transparent" : confirm ? "rgba(52,211,153,0.25)" : cancel ? "rgba(148,163,184,0.12)" : del ? "rgba(239,68,68,0.12)" : "rgba(96,165,250,0.1)",
          color: empty ? "transparent" : confirm ? "#34d399" : cancel ? "#64748b" : del ? "#f87171" : "#93c5fd"
        } }, k);
      })))
    ) : currentCategory === "approach" ? (
      /* アプローチ：スライダー 1〜ホール総距離Y */
      /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "center", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "rgba(96,165,250,0.12)", border: "1px solid rgba(96,165,250,0.3)", borderRadius: "10px", padding: "8px 22px", fontSize: "26px", fontWeight: "800", color: "#60a5fa", minWidth: "110px", textAlign: "center" } }, approachDistVal, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", marginLeft: "3px", color: "#93c5fd" } }, "Y"))), /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "range",
          className: "golf-slider",
          min: 5,
          max: approachMax,
          step: 5,
          value: approachDistVal,
          onChange: (e) => setApproachDistVal(Number(e.target.value)),
          style: { background: sliderBg(approachDistVal, 5, approachMax) }
        }
      ), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", marginTop: "3px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#334155", fontWeight: "600" } }, "5Y"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#334155", fontWeight: "600" } }, approachMax, "Y")))
    ) : (
      /* パット：スライダー 1〜30m */
      /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "center", marginBottom: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { background: "rgba(96,165,250,0.12)", border: "1px solid rgba(96,165,250,0.3)", borderRadius: "10px", padding: "8px 22px", fontSize: "26px", fontWeight: "800", color: "#60a5fa", minWidth: "110px", textAlign: "center" } }, puttDistVal, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", marginLeft: "3px", color: "#93c5fd" } }, "m"))), /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "range",
          className: "golf-slider",
          min: 1,
          max: 30,
          step: 1,
          value: puttDistVal,
          onChange: (e) => setPuttDistVal(Number(e.target.value)),
          style: { background: sliderBg(puttDistVal, 1, 30) }
        }
      ), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "space-between", marginTop: "3px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#334155", fontWeight: "600" } }, "1m"), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#334155", fontWeight: "600" } }, "30m")))
    )), currentCategory !== "putt" && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "700", color: "#94a3b8", marginBottom: "7px" } }, "\u4F7F\u7528\u30AF\u30E9\u30D6 ", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#f87171", fontWeight: "700", background: "rgba(239,68,68,0.1)", padding: "1px 5px", borderRadius: "4px", marginLeft: "4px" } }, "\u5FC5\u9808")), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "6px" } }, filteredClubs.map((c) => {
      const sel = selectedClub === c.id;
      return /* @__PURE__ */ React.createElement("button", { key: c.id, onClick: () => setSelectedClub(sel ? null : c.id), style: {
        padding: "9px 13px",
        borderRadius: "8px",
        cursor: "pointer",
        fontSize: "13px",
        fontWeight: "800",
        border: sel ? "1px solid rgba(96,165,250,0.7)" : "1px solid rgba(96,165,250,0.2)",
        background: sel ? "rgba(96,165,250,0.22)" : "rgba(96,165,250,0.05)",
        color: sel ? "#60a5fa" : "#93c5fd",
        transition: "all .12s",
        boxShadow: sel ? "0 0 0 2px rgba(96,165,250,0.18)" : "none"
      } }, c.label);
    }), /* @__PURE__ */ React.createElement("button", { onClick: () => setSelectedClub(selectedClub === "none" ? null : "none"), style: {
      padding: "9px 13px",
      borderRadius: "8px",
      cursor: "pointer",
      fontSize: "11px",
      fontWeight: "700",
      border: selectedClub === "none" ? "1px solid rgba(255,255,255,0.2)" : "1px solid rgba(255,255,255,0.07)",
      background: selectedClub === "none" ? "rgba(255,255,255,0.08)" : "transparent",
      color: selectedClub === "none" ? "#94a3b8" : "#334155",
      transition: "all .12s"
    } }, "\u30AF\u30E9\u30D6\u306A\u3057"))), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "14px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "700", color: "#94a3b8", marginBottom: "7px" } }, "\u7D50\u679C ", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#f87171", fontWeight: "700", background: "rgba(239,68,68,0.1)", padding: "1px 5px", borderRadius: "4px", marginLeft: "4px" } }, "\u5FC5\u9808")), newResultId === "bad" && /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "8px", background: "rgba(148,163,184,0.05)", border: "1px solid rgba(148,163,184,0.14)", borderRadius: "10px", padding: "10px", animation: "sfadeDown .15s ease" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "10px", color: "#64748b", fontWeight: "700", marginBottom: "7px" } }, "\u25B6 \u30DF\u30B9\u306E\u7A2E\u985E"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "6px" } }, badSubOpts.map((b) => {
      const c = COLOR_MAP[b.color] || COLOR_MAP.gray;
      const sel = newBadSubId === b.id;
      const totalPen = b.shotCount + b.penaltyCount;
      return /* @__PURE__ */ React.createElement("button", { key: b.id, onClick: () => {
        setNewBadSubId(sel ? null : b.id);
        if (sel) setNewDir(null);
      }, style: {
        flex: 1,
        padding: "10px 4px",
        borderRadius: "8px",
        cursor: "pointer",
        border: `1px solid ${c.border}`,
        background: sel ? c.bg : "transparent",
        color: c.text,
        fontSize: "12px",
        fontWeight: "800",
        opacity: sel ? 1 : 0.55,
        transition: "all .12s"
      } }, /* @__PURE__ */ React.createElement("div", null, b.label), b.penaltyCount > 0 && /* @__PURE__ */ React.createElement("div", { style: { fontSize: "9px", marginTop: "2px", opacity: 0.8 } }, "+", b.penaltyCount, "\u7F70\u30FB\u8A08", totalPen, "\u6253"));
    }))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "6px" } }, currentCatDef.options.map((o) => {
      const c = COLOR_MAP[o.color] || COLOR_MAP.gray;
      const sel = newResultId === o.id;
      return /* @__PURE__ */ React.createElement("button", { key: o.id, onClick: () => {
        if (newResultId === o.id) {
          setNewResultId(null);
          setNewBadSubId(null);
          setNewDir(null);
        } else {
          setNewResultId(o.id);
          if (o.id !== "bad") setNewBadSubId(null);
          setNewDir(null);
        }
      }, style: {
        flex: currentCategory === "putt" ? "1 1 calc(33% - 5px)" : "1 1 auto",
        padding: "11px 14px",
        borderRadius: "9px",
        cursor: "pointer",
        fontSize: "13px",
        fontWeight: "800",
        border: `1px solid ${c.border}`,
        background: sel ? c.bg : "transparent",
        color: c.text,
        opacity: sel ? 1 : 0.5,
        transition: "all .12s",
        boxShadow: sel ? `0 0 0 2px ${c.bg}` : "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "3px"
      } }, sel && "\u2713 ", o.label);
    })), (currentCategory === "tee" || currentCategory === "approach") && (newResultId === "ok" || newResultId === "bad" && newBadSubId) && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: "10px", marginTop: "8px", padding: "7px 10px", background: "#fefce8", border: newDir ? "1px solid rgba(234,179,8,0.45)" : "1.5px solid rgba(239,68,68,0.45)", borderRadius: "10px" } }, /* @__PURE__ */ React.createElement("div", { style: { flex: 1, minWidth: 0 } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "700", color: "#a16207" } }, "\u30DF\u30B9\u306E\u65B9\u5411 ", /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px", color: "#f87171", fontWeight: "700", background: "rgba(239,68,68,0.1)", padding: "1px 5px", borderRadius: "4px" } }, "\u5FC5\u9808")), newDir ? /* @__PURE__ */ React.createElement("div", { style: { fontSize: "14px", fontWeight: "800", color: newDir === "NONE" ? "#64748b" : "#a16207", marginTop: "3px" } }, newDir === "NONE" ? "\u5165\u529B\u3057\u306A\u3044" : SHOT_DIR_LABEL[newDir]) : /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", fontWeight: "700", color: "#ef4444", marginTop: "3px", lineHeight: 1.4 } }, "\u65B9\u5411\u3092\u9078\u3093\u3067\u304F\u3060\u3055\u3044", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("span", { style: { fontWeight: "400", color: "#94a3b8" } }, "\u5165\u529B\u3057\u306A\u3044\u5834\u5408\u306F\u4E2D\u592E"))), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "repeat(3, 32px)", gridAutoRows: "26px", gap: "3px", flexShrink: 0 } }, SHOT_DIR_GRID.map((g, gi) => {
      const key = g.k || "NONE";
      const on = newDir === key;
      return /* @__PURE__ */ React.createElement(
        "button",
        {
          key: gi,
          type: "button",
          "aria-label": g.k ? SHOT_DIR_LABEL[g.k] : "\u5165\u529B\u3057\u306A\u3044",
          onClick: () => setNewDir(newDir === key ? null : key),
          style: {
            padding: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: "6px",
            cursor: "pointer",
            border: on ? "1.5px solid #eab308" : "1px solid #e2e8f0",
            background: on ? "#fef08a" : "#ffffff",
            color: on ? "#a16207" : g.k ? "#64748b" : "#94a3b8"
          }
        },
        g.k ? /* @__PURE__ */ React.createElement("svg", { width: "14", height: "14", viewBox: "0 0 14 14", style: { transform: "rotate(" + g.deg + "deg)" }, "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "M7 12 L7 2 M3 6 L7 2 L11 6", stroke: "currentColor", strokeWidth: "1.8", fill: "none", strokeLinecap: "round", strokeLinejoin: "round" })) : /* @__PURE__ */ React.createElement("span", { style: { fontSize: "10px" } }, "\u306A\u3057")
      );
    })))), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontSize: "12px", fontWeight: "700", color: "#94a3b8", marginBottom: "7px" } }, "\u30E1\u30E2\uFF08\u4EFB\u610F\uFF09"), /* @__PURE__ */ React.createElement("input", { style: S.input, placeholder: "\u4F8B\uFF1A\u5DE6\u306B\u5F15\u3063\u639B\u3051\u305F...", value: shotNote, onChange: (e) => setShotNote(e.target.value) }))), /* @__PURE__ */ React.createElement("div", { style: { padding: "10px 16px 20px", borderTop: "1px solid rgba(255,255,255,0.05)", flexShrink: 0 } }, /* @__PURE__ */ React.createElement(
      "button",
      {
        disabled: !canRecordNew,
        onClick: handleRecordNew,
        style: {
          width: "100%",
          padding: "14px",
          borderRadius: "12px",
          border: "none",
          cursor: canRecordNew ? "pointer" : "not-allowed",
          fontSize: "14px",
          fontWeight: "800",
          background: canRecordNew ? "linear-gradient(135deg,rgba(52,211,153,.85),rgba(16,185,129,.85))" : "rgba(255,255,255,0.04)",
          color: canRecordNew ? "#fff" : "#334155",
          transition: "all .2s",
          boxShadow: canRecordNew ? "0 4px 18px rgba(52,211,153,0.25)" : "none"
        }
      },
      hd._edit ? "\u4FEE\u6B63\u3092\u78BA\u5B9A" : "\u8A18\u9332\u3059\u308B"
    ))));
  })(), showPinDistStep && /* @__PURE__ */ React.createElement(PinDistModal, { holeNumLabel: getDisplayHoleNum(currentHole), onSelect: savePinDistAndAdvance }), showExportModal && /* @__PURE__ */ React.createElement(ExportModal, { roundsCount: rounds.length, exportJson, onClose: () => {
    setShowExportModal(false);
    setExportJson("");
  } }), /* @__PURE__ */ React.createElement(ToastLayer, { toast, weather: currentRound ? currentRound.weather : null }), /* @__PURE__ */ React.createElement("div", { style: { textAlign: "center", color: "#94a3b8", fontSize: "10px", padding: "16px 0 26px", letterSpacing: "0.03em" } }, "\u30B9\u30B3\u30EC\u30DC ver.", typeof VENUES !== "undefined" && Array.isArray(VENUES) ? String(VENUES.length).padStart(4, "0") : "0000", APP_VERSION));
}
var stdin_default = GolfTracker;
if (typeof window !== "undefined" && typeof document !== "undefined") {
  const __scrxRoot = document.getElementById("root");
  if (__scrxRoot && !window.__SCRX_MOUNTED) {
    window.__SCRX_MOUNTED = true;
    ReactDOM.createRoot(__scrxRoot).render(React.createElement(GolfTracker));
  }
}
