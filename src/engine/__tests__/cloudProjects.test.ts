import { describe, expect, it } from 'vitest';
import {
  buildShortPublicUrl,
  deriveOwnerHash,
  extractShortLinkSlugFromPath,
  slugifyProjectTitle,
} from '../../utils/cloudProjects';

describe('Cloud Projects & Short Public Links (/p/:slug)', () => {
  it('slugifies Croatian project titles cleanly without diacritics', () => {
    expect(slugifyProjectTitle('Vila Diklo (S+P+1)')).toBe('vila-diklo-s-p-1');
    expect(slugifyProjectTitle('Kuća Kožino — Čista Šuma & Đurđica')).toBe(
      'kuca-kozino-cista-suma-djurdjica',
    );
    expect(slugifyProjectTitle('   ')).toBe('projekt-zadar');
    expect(slugifyProjectTitle('A')).toBe('projekt-zadar');
  });

  it('extracts valid short link slugs from URL pathnames', () => {
    expect(extractShortLinkSlugFromPath('/p/vila-diklo')).toBe('vila-diklo');
    expect(extractShortLinkSlugFromPath('/p/Vila-Kozino-2026/')).toBe('vila-kozino-2026');
    expect(extractShortLinkSlugFromPath('/')).toBeNull();
    expect(extractShortLinkSlugFromPath('/api/projects')).toBeNull();
    expect(extractShortLinkSlugFromPath('/p/a')).toBeNull();
    expect(extractShortLinkSlugFromPath('/p/bad/nested')).toBeNull();
  });

  it('builds clean canonical short public URLs', () => {
    expect(
      buildShortPublicUrl('vila-diklo', 'https://katastargradevina.antic-mate.workers.dev/'),
    ).toBe('https://katastargradevina.antic-mate.workers.dev/p/vila-diklo');
  });

  it('derives deterministic, case-insensitive account owner hashes that differ by PIN', async () => {
    const h1 = await deriveOwnerHash('Mate@Zadar.hr', '1234');
    const h2 = await deriveOwnerHash('  mate@zadar.hr ', '1234');
    const h3 = await deriveOwnerHash('mate@zadar.hr', '9999');

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1.length).toBeGreaterThanOrEqual(32);
    expect(/^[0-9a-f]+$/.test(h1)).toBe(true);
  });
});
