const DEFAULT_SHEET_ID = '1Mae0rgz6ozO5_PdnJgdsWPRUjw6ddxeHnJp23IcKUUQ';

function extractSheetExportUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return `https://docs.google.com/spreadsheets/d/${DEFAULT_SHEET_ID}/export?format=xlsx`;
  }
  const trimmed = rawUrl.trim();
  // Chỉ cho phép URL thuộc Google Spreadsheets để đảm bảo an toàn (chống SSRF)
  if (!/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9-_]+/i.test(trimmed)) {
    return null;
  }
  const match = trimmed.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (!match || !match[1]) return null;
  return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=xlsx`;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    const rawUrl = Array.isArray(req.query?.url) ? req.query.url[0] : req.query?.url;
    const exportUrl = extractSheetExportUrl(rawUrl);

    if (!exportUrl) {
      res.status(400).json({ error: 'Invalid Google Sheets URL' });
      return;
    }

    const upstream = await fetch(exportUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'NCTTX-StaffPoint-Sync/1.0',
        'Cache-Control': 'no-cache',
      },
    });

    if (!upstream.ok) {
      res.status(502).json({ error: `Google Sheet returned HTTP ${upstream.status}` });
      return;
    }

    const arrayBuf = await upstream.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    res.status(200).send(buffer);
  } catch (err) {
    console.error('Error proxying Google Sheet:', err);
    res.status(500).json({ error: err?.message || 'Failed to fetch Google Sheet' });
  }
}
