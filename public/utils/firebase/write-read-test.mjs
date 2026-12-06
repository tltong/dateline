export async function runWriteReadTest({ write, read, remove, nonce }) {
  let problem;
  let written = false;
  try {
    await write(nonce);
    written = true;
    if (await read() !== nonce) {
      problem = new Error('Firestore did not return the value just written.');
    }
  } catch (error) {
    problem = error;
  }

  try {
    await remove();
    if (await read() !== null) {
      throw new Error('Test document still exists.');
    }
  } catch {
    if (!written && problem?.code === 'permission-denied') throw problem;
    const cleanupError = new Error('Could not confirm cleanup. A temporary diagnostic document may remain.');
    cleanupError.code = 'diagnostics-cleanup-unconfirmed';
    throw cleanupError;
  }
  if (problem) throw problem;
}
