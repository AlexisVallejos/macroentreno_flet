/** Descarga un archivo de texto (CSV) en el navegador. */
export async function saveText({ filename, content, mime = 'text/csv' }) {
  // BOM para que Excel abra el CSV con tildes y ñ correctas.
  const url = URL.createObjectURL(new Blob(['﻿', content], { type: `${mime};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
