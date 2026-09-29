import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ensureBazarSheetTabs } from "@/integrations/google-sheets.server";
import { BAZAR_SHEETS_SCHEMA } from "@/integrations/google-sheets.schema";

export const initializeGoogleSheets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    if (data !== null && (typeof data !== "object" || Array.isArray(data))) {
      throw new Error("Pedido inválido.");
    }
    return {};
  })
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error) throw new Error("Não foi possível verificar as permissões do administrador.");
    if (!data) throw new Error("Apenas o administrador pode preparar a base de dados Google Sheets.");

    await ensureBazarSheetTabs(BAZAR_SHEETS_SCHEMA);
    return {
      ok: true,
      tabs: Object.keys(BAZAR_SHEETS_SCHEMA),
      message: "Os separadores e cabeçalhos foram verificados. Os dados existentes não foram apagados.",
    };
  });
