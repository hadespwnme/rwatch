import type { VercelRequest, VercelResponse } from "@vercel/node";
import { listSeries, runMigrations } from "../../lib/db";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    await runMigrations();
    const data = await listSeries();
    return res.status(200).json({ data });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
