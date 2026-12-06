import { checkFirebaseConnectivity } from '../../utils/firebase/connectivity.mjs';

const button = document.querySelector('#run-firebase-test');
const status = document.querySelector('#firebase-test-status');

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Checking Firebase…';
  try {
    status.textContent = await checkFirebaseConnectivity();
  } finally {
    button.disabled = false;
  }
});
button.disabled = false;
