// Shared storage over the Firebase Realtime Database REST API.
// The group key arrives in the link (?k=...) and is remembered on the device.
window.pokerStore = () => {
  let key = new URLSearchParams(location.search).get("k");
  try {
    if (key) localStorage.setItem("poker-key", key);
    else key = localStorage.getItem("poker-key");
  } catch {}
  if (!window.POKER_DB || !/^[A-Za-z0-9_-]{20,}$/.test(key || "")) return null;

  const root = window.POKER_DB.replace(/\/$/, "") + "/rooms/" + key;
  const listeners = {};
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
    const res = await fetch(root + "/" + path + ".json", { method, body: body && JSON.stringify(body) });
    if (!res.ok) throw { code: res.status === 401 ? "invalid_argument" : "unavailable" };
  };
  const flat = (o, pre = "", out = {}) => {
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === "object") flat(v, pre + k + "/", out);
      else out[pre + k] = v;
    }
    return out;
  };

  let source;
  const connect = () => {
    source?.close();
    source = new EventSource(root + ".json");
    source.addEventListener("put", e => { const m = JSON.parse(e.data); put(m.path, m.data); emit(); });
    source.addEventListener("patch", e => {
      const m = JSON.parse(e.data);
      for (const [k, v] of Object.entries(m.data)) put(m.path + "/" + k, v);
      emit();
    });
  };
  // Phones drop the stream while the screen is off.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) connect(); });
  addEventListener("online", connect);
  setTimeout(connect);

  return {
    doc: path => ({
      update: data => send(path, "PATCH", flat(data)),
      delete: () => send(path, "DELETE"),
    }),
    collection: name => ({
      onSnapshot: next => { listeners[name] = next; },
      add: async data => {
        const id = "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        await send(name + "/" + id, "PUT", data);
        return { id };
      },
    }),
  };
};
