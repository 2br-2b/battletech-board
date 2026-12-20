import { hasWritePermission, pickAutosaveFile, readStoredAutosaveHandle, supportsFileAutosave, writeFileAutosave } from './storage.js';

export function resetFileAutosave(autosaver, button) {
  autosaver.setMirror(null);
  button.hidden = true;
  delete button.dataset.attached;
}

// Offer file autosave to the host. A stored handle is reused silently when permission survives the reload, else on click.
export async function setUpFileAutosave({ autosaver, button, getText, getFileName, toast }) {
  button.hidden = !supportsFileAutosave();
  if (button.hidden) return;
  async function attach(handle) {
    autosaver.setMirror(() => writeFileAutosave(handle, getText()));
    button.textContent = `Autosaving to ${handle.name}`;
    button.dataset.attached = 'true';
    autosaver.schedule();
  }
  const stored = await readStoredAutosaveHandle();
  if (stored && await hasWritePermission(stored).catch(() => false)) await attach(stored);
  else if (stored) button.textContent = `Reconnect autosave file (${stored.name})`;
  button.onclick = async () => {
    try {
      const reuse = stored && button.dataset.attached !== 'true' && await hasWritePermission(stored, true).catch(() => false);
      const handle = reuse ? stored : await pickAutosaveFile(getFileName());
      await attach(handle);
      toast(`Autosaving to ${handle.name}.`);
    } catch (error) {
      if (error.name !== 'AbortError') toast(`Could not use that file: ${error.message}`);
    }
  };
}
