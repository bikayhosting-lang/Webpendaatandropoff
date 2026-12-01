
// BI KAY — API pendataan seller & scan paket dropoff.
import { createClient } from "npm:@supabase/supabase-js@2";
import bcrypt from "npm:bcryptjs@2.4.3";
import jwt from "npm:jsonwebtoken@9.0.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const JWT_SECRET = Deno.env.get("JWT_SECRET") ?? "bikay-dev-secret-change-me";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

function serviceClient() {
  return createClient(SUPABASE_URL, SERVICE_ROLE, {
    auth: { persistSession: false },
  });
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errorJson(message: string, status = 400, field?: string) {
  return json({ error: message, field }, status);
}

type AdminPayload = {
  admin_id: number;
  username: string;
};

function verifyAdmin(req: Request): AdminPayload | null {
  const header = req.headers.get("Authorization") ?? "";
  if (!header.startsWith("Bearer ")) return null;

  try {
    return jwt.verify(header.slice(7), JWT_SECRET) as AdminPayload;
  } catch {
    return null;
  }
}

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

function normalizeAwb(value: string): string {
  return value.trim().toUpperCase();
}

function isValidPhone(value: string): boolean {
  const d = digits(value);
  return d.length >= 9 && d.length <= 15;
}

// --- HELPERS -----------------------------------------------------------

async function findOrCreateSeller(
  admin: ReturnType<typeof serviceClient>,
  body: {
    seller_id?: number | null;
    seller_name: string;
    whatsapp_number: string;
    backup_phone: string | null;
    seller_address: string;
  },
): Promise<{ seller_id: number }> {
  // Jika seller sudah dipilih dari pencarian, perbarui datanya.
  if (body.seller_id) {
    const { data, error } = await admin
      .from("sellers")
      .update({
        seller_name: body.seller_name,
        whatsapp_number: body.whatsapp_number,
        backup_phone: body.backup_phone,
        seller_address: body.seller_address,
        updated_at: new Date().toISOString(),
      })
      .eq("seller_id", body.seller_id)
      .select("seller_id")
      .maybeSingle();

    if (error) {
      throw new Error(`Gagal memperbarui seller: ${error.message}`);
    }

    if (data?.seller_id) {
      return { seller_id: Number(data.seller_id) };
    }
  }

  // Seller baru: buat kode dan simpan ke database.
  const sellerCode =
    `SLR-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`;

  const { data, error } = await admin
    .from("sellers")
    .insert({
      seller_code: sellerCode,
      seller_name: body.seller_name,
      whatsapp_number: body.whatsapp_number,
      backup_phone: body.backup_phone,
      seller_address: body.seller_address,
    })
    .select("seller_id")
    .single();

  if (error) {
    throw new Error(`Gagal menyimpan seller: ${error.message}`);
  }

  if (!data?.seller_id) {
    throw new Error("ID seller tidak dikembalikan database.");
  }

  return { seller_id: Number(data.seller_id) };
}

async function checkDuplicates(
  admin: ReturnType<typeof serviceClient>,
  awbList: string[],
): Promise<
  Array<{
    awb: string;
    location_name: string;
    seller_name: string;
    scanned_at: string;
  }>
> {
  if (awbList.length === 0) return [];

  const { data, error } = await admin
    .from("packages")
    .select(
      "awb_number, scanned_at, location:dropoff_locations(location_name), seller:sellers(seller_name)",
    )
    .in("awb_number", awbList);

  if (error) {
    throw new Error("Gagal memeriksa duplikat resi.");
  }

  return (data ?? []).map((row: Record<string, unknown>) => {
    const location = row.location as {
      location_name: string;
    } | null;

    const seller = row.seller as {
      seller_name: string;
    } | null;

    return {
      awb: String(row.awb_number),
      location_name: location?.location_name ?? "-",
      seller_name: seller?.seller_name ?? "-",
      scanned_at: String(row.scanned_at),
    };
  });
}

// --- HANDLERS ----------------------------------------------------------

async function handleLocations() {
  const admin = serviceClient();

  const { data, error } = await admin
    .from("dropoff_locations")
    .select("location_id, location_type, location_name, mdp_name")
    .eq("is_active", true);

  if (error) {
    return errorJson("Gagal memuat lokasi.", 500);
  }

  return json({ locations: data });
}

async function handleSellers(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";

  if (q.length < 2) {
    return json({ sellers: [] });
  }

  const admin = serviceClient();

  const { data, error } = await admin
    .from("sellers")
    .select(
      "seller_id, seller_code, seller_name, whatsapp_number, backup_phone, seller_address, updated_at",
    )
    .or(
      `seller_name.ilike.%${q}%,whatsapp_number.ilike.%${q}%,backup_phone.ilike.%${q}%`,
    )
    .limit(10);

  if (error) {
    return errorJson("Gagal mencari seller.", 500);
  }

  return json({ sellers: data });
}

async function handleCheckDuplicates(req: Request) {
  const body = await req.json().catch(() => ({}));

  const list: string[] = Array.isArray(body.awb_numbers)
    ? body.awb_numbers.map(normalizeAwb).filter(Boolean).slice(0, 500)
    : [];

  const admin = serviceClient();
  const duplicates = await checkDuplicates(admin, list);

  return json({ ok: true, duplicates });
}

async function handleSubmitTransaction(req: Request) {
  const body = await req.json().catch(() => null);

  if (!body) {
    return errorJson("Data tidak valid.");
  }

  const locationId = Number(body.location_id);

  const mdpName =
    typeof body.mdp_name === "string" && body.mdp_name.trim()
      ? body.mdp_name.trim()
      : null;

  const seller = body.seller ?? {};

  const rawAwbs: string[] = Array.isArray(body.awb_numbers)
    ? body.awb_numbers.map(normalizeAwb).filter(Boolean)
    : [];

  const awbList = Array.from(new Set(rawAwbs)).slice(0, 500);

  if (!Number.isInteger(locationId) || locationId <= 0) {
    return errorJson("Lokasi dropoff tidak valid.", 400, "location");
  }

  if (!seller.seller_name || !String(seller.seller_name).trim()) {
    return errorJson("Nama seller wajib diisi.", 400, "seller_name");
  }

  const wa = digits(String(seller.whatsapp_number ?? ""));

  if (!isValidPhone(wa)) {
    return errorJson(
      "Nomor WhatsApp tidak valid (9-15 digit).",
      400,
      "whatsapp_number",
    );
  }

  const backup = seller.backup_phone
    ? digits(String(seller.backup_phone))
    : "";

  if (backup && !isValidPhone(backup)) {
    return errorJson("Nomor cadangan tidak valid.", 400, "backup_phone");
  }

  if (!seller.seller_address || !String(seller.seller_address).trim()) {
    return errorJson("Alamat seller wajib diisi.", 400, "seller_address");
  }

  if (awbList.length === 0) {
    return errorJson("Tidak ada paket yang dipindai.", 400, "packages");
  }

  const admin = serviceClient();

  // Validasi lokasi.
  const { data: location, error: locError } = await admin
    .from("dropoff_locations")
    .select("location_id, location_type, location_name")
    .eq("location_id", locationId)
    .eq("is_active", true)
    .maybeSingle();

  if (locError || !location) {
    return errorJson("Lokasi dropoff tidak ditemukan.", 400, "location");
  }

  if (location.location_type === "MDP" && !mdpName) {
    return errorJson(
      "Nama MDP wajib diisi untuk lokasi MDP.",
      400,
      "mdp_name",
    );
  }

  // Periksa duplikat sebelum menyimpan.
  const duplicates = await checkDuplicates(admin, awbList);

  if (duplicates.length > 0) {
    return json(
      {
        error: "Resi sudah terdaftar sebelumnya.",
        duplicates,
      },
      409,
    );
  }

  // PERBAIKAN:
  // findOrCreateSeller mengembalikan langsung { seller_id },
  // bukan objek { data, error }.
  const sellerRow = await findOrCreateSeller(admin, {
    seller_id: seller.seller_id ?? null,
    seller_name: String(seller.seller_name).trim(),
    whatsapp_number: wa,
    backup_phone: backup || null,
    seller_address: String(seller.seller_address).trim(),
  });

  if (!sellerRow?.seller_id) {
    return errorJson("ID seller tidak ditemukan setelah penyimpanan.", 500);
  }

  // Buat transaksi.
  const reference =
    `TRX-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

  const { data: transaction, error: trxError } = await admin
    .from("transactions")
    .insert({
      transaction_reference: reference,
      seller_id: sellerRow.seller_id,
      location_id: locationId,
      mdp_name: mdpName,
      total_packages: awbList.length,
      status: "SUBMITTED",
    })
    .select("transaction_id")
    .single();

  if (trxError || !transaction) {
    return errorJson(
      `Gagal menyimpan transaksi: ${trxError?.message ?? "Data transaksi kosong."}`,
      500,
    );
  }

  // Simpan seluruh paket.
  const rows = awbList.map((awb) => ({
    transaction_id: transaction.transaction_id as number,
    seller_id: sellerRow.seller_id,
    location_id: locationId,
    awb_number: awb,
    scanned_at: new Date().toISOString(),
  }));

  const { error: pkgError } = await admin
    .from("packages")
    .insert(rows);

  if (pkgError) {
    // Rollback manual: hapus transaksi jika paket gagal disimpan.
    await admin
      .from("transactions")
      .delete()
      .eq("transaction_id", transaction.transaction_id);

    return errorJson(
      `Gagal menyimpan paket: ${pkgError.message}`,
      500,
    );
  }

  return json({
    ok: true,
    transaction_reference: reference,
    total_packages: awbList.length,
  });
}

async function handleAdminLogin(req: Request) {
  const body = await req.json().catch(() => ({}));

  const username =
    typeof body.username === "string" ? body.username.trim() : "";

  const password =
    typeof body.password === "string" ? body.password : "";

  if (!username || !password) {
    return errorJson("Username dan password wajib diisi.");
  }

  const admin = serviceClient();

  const { data: adminRow, error } = await admin
    .from("admins")
    .select("admin_id, username, password_hash")
    .eq("username", username)
    .maybeSingle();

  if (error || !adminRow) {
    return errorJson("Username atau password salah.", 401);
  }

  const match = await bcrypt.compare(
    password,
    adminRow.password_hash as string,
  );

  if (!match) {
    return errorJson("Username atau password salah.", 401);
  }

  await admin.from("activity_logs").insert({
    admin_id: adminRow.admin_id,
    action: "LOGIN",
    description: `Admin ${adminRow.username} berhasil login`,
  });

  const token = jwt.sign(
    {
      admin_id: adminRow.admin_id,
      username: adminRow.username,
    },
    JWT_SECRET,
    { expiresIn: "12h" },
  );

  return json({ ok: true, token });
}

async function handleAdminPackages(req: Request) {
  const auth = verifyAdmin(req);

  if (!auth) {
    return errorJson("Sesi berakhir. Silakan login kembali.", 401);
  }

  const params = new URL(req.url).searchParams;

  const q = params.get("q")?.trim() ?? "";
  const location = params.get("location")?.trim() ?? "";
  const dateFrom = params.get("date_from")?.trim() ?? "";
  const dateTo = params.get("date_to")?.trim() ?? "";

  const admin = serviceClient();

  let query = admin
    .from("packages")
    .select(
      `package_id, awb_number, scanned_at,
       transaction:transactions(transaction_reference, submitted_at, mdp_name),
       location:dropoff_locations(location_name, location_type),
       seller:sellers(seller_name, whatsapp_number, backup_phone, seller_address)`,
    )
    .order("scanned_at", { ascending: false })
    .limit(1000);

  if (location) {
    query = query.eq(
      "location.dropoff_locations.location_type",
      location,
    );
  }

  const { data, error } = await query;

  if (error) {
    return errorJson("Gagal memuat data paket.", 500);
  }

  const rows = (data ?? [])
    .filter((row: Record<string, unknown>) => {
      const seller = row.seller as {
        seller_name: string;
      } | null;

      if (
        q &&
        seller &&
        !seller.seller_name.toLowerCase().includes(q.toLowerCase()) &&
        !String(row.awb_number).toLowerCase().includes(q.toLowerCase())
      ) {
        return false;
      }

      if (dateFrom && String(row.scanned_at).slice(0, 10) < dateFrom) {
        return false;
      }

      if (dateTo && String(row.scanned_at).slice(0, 10) > dateTo) {
        return false;
      }

      return true;
    })
    .map((row: Record<string, unknown>) => {
      const transaction = row.transaction as {
        transaction_reference: string;
        submitted_at: string;
        mdp_name: string | null;
      } | null;

      const loc = row.location as {
        location_name: string;
        location_type: string;
      } | null;

      const seller = row.seller as {
        seller_name: string;
        whatsapp_number: string;
        backup_phone: string | null;
        seller_address: string;
      } | null;

      return {
        package_id: row.package_id,
        transaction_reference:
          transaction?.transaction_reference ?? "",
        location_name: loc?.location_name ?? "",
        location_type: loc?.location_type ?? "",
        mdp_name: transaction?.mdp_name ?? null,
        seller_name: seller?.seller_name ?? "",
        whatsapp_number: seller?.whatsapp_number ?? "",
        backup_phone: seller?.backup_phone ?? null,
        seller_address: seller?.seller_address ?? "",
        awb_number: row.awb_number,
        scanned_at: row.scanned_at,
        submitted_at: transaction?.submitted_at ?? "",
      };
    });

  return json({ ok: true, rows });
}

async function handleAdminSellers(req: Request) {
  const auth = verifyAdmin(req);

  if (!auth) {
    return errorJson("Sesi berakhir. Silakan login kembali.", 401);
  }

  const admin = serviceClient();

  const { data, error } = await admin
    .from("sellers")
    .select(
      "seller_id, seller_code, seller_name, whatsapp_number, backup_phone, seller_address, created_at, updated_at",
    )
    .order("created_at", { ascending: false });

  if (error) {
    return errorJson("Gagal memuat data seller.", 500);
  }

  return json({ ok: true, sellers: data });
}

// --- ROUTER ------------------------------------------------------------

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*\/api\//, "/");

  try {
    if (path === "/locations" && req.method === "GET") {
      return await handleLocations();
    }

    if (path === "/sellers" && req.method === "GET") {
      return await handleSellers(req);
    }

    if (
      path === "/packages/check-duplicates" &&
      req.method === "POST"
    ) {
      return await handleCheckDuplicates(req);
    }

    if (path === "/transactions" && req.method === "POST") {
      return await handleSubmitTransaction(req);
    }

    if (path === "/admin/login" && req.method === "POST") {
      return await handleAdminLogin(req);
    }

    if (path === "/admin/packages" && req.method === "GET") {
      return await handleAdminPackages(req);
    }

    if (path === "/admin/sellers" && req.method === "GET") {
      return await handleAdminSellers(req);
    }

    return errorJson("Endpoint tidak ditemukan.", 404);
  } catch (err) {
    return errorJson(
      err instanceof Error ? err.message : "Terjadi kesalahan server.",
      500,
    );
  }
});
