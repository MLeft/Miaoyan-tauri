import { readFile } from '@tauri-apps/plugin-fs';

function mime(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase();
  return ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif' } as Record<string, string>)[ext ?? ''] ?? 'application/octet-stream';
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  return btoa(binary);
}

function resolveLocalPath(source: string, notePath: string, storagePath: string): string | null {
  if (!source || /^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i.test(source)) return null;
  const clean = decodeURIComponent(source.replace(/[?#].*$/, ''));
  const root = storagePath.replace(/\\/g, '/');
  if (source.startsWith('/')) return `${root}/${clean.replace(/^\/+/, '')}`;
  const dir = notePath.replace(/\\/g, '/').replace(/\/[^/]*$/, '');
  return `${dir}/${clean}`;
}

/** Inline local images so exported HTML/PDF remains portable. */
export async function inlineLocalImages(html: string, notePath: string, storagePath: string): Promise<string> {
  const document = new DOMParser().parseFromString(html, 'text/html');
  for (const image of Array.from(document.querySelectorAll('img'))) {
    const source = image.getAttribute('src');
    const path = source ? resolveLocalPath(source, notePath, storagePath) : null;
    if (!path) continue;
    try {
      const bytes = await readFile(path);
      image.setAttribute('src', `data:${mime(path)};base64,${bytesToBase64(bytes)}`);
    } catch {
      // Missing local images must not abort an export.
    }
  }
  return document.body.innerHTML;
}