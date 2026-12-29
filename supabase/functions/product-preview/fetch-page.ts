const MAX_BYTES = 4_000_000
const MAX_REDIRECTS = 5
const TIMEOUT_MS = 12_000

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.6',
}

export function isPrivateIp(ip: string): boolean {
  const v4 = ip.toLowerCase().replace(/^::ffff:/, '')
  const m = v4.match(/^(\d+)\.(\d+)\.\d+\.\d+$/)
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])]
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) ||
      (a === 198 && (b === 18 || b === 19))
  }
  // IPv6 : seul l'espace public 2000::/3 est accepté, sans les tunnels Teredo (2001:0::) et 6to4 (2002::),
  // qui peuvent contenir une adresse IPv4 privée.
  const v6 = ip.toLowerCase()
  return !/^[23][0-9a-f]{3}:/.test(v6) || /^2001:0{0,4}:/.test(v6) || v6.startsWith('2002:')
}

/** Refuse tout ce qui ne mène pas à un site web public. */
async function assertPublic(url: URL): Promise<void> {
  // « exemple.internal. » désigne la même machine que « exemple.internal ».
  const host = url.hostname.toLowerCase().replace(/\.+$/, '')
  const literal = host.startsWith('[') || /^[\d.]+$/.test(host)
  if (
    !/^https?:$/.test(url.protocol) || url.port || url.username || url.password || literal ||
    !host.includes('.') || /\.(local|internal|intranet|localhost|localdomain|lan|home|corp|arpa|test|invalid|onion)$/.test(host)
  ) throw new Error('forbidden')

  const lookups = await Promise.allSettled([Deno.resolveDns(host, 'A'), Deno.resolveDns(host, 'AAAA')])
  const ips = lookups.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  if (!ips.length) throw new Error('unresolved')
  if (ips.some(isPrivateIp)) throw new Error('forbidden')
}

export async function fetchPage(start: string): Promise<{ status: number; url: string; body: string }> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  let url = new URL(start)
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    await assertPublic(url)
    const res = await fetch(url, { headers: HEADERS, redirect: 'manual', signal })
    const location = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel()
      url = new URL(location, url)
      continue
    }
    return { status: res.status, url: url.href, body: await readBody(res) }
  }
  throw new Error('too_many_redirects')
}

async function readBody(res: Response): Promise<string> {
  const type = res.headers.get('content-type') ?? ''
  if (!/html|xml|json|text|javascript/i.test(type) || !res.body) {
    await res.body?.cancel()
    return ''
  }
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of res.body) {
    chunks.push(chunk)
    size += chunk.length
    if (size >= MAX_BYTES) break
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const c of chunks) {
    bytes.set(c, offset)
    offset += c.length
  }
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048))
  const charset = type.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? 'utf-8'
  try {
    return new TextDecoder(charset).decode(bytes)
  } catch {
    return new TextDecoder().decode(bytes)
  }
}
