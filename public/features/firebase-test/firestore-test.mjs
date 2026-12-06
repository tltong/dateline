import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-app.js';
import { initializeAuth, browserPopupRedirectResolver, inMemoryPersistence,
  GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js';
import { getFirestore, doc, setDoc, getDocFromServer, deleteDoc, Timestamp
} from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-firestore.js';
import { runWriteReadTest } from '../../utils/firebase/write-read-test.mjs';

const signIn = document.querySelector('#firestore-sign-in');
const signOutButton = document.querySelector('#firestore-sign-out');
const run = document.querySelector('#run-firestore-test');
const status = document.querySelector('#firestore-test-status');

async function init() {
  const response = await fetch('/__/firebase/init.json', {
    cache: 'no-store', signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('Firebase configuration unavailable.');
  const config = await response.json();
  if (config.projectId !== 'dateline-bb0ff') throw new Error('Unexpected Firebase project.');
  const app = initializeApp(config, 'dateline-diagnostics');
  const auth = initializeAuth(app, {
    persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver
  });
  const db = getFirestore(app, 'dateline-diagnostics');
  let busy = false;
  function render() {
    const user = auth.currentUser;
    signIn.disabled = busy || Boolean(user);
    signOutButton.disabled = busy || !user;
    run.disabled = busy || !user;
  }
  onAuthStateChanged(auth, (user) => {
    status.textContent = user ? 'Signed in. Run the test if this account is approved.' : 'Sign in with an approved Google account to run the write test.';
    render();
  });
  signIn.addEventListener('click', async () => {
    busy = true;
    render();
    try {
      await signInWithPopup(auth, new GoogleAuthProvider(), browserPopupRedirectResolver);
    } catch (error) {
      status.textContent = error.code === 'auth/operation-not-allowed'
        ? 'Google sign-in is not enabled for Dateline.'
        : 'Couldn’t sign in with Google. You can try again.';
    } finally {
      busy = false;
      render();
    }
  });
  signOutButton.addEventListener('click', async () => {
    busy = true;
    render();
    try { await signOut(auth); }
    catch { status.textContent = 'Couldn’t sign out. Close or refresh this tab.'; }
    finally { busy = false; render(); }
  });
  run.addEventListener('click', async () => {
    const user = auth.currentUser;
    if (busy || !user) return;
    busy = true;
    render();
    status.textContent = 'Writing, reading back, and cleaning up the test document…';
    try {
      const nonce = crypto.randomUUID();
      const ref = doc(db, 'diagnosticChecks', user.uid, 'attempts', nonce);
      await runWriteReadTest({
        nonce,
        write: (value) => setDoc(ref, { nonce: value, expiresAt: Timestamp.fromMillis(Date.now() + 20 * 60 * 1000) }),
        read: async () => {
          const snapshot = await getDocFromServer(ref);
          return snapshot.exists() ? snapshot.data().nonce : null;
        },
        remove: () => deleteDoc(ref)
      });
      status.textContent = 'Passed: Firestore wrote the test value, read it back, and confirmed deletion.';
    } catch (error) {
      if (error.code === 'permission-denied') {
        status.textContent = 'Firestore denied this check. Confirm that the diagnostics rules are deployed and this account is approved. Your Firebase user ID: ' + user.uid;
      } else if (error.code === 'diagnostics-cleanup-unconfirmed') {
        status.textContent = error.message;
      } else {
        status.textContent = 'The Firestore read/write test did not pass.';
      }
    } finally {
      busy = false;
      render();
    }
  });
}

init().catch(() => {
  status.textContent = 'Couldn’t start the Firestore test. Check the Firebase configuration and connection.';
});
