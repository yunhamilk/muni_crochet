// Cloudflare Pages runs this for every address under /api. All the work is in server/api.ts.
import { handle, type Env } from '../../server/api'

export const onRequest = ({ request, env }: { request: Request; env: Env }) => handle(request, env)
