// The player's progress as a file (decision D3 of plany-v2/potyczka/game, made
// up by an agent, not the operator): Export save downloads it; Import save
// reads one back, checks it whole and only then replaces the progress in play,
// refusing in the banner a file that is no save. `imported` runs once the
// progress in play holds what the file held.

import { exportedMeta, importedMeta, saveMeta } from './progress.js';

export function wireSaveFile(meta, banner, imported) {
  document.getElementById('save-export').addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([exportedMeta(meta)], { type: 'application/json' }));
    link.download = 'potyczka-save.json';
    link.click();
    URL.revokeObjectURL(link.href);
  });
  const saveFile = document.getElementById('save-file');
  document.getElementById('save-import').addEventListener('click', () => saveFile.click());
  saveFile.addEventListener('change', async () => {
    const [file] = saveFile.files;
    saveFile.value = '';
    if (!file) return;
    try {
      const read = importedMeta(await file.text());
      for (const key of Object.keys(meta)) delete meta[key];
      Object.assign(meta, read);
      saveMeta(meta);
      imported();
    } catch (error) {
      banner.textContent = `The save was not imported: ${error.message}`;
      banner.classList.remove('hidden');
    }
  });
}
