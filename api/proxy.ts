import type { VercelRequest, VercelResponse } from "@vercel/node";

const VIDEONODE_BASE = "https://videonode.de";

const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Referer": `${VIDEONODE_BASE}/`,
  "Origin": VIDEONODE_BASE,
  "Accept": "*/*",
};

// Resolve embedUrl dari videonode.de/api.php server-side
async function resolveEmbedUrl(host: string, id: string): Promise<string | null> {
  try {
    const res = await fetch(`${VIDEONODE_BASE}/api.php`, {
      method: "POST",
      headers: {
        ...FETCH_HEADERS,
        "Content-Type": "application/x-www-form-urlencoded",
        "Referer": `${VIDEONODE_BASE}/iframe3/${host}/${id}`,
      },
      body: `host=${encodeURIComponent(host)}&id=${encodeURIComponent(id)}`,
    });
    if (!res.ok) return null;
    const json = await res.json() as { embedUrl?: string };
    return json.embedUrl ?? null;
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { url } = req.query;
  if (!url || typeof url !== "string") {
    return res.status(400).json({ error: "Missing url param" });
  }

  // Parse videonode.de iframe URL: /iframe3/{host}/{id}
  // Contoh: https://videonode.de/iframe3/p2p/vk0d_DXNSTKZ9f4pXQZgTA
  let host: string | null = null;
  let id: string | null = null;

  try {
    const parsed = new URL(url);
    if (parsed.hostname === "videonode.de") {
      const parts = parsed.pathname.split("/").filter(Boolean);
      // parts: ["iframe3", "p2p", "vk0d_..."]
      if (parts.length >= 3 && parts[0] === "iframe3") {
        host = parts[1];
        id = parts[2];
      }
    }
  } catch {
    return res.status(400).json({ error: "Invalid URL" });
  }

  if (!host || !id) {
    return res.status(400).json({ error: "URL bukan format videonode.de yang valid" });
  }

  // Resolve embed URL dari server kita (bukan dari browser)
  const embedUrl = await resolveEmbedUrl(host, id);

  if (!embedUrl) {
    // Fallback: kembalikan redirect ke URL asli agar dibuka langsung
    return res.status(200).json({
      error: "Gagal resolve embed URL",
      fallback: url,
    });
  }

  // Kembalikan embedUrl ke frontend — frontend yang embed langsung
  return res.status(200).json({ embedUrl });
}
