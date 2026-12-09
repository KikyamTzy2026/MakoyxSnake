// The only place Firebase is initialised.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-analytics.js";
import { getAuth, signInAnonymously, onAuthStateChanged, setPersistence, browserLocalPersistence }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue, set, push, onDisconnect, serverTimestamp, query, limitToLast }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js";
import { firebaseConfig, FUNCTIONS_REGION } from "./config.js";

const app = initializeApp(firebaseConfig);
isSupported().then((ok) => { if (ok) getAnalytics(app); }).catch(() => {});
const db = getDatabase(app);
const auth = getAuth(app);
const functions = getFunctions(app, FUNCTIONS_REGION);

let signingIn = null;
/** Resolves with the persistent anonymous UID. */
export function ensureAuth() {
  if (auth.currentUser) return Promise.resolve(auth.currentUser.uid);
  signingIn ||= (async () => {
    await setPersistence(auth, browserLocalPersistence);
    await new Promise((res) => { const off = onAuthStateChanged(auth, () => { off(); res(); }); });
    if (!auth.currentUser) await signInAnonymously(auth);
    return auth.currentUser.uid;
  })().finally(() => { signingIn = null; });
  return signingIn;
}

export async function call(name, data) {
  await ensureAuth();
  return (await httpsCallable(functions, name)(data)).data;
}

let serverOffset = 0;
export const serverNow = () => Date.now() + serverOffset;
export function watchConnection(cb) {
  onValue(ref(db, ".info/serverTimeOffset"), (s) => { serverOffset = s.val() || 0; });
  return onValue(ref(db, ".info/connected"), (s) => cb(!!s.val()));
}

/** Subscribe to a room and keep my presence up to date. Returns a cleanup function. */
export function subscribeRoom(roomId, uid, onRoom, onError) {
  const mine = ref(db, `rooms/${roomId}/players/${uid}/connected`);
  let live = true;
  const goOnline = () => onDisconnect(mine).set(false)
    .then(() => live && set(mine, true)).catch(() => {});
  const offInfo = onValue(ref(db, ".info/connected"), (s) => { if (s.val() && live) goOnline(); });
  const offRoom = onValue(ref(db, `rooms/${roomId}`), (s) => {
    const room = s.val();
    // Another tab of the same browser may have closed and flagged us offline.
    if (room?.players?.[uid]?.connected === false && live) goOnline();
    onRoom(room);
  }, onError);
  const offChat = [];
  return {
    onChat(cb) {
      offChat.push(onValue(query(ref(db, `rooms/${roomId}/chat`), limitToLast(40)),
        (s) => cb(Object.values(s.val() || {})), () => {}));
    },
    stop() {
      live = false;
      offInfo(); offRoom(); offChat.forEach((f) => f());
      onDisconnect(mine).cancel().catch(() => {});
    },
  };
}

export const setReady = (roomId, uid, value) => set(ref(db, `rooms/${roomId}/players/${uid}/ready`), value);
export const sendChat = (roomId, uid, name, message) =>
  set(push(ref(db, `rooms/${roomId}/chat`)), { uid, name, message, timestamp: serverTimestamp() });
