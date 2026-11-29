/**
 * Lets Cloudflare keep the page and the data for a day, in place of 5 minutes, so most Visitors get them from the
 * nearest Cloudflare site and never wait for this server. The data and the page change only when the server restarts,
 * so the server empties Cloudflare's cache for its host at each start. Without the two variables below nothing changes:
 * the server sends no extra header, and Cloudflare keeps data for the 5 minutes that Cache-Control states.
 *
 * CLOUDFLARE_ZONE_ID is the zone of the site's domain. CLOUDFLARE_API_TOKEN needs the "Cache Purge" permission on
 * that zone only. The host comes from SITE_URL.
 */

const EDGE_SECONDS = 24 * 60 * 60;
// During a deployment the old container can still answer for a short time after the new one has started, and
// Cloudflare would then keep an old answer. A second purge after this delay removes it.
const SECOND_PURGE_MS = 5 * 60 * 1000;

export interface EdgeCache {
  /** The value of the Cloudflare-CDN-Cache-Control header, or "" when the edge cache is not set up. */
  header: string;
  /** Empties Cloudflare's cache for the host now, and once more later. */
  purgeAtStart(log: { info(o: object, m: string): void; warn(o: object, m: string): void }): void;
}

export function edgeCache(env: Record<string, string | undefined>, host: string, fetcher: typeof fetch = fetch): EdgeCache {
  const zone = env["CLOUDFLARE_ZONE_ID"]?.trim() ?? "";
  const token = env["CLOUDFLARE_API_TOKEN"]?.trim() ?? "";
  if (!zone || !token || !host || !/^[0-9a-f]{32}$/.test(zone)) return { header: "", purgeAtStart() {} };
  const purge = async (log: Parameters<EdgeCache["purgeAtStart"]>[0]) => {
    try {
      const res = await fetcher(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ hosts: [host] }),
      });
      if (res.ok) log.info({ host }, "Cloudflare cache emptied");
      else log.warn({ host, status: res.status }, "Cloudflare did not empty its cache, so Visitors can see the previous data for up to a day");
    } catch (err) {
      log.warn({ host, err }, "Cloudflare could not be reached to empty its cache, so Visitors can see the previous data for up to a day");
    }
  };
  return {
    header: `max-age=${EDGE_SECONDS}`,
    purgeAtStart(log) {
      void purge(log);
      setTimeout(() => void purge(log), SECOND_PURGE_MS).unref();
    },
  };
}
