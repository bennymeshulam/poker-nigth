// Shared storage over the Firebase Realtime Database REST API.
// The group key arrives in the link (?k=...) and is remembered on the device.
window.pokerStore = () => {
  let key = new URLSearchParams(location.search).get("k");
  try {
    key ||= localStorage.getItem("poker-key");
  } catch {}
  if (!window.POKER_DB || !/^[A-Za-z0-9_-]{20,}$/.test(key || "")) return null;

  const root = window.POKER_DB.replace(/\/$/, "") + "/rooms/" + key;
  const listeners = {}, errors = {};
  let tree = null;

  const emit = () => {
    for (const [name, next] of Object.entries(listeners)) {
      const docs = Object.entries(tree?.[name] || {}).map(([id, d]) => ({ id, data: () => d }));
      next({ docs, empty: !docs.length, metadata: { fromCache: false } });
    }
  };
  // Firebase drops nulls and empty objects, so null means "remove".
  const put = (path, value) => {
    const parts = path.split("/").filter(Boolean);
    if (!parts.length) { tree = value; return; }
    let node = (tree ??= {});
    for (const p of parts.slice(0, -1)) node = node[p] ??= {};
    if (value === null) delete node[parts.at(-1)];
    else node[parts.at(-1)] = value;
  };
  const send = async (path, method, body) => {
    let res;
    try { res = await fetch(root + "/" + path + ".json", { method, body: body && JSON.stringify(body) }); }
    catch { status(false); connect(); throw { code: "unavailable" }; }
    if (!res.ok) throw { code: res.status === 401 ? "invalid_argument" : "unavailable" };
  };
  const flat = (o, pre = "", out = {}) => {
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === "object") flat(v, pre + k + "/", out);
      else out[pre + k] = v;
    }
    return out;
  };

  // Remember the key only once it has worked, so a broken link is never kept.
  const works = () => { try { localStorage.setItem("poker-key", key); } catch {} };
  const fails = code => { for (const f of Object.values(errors)) f({ code }); };

  let online = null, onStatus = () => {};
  const status = ok => { if (ok !== online) onStatus(online = ok); };

  let source, last = 0, live = false, loaded = false, pulling = false;
  // Plain read, used whenever the live stream is refused or silent.
  const pull = async () => {
    if (live || pulling || document.hidden) return;
    pulling = true;
    try {
      const res = await fetch(root + ".json", { cache: "no-store", signal: AbortSignal.timeout?.(8000) });
      if (res.status === 401) { status(false); return fails("invalid_argument"); }
      if (!res.ok) throw 0;
      const data = await res.json();
      if (live) return;
      tree = data; loaded = true; works(); status(true); emit();
    } catch { if (!live) status(false); if (!loaded) fails("unavailable"); }
    finally { pulling = false; }
  };
  // Firebase sends a sign of life every 30 seconds; a longer silence means a dead stream.
  setInterval(() => { if (live && Date.now() - last > 75000) connect(); pull(); }, 5000);

  const connect = () => {
    source?.close();
    live = false;
    source = new EventSource(root + ".json");
    source.onerror = () => { live = false; pull(); };
    source.addEventListener("put", e => { if (!live) works(); live = loaded = true; last = Date.now(); status(true); const m = JSON.parse(e.data); put(m.path, m.data); emit(); });
    source.addEventListener("keep-alive", () => { last = Date.now(); });
    source.addEventListener("patch", e => {
      last = Date.now();
      const m = JSON.parse(e.data);
      for (const [k, v] of Object.entries(m.data)) put(m.path + "/" + k, v);
      emit();
    });
  };
  // Phones drop the stream while the screen is off.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) connect(); });
  addEventListener("online", connect);
  addEventListener("offline", () => { live = false; status(false); });
  setTimeout(connect);

  return {
    onStatus: next => { onStatus = next; if (online !== null) next(online); },
    doc: path => ({
      update: data => send(path, "PATCH", flat(data)),
      delete: () => send(path, "DELETE"),
    }),
    collection: name => ({
      onSnapshot: (next, error) => { listeners[name] = next; if (error) errors[name] = error; },
      add: async data => {
        const id = "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        await send(name + "/" + id, "PUT", data);
        return { id };
      },
    }),
  };
};
