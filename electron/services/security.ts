import path from 'path';

/**
 * Resolves `relativePath` strictly inside `rootDir`.
 * Rejects absolute paths, null bytes, drive prefixes, and any `..` escape outside `rootDir`.
 */
export function resolveInsideRoot(rootDir: string, relativePath: string): string {
  if (!relativePath || typeof relativePath !== 'string') {
    throw new Error('Invalid empty file path.');
  }
  if (relativePath.includes('\0')) {
    throw new Error('Invalid file path containing null byte.');
  }
  if (path.isAbsolute(relativePath) || /^[a-zA-Z]:/.test(relativePath)) {
    throw new Error(`Absolute paths are not allowed: ${relativePath}`);
  }

  const normalizedRoot = path.resolve(rootDir);
  const resolved = path.resolve(normalizedRoot, relativePath);

  const rootWithSep = normalizedRoot.endsWith(path.sep)
    ? normalizedRoot
    : normalizedRoot + path.sep;

  if (resolved !== normalizedRoot && !resolved.startsWith(rootWithSep)) {
    throw new Error(`Path escapes library folder: ${relativePath}`);
  }
  return resolved;
}

/** Validates a single-segment filename (no slashes, no `..`, allowed extension). */
export function assertSafeFilename(filename: string, requiredExt: string): string {
  if (!filename || typeof filename !== 'string') {
    throw new Error('Invalid filename.');
  }
  if (filename.includes('\0') || filename.includes('/') || filename.includes('\\')) {
    throw new Error(`Unsafe filename: ${filename}`);
  }
  if (filename === '.' || filename === '..' || filename.includes('..')) {
    throw new Error(`Unsafe filename: ${filename}`);
  }
  if (!filename.toLowerCase().endsWith(requiredExt.toLowerCase())) {
    throw new Error(`Filename must end with ${requiredExt}`);
  }
  if (/[<>:"|?*]/.test(filename)) {
    throw new Error(`Filename contains unsupported characters: ${filename}`);
  }
  return filename;
}

/** Validates that a URL is strictly HTTPS (or optional Google search URL check) before opening externally. */
export function validateExternalHttpsUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Invalid URL.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Could not parse URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only https:// links can be opened in your browser.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are blocked.');
  }
  return parsed.toString();
}
