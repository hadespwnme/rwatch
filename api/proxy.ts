import type { VercelRequest, VercelResponse } from "@vercel/node";

const ALLOWED_HOSTS = ["videonode.de"];

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { url } = req.query;
  if (!url || typeof url !== "string") {
    return res.status(400).json({ error: "Missing url param" });
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return res.status(400).json({ error: "Invalid URL" });
  }

  // Hanya izinkan host yang sudah diketahui aman
  if (!ALLOWED_HOSTS.some((h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`))) {
    return res.status(403).json({ error: "Host not allowed" });
  }

  try {
    const upstream = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36",
        "Referer": "https://tv1.nontondrama.vip/",
        "Origin": "https://tv1.nontondrama.vip",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "id-ID,id;q=0.9",
      },
    });

    const contentType = upstream.headers.get("content-type") ?? "text/html";
    let body = await upstream.text();

    // Patch HTML: hapus X-Frame header dari konten dan rewrite URL relatif
    if (contentType.includes("text/html")) {
      const proxyBase = `/api/proxy?url=`;

      // Rewrite src/href relatif ke proxy
      body = body
        .replace(/src="\/\//g, `src="https://`)
        .replace(/href="\/\//g, `href="https://`)
        // Hapus frame-ancestors dari inline CSP meta tag kalau ada
        .replace(/frame-ancestors[^;"]*/g, "frame-ancestors *");
    }

    res
      .setHeader("Content-Type", contentType)
      .setHeader("X-Frame-Options", "ALLOWALL")
      .setHeader("Access-Control-Allow-Origin", "*")
      // Hapus CSP yang restrictive
      .setHeader("Content-Security-Policy", "")
      .status(upstream.status)
      .send(body);
  } catch (err: any) {
    res.status(502).json({ error: `Upstream error: ${err.message}` });
  }
}
