import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);
  const length = Number(req.headers.get("content-length") || 0);
  if (length > 65536) return json({ error: "Requête trop volumineuse." }, 413);

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return json({ error: "Connexion requise." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!supabaseUrl || !publishableKey) return json({ error: "Configuration Supabase manquante." }, 500);

  const supabase = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: userData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !userData.user) return json({ error: "Session invalide ou expirée." }, 401);

    const { data: role, error: roleError } = await supabase.rpc("nova_my_role");
    if (roleError || !["owner", "admin"].includes(role)) {
      return json({ error: "Accès réservé aux administrateurs NOVA." }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body.action === "string" ? body.action : "";

    const recordEvent = async (eventAction: string, details: Record<string, unknown> = {}) => {
      const { error } = await supabase.from("nova_ai_events").insert({
        actor_id: userData.user.id, action: eventAction, details,
      });
      if (error) console.error("NOVA AI event log failed", error.message);
    };

    if (action === "health") {
      return json({ ok: true, service: "nova-ai-cloud", version: "0.2.0", role });
    }

    if (action === "stats") {
      const [memory, models, events] = await Promise.all([
        supabase.from("nova_ai_memory").select("id", { count: "exact", head: true }),
        supabase.from("nova_ai_models").select("id", { count: "exact", head: true }),
        supabase.from("nova_ai_events").select("id", { count: "exact", head: true }),
      ]);
      const err = memory.error ?? models.error ?? events.error;
      if (err) throw err;
      return json({ memory_entries: memory.count ?? 0, models: models.count ?? 0, events: events.count ?? 0, role });
    }

    if (action === "memory_list") {
      const limit = Math.min(Math.max(Number(body.limit) || 30, 1), 100);
      let query = supabase.from("nova_ai_memory")
        .select("id,content,category,source,tags,created_at")
        .order("created_at", { ascending: false }).limit(limit);
      if (typeof body.category === "string" && body.category !== "ALL") query = query.eq("category", body.category);
      const { data, error } = await query;
      if (error) throw error;
      return json({ entries: data ?? [] });
    }

    if (action === "memory_add") {
      const content = typeof body.content === "string" ? body.content.trim() : "";
      const category = typeof body.category === "string" ? body.category : "CHAT_GENERAL";
      const source = typeof body.source === "string" ? body.source.trim().slice(0, 256) : "NOVA Admin";
      const allowed = ["OPTIMISATION_PC", "GUIDE_JEU", "DIAGNOSTIC_FPS", "CHAT_GENERAL", "GENERAL"];
      if (!content || content.length > 12000) return json({ error: "Le texte doit contenir entre 1 et 12 000 caractères." }, 400);
      if (!allowed.includes(category)) return json({ error: "Catégorie invalide." }, 400);
      const { data, error } = await supabase.from("nova_ai_memory").insert({
        content, category, source: source || "NOVA Admin", created_by: userData.user.id,
      }).select("id,category,created_at").single();
      if (error) throw error;
      await recordEvent("memory.add", { id: data.id, category });
      return json({ added: 1, entry: data }, 201);
    }

    if (action === "memory_delete") {
      const id = Number(body.id);
      if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Identifiant mémoire invalide." }, 400);
      const { error } = await supabase.from("nova_ai_memory").delete().eq("id", id);
      if (error) throw error;
      await recordEvent("memory.delete", { id });
      return json({ deleted: true });
    }

    if (action === "model_list") {
      const { data, error } = await supabase.from("nova_ai_models")
        .select("id,name,version,storage_path,status,metadata,created_at")
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return json({ models: data ?? [] });
    }

    if (action === "model_register") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const version = typeof body.version === "string" ? body.version.trim() : "";
      const storagePath = typeof body.storage_path === "string" ? body.storage_path : "";
      const metadata = body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata) ? body.metadata : {};
      if (!name || name.length > 120 || !version || version.length > 64 ||
          !/^[a-zA-Z0-9._-]{1,160}$/.test(storagePath)) {
        return json({ error: "Métadonnées de modèle invalides." }, 400);
      }
      const { data: files, error: storageError } = await supabase.storage
        .from("nova-ai-models").list("", { search: storagePath, limit: 5 });
      if (storageError) throw storageError;
      if (!files?.some((file) => file.name === storagePath)) {
        return json({ error: "Fichier absent du stockage privé NOVA AI." }, 404);
      }
      const { data, error } = await supabase.from("nova_ai_models").insert({
        name, version, storage_path: storagePath, status: "draft",
        metadata, created_by: userData.user.id,
      }).select("id,name,version,storage_path,status,metadata,created_at").single();
      if (error) throw error;
      await recordEvent("model.register", { id: data.id, name, version });
      return json({ model: data }, 201);
    }

    if (action === "policy_list") {
      const { data, error } = await supabase.from("nova_ai_policies")
        .select("role,config,updated_at").order("role");
      if (error) throw error;
      return json({ policies: data ?? [], role });
    }

    if (action === "policy_update") {
      const targetRole = typeof body.role === "string" ? body.role : "";
      const config = body.config;
      if (!["owner", "admin", "public"].includes(targetRole) || !config ||
          typeof config !== "object" || Array.isArray(config)) {
        return json({ error: "Règle ou configuration invalide." }, 400);
      }
      if (config.core_safety !== true) return json({ error: "Les protections fondamentales ne peuvent pas être désactivées." }, 400);
      if (role !== "owner" && targetRole === "owner") return json({ error: "Seul le propriétaire peut modifier les règles Owner." }, 403);
      if (JSON.stringify(config).length > 12000) return json({ error: "Configuration trop volumineuse." }, 400);
      const { data, error } = await supabase.from("nova_ai_policies").upsert({
        role: targetRole, config, updated_by: userData.user.id, updated_at: new Date().toISOString(),
      }, { onConflict: "role" }).select("role,config,updated_at").single();
      if (error) throw error;
      await recordEvent("policy.update", { role: targetRole });
      return json({ policy: data });
    }

    if (action === "event_list") {
      const { data, error } = await supabase.from("nova_ai_events")
        .select("id,actor_id,action,details,created_at")
        .order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return json({ events: data ?? [] });
    }

    return json({ error: "Action inconnue." }, 400);
  } catch (error) {
    console.error("nova-ai-cloud error", error);
    return json({ error: "Erreur interne NOVA AI. Consulte les journaux Supabase." }, 500);
  }
});
