export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

interface CloudProjectRow {
  slug: string;
  owner_hash: string;
  owner_label: string;
  title: string;
  location_label: string;
  building_type: string;
  gross_area_m2: number;
  total_eur: number;
  is_public: number;
  presentation_mode: number;
  sender_note: string;
  payload_json: string;
  views: number;
  created_at: number;
  updated_at: number;
}

const MAX_PAYLOAD_BYTES = 1_500_000;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
const HASH_RE = /^[a-f0-9]{16,128}$/i;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function sanitizeSlug(raw: string): string {
  const croMap: Record<string, string> = {
    č: 'c',
    ć: 'c',
    ž: 'z',
    š: 's',
    đ: 'dj',
    Č: 'c',
    Ć: 'c',
    Ž: 'z',
    Š: 's',
    Đ: 'dj',
  };
  const ascii = raw
    .replace(/[čćžšđČĆŽŠĐ]/g, (ch) => croMap[ch] ?? ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 52);
  return ascii.length >= 3 ? ascii : `projekt-${Math.random().toString(36).slice(2, 6)}`;
}

function shortRandomSuffix(): string {
  return Math.random().toString(36).slice(2, 6);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204 });
    }

    const ownerHash = (request.headers.get('X-Owner-Hash') ?? '').trim().toLowerCase();
    const validOwner = HASH_RE.test(ownerHash) ? ownerHash : '';

    try {
      // 1. Health check
      if (pathname === '/api/health' && request.method === 'GET') {
        const probe = await env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
        return jsonResponse({ ok: probe?.ok === 1, region: 'cloudflare-d1' });
      }

      // 2. List all cloud projects for signed-in workspace account
      if (pathname === '/api/projects' && request.method === 'GET') {
        if (!validOwner) {
          return jsonResponse({ error: 'Potrebna je prijava Cloud računa.' }, 401);
        }
        const rows = await env.DB.prepare(
          `SELECT slug, owner_label, title, location_label, building_type,
                  gross_area_m2, total_eur, is_public, presentation_mode,
                  sender_note, views, created_at, updated_at
           FROM cloud_projects
           WHERE owner_hash = ?
           ORDER BY updated_at DESC
           LIMIT 100`,
        )
          .bind(validOwner)
          .all<Omit<CloudProjectRow, 'owner_hash' | 'payload_json'>>();

        return jsonResponse({
          projects: (rows.results ?? []).map((r) => ({
            slug: r.slug,
            ownerLabel: r.owner_label,
            title: r.title,
            locationLabel: r.location_label,
            buildingType: r.building_type,
            grossAreaM2: r.gross_area_m2,
            totalEur: r.total_eur,
            isPublic: r.is_public === 1,
            presentationMode: r.presentation_mode === 1,
            senderNote: r.sender_note,
            views: r.views,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          })),
        });
      }

      // 3. Create or update a cloud project + reserve clean short slug (/p/:slug)
      if (pathname === '/api/projects' && request.method === 'POST') {
        if (!validOwner) {
          return jsonResponse({ error: 'Potrebna je prijava Cloud računa.' }, 401);
        }

        const rawText = await request.text();
        if (rawText.length > MAX_PAYLOAD_BYTES) {
          return jsonResponse({ error: 'Projekt prelazi dopuštenu veličinu (1.5 MB).' }, 413);
        }

        let body: {
          slug?: string;
          strictSlug?: boolean;
          ownerLabel?: string;
          title?: string;
          locationLabel?: string;
          buildingType?: string;
          grossAreaM2?: number;
          totalEur?: number;
          isPublic?: boolean;
          presentationMode?: boolean;
          senderNote?: string;
          payload?: unknown;
        };
        try {
          body = JSON.parse(rawText) as typeof body;
        } catch {
          return jsonResponse({ error: 'Neispravan JSON format zahtjeva.' }, 400);
        }

        if (!body.payload || typeof body.payload !== 'object') {
          return jsonResponse({ error: 'Nedostaje payload projekta.' }, 400);
        }

        const title = String(body.title ?? 'Projekt').trim().slice(0, 120) || 'Projekt';
        let slug = sanitizeSlug(body.slug?.trim() || title);
        if (!SLUG_RE.test(slug)) {
          slug = `${slug.slice(0, 48)}-${shortRandomSuffix()}`;
        }

        const existing = await env.DB.prepare(
          'SELECT slug, owner_hash, views, created_at FROM cloud_projects WHERE slug = ?',
        )
          .bind(slug)
          .first<{ slug: string; owner_hash: string; views: number; created_at: number }>();

        const now = Date.now();
        const payloadJson = JSON.stringify(body.payload);
        const ownerLabel = String(body.ownerLabel ?? '').trim().slice(0, 80);
        const locationLabel = String(body.locationLabel ?? '').trim().slice(0, 120);
        const buildingType = String(body.buildingType ?? 'family_house').trim().slice(0, 40);
        const grossAreaM2 = Number.isFinite(body.grossAreaM2) ? Number(body.grossAreaM2) : 0;
        const totalEur = Number.isFinite(body.totalEur) ? Number(body.totalEur) : 0;
        const isPublic = body.isPublic === false ? 0 : 1;
        const presentationMode = body.presentationMode ? 1 : 0;
        const senderNote = String(body.senderNote ?? '').trim().slice(0, 280);

        if (existing) {
          if (existing.owner_hash === validOwner) {
            // Owner updating their own existing slug!
            await env.DB.prepare(
              `UPDATE cloud_projects
               SET owner_label = ?, title = ?, location_label = ?, building_type = ?,
                   gross_area_m2 = ?, total_eur = ?, is_public = ?, presentation_mode = ?,
                   sender_note = ?, payload_json = ?, updated_at = ?
               WHERE slug = ? AND owner_hash = ?`,
            )
              .bind(
                ownerLabel,
                title,
                locationLabel,
                buildingType,
                grossAreaM2,
                totalEur,
                isPublic,
                presentationMode,
                senderNote,
                payloadJson,
                now,
                slug,
                validOwner,
              )
              .run();

            return jsonResponse({
              ok: true,
              updated: true,
              slug,
              shortPath: `/p/${slug}`,
              views: existing.views,
              updatedAt: now,
            });
          }

          if (body.strictSlug) {
            return jsonResponse(
              { error: `Kratki link "/p/${slug}" je već zauzet — odaberi drugi naziv.` },
              409,
            );
          }
          // Auto-append clean 4-char suffix if another user already owns that slug
          slug = `${slug.slice(0, 48)}-${shortRandomSuffix()}`;
        }

        await env.DB.prepare(
          `INSERT INTO cloud_projects (
             slug, owner_hash, owner_label, title, location_label, building_type,
             gross_area_m2, total_eur, is_public, presentation_mode, sender_note,
             payload_json, views, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        )
          .bind(
            slug,
            validOwner,
            ownerLabel,
            title,
            locationLabel,
            buildingType,
            grossAreaM2,
            totalEur,
            isPublic,
            presentationMode,
            senderNote,
            payloadJson,
            now,
            now,
          )
          .run();

        console.log(JSON.stringify({ event: 'cloud_project_saved', slug, totalEur, isPublic }));
        return jsonResponse(
          {
            ok: true,
            updated: false,
            slug,
            shortPath: `/p/${slug}`,
            views: 0,
            updatedAt: now,
          },
          201,
        );
      }

      // 4. Fetch or Delete a specific project by /api/projects/:slug
      const slugMatch = pathname.match(/^\/api\/projects\/([a-z0-9-]+)$/i);
      if (slugMatch) {
        const slug = slugMatch[1].toLowerCase();

        if (request.method === 'GET') {
          const row = await env.DB.prepare(
            `SELECT slug, owner_hash, owner_label, title, location_label, building_type,
                    gross_area_m2, total_eur, is_public, presentation_mode,
                    sender_note, payload_json, views, created_at, updated_at
             FROM cloud_projects
             WHERE slug = ?`,
          )
            .bind(slug)
            .first<CloudProjectRow>();

          if (!row) {
            return jsonResponse({ error: `Projekt "/p/${slug}" nije pronađen.` }, 404);
          }

          const isOwner = Boolean(validOwner && row.owner_hash === validOwner);
          if (row.is_public !== 1 && !isOwner) {
            return jsonResponse({ error: 'Ovaj projekt je privatan.' }, 403);
          }

          // Increment view counter for non-owner (client/investor) visits
          const nextViews = isOwner ? row.views : row.views + 1;
          if (!isOwner) {
            await env.DB.prepare('UPDATE cloud_projects SET views = views + 1 WHERE slug = ?')
              .bind(slug)
              .run();
          }

          let parsedPayload: unknown;
          try {
            parsedPayload = JSON.parse(row.payload_json);
          } catch {
            return jsonResponse({ error: 'Spremljeni podaci projekta su oštećeni.' }, 500);
          }

          return jsonResponse({
            project: {
              slug: row.slug,
              ownerLabel: row.owner_label,
              title: row.title,
              locationLabel: row.location_label,
              buildingType: row.building_type,
              grossAreaM2: row.gross_area_m2,
              totalEur: row.total_eur,
              isPublic: row.is_public === 1,
              presentationMode: row.presentation_mode === 1,
              senderNote: row.sender_note,
              views: nextViews,
              isOwner,
              createdAt: row.created_at,
              updatedAt: row.updated_at,
              payload: parsedPayload,
            },
          });
        }

        if (request.method === 'DELETE') {
          if (!validOwner) {
            return jsonResponse({ error: 'Potrebna je prijava Cloud računa.' }, 401);
          }
          const res = await env.DB.prepare(
            'DELETE FROM cloud_projects WHERE slug = ? AND owner_hash = ?',
          )
            .bind(slug, validOwner)
            .run();
          if ((res.meta?.changes ?? 0) === 0) {
            return jsonResponse({ error: 'Projekt nije pronađen ili nemaš ovlasti za brisanje.' }, 404);
          }
          return jsonResponse({ ok: true, deletedSlug: slug });
        }
      }

      return jsonResponse({ error: 'Nepoznata API ruta.' }, 404);
    } catch (err) {
      console.error(JSON.stringify({ event: 'api_error', pathname, message: String(err) }));
      return jsonResponse({ error: 'Greška na Cloud serveru. Pokušaj ponovno.' }, 500);
    }
  },
};
