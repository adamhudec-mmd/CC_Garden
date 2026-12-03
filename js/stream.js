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

// How sharing our camera is going, in words, for the dev panel.
const sharing = { camera: 'off', link: 'not sharing', watching: 0 };
export function sharingStatus() {
  const camera = sharing.camera === 'on' ? 'camera on' : `camera ${sharing.camera}`;
  const link = sharing.link === 'sharing' ? `sharing, ${sharing.watching} watching` : sharing.link;
  return `${camera} · ${link}`;
}
const said = (link) => {
  if (sharing.link === link) return;
  sharing.link = link;
  console.info(`[lake] ${link}`);
};

const ANNOUNCE_MS = 10000;
const GIVE_UP_MS = 15000; // a picture that hasn't come by then won't: ask again // how often a sharer says so again, in case the room missed it

export class LakeStream {
  constructor() {
    this.people = null; // playhtml.people, once we're in the room
    this.ready = []; // waiting for the room
  }

  // What our own camera's doing (js/lake.js), for sharingStatus().
  set cameraState(state) {
    sharing.camera = state;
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
    const count = () => (sharing.watching = calls.size);
    said(this.people ? 'loading the sharing' : 'waiting for the shared garden');
    this.#once(async () => {
      let Peer;
      try {
        said('loading the sharing');
        Peer = await loadPeer();
      } catch (err) {
        return said(`not sharing: ${err.message}`);
      }
      if (turn !== this.shareTurn) return;
      said('connecting to PeerJS');
      const peer = (this.host = new Peer());
      peer.on('open', (id) => {
        if (turn !== this.shareTurn) return;
        const me = { peer: id, at: Date.now() };
        this.#say(me);
        clearInterval(this.announcing);
        this.announcing = setInterval(() => this.#say(me), ANNOUNCE_MS);
        said('sharing');
      });
      // someone at the lake asks for the picture: send it to them
      peer.on('connection', (conn) => {
        conn.on('open', () => {
          if (!this.shared) return;
          calls.get(conn.peer)?.close();
          calls.set(conn.peer, peer.call(conn.peer, this.shared));
          count();
        });
        conn.on('close', () => {
          calls.get(conn.peer)?.close();
          calls.delete(conn.peer);
          count();
        });
      });
      // lost the introducing server for a moment: watchers already connected stay
      peer.on('disconnected', () => {
        if (turn !== this.shareTurn || peer.destroyed) return;
        said('reconnecting to PeerJS');
        peer.reconnect();
      });
      peer.on('error', (err) => {
        if (turn !== this.shareTurn) return;
        // a watcher who's gone isn't a trouble with sharing
        if (err.type === 'peer-unavailable') return;
        said(`trouble: ${err.type || err.message}`);
      });
    });
  }

  unshare() {
    if (!this.shared) return;
    this.shared = null;
    this.shareTurn = (this.shareTurn || 0) + 1;
    clearInterval(this.announcing);
    this.host?.destroy();
    this.host = null;
    sharing.watching = 0;
    said('not sharing');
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
    clearTimeout(this.waited);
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
    let showing = false;
    const again = (why) => {
      if (turn !== this.watchTurn || this.following !== id) return;
      console.info(`[lake] the shared camera: ${why}, trying again`);
      clearTimeout(this.waited);
      state('cut');
      clearTimeout(this.retry);
      this.retry = setTimeout(() => {
        if (this.following !== id) return;
        this.following = null;
        this.#follow(id, turn);
      }, RETRY_MS);
    };
    clearTimeout(this.waited);
    this.waited = setTimeout(() => !showing && again('no picture came'), GIVE_UP_MS);
    peer.on('open', () => {
      const conn = peer.connect(id, { reliable: true });
      conn.on('close', () => again('connection closed'));
    });
    // the sharer calls back with the picture
    peer.on('call', (call) => {
      call.answer();
      call.on('stream', (stream) => {
        showing = true;
        clearTimeout(this.waited);
        console.info('[lake] showing the shared camera');
        state('on', stream);
      });
      call.on('close', () => again('picture stopped'));
      call.on('error', (err) => again(`picture: ${err.type || err.message}`));
    });
    peer.on('error', (err) => again(err.type || err.message));
  }
}
