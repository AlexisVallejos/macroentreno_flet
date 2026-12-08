import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

/** Guarda un archivo de texto (CSV) y abre el menú para compartirlo o guardarlo. */
export async function saveText({ filename, content, mime = 'text/csv' }) {
  const uri = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, `﻿${content}`, { encoding: FileSystem.EncodingType.UTF8 });
  if (!(await Sharing.isAvailableAsync())) throw new Error('No se puede compartir archivos en este dispositivo');
  await Sharing.shareAsync(uri, { mimeType: mime, UTI: 'public.comma-separated-values-text', dialogTitle: filename });
}
