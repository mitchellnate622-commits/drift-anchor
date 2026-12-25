// Games of another version can't be joined: raise the number whenever what is sent between players changes.
const ROOM = "drift-anchor-v2-";
// One small transport for co-op. host(code) / join(code) resolve once usable and reject with
// "taken" (host: code in use), "nocode" (join: no such game), "full" / "busy" (join refused) or "net".
// Events: "join" (peerId, host only: answer it with welcome(id) or refuse(id, why)), "leave" (peerId), "msg" (peerId, msg), "close" (the host went away, guests only).
// The host's peer id for guests is always "host". Messages are small JSON objects.
// kind "bc": BroadcastChannel, same-origin pages only (the e2e tests). kind "peer": PeerJS through its public server.
const PEERJS = "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/+esm";
// shortcut: one reliable, ordered channel carries snapshots and inputs too; on lossy cellular a late packet holds
// the ones behind it. Add a second, unreliable connection for "s" and "i" messages if lag shows up there.

export function createLink(kind = "peer") {
  const ls = {};
  const emit = (ev, ...a) => { for (const fn of ls[ev] ?? []) fn(...a); };
  const self = { isHost: false, on(ev, fn) { (ls[ev] ??= []).push(fn); }, send() {}, broadcast() {}, close() {}, welcome() {}, refuse() {} };
  return Object.assign(self, kind === "bc" ? bc(self, emit) : peer(self, emit));
}

function bc(self, emit) {
  const me = Math.random().toString(36).slice(2, 10);
  let ch = null, peers = new Set(), hostAlive = 0;
  const post = (to, msg) => ch?.postMessage({ from: self.isHost ? "host" : me, to, msg });
  const bye = () => post("*", { t: "_bye" });
  return {
    host(code) {
      self.isHost = true;
      ch = new BroadcastChannel(ROOM + code);
      ch.onmessage = ({ data: { from, to, msg } }) => {
        if (to !== "host") return;
        if (msg.t === "_hello") { peers.add(from); emit("join", from); } // the game answers with welcome() or refuse()
        else if (msg.t === "_bye") { if (peers.delete(from)) emit("leave", from); }
        else emit("msg", from, msg);
      };
      addEventListener("pagehide", bye);
      return Promise.resolve();
    },
    join(code) {
      ch = new BroadcastChannel(ROOM + code);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject("nocode"), 2000);
        ch.onmessage = ({ data: { from, to, msg } }) => {
          if (from !== "host" || (to !== me && to !== "*")) return;
          if (msg.t === "_welcome") { clearTimeout(timer); hostAlive = 1; resolve(); }
          else if (msg.t === "_refuse") { clearTimeout(timer); reject(msg.why); }
          else if (msg.t === "_bye") { if (hostAlive) { hostAlive = 0; emit("close"); } }
          else emit("msg", "host", msg);
        };
        post("host", { t: "_hello" });
        addEventListener("pagehide", () => post("host", { t: "_bye" }));
      });
    },
    send: (to, msg) => post(to, msg),
    broadcast: (msg) => post("*", msg),
    welcome: (id) => post(id, { t: "_welcome" }),
    refuse(id, why) { peers.delete(id); post(id, { t: "_refuse", why }); },
    close() { if (self.isHost) bye(); else post("host", { t: "_bye" }); ch?.close(); ch = null; },
  };
}

function peer(self, emit) {
  let p = null, conns = new Map(), hostConn = null;
  const load = () => import(PEERJS).then((m) => m.Peer ?? m.default);
  const wire = (conn, id) => {
    conn.on("data", (msg) => emit("msg", id, msg));
    conn.on("close", () => { if (self.isHost) { if (conns.delete(id)) emit("leave", id); } else if (hostConn) { hostConn = null; emit("close"); } });
  };
  return {
    async host(code) {
      self.isHost = true;
      const Peer = await load();
      await new Promise((resolve, reject) => {
        p = new Peer(ROOM + code);
        p.on("open", resolve);
        p.on("error", (e) => reject(e.type === "unavailable-id" ? "taken" : "net"));
      });
      p.on("connection", (conn) => conn.on("open", () => { conns.set(conn.peer, conn); wire(conn, conn.peer); emit("join", conn.peer); }));
    },
    async join(code) {
      const Peer = await load().catch(() => { throw "net"; });
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject("net"), 12000);
        const fail = (why) => { clearTimeout(timer); reject(why); };
        p = new Peer();
        p.on("error", (e) => fail(e.type === "peer-unavailable" ? "nocode" : "net"));
        p.on("open", () => {
          const conn = p.connect(ROOM + code, { serialization: "json", reliable: true });
          conn.on("open", () => {
            // The host refuses (full or mid-run) with one message, then closes.
            conn.on("data", (msg) => { if (msg.t === "_refuse") fail(msg.why); else if (msg.t === "_welcome") { clearTimeout(timer); hostConn = conn; resolve(); } });
          });
        });
      });
      hostConn.removeAllListeners("data");
      wire(hostConn, "host");
    },
    send: (to, msg) => (to === "host" ? hostConn : conns.get(to))?.send(msg),
    broadcast: (msg) => { for (const c of conns.values()) c.send(msg); },
    refuse(id, why) { const c = conns.get(id); conns.delete(id); c?.send({ t: "_refuse", why }); setTimeout(() => c?.close(), 500); },
    welcome: (id) => conns.get(id)?.send({ t: "_welcome" }),
    close() { hostConn = null; conns.clear(); p?.destroy(); p = null; },
  };
}
