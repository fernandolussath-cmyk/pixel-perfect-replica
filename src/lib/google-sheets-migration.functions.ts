import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  appendSheetRows,
  ensureBazarSheetTabs,
  getSheetValues,
} from "@/integrations/google-sheets.server";
import { BAZAR_SHEETS_SCHEMA } from "@/integrations/google-sheets.schema";

const BATCH_SIZE = 200;

function toCell(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return JSON.stringify(value);
}

export const migrateSupabaseDataToGoogleSheets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    if (data !== null && (typeof data !== "object" || Array.isArray(data))) {
      throw new Error("Pedido de migração inválido.");
    }
    return {};
  })
  .handler(async ({ context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error("Não foi possível confirmar as permissões de administrador.");
    if (!isAdmin) throw new Error("Apenas o administrador pode migrar os dados.");

    await ensureBazarSheetTabs(BAZAR_SHEETS_SCHEMA);
    const report: { table: string; source: number; inserted: number; alreadyPresent: number }[] = [];

    for (const [table, headers] of Object.entries(BAZAR_SHEETS_SCHEMA)) {
      if (!headers.includes("id")) {
        throw new Error(`Migração interrompida: a tabela ${table} não tem uma coluna ID definida.`);
      }

      const existingRows = await getSheetValues(table, "A:ZZ");
      const headerRow = existingRows[0] ?? [];
      const idIndex = headers.indexOf("id");
      if (headers.some((header, index) => headerRow[index] !== header)) {
        throw new Error(`Migração interrompida: cabeçalhos incompatíveis no separador "${table}". Nenhum dado dessa tabela foi alterado.`);
      }
      const existingIds = new Set(
        existingRows.slice(1).map((row) => row[idIndex] ?? "").filter(Boolean),
      );

      let offset = 0;
      let sourceCount = 0;
      let insertedCount = 0;
      let presentCount = 0;
      while (true) {
        const { data, error } = await (supabaseAdmin as any)
          .from(table)
          .select("*")
          .range(offset, offset + BATCH_SIZE - 1);
        if (error) throw new Error(`Falha ao ler ${table} no Supabase: ${error.message}`);
        const records = (data ?? []) as Record<string, unknown>[];
        sourceCount += records.length;
        const newRows: (string | number | boolean)[][] = [];
        for (const record of records) {
          const id = String(record["id"] ?? "");
          if (!id) throw new Error(`Migração interrompida: foi encontrado um registo sem ID na tabela ${table}.`);
          if (existingIds.has(id)) {
            presentCount++;
            continue;
          }
          newRows.push(headers.map((header) => toCell(record[header])));
          existingIds.add(id);
        }

        for (let start = 0; start < newRows.length; start += BATCH_SIZE) {
          const batch = newRows.slice(start, start + BATCH_SIZE);
          await appendSheetRows(table, batch);
          insertedCount += batch.length;
        }
        if (records.length < BATCH_SIZE) break;
        offset += BATCH_SIZE;
      }
      report.push({ table, source: sourceCount, inserted: insertedCount, alreadyPresent: presentCount });
    }

    return {
      ok: true,
      report,
      message: "Migração inicial concluída. Os registos existentes no Sheets foram preservados; os novos foram adicionados. Confirma os totais antes de mudar as leituras e gravações da aplicação.",
    };
  });
