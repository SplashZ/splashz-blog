const rawBase = import.meta.env.BASE_URL || '/';
const normalizedBase = rawBase === '/' ? '' : rawBase.replace(/\/+$/, '');

/**
 * 统一拼接站内路径与 Astro base 前缀（当前为 /splashz-blog）。
 * 将来若绑定独立域名并将 base 改为 '/'，全站所有链接会自动适配，无需逐处改动。
 */
export function withBase(path: string): string {
  if (!path || path === '/') {
    return normalizedBase ? `${normalizedBase}/` : '/';
  }
  if (/^https?:\/\//.test(path) || path.startsWith('mailto:') || path.startsWith('#')) {
    return path;
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${normalizedBase}${cleanPath}`;
}

export function stripBase(pathname: string): string {
  if (!normalizedBase) return pathname || '/';
  if (pathname.startsWith(normalizedBase)) {
    const rest = pathname.slice(normalizedBase.length);
    return rest.startsWith('/') ? rest : `/${rest}`;
  }
  return pathname || '/';
}

export function isActivePath(currentPathname: string, targetHref: string): boolean {
  const current = stripBase(currentPathname).replace(/\/+$/, '') || '/';
  const target = targetHref.replace(/\/+$/, '') || '/';
  if (target === '/') {
    return current === '/';
  }
  return current === target || current.startsWith(`${target}/`);
}
