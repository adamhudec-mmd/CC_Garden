// The lake's camera, for everyone. One browser shares its camera (ticked in
// dev mode, settings.lakeShare), and everyone else at the lake sees it in the
// water, live, wherever they are.
//
// The picture goes straight from the sharing browser to each one watching
// (WebRTC, through PeerJS: its free public server introduces the two, and its
// public relay carries the picture where a school or office network won't let
// them meet directly). The room only says who's sharing: the sharer's address
// rides in its playhtml presence, which goes when it does.
//
// Each one watching is a connection of its own from the sharer, so this is for
// a class's worth of people, not a crowd.

const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js';
const KEY = 'lake';
const RETRY_MS = 4000; // how long before trying again when the picture's cut off

let loading = null;
function loadPeer() {
  if (window.Peer) return Promise.resolve(window.Peer);
  loading ??= new Promise((done, fail) => {
    const s = document.createElement('script');
    s.src = LIB;
    s.crossOrigin = 'anonymous';
    s.onload = () => done(window.Peer);
    s.onerror = () => {
      loading = null;
      s.remove();
      fail(new Error("PeerJS couldn't be loaded"));
    };
    document.head.append(s);
  });
  return loading;
}

export class LakeStream {
  constructor() {
    this.people = null; // playhtml.people, once we're in the room
    this.ready = []; // waiting for the room
  }

  // We're in the room (js/main.js).
  useRoom(people) {
    this.people = people;
    for (const fn of this.ready.splice(0)) fn();
  }

  #once(fn) {
    if (this.people) fn();
    else this.ready.push(fn);
  }

  // ---------- sharing our camera ----------

  // Share this camera stream with everyone at the lake, until unshare().
  share(stream) {
    if (this.shared === stream) return;
    this.unshare();
    this.shared = stream;
    const turn = (this.shareTurn = (this.shareTurn || 0) + 1);
    const calls = new Map(); // viewer's peer id → its call
    this.#once(async () => {
      let Peer;
      try {
        Peer = await loadPeer();
      } catch (err) {
        return console.warn('[lake] not sharing the camera:', err.message);
      }
      if (turn !== this.shareTurn) return;
      const peer = (this.host = new Peer());
      peer.on('open', (id) => {
        if (turn !== this.shareTurn) return;
        this.#say({ peer: id, at: Date.now() });
        console.info('[lake] sharing the camera');
      });
      // someone at the lake asks for the picture: send it to them
      peer.on('connection', (conn) => {
        conn.on('open', () => {
          if (!this.shared) return;
          calls.get(conn.peer)?.close();
          calls.set(conn.peer, peer.call(conn.peer, this.shared));
        });
        conn.on('close', () => {
          calls.get(conn.peer)?.close();
          calls.delete(conn.peer);
        });
      });
      // lost the introducing server for a moment: watchers already connected stay
      peer.on('disconnected', () => turn === this.shareTurn && !peer.destroyed && peer.reconnect());
      peer.on('error', (err) => console.warn('[lake] sharing:', err.type || err.message));
    });
  }

  unshare() {
    if (!this.shared) return;
    this.shared = null;
    this.shareTurn = (this.shareTurn || 0) + 1;
    this.host?.destroy();
    this.host = null;
    this.#say(null);
  }

  #say(value) {
    try {
      this.people?.setMyPresence(KEY, value);
    } catch {
      /* the room isn't there right now */
    }
  }

  // ---------- watching someone else's ----------

  // Watch whoever's sharing. onState(state, stream): 'waiting' (finding it),
  // 'on' (stream showing), 'resting' (nobody's sharing), 'cut' (couldn't
  // reach it). Until unwatch().
  watch(onState) {
    this.unwatch();
    this.onState = onState;
    onState('waiting');
    this.following = undefined; // not yet told whether anyone's sharing
    const turn = (this.watchTurn = (this.watchTurn || 0) + 1);
    this.#once(() => {
      if (turn !== this.watchTurn) return;
      this.stopListening = this.people.onChange([KEY], (everyone) => {
        if (turn !== this.watchTurn) return;
        // the first to start sharing, if more than one does
        let best = null;
        for (const p of everyone) {
          const v = p.presence?.[KEY];
          if (p.isMe || typeof v?.peer !== 'string') continue;
          if (!best || (v.at || 0) < (best.at || 0)) best = v;
        }
        this.#follow(best?.peer ?? null, turn);
      });
    });
  }

  unwatch() {
    this.watchTurn = (this.watchTurn || 0) + 1;
    this.stopListening?.();
    this.stopListening = null;
    clearTimeout(this.retry);
    this.viewer?.destroy();
    this.viewer = null;
    this.following = undefined;
    this.onState = null;
  }

  // Connect to the sharer with this id (or to nobody).
  async #follow(id, turn) {
    if (id === this.following) return;
    this.following = id;
    clearTimeout(this.retry);
    this.viewer?.destroy();
    this.viewer = null;
    const state = (s, stream) => turn === this.watchTurn && this.following === id && this.onState?.(s, stream);
    if (!id) return state('resting');
    state('waiting');
    let Peer;
    try {
      Peer = await loadPeer();
    } catch {
      return state('cut');
    }
    if (turn !== this.watchTurn || this.following !== id) return;
    const peer = (this.viewer = new Peer());
    const again = () => {
      if (turn !== this.watchTurn || this.following !== id) return;
      state('cut');
      clearTimeout(this.retry);
      this.retry = setTimeout(() => {
        if (this.following !== id) return;
        this.following = null;
        this.#follow(id, turn);
      }, RETRY_MS);
    };
    peer.on('open', () => {
      const conn = peer.connect(id, { reliable: true });
      conn.on('close', again);
    });
    // the sharer calls back with the picture
    peer.on('call', (call) => {
      call.answer();
      call.on('stream', (stream) => state('on', stream));
      call.on('close', again);
      call.on('error', again);
    });
    peer.on('error', again);
  }
}
