import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-webhook-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const VALID_STATUSES = new Set(['captured', 'failed', 'refunded']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jsonResponse(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {status: 204, headers: CORS_HEADERS});
  }

  if (req.method !== 'POST') {
    return jsonResponse({error: 'Méthode non autorisée'}, 405);
  }

  const expectedSecret = Deno.env.get('PAYMENT_WEBHOOK_SECRET') ?? '';
  const providedSecret = req.headers.get('x-webhook-secret') ?? '';

  if (!expectedSecret || !providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return jsonResponse({error: 'Signature webhook invalide'}, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({error: 'Corps JSON invalide'}, 400);
  }

  const providerRef =
    typeof body.provider_reference === 'string' ? body.provider_reference.trim() : '';
  const status = typeof body.status === 'string' ? body.status.trim() : '';
  const orgId = typeof body.org_id === 'string' ? body.org_id.trim() : '';

  if (!providerRef || providerRef.length > 128) {
    return jsonResponse({error: 'provider_reference invalide'}, 400);
  }
  if (!VALID_STATUSES.has(status)) {
    return jsonResponse({error: 'status invalide (captured, failed, refunded)'}, 400);
  }
  if (!UUID_RE.test(orgId)) {
    return jsonResponse({error: 'org_id UUID invalide'}, 400);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({error: 'Configuration serveur Supabase manquante'}, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {persistSession: false, autoRefreshToken: false},
  });

  const {error} = await supabase.rpc('process_payment_webhook', {
    p_provider_ref: providerRef,
    p_status: status,
    p_org_id: orgId,
  });

  if (error) {
    return jsonResponse({error: error.message}, 400);
  }

  return jsonResponse({ok: true, provider_reference: providerRef, status}, 200);
});
