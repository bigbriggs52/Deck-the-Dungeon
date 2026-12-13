// UI images (icons, maps, chapter banners) live in src/assets/ui/<name>.webp.
// Until an image exists, a small emoji stands in so the game still works.
const files = import.meta.glob('../assets/ui/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const URLS: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.split('/').pop()!.replace('.webp', ''), url]),
);

export function uiImage(name: string): string | null {
  return URLS[name] ?? null;
}

export function Icon({ name, emoji, size = 22, className }: { name: string; emoji: string; size?: number; className?: string }) {
  const url = URLS[name];
  if (url) return <img className={`icon ${className ?? ''}`} src={url} alt="" width={size} height={size} draggable={false} />;
  return <span className={`icon-fallback ${className ?? ''}`} style={{ fontSize: size * 0.9 }}>{emoji}</span>;
}
