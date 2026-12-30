import { BuyerContactDetails } from "@/components/buyer-contact-details";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { Bell, Bike, Check, CircleAlert, MapPin, PhoneCall, CreditCard, ImagePlus, LayoutDashboard, LogOut, MessageSquare, Package, RefreshCw, Settings, ShieldCheck, ShoppingCart, Store, Tags, TrendingUp, Users, Wallet, X, Truck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { FoodAdminPanel } from "@/components/food-admin";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin, useSession } from "@/hooks/use-session";
import { setProductStatus, setServiceStatus, setSellerBlock, reviewCommissionPayment, getAdminBuyerPaymentProofs, reviewAdminBuyerPaymentProof, saveCategory, deleteCategory, markNotificationsRead, saveSettings, uploadSiteLogo, deleteComment, ensureConfiguredAdmin } from "@/lib/admin.functions";
import { reviewMototaxiDriver, reviewMototaxiPassenger, adminMarkMototaxiCommissionPaid, adminRejectMototaxiCommissionPayment, getAdminMototaxiCommissionProofUrl, getAdminMototaxiReports, getAdminMototaxiDurationAlerts, getAdminMototaxiEmergencyAlerts, setAdminMototaxiEmergencyAlertStatus, getAdminTaxiDocumentUrl } from "@/lib/mototaxi.functions";
import { initializeGoogleSheets } from "@/lib/google-sheets.functions";
import { migrateSupabaseDataToGoogleSheets } from "@/lib/google-sheets-migration.functions";
import { formatKz, formatDate, formatDateTime } from "@/lib/format";
import { signedProofUrl, useSignedImageUrls } from "@/lib/images";
import { ExpressAdminPanel } from "@/components/express-admin";
import { AffiliateAdminPanel } from "@/components/affiliate-admin-panel";
import { ProvinceAvailabilityAdmin } from "@/components/province-availability-admin";
import { MarketplaceExpressDispatchPanel } from "@/components/marketplace-express-dispatch-panel";
import { CompanyServicesAdminPanel } from "@/components/company-services-admin";
import { AdminLiveRideMonitor } from "@/components/admin-live-ride-monitor";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Administração — Bazar do Bié" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AdminPage,
});

type Tab = "resumo" | "produtos" | "compras" | "servicos" | "vendedores" | "afiliados" | "parceiros" | "mototaxi" | "express" | "alimentacao" | "pagamentos" | "categorias" | "comentarios" | "publicidade" | "definicoes" | "notificacoes";
type MototaxiAdminSection = "viagens" | "passageiros" | "motoqueiros";
type MototaxiVerificationFilter = "todos" | "verificados" | "nao_verificados";

const btn = "inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition disabled:opacity-50";
const primary = btn + " bg-primary text-primary-foreground";
const outline = btn + " border border-border bg-background hover:bg-secondary";

function mototaxiReportDayKey(value: string | null | undefined) {
  if (!value) return "sem-data";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "sem-data";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Luanda", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function mototaxiReportDayLabel(key: string) {
  if (key === "sem-data") return "Data não registada";
  const [year = 1970, month = 1, day = 1] = key.split("-").map(Number);
  const label = new Intl.DateTimeFormat("pt-AO", {
    timeZone: "Africa/Luanda", weekday: "long", day: "numeric", month: "long", year: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
  return label.charAt(0).toLocaleUpperCase("pt-AO") + label.slice(1);
}

function AdminPage() {
  const qc = useQueryClient();
  // Acesso administrativo sincronizado com a conta configurada no site.
  const { user } = useSession();
  const { isAdmin, loading } = useIsAdmin();
  const [tab, setTab] = useState<Tab>("resumo");
  const [mototaxiSection, setMototaxiSection] = useState<MototaxiAdminSection>("viagens");
  const [selectedEmergencyAlertId, setSelectedEmergencyAlertId] = useState<string | null>(null);
  const [transportType, setTransportType] = useState<"moto" | "carro">("moto");
  const [mototaxiPassengerFilter, setMototaxiPassengerFilter] = useState<MototaxiVerificationFilter>("todos");
  const [mototaxiDriverFilter, setMototaxiDriverFilter] = useState<MototaxiVerificationFilter>("todos");
  const [busyId, setBusyId] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [logoUploadBusy, setLogoUploadBusy] = useState(false);
  const [sheetsBusy, setSheetsBusy] = useState(false);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [homepageAdFiles, setHomepageAdFiles] = useState<File[]>([]);
  const [homepageAdUploadBusy, setHomepageAdUploadBusy] = useState(false);
  const [settingsForm, setSettingsForm] = useState({contactEmail:"",adminEmail:"",whatsapp:"",instagramUrl:"",deliveryNote:""});
  const [partnerDrafts, setPartnerDrafts] = useState<Record<string, any>>({});
  const [partnerMonth, setPartnerMonth] = useState(new Date().toISOString().slice(0, 7));
  const [partnerBusyId, setPartnerBusyId] = useState("");

  const products = useQuery({ queryKey: ["admin-products"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("products").select("id,name,description,price,quantity,sold_count,status,created_at,location,rejection_reason,seller_id,product_images(url,position),sellers(full_name,store_name,phone)").order("created_at", {ascending:false}).limit(200);
    if (error) throw error; return data ?? [];
  }});
  const productReviewImagePaths = (products.data ?? []).flatMap((product: any) =>
    (product.product_images ?? []).map((image: any) => image.url).filter(Boolean),
  );
  const { data: productReviewImageUrls } = useSignedImageUrls(productReviewImagePaths);
  const purchases = useQuery({ queryKey: ["admin-purchases"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await (supabase as any)
      .from("product_reservations")
      .select("id,product_id,seller_id,buyer_name,buyer_phone,buyer_alternate_phone,buyer_address,public_landmarks,payment_method,requested_quantity,status,created_at,expires_at,products(name,price),sellers(full_name,store_name,phone)")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return data ?? [];
  }});
  const services = useQuery({ queryKey: ["admin-services"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await (supabase as any).from("services").select("id,title,category,description,price_from,pricing_details,municipality,contact_phone,travel_mode,service_area,is_available,working_days,working_hours,status,created_at,sellers(full_name,store_name)").order("created_at", {ascending:false}).limit(200);
    if (error) throw error; return data ?? [];
  }});
  const sellers = useQuery({ queryKey: ["admin-sellers"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("sellers").select("id,user_id,full_name,store_name,phone,municipality,account_status,can_publish,block_reason,created_at").order("created_at", {ascending:false}).limit(200);
    if (error) throw error; return data ?? [];
  }});
  const mototaxiPassengers = useQuery({
    queryKey: ["admin-mototaxi-passengers"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("mototaxi_passengers")
        .select("id,user_id,full_name,phone,bi_number,photo_path,bi_status,terms_accepted_at,created_at,updated_at")
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      const rows = data ?? [];
      const userIds = [...new Set(rows.map((row: any) => row.user_id as string).filter(Boolean))];
      if (!userIds.length) return rows;
      const { data: profiles } = await supabase.from("profiles")
        .select("id,full_name,phone,municipality")
        .in("id", userIds as string[]);
      const profilesById = new Map((profiles ?? []).map((profile: any) => [profile.id, profile]));
      return rows.map((row: any) => {
        const profile = profilesById.get(row.user_id) as any;
        return {
          ...row,
          full_name: row.full_name?.trim() || profile?.full_name?.trim() || "Nome não disponível",
          phone: row.phone?.trim() || profile?.phone?.trim() || "Telefone não disponível",
          municipality: row.municipality || profile?.municipality || null,
        };
      });
    },
    refetchInterval: 10000,
  });
  const mototaxiDrivers = useQuery({
    queryKey: ["admin-mototaxi-drivers"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("mototaxi_drivers")
        .select("id,user_id,full_name,phone,municipality,bi_number,photo_path,vehicle_photo_path,vehicle_type,license_photo_path,bi_front_photo_path,bi_back_photo_path,bi_status,documents_status,test_drive_status,test_drive_notes,approval_status,is_available,vehicle_make,vehicle_model,vehicle_color,vehicle_plate,rating,trips_count,accepted_payment_methods,lat,lng,location_updated_at,created_at")
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      const rows = data ?? [];
      const userIds = [...new Set(rows.map((row: any) => row.user_id as string).filter(Boolean))];
      if (!userIds.length) return rows;
      const { data: profiles } = await supabase.from("profiles")
        .select("id,full_name,phone,municipality")
        .in("id", userIds as string[]);
      const profilesById = new Map((profiles ?? []).map((profile: any) => [profile.id, profile]));
      return rows.map((row: any) => {
        const profile = profilesById.get(row.user_id) as any;
        return {
          ...row,
          full_name: row.full_name?.trim() || profile?.full_name?.trim() || "Nome não disponível",
          phone: row.phone?.trim() || profile?.phone?.trim() || "Telefone não disponível",
          municipality: row.municipality || profile?.municipality || null,
        };
      });
    },
    refetchInterval: 10000,
  });
  const mototaxiRides = useQuery({
    queryKey: ["admin-mototaxi-rides"],
    enabled: isAdmin,
    queryFn: async () => {
      const result = await runGetAdminMototaxiReports();
      return result.rides ?? [];
    },
    refetchInterval: 10000,
  });
  const runGetAdminMototaxiEmergencyAlerts = useServerFn(getAdminMototaxiEmergencyAlerts);
  const runSetAdminMototaxiEmergencyAlertStatus = useServerFn(setAdminMototaxiEmergencyAlertStatus);
  const mototaxiEmergencyAlerts = useQuery({
    queryKey: ["admin-mototaxi-emergency-alerts"],
    enabled: isAdmin && tab === "mototaxi",
    queryFn: async () => {
      const result = await runGetAdminMototaxiEmergencyAlerts();
      return result.alerts ?? [];
    },
    refetchInterval: 10000,
  });
  const runGetAdminMototaxiDurationAlerts = useServerFn(getAdminMototaxiDurationAlerts);
  const mototaxiDurationAlerts = useQuery({
    queryKey: ["admin-mototaxi-duration-alerts"],
    enabled: isAdmin,
    queryFn: async () => {
      const result = await runGetAdminMototaxiDurationAlerts();
      return result.alerts ?? [];
    },
    refetchInterval: 10000,
  });

  const payments = useQuery({ queryKey: ["admin-payments"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("commission_payments").select("id,amount,paid_on,method,reference,proof_path,status,admin_note,created_at,seller_id,commission_id,sellers(full_name,store_name,phone)").order("created_at", {ascending:false}).limit(200);
    if (error) throw error; return data ?? [];
  }});
  const buyerPaymentProofs = useQuery({
    queryKey: ["admin-buyer-payment-proofs"],
    enabled: isAdmin,
    queryFn: async () => {
      const result = await runGetBuyerPaymentProofs();
      return result ?? [];
    },
    refetchInterval: 15000,
  });
  const categories = useQuery({ queryKey: ["admin-categories"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("categories").select("id,name,slug,description,active,position").order("position").order("name");
    if (error) throw error; return data ?? [];
  }});
  const comments = useQuery({ queryKey: ["admin-comments"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("comments").select("id,author_name,text,status,created_at,product_id,products(name)").order("created_at", {ascending:false}).limit(200);
    if (error) throw error; return data ?? [];
  }});
  const settings = useQuery({ queryKey: ["admin-settings"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("site_settings").select("*").eq("id",true).maybeSingle();
    if (error) throw error;
    return {site:data};
  }});
  const homepageAds = useQuery({
    queryKey: ["admin-homepage-ads"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("homepage_ads")
        .select("id,storage_path,position,active,created_at")
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
  const notifications = useQuery({ queryKey: ["admin-notifications"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("notifications").select("id,type,message,read,created_at").order("created_at", {ascending:false}).limit(100);
    if (error) throw error; return data ?? [];
  }});
  const partners = useQuery({
    queryKey: ["admin-partners"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("partner_codes")
        .select("id,code,owner_name,avatar_url,active,status,starts_at,expires_at,created_at")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
  const partnerReferrals = useQuery({
    queryKey: ["admin-partner-referrals"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("partner_referrals")
        .select("id,partner_id,referred_user_id,referred_name,category,created_at")
        .order("created_at", { ascending: false })
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });
  const partnerRewards = useQuery({
    queryKey: ["admin-partner-rewards"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("partner_rewards")
        .select("id,partner_id,referred_user_id,source_type,source_id,platform_commission_kz,partner_reward_kz,platform_share_kz,status,created_at,paid_at")
        .order("created_at", { ascending: false })
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const partnerPayments = useQuery({
    queryKey: ["admin-partner-payments"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("partner_payment_records")
        .select("id,partner_id,amount_kz,note,paid_at,paid_by,created_at")
        .order("paid_at", { ascending: false })
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const runProductStatus = useServerFn(setProductStatus);
  const runServiceStatus = useServerFn(setServiceStatus);
  const runSellerBlock = useServerFn(setSellerBlock);
  const runReviewPayment = useServerFn(reviewCommissionPayment);\n  const runGetBuyerPaymentProofs = useServerFn(getAdminBuyerPaymentProofs);\n  const runReviewBuyerPaymentProof = useServerFn(reviewAdminBuyerPaymentProof);
  const runSaveCategory = useServerFn(saveCategory);
  const runDeleteCategory = useServerFn(deleteCategory);
  const runMarkNotifications = useServerFn(markNotificationsRead);
  const runSaveSettings = useServerFn(saveSettings);
  const runUploadSiteLogo = useServerFn(uploadSiteLogo);
  const runDeleteComment = useServerFn(deleteComment);
  const runInitializeGoogleSheets = useServerFn(initializeGoogleSheets);
  const runSheetsMigration = useServerFn(migrateSupabaseDataToGoogleSheets);
  const runEnsureConfiguredAdmin = useServerFn(ensureConfiguredAdmin);
  const runGetAdminMototaxiReports = useServerFn(getAdminMototaxiReports);

  useEffect(() => {
    if (!user) return;
    void runEnsureConfiguredAdmin()
      .then((result) => {
        if (result.isAdmin) {
          void qc.invalidateQueries({ queryKey: ["is-admin", user.id] });
        }
      })
      .catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    if (!settings.data) return;
    setSettingsForm({
      contactEmail:settings.data.site?.contact_email ?? "", adminEmail:settings.data.site?.admin_email ?? "",
      whatsapp:settings.data.site?.whatsapp ?? "", instagramUrl:settings.data.site?.instagram_url ?? "",
      deliveryNote:settings.data.site?.delivery_note ?? "",
    });
  }, [settings.data]);

  const runReviewMototaxi = useServerFn(reviewMototaxiDriver);
  const runGetAdminTaxiDocumentUrl = useServerFn(getAdminTaxiDocumentUrl);
  const runReviewMototaxiPassenger = useServerFn(reviewMototaxiPassenger);
  const runMarkMototaxiCommissionPaid = useServerFn(adminMarkMototaxiCommissionPaid);
  const runRejectMototaxiCommissionPayment = useServerFn(adminRejectMototaxiCommissionPayment);
  const runGetAdminMototaxiCommissionProofUrl = useServerFn(getAdminMototaxiCommissionProofUrl);

  const transportDrivers = (mototaxiDrivers.data ?? []).filter((d: any) => (d.vehicle_type === "carro" ? "carro" : "moto") === transportType);
  const transportRides = (mototaxiRides.data ?? []).filter((r: any) => (r.vehicle_type === "carro" ? "carro" : "moto") === transportType);
  const pendingMototaxiDrivers = transportDrivers.filter((d: any) => d.approval_status === "pendente" || d.approval_status === "em_analise");
  const pendingMototaxiPassengers = (mototaxiPassengers.data ?? []).filter((p: any) => p.bi_status === "pendente");

  const verifiedMototaxiPassengers = (mototaxiPassengers.data ?? []).filter((p: any) => p.bi_status === "verificado");
  const visibleMototaxiPassengers = (mototaxiPassengers.data ?? []).filter((p: any) =>
    mototaxiPassengerFilter === "todos" ||
    (mototaxiPassengerFilter === "verificados" ? p.bi_status === "verificado" : p.bi_status !== "verificado"),
  );
  const verifiedMototaxiDrivers = transportDrivers.filter((d: any) =>
    d.approval_status === "aprovado" && d.bi_status === "verificado" &&
    d.documents_status === "verificado" && d.test_drive_status === "apto",
  );
  const visibleMototaxiDrivers = transportDrivers.filter((d: any) =>
    mototaxiDriverFilter === "todos" ||
    (mototaxiDriverFilter === "verificados"
      ? d.approval_status === "aprovado" && d.bi_status === "verificado" &&
        d.documents_status === "verificado" && d.test_drive_status === "apto"
      : !(d.approval_status === "aprovado" && d.bi_status === "verificado" &&
        d.documents_status === "verificado" && d.test_drive_status === "apto")),
  );

  async function reviewMototaxiPassengerRegistration(passengerId: string, action: "verificar_bi" | "rejeitar_bi") {
    setBusyId(passengerId);
    try {
      await runReviewMototaxiPassenger({ data: { passengerId, action } });
      toast.success(action === "verificar_bi" ? "BI do passageiro verificado." : "BI do passageiro rejeitado.");
      await mototaxiPassengers.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar o cadastro do passageiro.");
    } finally {
      setBusyId("");
    }
  }

  async function reviewMototaxi(driverId: string, action: "aprovar" | "rejeitar" | "suspender" | "verificar_documentos" | "teste_apto" | "teste_nao_apto") {
    setBusyId(driverId);
    try {
      await runReviewMototaxi({ data: { driverId, action } });
      const messages: Record<string, string> = {
        verificar_documentos: "BI e documentos marcados como verificados.",
        teste_apto: "Teste de condução marcado como apto.",
        teste_nao_apto: "Teste de condução marcado como não apto.",
        aprovar: "Motoqueiro aprovado. Já pode ficar disponível após entrar no painel.",
        rejeitar: "Pedido de motoqueiro rejeitado.",
        suspender: "Motoqueiro suspenso.",
      };
      toast.success(messages[action]);
      await mototaxiDrivers.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível atualizar o pedido.");
    } finally {
      setBusyId("");
    }
  }


  async function markMototaxiCommissionPaid(rideId: string) {
    setBusyId(rideId);
    try {
      await runMarkMototaxiCommissionPaid({ data: { rideId, reference: "926892288" } });
      toast.success("Pagamento da comissão aprovado e registado.");
      await mototaxiRides.refetch();
      await notifications.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível aprovar o pagamento da comissão.");
    } finally {
      setBusyId("");
    }
  }

  async function rejectMototaxiCommissionPayment(rideId: string) {
    if (!window.confirm("Rejeitar este comprovativo? A comissão voltará a ficar por regularizar e o motoqueiro poderá enviar outro.")) return;
    setBusyId(rideId);
    try {
      await runRejectMototaxiCommissionPayment({ data: { rideId } });
      toast.success("Comprovativo rejeitado. A comissão voltou a ficar por regularizar.");
      await mototaxiRides.refetch();
      await notifications.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível rejeitar o comprovativo.");
    } finally {
      setBusyId("");
    }
  }

  async function refresh() {
    await Promise.all([products.refetch(), purchases.refetch(), services.refetch(), sellers.refetch(), payments.refetch(), mototaxiPassengers.refetch(), mototaxiDrivers.refetch(), mototaxiRides.refetch(), mototaxiDurationAlerts.refetch(), categories.refetch(), notifications.refetch(), comments.refetch(), settings.refetch()]);
  }
  async function changeProduct(id: string, status: "aprovado" | "rejeitado" | "suspenso") {
    const reason = status === "rejeitado" ? window.prompt("Motivo da rejeição (opcional):") ?? "" : "";
    setBusyId(id);
    try { await runProductStatus({ data: { productId: id, status, reason } }); toast.success("Estado do produto atualizado."); await refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao atualizar produto."); }
    finally { setBusyId(""); }
  }
  async function changeService(id: string, status: "aprovado" | "rejeitado") {
    setBusyId(id);
    try {
      await runServiceStatus({ data: { serviceId: id, status } });
      toast.success(status === "aprovado" ? "Serviço aprovado e publicado." : "Serviço rejeitado.");
      await services.refetch();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao rever serviço."); }
    finally { setBusyId(""); }
  }
  async function toggleSeller(s: {id:string;can_publish:boolean}) {
    const reason = s.can_publish ? window.prompt("Motivo do bloqueio (opcional):") ?? "" : "";
    setBusyId(s.id);
    try { await runSellerBlock({ data: { sellerId: s.id, canPublish: !s.can_publish, reason } }); toast.success("Estado do vendedor atualizado."); await sellers.refetch(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao atualizar vendedor."); }
    finally { setBusyId(""); }
  }
  async function reviewBuyerProof(id: string, approve: boolean) {
    const note = window.prompt(approve ? "Confirmação: indique uma nota opcional." : "Indica o motivo da rejeição:") ?? "";
    if (!approve && !note.trim()) { toast.error("Indica o motivo da rejeição."); return; }
    setBusyId(id);
    try {
      await runReviewBuyerPaymentProof({ data: { proofId: id, approve, note } });
      toast.success(approve ? "Pagamento antecipado confirmado." : "Comprovativo rejeitado.");
      await buyerPaymentProofs.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível rever o comprovativo.");
    } finally { setBusyId(""); }
  }
  async function reviewPayment(id: string, approve: boolean) {
    const note = window.prompt(approve ? "Nota administrativa (opcional):" : "Motivo da rejeição:") ?? "";
    setBusyId(id);
    try { await runReviewPayment({ data: { paymentId: id, approve, note } }); toast.success(approve ? "Pagamento confirmado." : "Pagamento rejeitado."); await refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao rever pagamento."); }
    finally { setBusyId(""); }
  }
  async function addCategory(e: FormEvent) {
    e.preventDefault(); setCategoryBusy(true);
    try { await runSaveCategory({data:{id:null,name:categoryName,description:categoryDescription,active:true}}); setCategoryName(""); setCategoryDescription(""); await categories.refetch(); toast.success("Categoria criada."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível criar a categoria."); }
    finally { setCategoryBusy(false); }
  }
  async function removeCategory(id: string) {
    if (!window.confirm("Eliminar esta categoria? Os produtos associados ficarão sem categoria.")) return;
    try { await runDeleteCategory({data:{id}}); await categories.refetch(); toast.success("Categoria eliminada."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível eliminar a categoria."); }
  }
  async function signOut() { await supabase.auth.signOut(); window.location.href = "/admin-login"; }
  async function moderateComment(id:string,status:string) {
    try { const {error}=await supabase.from("comments").update({status}).eq("id",id); if(error)throw error; await comments.refetch(); toast.success(status==="publicado"?"Comentário publicado.":"Comentário ocultado."); }
    catch(e){toast.error(e instanceof Error?e.message:"Não foi possível moderar o comentário.");}
  }
  async function removeComment(id:string) {
    if(!window.confirm("Eliminar este comentário permanentemente?"))return;
    try {await runDeleteComment({data:{id}});await comments.refetch();toast.success("Comentário eliminado.");}
    catch(e){toast.error(e instanceof Error?e.message:"Não foi possível eliminar o comentário.");}
  }
  async function migrateGoogleSheets() {
    setMigrationBusy(true);
    try {
      const result = await runSheetsMigration({ data: {} });
      const inserted = result.report.reduce((sum, row) => sum + row.inserted, 0);
      toast.success(`Migração concluída: ${inserted} registos adicionados. Confirma o relatório antes de mudar a aplicação para Sheets.`, { duration: 8000 });
      console.info("Relatório de migração Google Sheets", result.report);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível migrar os dados.");
    } finally {
      setMigrationBusy(false);
    }
  }

  async function prepareGoogleSheets() {
    setSheetsBusy(true);
    try {
      const result = await runInitializeGoogleSheets({ data: {} });
      toast.success(result.message);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível preparar o Google Sheets.");
    } finally {
      setSheetsBusy(false);
    }
  }

  async function saveAdminSettings(e:FormEvent) {
    e.preventDefault();setSettingsBusy(true);
    try {await runSaveSettings({data:settingsForm});await settings.refetch();toast.success("Definições guardadas.");}
    catch(e){toast.error(e instanceof Error?e.message:"Não foi possível guardar as definições.");}
    finally{setSettingsBusy(false);}
  }

  async function uploadHomepageAds(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (homepageAdFiles.length === 0) {
      toast.error("Seleciona pelo menos uma imagem.");
      return;
    }
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    const invalidFile = homepageAdFiles.find((file) => !allowedTypes.includes(file.type) || file.size > 10 * 1024 * 1024);
    if (invalidFile) {
      toast.error("Usa imagens JPG, PNG ou WEBP com no máximo 10 MB cada.");
      return;
    }

    setHomepageAdUploadBusy(true);
    let published = 0;
    try {
      let nextPosition = Math.max(-1, ...(homepageAds.data ?? []).map((ad: any) => Number(ad.position))) + 1;
      for (const file of homepageAdFiles) {
        const safeName = file.name.normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^A-Za-z0-9._-]/g, "-").slice(-120) || "publicidade";
        const storagePath = `${user!.id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from("homepage-ads").upload(storagePath, file, {
          contentType: file.type,
          cacheControl: "3600",
          upsert: false,
        });
        if (uploadError) throw new Error(uploadError.message);

        const { error: insertError } = await (supabase as any).from("homepage_ads").insert({
          storage_path: storagePath,
          position: nextPosition++,
          active: true,
        });
        if (insertError) {
          await supabase.storage.from("homepage-ads").remove([storagePath]);
          throw new Error(insertError.message);
        }
        published++;
      }
      setHomepageAdFiles([]);
      form.reset();
      await homepageAds.refetch();
      toast.success(published === 1 ? "Imagem publicada no painel publicitário." : `${published} imagens publicadas no painel publicitário.`);
    } catch (error) {
      await homepageAds.refetch();
      toast.error(published > 0
        ? `${published} imagem(ns) publicada(s); a restante operação falhou: ${error instanceof Error ? error.message : "erro desconhecido"}`
        : error instanceof Error ? error.message : "Não foi possível publicar as imagens.");
    } finally {
      setHomepageAdUploadBusy(false);
    }
  }

  async function removeHomepageAd(ad: { id: string; storage_path: string }) {
    setBusyId(ad.id);
    try {
      const { error } = await (supabase as any).from("homepage_ads").delete().eq("id", ad.id);
      if (error) throw new Error(error.message);
      const { error: storageError } = await supabase.storage.from("homepage-ads").remove([ad.storage_path]);
      await homepageAds.refetch();
      if (storageError) {
        console.warn("A imagem foi retirada do painel, mas o ficheiro não foi eliminado:", storageError.message);
      }
      toast.success("Imagem retirada do painel publicitário.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível retirar a imagem.");
    } finally {
      setBusyId("");
    }
  }

  if (loading || !user) return <main className="grid min-h-screen place-items-center p-6"><p className="text-sm text-muted-foreground">A verificar a sessão…</p></main>;
  if (!isAdmin) return <main className="flex min-h-screen items-center justify-center px-4 py-10"><section className="max-w-md rounded-2xl border border-border bg-card p-6 text-center"><ShieldCheck className="mx-auto h-10 w-10 text-primary"/><h1 className="mt-3 font-display text-xl font-black">Acesso reservado</h1><p className="mt-2 text-sm text-muted-foreground">A tua conta está autenticada, mas ainda não tem a função de administrador.</p><Link to="/admin-login" className={primary + " mt-5"}>Configurar acesso de administrador</Link></section></main>;

  const pendingProducts = (products.data ?? []).filter(p => p.status === "pendente").length;
  const pendingPurchases = (purchases.data ?? []).filter((purchase: any) => purchase.status === "active").length;
  const pendingServices = (services.data ?? []).filter((s: any) => s.status === "pendente").length;
  const pendingPayments = (payments.data ?? []).filter(p => p.status === "em_analise").length;
  const unread = (notifications.data ?? []).filter(n => !n.read).length;
  const weeklyProductActivity = Array.from({ length: 7 }, (_, index) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - (6 - index));
    const count = (products.data ?? []).filter((product) => {
      const created = new Date(product.created_at);
      return created.getFullYear() === day.getFullYear() &&
        created.getMonth() === day.getMonth() &&
        created.getDate() === day.getDate();
    }).length;
    return { label: day.toLocaleDateString("pt-AO", { day: "2-digit", month: "2-digit" }), count };
  });
  const weeklyMax = Math.max(1, ...weeklyProductActivity.map((day) => day.count));
  const recentProducts = (products.data ?? []).slice(0, 5);
  const recentPurchases = (purchases.data ?? []).slice(0, 4);
  const recentNotifications = (notifications.data ?? []).slice(0, 4);
  const recentSellers = (sellers.data ?? []).slice(0, 3);

  const partnerReferralRows = partnerReferrals.data ?? [];
  const partnerRewardRows = partnerRewards.data ?? [];
  const selectedPartnerMonthStart = new Date(`${partnerMonth}-01T00:00:00`);
  const selectedPartnerMonthEnd = new Date(
    selectedPartnerMonthStart.getFullYear(),
    selectedPartnerMonthStart.getMonth() + 1,
    1,
  );
  const partnerMonthReferrals = partnerReferralRows.filter((item: any) => {
    const createdAt = new Date(item.created_at);
    return createdAt >= selectedPartnerMonthStart && createdAt < selectedPartnerMonthEnd;
  });
  const partnerRanking = (partners.data ?? [])
    .map((partner: any) => {
      const referred = partnerMonthReferrals.filter((item: any) => item.partner_id === partner.id);
      return {
        ...partner,
        referredCount: referred.length,
        sellersCount: referred.filter((item: any) => item.category === "vendedor").length,
        driversCount: referred.filter((item: any) => item.category === "motoqueiro").length,
        providersCount: referred.filter((item: any) => item.category === "prestador").length,
      };
    })
    .filter((partner: any) => partner.referredCount > 0)
    .sort((a: any, b: any) => b.referredCount - a.referredCount || b.sellersCount - a.sellersCount)
    .slice(0, 5);

  async function savePartner(partnerId: string) {
    const currentPartner = (partners.data ?? []).find((item: any) => item.id === partnerId);
    const draft = partnerDrafts[partnerId] ?? currentPartner;
    if (!draft) return;
    const code = String(draft.code ?? "").trim().replace(/\\s+/g, "").toUpperCase();
    const ownerName = String(draft.owner_name ?? "").trim();
    if (!/^[A-Z0-9-]{3,30}$/.test(code)) {
      toast.error("O código deve ter 3–30 caracteres: letras, números ou hífen.");
      return;
    }
    if (!ownerName) {
      toast.error("Indica o nome do parceiro.");
      return;
    }
    setPartnerBusyId(partnerId);
    try {
      const expiryDate = String(draft.expires_at ?? currentPartner.expires_at).slice(0, 10);
      const expiresAt = new Date(`${expiryDate}T23:59:59`).toISOString();
      const { error } = await (supabase as any)
        .from("partner_codes")
        .update({
          code,
          owner_name: ownerName,
          avatar_url: String(draft.avatar_url ?? "").trim() || null,
          active: Boolean(draft.active),
          status: draft.status,
          expires_at: expiresAt,
          updated_at: new Date().toISOString(),
        })
        .eq("id", partnerId);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["admin-partners"] });
      toast.success("Parceiro atualizado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível guardar o parceiro.");
    } finally {
      setPartnerBusyId("");
    }
  }

  async function registerPartnerPayment(partnerId: string) {
    const partner = (partners.data ?? []).find((item: any) => item.id === partnerId);
    if (!partner) return;
    const partnerRewardRows = (partnerRewards.data ?? []).filter((item: any) => item.partner_id === partnerId);
    const unpaidRewardTotal = partnerRewardRows
      .filter((item: any) => item.status === "pendente")
      .reduce((sum: number, item: any) => sum + Number(item.partner_reward_kz ?? 0), 0);
    const alreadyRecorded = (partnerPayments.data ?? [])
      .filter((item: any) => item.partner_id === partnerId)
      .reduce((sum: number, item: any) => sum + Number(item.amount_kz ?? 0), 0);
    const balanceDue = Math.max(0, unpaidRewardTotal - alreadyRecorded);
    if (balanceDue <= 0) {
      toast.info("Este parceiro não tem pagamentos pendentes.");
      return;
    }
    const rawAmount = window.prompt(
      `Valor pago a ${partner.owner_name} (Kz). Saldo por pagar: ${formatKz(balanceDue)}`,
      balanceDue.toFixed(2),
    );
    if (rawAmount === null) return;
    const amount = Number(rawAmount.trim().replace(/\\s/g, "").replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0 || amount > balanceDue + 0.001) {
      toast.error("Indica um valor válido, maior que zero e não superior ao saldo por pagar.");
      return;
    }
    const note = window.prompt("Referência ou observação do pagamento (opcional):", "") ?? "";
    setPartnerBusyId(partnerId);
    try {
      const { error } = await (supabase as any)
        .from("partner_payment_records")
        .insert({
          partner_id: partnerId,
          amount_kz: Math.round(amount * 100) / 100,
          note: note.trim(),
          paid_by: user?.id ?? null,
          paid_at: new Date().toISOString(),
        });
      if (error) throw error;

      const newTotalPaid = alreadyRecorded + amount;
      if (newTotalPaid + 0.001 >= unpaidRewardTotal) {
        const pendingIds = partnerRewardRows
          .filter((item: any) => item.status === "pendente")
          .map((item: any) => item.id);
        if (pendingIds.length) {
          const { error: rewardsError } = await (supabase as any)
            .from("partner_rewards")
            .update({ status: "pago", paid_at: new Date().toISOString() })
            .in("id", pendingIds)
            .eq("status", "pendente");
          if (rewardsError) throw rewardsError;
        }
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-partner-payments"] }),
        qc.invalidateQueries({ queryKey: ["admin-partner-rewards"] }),
      ]);
      toast.success(amount + 0.001 >= balanceDue
        ? "Pagamento registado. O saldo pendente deste parceiro foi liquidado."
        : "Pagamento parcial registado. O saldo por pagar foi reduzido.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registar o pagamento.");
    } finally {
      setPartnerBusyId("");
    }
  }

  async function markPartnerRewardPaid(rewardId: string) {
    setPartnerBusyId(rewardId);
    try {
      const { error } = await (supabase as any)
        .from("partner_rewards")
        .update({ status: "pago", paid_at: new Date().toISOString() })
        .eq("id", rewardId)
        .eq("status", "pendente");
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["admin-partner-rewards"] });
      toast.success("Recompensa do parceiro marcada como paga.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registar o pagamento.");
    } finally {
      setPartnerBusyId("");
    }
  }

  return <main className="min-h-screen bg-background">
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur-xl"><div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4">
      <Link to="/" className="flex items-center gap-3 font-display text-lg font-black"><img src="/bazar-do-bie-logo-2026.png" alt="Logótipo Bazar do Bié" className="h-10 w-10 shrink-0 rounded-xl bg-white p-1 object-contain" loading="eager" decoding="async" /><span>Bazar do <span className="text-primary">Bié</span><span className="mt-0.5 block font-sans text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Centro de gestão</span></span></Link>
      <div className="flex items-center gap-2"><button onClick={() => void refresh()} className={outline}><RefreshCw className="h-4 w-4"/> Atualizar</button><button onClick={() => void signOut()} className={outline}><LogOut className="h-4 w-4"/> Sair</button></div>
    </div></header>
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8 lg:py-8">
      <aside className="space-y-2 lg:sticky lg:top-24 lg:self-start">
        <Link to="/bazar-seguro-admin" className="flex items-center gap-3 rounded-xl border border-border px-3 py-3 text-sm font-semibold text-primary"><ShieldCheck className="h-4 w-4" /> Bazar Seguro</Link>
        <div className="mb-4 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-4 shadow-sm"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary"><ShieldCheck className="h-5 w-5"/></div><p className="mt-3 font-display font-bold">Painel administrativo</p><p className="mt-1 break-all text-xs text-muted-foreground">{user.email}</p><span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400"/> Acesso autorizado</span></div>
        {([["resumo","Resumo",LayoutDashboard],["produtos","Produtos",Package],["compras","Compras",ShoppingCart],["servicos","Serviços",Store],["vendedores","Vendedores",Store],["afiliados","Afiliados",Users],["parceiros","Parceiros",Users],["mototaxi","Bazar do Bié Transportes",Bike],["express","Bazar do Bié Express",Truck],["alimentacao","Bazar do Bié Alimentação",Store],["pagamentos","Pagamentos",Wallet],["categorias","Categorias",Tags],["comentarios","Comentários",MessageSquare],["publicidade","Publicidade",ImagePlus],["definicoes","Definições",Settings],["notificacoes","Notificações",CircleAlert]] as const).map(([key,label,Icon]) => <button key={key} onClick={() => setTab(key)} className={(tab===key ? "bg-primary text-primary-foreground shadow-md shadow-primary/10" : "border border-transparent text-muted-foreground hover:border-border hover:bg-card hover:text-foreground") + " flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition"}><Icon className="h-4 w-4"/>{label}{key==="produtos"&&pendingProducts>0?<span className="ml-auto rounded-full bg-background/20 px-2">{pendingProducts}</span>:key==="compras"&&pendingPurchases>0?<span className="ml-auto rounded-full bg-background/20 px-2">{pendingPurchases}</span>:key==="servicos"&&pendingServices>0?<span className="ml-auto rounded-full bg-background/20 px-2">{pendingServices}</span>:key==="mototaxi"&&(pendingMototaxiDrivers.length+pendingMototaxiPassengers.length+(mototaxiRides.data??[]).filter((r:any)=>r.commission_status==="em_analise"&&r.commission_payment_proof_path).length+(mototaxiDurationAlerts.data??[]).filter((a:any)=>a.admin_status==="novo").length)>0?<span className="ml-auto rounded-full bg-background/20 px-2">{pendingMototaxiDrivers.length+pendingMototaxiPassengers.length+(mototaxiRides.data??[]).filter((r:any)=>r.commission_status==="em_analise"&&r.commission_payment_proof_path).length+(mototaxiDurationAlerts.data??[]).filter((a:any)=>a.admin_status==="novo").length}</span>:key==="pagamentos"&&pendingPayments>0?<span className="ml-auto rounded-full bg-background/20 px-2">{pendingPayments}</span>:key==="notificacoes"&&unread>0?<span className="ml-auto rounded-full bg-background/20 px-2">{unread}</span>:null}</button>)}
      </aside>
      <section className="min-w-0 space-y-5">
        {tab==="resumo" && <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Painel de controlo</p>
              <h1 className="mt-1 font-display text-2xl font-black sm:text-3xl">Olá, Administrador!</h1>
              <p className="mt-1 text-sm text-muted-foreground">Aqui está o resumo da plataforma Bazar do Bié.</p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground"><span className="h-2 w-2 rounded-full bg-emerald-500"/> Dados atualizados a partir da plataforma</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Total de produtos", value: products.data?.length ?? 0, note: `${pendingProducts} pendentes de revisão`, Icon: Package, color: "bg-blue-50 text-blue-700" },
              { label: "Vendedores", value: sellers.data?.length ?? 0, note: "Contas de vendedores registadas", Icon: Users, color: "bg-emerald-50 text-emerald-700" },
              { label: "Pagamentos em análise", value: pendingPayments, note: "Aguardam validação", Icon: CreditCard, color: "bg-orange-50 text-orange-700" },
              { label: "Notificações por ler", value: unread, note: "Alertas por consultar", Icon: Bell, color: "bg-violet-50 text-violet-700" },
            ].map(({ label, value, note, Icon, color }) => (
              <div key={label} className="rounded-2xl border border-border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-5">
                <div className={`grid h-11 w-11 place-items-center rounded-xl ${color}`}><Icon className="h-5 w-5"/></div>
                <p className="mt-4 text-sm font-medium text-muted-foreground">{label}</p>
                <p className="mt-1 font-display text-3xl font-black tracking-tight">{value}</p>
                <p className="mt-2 text-xs text-muted-foreground">{note}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-50 to-violet-50 p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-blue-100 text-blue-700"><ShieldCheck className="h-5 w-5"/></span>
              <div><p className="font-bold text-slate-800">Área administrativa protegida</p><p className="text-sm text-slate-600">As ações de gestão estão disponíveis para a conta autorizada.</p></div>
            </div>
            <span className="rounded-full border border-emerald-200 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700">Acesso autorizado</span>
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
            <section className="min-w-0 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-700"><Package className="h-4 w-4"/></span><h2 className="font-display text-lg font-bold">Produtos recentes</h2></div>
                <button onClick={() => setTab("produtos")} className="text-xs font-bold text-primary hover:underline">Ver todos →</button>
              </div>
              <div className="mt-4 divide-y divide-border">
                {recentProducts.length ? recentProducts.map((product) => (
                  <div key={product.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0"><p className="truncate text-sm font-semibold">{product.name}</p><p className="mt-1 truncate text-xs text-muted-foreground">{product.sellers?.store_name || product.sellers?.full_name || "Vendedor"} · {formatKz(product.price)}</p></div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${product.status === "aprovado" ? "bg-emerald-50 text-emerald-700" : product.status === "rejeitado" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{product.status === "aprovado" ? "Aprovado" : product.status === "rejeitado" ? "Rejeitado" : product.status === "vendido" ? "Vendido" : "Pendente"}</span>
                  </div>
                )) : <p className="py-5 text-sm text-muted-foreground">Ainda não existem produtos registados.</p>}
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-700"><TrendingUp className="h-4 w-4"/></span><h2 className="font-display text-lg font-bold">Novos produtos · 7 dias</h2></div>
              <p className="mt-1 text-xs text-muted-foreground">Publicações registadas por dia</p>
              <div className="mt-5 flex h-36 items-end justify-between gap-2 border-b border-border px-1">
                {weeklyProductActivity.map((day) => (
                  <div key={day.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                    <span className="text-[10px] font-semibold text-muted-foreground">{day.count}</span>
                    <div className="flex w-full max-w-9 items-end justify-center" style={{ height: "78%" }}><div className="w-full rounded-t-md bg-violet-500/85 transition-all" style={{ height: `${Math.max(7, (day.count / weeklyMax) * 100)}%` }} /></div>
                    <span className="pb-2 text-[9px] text-muted-foreground">{day.label}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-xl bg-secondary/60 p-3"><p className="text-xs text-muted-foreground">Total no período</p><p className="mt-1 font-display text-2xl font-black">{weeklyProductActivity.reduce((sum, day) => sum + day.count, 0)} <span className="text-sm font-medium text-muted-foreground">produtos</span></p></div>
            </section>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-50 text-orange-700"><Wallet className="h-4 w-4"/></span><h2 className="font-display text-lg font-bold">Pagamentos de comissões</h2></div><button onClick={() => setTab("pagamentos")} className="text-xs font-bold text-primary hover:underline">Ver pagamentos →</button></div>
              <div className="mt-4 space-y-3">
                {(payments.data ?? []).filter((payment) => payment.status === "em_analise").slice(0, 3).map((payment) => (
                  <div key={payment.id} className="flex items-center justify-between gap-3 rounded-xl bg-secondary/50 p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{payment.sellers?.store_name || payment.sellers?.full_name || "Vendedor"}</p><p className="mt-1 text-xs text-muted-foreground">Pagamento submetido para revisão</p></div><p className="shrink-0 text-sm font-bold text-primary">{formatKz(payment.amount)}</p></div>
                ))}
                {pendingPayments === 0 && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Não há pagamentos pendentes de revisão.</p>}
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-700"><Bell className="h-4 w-4"/></span><h2 className="font-display text-lg font-bold">Notificações recentes</h2></div><button onClick={() => setTab("notificacoes")} className="text-xs font-bold text-primary hover:underline">Ver todas →</button></div>
              <div className="mt-4 space-y-3">
                {recentNotifications.length ? recentNotifications.map((notification) => <div key={notification.id} className="flex gap-3"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${notification.read ? "bg-slate-300" : "bg-orange-500"}`}/><div className="min-w-0"><p className="text-sm leading-5">{notification.message}</p><p className="mt-1 text-xs text-muted-foreground">{formatDate(notification.created_at)}</p></div></div>) : <p className="text-sm text-muted-foreground">Ainda não há notificações.</p>}
              </div>
            </section>
          </div>

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Users className="h-4 w-4"/></span><h2 className="font-display text-lg font-bold">Vendedores recentes</h2></div><button onClick={() => setTab("vendedores")} className="text-xs font-bold text-primary hover:underline">Ver vendedores →</button></div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {recentSellers.length ? recentSellers.map((seller) => <div key={seller.id} className="flex items-center gap-3 rounded-xl border border-border p-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700"><Store className="h-4 w-4"/></span><div className="min-w-0"><p className="truncate text-sm font-semibold">{seller.store_name || seller.full_name}</p><p className="mt-1 truncate text-xs text-muted-foreground">{seller.municipality || "Município não indicado"}</p></div></div>) : <p className="text-sm text-muted-foreground">Ainda não há vendedores registados.</p>}
            </div>
          </section>
        </>}
        {tab==="produtos" && <>
          <div>
            <h1 className="font-display text-2xl font-black">Moderação de produtos</h1>
            <p className="mt-1 text-sm text-muted-foreground">Revê a fotografia e a descrição antes de aprovar ou rejeitar cada produto. Os produtos pendentes continuam ocultos ao público.</p>
          </div>
          {products.isLoading ? <p>A carregar produtos…</p> : products.error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
              <p className="font-semibold">Não foi possível carregar os produtos.</p>
              <p className="mt-1 text-muted-foreground">{products.error instanceof Error ? products.error.message : "Erro de consulta."}</p>
              <button type="button" onClick={() => void products.refetch()} disabled={products.isFetching} className={outline + " mt-3"}>Tentar novamente</button>
            </div>
          ) : (products.data ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não existem produtos registados.</p>
          ) : (
            <div className="space-y-3">
              {(products.data ?? []).map((p: any) => {
                const reviewImages = [...(p.product_images ?? [])].sort((a: any, b: any) => Number(a.position ?? 0) - Number(b.position ?? 0));
                const mainImagePath = reviewImages[0]?.url;
                const mainImageUrl = mainImagePath ? productReviewImageUrls?.[mainImagePath] : null;
                return (
                  <article key={p.id} className="rounded-2xl border border-border bg-card p-4">
                    <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
                      <div className="space-y-2">
                        <div className="grid aspect-square place-items-center overflow-hidden rounded-xl bg-secondary">
                          {mainImageUrl ? (
                            <a href={mainImageUrl} target="_blank" rel="noreferrer" aria-label={`Abrir fotografia de ${p.name}`} className="h-full w-full">
                              <img src={mainImageUrl} alt={`Fotografia de ${p.name}`} className="h-full w-full object-cover" />
                            </a>
                          ) : (
                            <div className="p-3 text-center text-xs text-muted-foreground">
                              <ImagePlus className="mx-auto mb-2 h-7 w-7" />
                              {reviewImages.length ? "A carregar fotografia…" : "O vendedor não enviou fotografia."}
                            </div>
                          )}
                        </div>
                        {reviewImages.length > 1 && (
                          <div className="grid grid-cols-3 gap-2">
                            {reviewImages.slice(1).map((image: any, index: number) => {
                              const imageUrl = productReviewImageUrls?.[image.url];
                              return imageUrl ? (
                                <a key={image.url ?? index} href={imageUrl} target="_blank" rel="noreferrer" className="aspect-square overflow-hidden rounded-lg border border-border">
                                  <img src={imageUrl} alt={`Fotografia ${index + 2} de ${p.name}`} className="h-full w-full object-cover" />
                                </a>
                              ) : null;
                            })}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h2 className="font-display text-lg font-bold">{p.name}</h2>
                            <p className="mt-1 text-sm font-bold text-primary">{formatKz(p.price)}</p>
                            <p className="mt-1 text-xs text-muted-foreground">{(p.sellers as any)?.store_name || (p.sellers as any)?.full_name || "Vendedor"} · {p.location || "Localização não indicada"} · {formatDate(p.created_at)}</p>
                            <p className="mt-2 text-xs">Estado: <b>{p.status}</b>{p.rejection_reason ? " · " + p.rejection_reason : ""}</p>
                          </div>
                        </div>
                        <section className="mt-3 rounded-xl border border-border bg-secondary/40 p-3">
                          <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Descrição do produto</h3>
                          <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed">{p.description?.trim() || "O vendedor não forneceu uma descrição."}</p>
                        </section>
                        <div className="mt-4 flex flex-wrap gap-2">
                          {p.status !== "aprovado" && <button disabled={busyId === p.id} onClick={() => void changeProduct(p.id, "aprovado")} className={primary}><Check className="h-4 w-4" /> Aprovar</button>}
                          {p.status !== "rejeitado" && <button disabled={busyId === p.id} onClick={() => void changeProduct(p.id, "rejeitado")} className={outline}><X className="h-4 w-4" /> Rejeitar</button>}
                          {p.status === "aprovado" && <button disabled={busyId === p.id} onClick={() => void changeProduct(p.id, "suspenso")} className={outline}>Suspender</button>}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>}
        {tab==="compras" && <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Histórico de compras</p>
              <h1 className="mt-1 font-display text-2xl font-black">Compras de produtos</h1>
              <p className="mt-1 text-sm text-muted-foreground">Aqui aparecem as compras confirmadas pelos compradores, incluindo a quantidade solicitada e a forma de pagamento escolhida.</p>
            </div>
            <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold">{pendingPurchases} compra(s) com reserva ativa</div>
          </div>
          {purchases.isLoading ? <p>A carregar compras…</p> : purchases.error ? <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">Não foi possível carregar as compras. Confirma a migration de controlo de quantidade no Supabase.</p> : (purchases.data ?? []).length ? (
            <div className="space-y-3">
              {(purchases.data ?? []).map((purchase: any) => {
                const product = purchase.products;
                const seller = purchase.sellers;
                const statusLabel = purchase.status === "active" ? "Reserva ativa" : purchase.status === "expired_sold" ? "Compra concluída" : purchase.status === "confirmed" ? "Confirmada" : purchase.status === "cancelled" ? "Cancelada" : purchase.status;
                const paymentLabel = purchase.payment_method === "keche" ? "CASH" : purchase.payment_method === "iban" ? "Transferência bancária" : purchase.payment_method === "express" ? "Multicaixa Express" : purchase.payment_method;
                return <article key={purchase.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-lg font-black">{product?.name || "Produto"}</h2>
                        <span className={"rounded-full px-2.5 py-1 text-[10px] font-bold " + (purchase.status === "active" ? "bg-amber-50 text-amber-700" : purchase.status === "expired_sold" ? "bg-emerald-50 text-emerald-700" : "bg-secondary text-foreground")}>{statusLabel}</span>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">{seller?.store_name || seller?.full_name || "Vendedor"} · {formatKz(Number(product?.price || 0))} por unidade · {formatDate(purchase.created_at)}</p>
                    </div>
                    <div className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-right">
                      <p className="text-xs text-muted-foreground">Quantidade</p>
                      <p className="font-display text-xl font-black text-primary">{purchase.requested_quantity}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div><p className="text-xs font-semibold text-muted-foreground">Comprador</p><p className="mt-1 text-sm font-semibold">{purchase.buyer_name}</p><BuyerContactDetails contact={purchase} /></div>
                    <div><p className="text-xs font-semibold text-muted-foreground">Morada</p><p className="mt-1 text-sm">{purchase.buyer_address}</p>{purchase.public_landmarks && <p className="mt-1 text-xs text-muted-foreground">Ref.: {purchase.public_landmarks}</p>}</div>
                    <div><p className="text-xs font-semibold text-muted-foreground">Pagamento</p><p className="mt-1 text-sm font-semibold">{paymentLabel}</p></div>
                    <div><p className="text-xs font-semibold text-muted-foreground">Prazo da reserva</p><p className="mt-1 text-sm">{purchase.expires_at ? formatDate(purchase.expires_at) : "—"}</p></div>
                  </div>
                </article>;
              })}
            </div>
          ) : <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não existem compras registadas.</p>}
        </>}

        {tab==="servicos" && <CompanyServicesAdminPanel/>}
         {tab==="vendedores" && <><h1 className="font-display text-2xl font-black">Gestão de vendedores</h1>{sellers.isLoading?<p>A carregar vendedores…</p>:<div className="space-y-3">{(sellers.data??[]).map(s=><article key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"><div><h2 className="font-bold">{s.store_name||s.full_name}</h2><p className="text-sm text-muted-foreground">{s.phone} · {s.municipality}</p><p className="mt-1 text-xs">Conta: {s.account_status} · Publicação: {s.can_publish?"ativa":"bloqueada"}</p>{s.block_reason&&<p className="text-xs text-muted-foreground">{s.block_reason}</p>}</div><button disabled={busyId===s.id} onClick={()=>void toggleSeller(s)} className={s.can_publish?outline:primary}>{s.can_publish?"Bloquear":"Desbloquear"}</button></article>)}</div>}</section></>}
        {tab==="express" && <><ExpressAdminPanel /><MarketplaceExpressDispatchPanel /></>}
        {tab==="afiliados" && <AffiliateAdminPanel />}
        {tab==="alimentacao" && <FoodAdminPanel />}
        {tab==="mototaxi" && <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Gestão de mobilidade</p>
              <h1 className="mt-1 font-display text-2xl font-black">Bazar do Bié Transportes</h1>
              <p className="mt-1 text-sm text-muted-foreground">Gestão separada de mototáxis e táxis, documentos, aprovações e viagens.</p>
            </div>
            <div className="flex gap-2 text-xs font-bold">
              <span className="rounded-full bg-primary/10 px-3 py-2">{mototaxiPassengers.data?.length ?? 0} passageiros · {pendingMototaxiPassengers.length} pendentes</span>
              <span className="rounded-full bg-primary/10 px-3 py-2">{transportDrivers.length} {transportType === "carro" ? "taxistas" : "motoqueiros"} · {pendingMototaxiDrivers.length} pendentes</span>
              <span className="rounded-full bg-primary/10 px-3 py-2">{transportRides.length} viagens</span>
            </div>
          </div>


          <div className="grid grid-cols-2 gap-3" role="group" aria-label="Tipo de transporte">{([["moto","🏍️ Mototáxi"],["carro","🚕 Táxi"]] as const).map(([type,label]) => <button type="button" key={type} onClick={() => { setTransportType(type); setMototaxiSection("viagens"); }} className={transportType === type ? primary + " min-h-14" : outline + " min-h-14"} aria-pressed={transportType === type}>{label}</button>)}</div>
          <nav className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="tablist" aria-label="Secções de gestão do Bazar do Bié Transportes">
            <button type="button" role="tab" aria-selected={mototaxiSection === "viagens"} onClick={() => setMototaxiSection("viagens")} className={mototaxiSection === "viagens" ? primary + " min-h-12 justify-between" : outline + " min-h-12 justify-between"}>
              <span>Viagens</span><span className="rounded-full bg-background/25 px-2 py-0.5 text-xs">{transportRides.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={mototaxiSection === "passageiros"} onClick={() => setMototaxiSection("passageiros")} className={mototaxiSection === "passageiros" ? primary + " min-h-12 justify-between" : outline + " min-h-12 justify-between"}>
              <span>Passageiros</span><span className="rounded-full bg-background/25 px-2 py-0.5 text-xs">{(mototaxiPassengers.data ?? []).length}</span>
            </button>
            <button type="button" role="tab" aria-selected={mototaxiSection === "motoqueiros"} onClick={() => setMototaxiSection("motoqueiros")} className={mototaxiSection === "motoqueiros" ? primary + " min-h-12 justify-between" : outline + " min-h-12 justify-between"}>
              <span>{transportType === "carro" ? "Taxistas" : "Motoqueiros"}</span><span className="rounded-full bg-background/25 px-2 py-0.5 text-xs">{transportDrivers.length}</span>
            </button>
          </nav>

          {mototaxiSection === "passageiros" && <>
          <section className="space-y-3">
            <h2 className="font-display text-xl font-black">Passageiros cadastrados</h2>
            <p className="text-sm text-muted-foreground">Consulta os passageiros verificados e os que ainda aguardam verificação do BI.</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar passageiros por verificação">
              <button type="button" onClick={() => setMototaxiPassengerFilter("todos")} aria-pressed={mototaxiPassengerFilter === "todos"} className={mototaxiPassengerFilter === "todos" ? primary : outline}>Todos ({(mototaxiPassengers.data ?? []).length})</button>
              <button type="button" onClick={() => setMototaxiPassengerFilter("verificados")} aria-pressed={mototaxiPassengerFilter === "verificados"} className={mototaxiPassengerFilter === "verificados" ? primary : outline}>Verificados ({verifiedMototaxiPassengers.length})</button>
              <button type="button" onClick={() => setMototaxiPassengerFilter("nao_verificados")} aria-pressed={mototaxiPassengerFilter === "nao_verificados"} className={mototaxiPassengerFilter === "nao_verificados" ? primary : outline}>Não verificados ({(mototaxiPassengers.data ?? []).length - verifiedMototaxiPassengers.length})</button>
            </div>
            {mototaxiPassengers.isLoading ? <p>A carregar passageiros…</p> : mototaxiPassengers.isError ? <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><p className="font-semibold">Não foi possível carregar os passageiros de Mototáxi.</p><p className="text-muted-foreground">{mototaxiPassengers.error instanceof Error ? mototaxiPassengers.error.message : "Erro de consulta."}</p><button type="button" onClick={() => void mototaxiPassengers.refetch()} disabled={mototaxiPassengers.isFetching} className={outline}>Tentar carregar novamente</button></div> : visibleMototaxiPassengers.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{mototaxiPassengerFilter === "todos" ? "Ainda não há passageiros cadastrados." : "Não há passageiros nesta categoria."}</p> : <div className="space-y-3">
              {visibleMototaxiPassengers.map((p: any) => <article key={p.id} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex flex-wrap gap-4">
                  <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-secondary">
                    {p.photo_path ? <button className="h-full w-full text-xs font-bold" title="Abrir fotografia" onClick={async()=>{const {data,error}=await supabase.storage.from("mototaxi-profile-photos").createSignedUrl(p.photo_path,600);if(error||!data?.signedUrl){toast.error("Não foi possível abrir a fotografia.");return;}window.open(data.signedUrl,"_blank","noopener,noreferrer");}}>Ver foto</button> : <Users className="h-7 w-7 text-muted-foreground"/>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{p.full_name}</h3><span className="rounded-full bg-secondary px-2 py-1 text-[10px] font-bold uppercase">{p.bi_status}</span></div>
                    <p className="mt-1 text-sm text-muted-foreground">{p.phone}</p>
                    <p className="mt-2 text-sm"><b>BI:</b> {p.bi_number}</p>
                    <p className="mt-1 text-xs text-muted-foreground">Cadastrado em {formatDate(p.created_at)} · Termos: {p.terms_accepted_at ? "aceites" : "não registados"}</p>
                    {p.bi_status === "pendente" && <div className="mt-3 flex flex-wrap gap-2"><button disabled={busyId===p.id} onClick={()=>void reviewMototaxiPassengerRegistration(p.id,"verificar_bi")} className={primary}><Check className="h-4 w-4"/> Verificar BI</button><button disabled={busyId===p.id} onClick={()=>void reviewMototaxiPassengerRegistration(p.id,"rejeitar_bi")} className={outline}><X className="h-4 w-4"/> Rejeitar BI</button></div>}
                  </div>
                </div>
              </article>)}
            </div>}
          </section>


          </>}
          {mototaxiSection === "motoqueiros" && <>
          {pendingMototaxiDrivers.length > 0 && (
            <section className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Ação necessária</p>
                <h2 className="mt-1 font-display text-xl font-black">Pedidos de motoqueiros pendentes</h2>
                <p className="mt-1 text-sm text-muted-foreground">Analisa BI, fotografias, dados da moto e teste de condução antes de aprovar.</p>
              </div>
              <div className="space-y-3">
                {pendingMototaxiDrivers.map((d: any) => (
                  <article key={d.id} className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex flex-wrap gap-4">
                      <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-secondary">
                        {d.photo_path ? <img src={import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + d.photo_path} alt={d.full_name} className="h-full w-full object-cover" /> : <Bike className="h-8 w-8 text-muted-foreground" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{d.full_name}</h3><span className="rounded-full bg-amber-500/15 px-2 py-1 text-[10px] font-bold uppercase text-amber-700">{d.approval_status}</span></div>
                        <p className="mt-1 text-sm text-muted-foreground">{d.phone} · {d.municipality}</p>
                        <p className="mt-2 text-sm"><b>BI:</b> {d.bi_number || "—"}</p>
                        <p className="mt-1 text-sm"><b>Documentos:</b> {d.documents_status} · <b>Teste:</b> {d.test_drive_status}</p>
                        <p className="mt-1 text-sm"><b>Motorizada:</b> {[d.vehicle_make,d.vehicle_model,d.vehicle_color,d.vehicle_plate].filter(Boolean).join(" · ") || "Não preenchida"}</p>
                        {d.vehicle_photo_path && <img src={import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + d.vehicle_photo_path} alt="Motorizada" className="mt-3 h-28 w-44 rounded-xl object-cover" />}
                        <div className="mt-4 flex flex-wrap gap-2">
                          {d.bi_status !== "verificado" || d.documents_status !== "verificado" ? <button disabled={busyId===d.id} onClick={()=>void reviewMototaxi(d.id,"verificar_documentos")} className={outline}><Check className="h-4 w-4"/> Verificar BI/documentos</button> : <span className="rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700">BI/documentos verificados</span>}
                          {d.test_drive_status === "apto" ? <span className="rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700">Teste apto</span> : <><button disabled={busyId===d.id} onClick={()=>void reviewMototaxi(d.id,"teste_apto")} className={outline}>Teste: apto</button><button disabled={busyId===d.id} onClick={()=>void reviewMototaxi(d.id,"teste_nao_apto")} className={outline}>Teste: não apto</button></>}
                          <button disabled={busyId===d.id || d.bi_status !== "verificado" || d.documents_status !== "verificado" || d.test_drive_status !== "apto"} onClick={()=>void reviewMototaxi(d.id,"aprovar")} className={primary}><Check className="h-4 w-4"/> Aprovar</button>
                          <button disabled={busyId===d.id} onClick={()=>void reviewMototaxi(d.id,"rejeitar")} className={outline}><X className="h-4 w-4"/> Rejeitar</button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="font-display text-xl font-black">{transportType === "carro" ? "Taxistas" : "Motoqueiros"}</h2>
            <p className="text-sm text-muted-foreground">Consulta os motoristas deste tipo de transporte e os respetivos estados de verificação.</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar motoqueiros por verificação">
              <button type="button" onClick={() => setMototaxiDriverFilter("todos")} aria-pressed={mototaxiDriverFilter === "todos"} className={mototaxiDriverFilter === "todos" ? primary : outline}>Todos ({transportDrivers.length})</button>
              <button type="button" onClick={() => setMototaxiDriverFilter("verificados")} aria-pressed={mototaxiDriverFilter === "verificados"} className={mototaxiDriverFilter === "verificados" ? primary : outline}>Verificados/aprovados ({verifiedMototaxiDrivers.length})</button>
              <button type="button" onClick={() => setMototaxiDriverFilter("nao_verificados")} aria-pressed={mototaxiDriverFilter === "nao_verificados"} className={mototaxiDriverFilter === "nao_verificados" ? primary : outline}>Não verificados ({transportDrivers.length - verifiedMototaxiDrivers.length})</button>
            </div>
            {mototaxiDrivers.isLoading ? <p>A carregar motoqueiros…</p> : mototaxiDrivers.isError ? <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><p className="font-semibold">Não foi possível carregar os motoqueiros.</p><p className="text-muted-foreground">{mototaxiDrivers.error instanceof Error ? mototaxiDrivers.error.message : "Erro de consulta."}</p><button type="button" onClick={() => void mototaxiDrivers.refetch()} disabled={mototaxiDrivers.isFetching} className={outline}>Tentar carregar novamente</button></div> : visibleMototaxiDrivers.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Não há motoqueiros nesta categoria.</p> : <div className="space-y-3">
              {visibleMototaxiDrivers.map((d: any) => <article key={d.id} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex flex-wrap gap-4">
                  <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-secondary">
                    {d.photo_path ? <img src={import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + d.photo_path} alt={d.full_name} className="h-full w-full object-cover" /> : <Bike className="h-7 w-7 text-muted-foreground"/>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{d.full_name}</h3><span className="rounded-full bg-secondary px-2 py-1 text-[10px] font-bold uppercase">{d.approval_status}</span><span className="rounded-full bg-secondary px-2 py-1 text-[10px] font-bold uppercase">{d.test_drive_status}</span></div>
                    <p className="mt-1 text-sm text-muted-foreground">{d.phone} · {d.municipality}</p>
                    <p className="mt-2 text-sm"><b>BI:</b> {d.bi_number || "—"} · <b>Documentos:</b> {d.documents_status}</p>
                    <p className="mt-1 text-sm"><b>{transportType === "carro" ? "Carro" : "Moto"}:</b> {[d.vehicle_make,d.vehicle_model,d.vehicle_color,d.vehicle_plate].filter(Boolean).join(" · ") || "Não preenchida"}</p>{d.vehicle_photo_path && <img src={import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + d.vehicle_photo_path} alt="Motorizada" className="mt-2 h-24 w-36 rounded-xl object-cover" />}
                    <p className="mt-1 text-xs text-muted-foreground">Disponível: {d.is_available ? "sim" : "não"} · ⭐ {Number(d.rating||0).toFixed(1)} · {d.trips_count||0} viagens · Localização: {d.lat != null && d.lng != null ? "disponível" : "não disponível"}</p>
                    <p className="mt-1 text-sm"><b>Pagamentos aceites:</b> {(d.accepted_payment_methods?.length ? d.accepted_payment_methods : ["Dinheiro"]).join(" · ")}</p>
                    {transportType === "carro" && <div className="mt-3 flex flex-wrap gap-2">{([["license","Carta de condução","license_photo_path"],["bi_front","BI frente","bi_front_photo_path"],["bi_back","BI verso","bi_back_photo_path"]] as const).map(([kind,label,path]) => <button key={kind} type="button" disabled={!d[path]} className={outline} onClick={async () => { try { const result = await runGetAdminTaxiDocumentUrl({data:{driverId:d.id,kind}}); window.open(result.url, "_blank", "noopener,noreferrer"); } catch(e) { toast.error(e instanceof Error ? e.message : "Erro ao abrir documento."); } }}>{label}: {d[path] ? "Ver fotografia" : "Pendente"}</button>)}</div>}
                    {d.test_drive_notes && <p className="mt-2 rounded-xl bg-secondary/60 p-2 text-xs">Teste: {d.test_drive_notes}</p>}
                  </div>
                </div>
              </article>)}
            </div>}
          </section>


          </>}
          {mototaxiSection === "viagens" && <>
          <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-display text-xl font-black"><CircleAlert className="h-5 w-5 text-destructive" /> Alertas de emergência SOS</h2>
                <p className="mt-1 text-sm text-muted-foreground">Alertas enviados por passageiros ou motoristas durante viagens activas. A lista actualiza automaticamente.</p>
              </div>
              <button type="button" onClick={() => setSelectedEmergencyAlertId(selectedEmergencyAlertId ? null : (mototaxiEmergencyAlerts.data?.find((item: any) => item.admin_status !== "resolvido")?.id ?? null))} className={mototaxiEmergencyAlerts.data?.some((item: any) => item.admin_status !== "resolvido") ? "inline-flex min-h-12 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-sm" : outline + " min-h-12"}>
                <Bell className="h-4 w-4" /> {mototaxiEmergencyAlerts.data?.filter((item: any) => item.admin_status !== "resolvido").length ?? 0} alerta(s) {mototaxiEmergencyAlerts.data?.some((item: any) => item.admin_status !== "resolvido") ? "por verificar" : "registados"}
              </button>
            </div>
            {mototaxiEmergencyAlerts.isLoading ? <p className="py-4 text-sm text-muted-foreground">A carregar alertas…</p> : mototaxiEmergencyAlerts.isError ? <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm"><p>Não foi possível carregar os alertas SOS.</p><button type="button" onClick={() => void mototaxiEmergencyAlerts.refetch()} className="mt-2 font-bold underline">Tentar novamente</button></div> : (mototaxiEmergencyAlerts.data ?? []).length === 0 ? <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Ainda não foi recebido nenhum alerta de emergência.</p> : (
              <div className="space-y-2">
                {(mototaxiEmergencyAlerts.data ?? []).filter((item: any) => item.admin_status !== "resolvido" || selectedEmergencyAlertId === item.id).map((item: any) => {
                  const selected = selectedEmergencyAlertId === item.id;
                  const mapUrl = typeof item.latitude === "number" && typeof item.longitude === "number" ? `https://www.google.com/maps?q=${item.latitude},${item.longitude}` : null;
                  return <article key={item.id} className={`rounded-xl border p-3 ${item.admin_status === "resolvido" ? "border-border bg-muted/30" : "border-emerald-500/40 bg-emerald-500/5"}`}>
                    <button type="button" onClick={() => setSelectedEmergencyAlertId(selected ? null : item.id)} aria-expanded={selected} className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 text-left">
                      <span className="min-w-0"><span className="block font-bold">{item.actor_name || "Interveniente não identificado"} · {item.actor_role === "passageiro" ? "Passageiro" : "Motorista"}</span><span className="mt-1 block text-xs text-muted-foreground">{item.actor_phone || "Telefone não registado"} · {new Date(item.created_at).toLocaleString("pt-AO", { timeZone: "Africa/Luanda" })}</span></span>
                      <span className={`rounded-full px-3 py-1 text-xs font-black ${item.admin_status === "resolvido" ? "bg-muted text-muted-foreground" : item.admin_status === "em_atendimento" ? "bg-amber-500/15 text-amber-700" : "bg-emerald-600 text-white"}`}>{item.admin_status === "resolvido" ? "Resolvido" : item.admin_status === "em_atendimento" ? "Em atendimento" : "NOVO SOS"}</span>
                    </button>
                    {selected && <div className="mt-3 space-y-3 border-t border-border pt-3 text-sm">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <p><span className="text-muted-foreground">Quem pediu: </span><strong>{item.actor_name}</strong></p>
                        <p><span className="text-muted-foreground">Tipo: </span><strong>{item.actor_role === "passageiro" ? "Passageiro" : "Motorista"}</strong></p>
                        <p><span className="text-muted-foreground">Telefone: </span><strong>{item.actor_phone || "Não indicado"}</strong></p>
                        <p><span className="text-muted-foreground">Estado da viagem: </span><strong>{item.ride?.status || "Não disponível"}</strong></p>
                        <p><span className="text-muted-foreground">Passageiro: </span>{item.ride?.passenger_name || "Não disponível"}</p>
                        <p><span className="text-muted-foreground">Motorista: </span>{item.driver?.full_name || "Não associado"}</p>
                        <p><span className="text-muted-foreground">Partida: </span>{item.ride?.pickup_description || "Não indicada"}</p>
                        <p><span className="text-muted-foreground">Destino: </span>{item.ride?.destination_description || "Não indicado"}</p>
                        <p><span className="text-muted-foreground">Precisão GPS: </span>{item.location_accuracy_m != null ? `${Math.round(item.location_accuracy_m)} m` : "Não disponível"}</p>
                        <p><span className="text-muted-foreground">Origem da localização: </span>{item.location_source || "Não indicada"}</p>
                      </div>
                      {mapUrl ? <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-3 py-2 font-bold text-primary-foreground"><MapPin className="h-4 w-4" /> Abrir localização no mapa</a> : <p className="text-xs text-muted-foreground">Este alerta não contém coordenadas GPS.</p>}
                      {item.actor_phone && <a href={`tel:${item.actor_phone}`} className="ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 py-2 font-bold"><PhoneCall className="h-4 w-4" /> Ligar</a>}
                      <div className="flex flex-wrap gap-2">
                        {item.admin_status === "novo" && <button type="button" onClick={async () => { try { await runSetAdminMototaxiEmergencyAlertStatus({ data: { alertId: item.id, status: "em_atendimento" } }); await mototaxiEmergencyAlerts.refetch(); toast.success("Alerta marcado em atendimento."); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível actualizar o alerta."); } }} className={primary}>Assumir atendimento</button>}
                        {item.admin_status !== "resolvido" && <button type="button" onClick={async () => { try { await runSetAdminMototaxiEmergencyAlertStatus({ data: { alertId: item.id, status: "resolvido" } }); setSelectedEmergencyAlertId(null); await mototaxiEmergencyAlerts.refetch(); toast.success("Alerta marcado como resolvido."); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível actualizar o alerta."); } }} className={outline}>Marcar como resolvido</button>}
                      </div>
                    </div>}
                  </article>;
                })}
              </div>
            )}
          </section>
          <AdminLiveRideMonitor rides={transportRides} durationAlerts={mototaxiDurationAlerts.data ?? []} isFetching={mototaxiRides.isFetching || mototaxiDurationAlerts.isFetching} />
          <section className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-black">Relatório de viagens e comissões</h2>
              <p className="mt-1 text-sm text-muted-foreground">Resumo diário de viagens, valores e comissões. Abre cada dia para consultar os detalhes e rever os comprovativos submetidos.</p>
            </div>
            {(() => {

              const all = transportRides;
              const completed = all.filter((r: any) => r.status === "concluida");
              const commissionFor = (r: any) => Number(r.commission_amount_kz ?? Math.round(Number(r.fare_estimate_kz ?? 0) * Number(r.commission_rate_pct ?? 5) / 100));
              const totalFare = completed.reduce((sum: number, r: any) => sum + Number(r.fare_estimate_kz ?? 0), 0);
              const totalCommission = completed.reduce((sum: number, r: any) => sum + commissionFor(r), 0);
              const paidCommission = completed.filter((r: any) => r.commission_status === "pago").reduce((sum: number, r: any) => sum + commissionFor(r), 0);
              const reviewCommission = completed.filter((r: any) => r.commission_status === "em_analise").reduce((sum: number, r: any) => sum + commissionFor(r), 0);
              const pendingCommission = completed.filter((r: any) => !["pago", "isento", "em_analise"].includes(r.commission_status)).reduce((sum: number, r: any) => sum + commissionFor(r), 0);
              const byDay = new Map<string, any[]>();
              for (const ride of all) {
                const day = mototaxiReportDayKey(ride.completed_at || ride.created_at);
                byDay.set(day, [...(byDay.get(day) ?? []), ride]);
              }
              const days = [...byDay.entries()].sort(([a], [b]) => b.localeCompare(a));
              const statCards = [
                ["Pedidos registados", String(all.length)],
                ["Viagens concluídas", String(completed.length)],
                ["Valor das viagens concluídas", formatKz(totalFare)],
                ["Comissões calculadas", formatKz(totalCommission)],
                ["Comissões por regularizar", formatKz(pendingCommission)],
                ["Comissões em análise", formatKz(reviewCommission)],
                ["Comissões pagas", formatKz(paidCommission)],
              ];
              return <>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {statCards.map(([label, value]) => <article key={label} className="rounded-xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-black">{value}</p></article>)}
                </div>
                {mototaxiRides.isLoading ? <p>A carregar viagens…</p> : mototaxiRides.error ? <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4"><p className="text-sm font-semibold">Não foi possível carregar o relatório de Mototáxi.</p><p className="text-xs text-muted-foreground">{mototaxiRides.error instanceof Error ? mototaxiRides.error.message : "Erro de consulta à base de dados."}</p><button type="button" onClick={() => void mototaxiRides.refetch()} className={outline}>Tentar carregar novamente</button></div> : <div className="space-y-3">
                  {days.map(([day, dayRides]) => {
                    const dayCompleted = dayRides.filter((r: any) => r.status === "concluida");
                    const dayFare = dayCompleted.reduce((sum: number, r: any) => sum + Number(r.fare_estimate_kz ?? 0), 0);
                    const dayCommission = dayCompleted.reduce((sum: number, r: any) => sum + commissionFor(r), 0);
                    const dayPending = dayCompleted.filter((r: any) => !["pago", "isento", "em_analise"].includes(r.commission_status)).reduce((sum: number, r: any) => sum + commissionFor(r), 0);
                    const dayReview = dayCompleted.filter((r: any) => r.commission_status === "em_analise").reduce((sum: number, r: any) => sum + commissionFor(r), 0);
                    const dayPaid = dayCompleted.filter((r: any) => r.commission_status === "pago").reduce((sum: number, r: any) => sum + commissionFor(r), 0);
                    return <details key={day} className="overflow-hidden rounded-2xl border border-border bg-card">
                      <summary className="cursor-pointer list-none p-4 marker:hidden">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-display font-black">{mototaxiReportDayLabel(day)}</p>
                            <p className="mt-1 text-sm text-muted-foreground">{dayRides.length} pedido(s) · {dayCompleted.length} concluída(s) · Valor das viagens: <strong>{formatKz(dayFare)}</strong></p>
                          </div>
                          <div className="text-left sm:text-right">
                            <p className="font-bold">Comissões calculadas: {formatKz(dayCommission)}</p>
                            <p className="mt-1 text-xs text-muted-foreground">Por regularizar: {formatKz(dayPending)} · Em análise: {formatKz(dayReview)} · Pagas: {formatKz(dayPaid)}</p>
                            <p className="mt-2 text-xs font-bold text-primary">Seleciona para ver os detalhes ▾</p>
                          </div>
                        </div>
                      </summary>
                      <div className="space-y-3 border-t border-border p-3">
                        {dayRides.map((r: any) => {
                          const driver = Array.isArray(r.mototaxi_drivers) ? r.mototaxi_drivers[0] : r.mototaxi_drivers;
                          const review = Array.isArray(r.mototaxi_ride_reviews) ? r.mototaxi_ride_reviews[0] : r.mototaxi_ride_reviews;
                          const fare = Number(r.fare_estimate_kz ?? 0);
                          const commission = commissionFor(r);
                          const events = Array.isArray(r.trip_events) ? r.trip_events : [];
                          const commissionStatusLabel = r.commission_status === "pago" ? "Comissão paga" : r.commission_status === "isento" ? "Isenta" : r.commission_status === "em_analise" ? "Comprovativo em análise" : "Por regularizar";
                          return <article key={r.id} className="space-y-3 rounded-2xl border border-border bg-card p-4">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div><p className="font-bold">{r.passenger_name} · {r.passenger_phone}</p><p className="text-sm text-muted-foreground">{transportType === "carro" ? "Taxista" : "Motoqueiro"}: {driver?.full_name ?? "Não identificado"} · {driver?.phone ?? "—"} · {driver?.municipality ?? "—"}</p><p className="mt-1 text-sm">{r.pickup_description || "Origem GPS"} → {r.destination_description || "Destino não indicado"}</p></div>
                              <span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold uppercase">{r.status}</span>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                              <div className="rounded-lg bg-secondary/60 p-3"><p className="text-xs text-muted-foreground">Distância estimada</p><p className="font-bold">{r.estimated_distance_m == null ? "—" : (Number(r.estimated_distance_m)/1000).toLocaleString("pt-AO",{maximumFractionDigits:2})+" km"}</p></div>
                              <div className="rounded-lg bg-secondary/60 p-3"><p className="text-xs text-muted-foreground">Preço estimado</p><p className="font-bold">{formatKz(fare)}</p></div>
                              <div className="rounded-lg bg-secondary/60 p-3"><p className="text-xs text-muted-foreground">Comissão da plataforma ({Number(r.commission_rate_pct ?? 5)}%)</p><p className="font-bold">{r.status === "concluida" ? formatKz(commission) : "Após conclusão: "+formatKz(Math.round(fare * Number(r.commission_rate_pct ?? 5)/100))}</p></div>
                              <div className="rounded-lg bg-secondary/60 p-3"><p className="text-xs text-muted-foreground">Pagamento / comissão</p><p className="font-bold">{r.payment_method || "Método não registado"} · {commissionStatusLabel}</p></div>
                            </div>
                            <div className="rounded-xl border border-border bg-secondary/30 p-3"><p className="text-sm font-bold">Linha do tempo — hora exata de cada etapa</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{events.map((ev: any, idx: number) => <div key={idx} className="rounded-lg bg-background p-2 text-xs"><span className="font-semibold">{ev.label ?? ev.status}</span><span className="ml-2 text-muted-foreground">{ev.at ? formatDateTime(ev.at) : "Hora não registada"}</span></div>)}</div></div>
                            {review && <div className="rounded-lg bg-secondary/50 p-3 text-sm"><b>Avaliação:</b> {"★".repeat(Number(review.rating))}{"☆".repeat(5-Number(review.rating))}{review.comment ? " · "+review.comment : ""}</div>}
                            {r.commission_status === "em_analise" && r.commission_payment_proof_path && <div className="space-y-2 rounded-xl border border-blue-500/30 bg-blue-500/5 p-3">
                              <p className="text-sm font-bold text-blue-700">Comprovativo enviado para análise</p>
                              <p className="text-xs text-muted-foreground">Data do pagamento: {r.commission_payment_date || "Não indicada"} · Enviado em: {r.commission_payment_submitted_at ? formatDateTime(r.commission_payment_submitted_at) : "—"}.</p>
                              <button type="button" className={outline} onClick={async () => {
                                try {
                                  const result = await runGetAdminMototaxiCommissionProofUrl({ data: { rideId: r.id } });
                                  if (!result?.url) { toast.error("Não foi possível abrir o comprovativo."); return; }
                                  window.open(result.url, "_blank", "noopener,noreferrer");
                                } catch (error) {
                                  toast.error(error instanceof Error ? error.message : "Não foi possível abrir o comprovativo.");
                                }
                              }}>Abrir comprovativo</button>
                              <div className="flex flex-wrap gap-2">
                                <button disabled={busyId===r.id} onClick={() => void markMototaxiCommissionPaid(r.id)} className={primary}><Check className="h-4 w-4"/> Confirmar pagamento</button>
                                <button disabled={busyId===r.id} onClick={() => void rejectMototaxiCommissionPayment(r.id)} className={outline}><X className="h-4 w-4"/> Rejeitar comprovativo</button>
                              </div>
                            </div>}
                            {r.status === "concluida" && r.commission_status === "pendente" && <p className="rounded-lg bg-amber-500/10 p-3 text-xs text-muted-foreground">A aguardar o comprovativo de pagamento enviado pelo motoqueiro.</p>}
                          </article>;
                        })}
                      </div>
                    </details>;
                  })}
                  {all.length === 0 && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não há viagens registadas.</p>}
                </div>}
              </>;
            })()}
          </section>
          </>}
        </>}

        {tab==="pagamentos" && <>
          <h1 className="font-display text-2xl font-black">Revisão de pagamentos</h1>
          <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <div><h2 className="font-display text-lg font-bold">Pagamentos antecipados de clientes</h2><p className="text-sm text-muted-foreground">A submissão do comprovativo não confirma o recebimento. Verifica a entrada efectiva do valor antes de aprovar.</p></div>
            {buyerPaymentProofs.isLoading ? <p>A carregar comprovativos…</p> : buyerPaymentProofs.isError ? <p className="text-sm text-destructive">Não foi possível carregar os comprovativos. Confirma se a migração foi aplicada.</p> : (buyerPaymentProofs.data ?? []).length === 0 ? <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Ainda não existem comprovativos de clientes.</p> : <div className="space-y-3">
              {(buyerPaymentProofs.data ?? []).map((proof: any) => {
                const order = proof.product_reservations;
                const product = order?.products;
                const seller = order?.sellers;
                const total = Number(order?.unit_price_snapshot ?? 0) * Number(order?.requested_quantity ?? 1) + Number(order?.delivery_fee_snapshot ?? 0);
                return <article key={proof.id} className="space-y-3 rounded-xl border border-border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0"><p className="font-bold">{product?.name ?? "Produto"} · {formatKz(total)}</p><p className="text-xs text-muted-foreground">{seller?.store_name || seller?.full_name || "Loja"} · {order?.buyer_name ?? "Cliente"} · {proof.buyer_phone}</p><p className="mt-1 text-xs text-muted-foreground">Código: {order?.tracking_code ?? "—"} · Submetido: {formatDateTime(proof.submitted_at)}</p><p className="text-xs">Estado: <strong>{proof.status}</strong></p>{proof.admin_note && <p className="text-xs">Nota: {proof.admin_note}</p>}</div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={outline} onClick={async () => { const url = await signedProofUrl(proof.proof_path); if (url) window.open(url, "_blank", "noopener,noreferrer"); else toast.error("Não foi possível abrir o comprovativo."); }}>Abrir comprovativo</button>
                      {proof.status === "em_analise" && <><button type="button" disabled={busyId === proof.id} className={primary} onClick={() => void reviewBuyerProof(proof.id, true)}><Check className="h-4 w-4"/> Confirmar</button><button type="button" disabled={busyId === proof.id} className={outline} onClick={() => void reviewBuyerProof(proof.id, false)}><X className="h-4 w-4"/> Rejeitar</button></>}
                    </div>
                  </div>
                </article>;
              })}
            </div>}
          </section>
          <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <h2 className="font-display text-lg font-bold">Pagamentos de comissões dos vendedores</h2>
{payments.isLoading?<p>A carregar pagamentos…</p>:<div className="space-y-3">{(payments.data??[]).map(p=><article key={p.id} className="rounded-2xl border border-border bg-card p-4"><div className="flex flex-wrap justify-between gap-3"><div><h2 className="font-bold">{formatKz(p.amount)}</h2><p className="text-sm text-muted-foreground">{(p.sellers as any)?.store_name||(p.sellers as any)?.full_name||"Vendedor"} · {p.method} · {p.paid_on}</p><p className="mt-1 text-xs">Estado: {p.status}{p.reference?" · Referência: "+p.reference:""}</p>{p.proof_path&&<button className={outline+" mt-2"} onClick={async()=>{const url=await signedProofUrl(p.proof_path!);if(url)window.open(url,"_blank","noopener,noreferrer");else toast.error("Não foi possível abrir o comprovativo.");}}>Abrir comprovativo</button>}{p.admin_note&&<p className="text-xs">Nota: {p.admin_note}</p>}</div>{p.status==="em_analise"&&<div className="flex gap-2"><button disabled={busyId===p.id} onClick={()=>void reviewPayment(p.id,true)} className={primary}><Check className="h-4 w-4"/> Confirmar</button><button disabled={busyId===p.id} onClick={()=>void reviewPayment(p.id,false)} className={outline}><X className="h-4 w-4"/> Rejeitar</button></div>}</div></article>)}</div>}</section></>}
        {tab==="categorias" && <><h1 className="font-display text-2xl font-black">Categorias</h1><form onSubmit={addCategory} className="grid gap-2 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[1fr_1fr_auto]"><input required minLength={2} maxLength={60} value={categoryName} onChange={e=>setCategoryName(e.target.value)} placeholder="Nome da categoria" className="h-11 rounded-xl border border-border bg-background px-3 text-sm"/><input maxLength={200} value={categoryDescription} onChange={e=>setCategoryDescription(e.target.value)} placeholder="Descrição (opcional)" className="h-11 rounded-xl border border-border bg-background px-3 text-sm"/><button disabled={categoryBusy} className={primary}>Adicionar</button></form><div className="space-y-2">{(categories.data??[]).map(c=><article key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3"><div><p className="font-semibold">{c.name}</p><p className="text-xs text-muted-foreground">{c.slug} · {c.active?"ativa":"inativa"}</p></div><button onClick={()=>void removeCategory(c.id)} className={outline}>Eliminar</button></article>)}</div></>}
        {tab==="comentarios" && <><h1 className="font-display text-2xl font-black">Moderação de comentários</h1>{comments.isLoading?<p>A carregar comentários…</p>:<div className="space-y-3">{(comments.data??[]).map(c=><article key={c.id} className="rounded-2xl border border-border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="font-bold">{c.author_name}</p><p className="mt-1 text-sm">{c.text}</p><p className="mt-1 text-xs text-muted-foreground">Produto: {(c.products as any)?.name||"Produto removido"} · {formatDate(c.created_at)} · {c.status}</p></div><div className="flex flex-wrap gap-2">{c.status!=="publicado"&&<button className={primary} onClick={()=>void moderateComment(c.id,"publicado")}>Publicar</button>}{c.status==="publicado"&&<button className={outline} onClick={()=>void moderateComment(c.id,"oculto")}>Ocultar</button>}<button className={outline} onClick={()=>void removeComment(c.id)}>Eliminar</button></div></div></article>)}</div>}</>}
        {tab==="publicidade" && <>
          <div>
            <h1 className="font-display text-2xl font-black">Painel publicitário</h1>
            <p className="mt-1 text-sm text-muted-foreground">As imagens publicadas passam automaticamente no espaço “Bié, Angola” da página inicial.</p>
          </div>
          <form onSubmit={uploadHomepageAds} className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h2 className="font-bold">Adicionar imagens</h2>
            <p className="text-sm text-muted-foreground">Podes selecionar várias imagens. Usa JPG, PNG ou WEBP; máximo de 10 MB por imagem.</p>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              required
              onChange={(e) => setHomepageAdFiles(Array.from(e.target.files ?? []))}
              className="block w-full rounded-xl border border-border bg-background p-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-2 file:font-bold file:text-primary-foreground"
            />
            {homepageAdFiles.length > 0 && <p className="text-xs text-muted-foreground">{homepageAdFiles.length} imagem(ns) selecionada(s).</p>}
            <button type="submit" disabled={homepageAdUploadBusy || homepageAdFiles.length === 0} className={primary}>
              <ImagePlus className="h-4 w-4"/>{homepageAdUploadBusy ? "A publicar imagens…" : "Publicar no site"}
            </button>
          </form>
          <section className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">Imagens publicadas</h2>
              <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold">{homepageAds.data?.length ?? 0}</span>
            </div>
            {homepageAds.isLoading ? <p className="text-sm text-muted-foreground">A carregar imagens…</p> :
              homepageAds.isError ? <div className="rounded-xl bg-destructive/5 p-3 text-sm text-destructive">Não foi possível carregar as imagens publicitárias.</div> :
              (homepageAds.data ?? []).length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não há imagens publicitárias. As imagens que publicares aparecem automaticamente na página inicial.</p> :
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {(homepageAds.data ?? []).map((ad: any) => (
                  <article key={ad.id} className="overflow-hidden rounded-xl border border-border bg-background">
                    <img src={supabase.storage.from("homepage-ads").getPublicUrl(ad.storage_path).data.publicUrl} alt="Imagem publicitária publicada" className="aspect-[4/3] w-full object-cover"/>
                    <div className="flex items-center justify-between gap-2 p-3">
                      <p className="min-w-0 break-all text-xs text-muted-foreground">{ad.storage_path.split("/").pop()}</p>
                      <button type="button" disabled={busyId === ad.id} onClick={() => void removeHomepageAd(ad)} className={outline + " shrink-0 text-destructive"}>
                        <Trash2 className="h-4 w-4"/>{busyId === ad.id ? "A remover…" : "Remover"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>}
          </section>
        </>}
        {tab==="parceiros" && <>
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Aquisição e crescimento</p>
            <h1 className="font-display text-2xl font-black">Parceiros do Bazar do Bié</h1>
            <p className="text-sm text-muted-foreground">Cada parceiro tem um código e um link próprios. A parceria tem duração de 12 meses; pode ser pausada, encerrada ou renovada pela data de validade.</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <article className="rounded-2xl border border-border bg-card p-4"><p className="text-sm text-muted-foreground">Códigos registados</p><p className="mt-1 text-2xl font-black">{(partners.data ?? []).length}</p></article>
            <article className="rounded-2xl border border-border bg-card p-4"><p className="text-sm text-muted-foreground">Utilizadores referidos</p><p className="mt-1 text-2xl font-black">{partnerReferralRows.length}</p></article>
            <article className="rounded-2xl border border-border bg-card p-4"><p className="text-sm text-muted-foreground">Saldo total por pagar</p><p className="mt-1 text-2xl font-black">{formatKz(Math.max(0, (partners.data ?? []).reduce((total: number, p: any) => total + partnerRewardRows.filter((r: any) => r.partner_id === p.id && r.status === "pendente").reduce((sum: number, r: any) => sum + Number(r.partner_reward_kz ?? 0), 0) - (partnerPayments.data ?? []).filter((pay: any) => pay.partner_id === p.id).reduce((sum: number, pay: any) => sum + Number(pay.amount_kz ?? 0), 0), 0)))}</p></article>
            <article className="rounded-2xl border border-border bg-card p-4"><p className="text-sm text-muted-foreground">Recompensas pagas</p><p className="mt-1 text-2xl font-black">{formatKz(partnerRewardRows.filter((r: any) => r.status === "pago").reduce((sum: number, r: any) => sum + Number(r.partner_reward_kz ?? 0), 0))}</p></article>
          </div>

          <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><h2 className="font-display text-lg font-bold">Ranking mensal · Top 5</h2><p className="mt-1 text-sm text-muted-foreground">Ordenado por contas realmente registadas no mês; vendedores aparecem em destaque.</p></div>
              <label className="space-y-1 text-xs font-bold text-muted-foreground">Mês
                <input type="month" value={partnerMonth} onChange={(e) => setPartnerMonth(e.target.value)} className="block h-10 rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground" />
              </label>
            </div>
            {partners.isLoading || partnerReferrals.isLoading ? <p className="text-sm text-muted-foreground">A carregar o ranking…</p> : partnerRanking.length === 0 ? <p className="rounded-xl bg-secondary/60 p-4 text-sm text-muted-foreground">Ainda não há referências registadas neste mês. O ranking será preenchido com contas reais.</p> : <div className="space-y-2">
              {partnerRanking.map((partner: any, index: number) => <article key={partner.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 font-display font-black text-primary">#{index + 1}</span>
                {partner.avatar_url ? <img src={partner.avatar_url} alt={partner.owner_name} className="h-10 w-10 rounded-full border border-border object-cover" /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary font-bold">{String(partner.owner_name || "P").slice(0, 1).toUpperCase()}</span>}
                <div className="min-w-0 flex-1"><p className="truncate font-bold">{partner.owner_name}</p><p className="text-xs text-muted-foreground">{partner.code} · {partner.sellersCount} vendedor(es) · {partner.driversCount} motoqueiro(s) · {partner.providersCount} prestador(es)</p></div>
                <div className="text-right"><p className="text-xl font-black">{partner.referredCount}</p><p className="text-[10px] uppercase text-muted-foreground">contas novas</p></div>
              </article>)}
            </div>}
          </section>

          <section className="space-y-3">
            <div><h2 className="font-display text-lg font-bold">Gestão dos 20 parceiros</h2><p className="mt-1 text-sm text-muted-foreground">Edita o código, nome, fotografia, estado e validade. O link acompanha automaticamente o código atualizado.</p></div>
            {partners.isLoading ? <p className="text-sm text-muted-foreground">A carregar parceiros…</p> : partners.isError ? <p className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">Não foi possível carregar os parceiros. Confirma se a migração de parceiros foi aplicada na base de dados.</p> : <div className="grid gap-3 xl:grid-cols-2">
              {(partners.data ?? []).map((partner: any, index: number) => {
                const draft = partnerDrafts[partner.id] ?? partner;
                const linkedUsers = partnerReferralRows.filter((item: any) => item.partner_id === partner.id);
                const rewardRows = partnerRewardRows.filter((item: any) => item.partner_id === partner.id);
                const pendingReward = rewardRows.filter((item: any) => item.status === "pendente").reduce((sum: number, item: any) => sum + Number(item.partner_reward_kz ?? 0), 0);
                const paidReward = rewardRows.filter((item: any) => item.status === "pago").reduce((sum: number, item: any) => sum + Number(item.partner_reward_kz ?? 0), 0);
                const recordedPayments = (partnerPayments.data ?? []).filter((item: any) => item.partner_id === partner.id);
                const recordedPaymentTotal = recordedPayments.reduce((sum: number, item: any) => sum + Number(item.amount_kz ?? 0), 0);
                const pendingBalance = Math.max(0, rewardRows.filter((item: any) => item.status === "pendente").reduce((sum: number, item: any) => sum + Number(item.partner_reward_kz ?? 0), 0) - recordedPaymentTotal);
                const expired = new Date(partner.expires_at).getTime() <= Date.now();
                const referralLink = `${typeof window !== "undefined" ? window.location.origin : "https://bazardobie.shop"}/auth?ref=${encodeURIComponent(String(draft.code || partner.code))}`;
                const setDraft = (key: string, value: any) => setPartnerDrafts((previous) => ({ ...previous, [partner.id]: { ...(previous[partner.id] ?? partner), [key]: value } }));
                return <article key={partner.id} className="space-y-3 rounded-2xl border border-border bg-card p-4">
                  <div className="flex items-center gap-3">
                    {draft.avatar_url ? <img src={draft.avatar_url} alt={draft.owner_name || "Fotografia do parceiro"} className="h-12 w-12 rounded-full border border-border object-cover" /> : <span className="grid h-12 w-12 place-items-center rounded-full bg-secondary font-bold">{String(draft.owner_name || "P").slice(0, 1).toUpperCase()}</span>}
                    <div className="min-w-0 flex-1"><p className="font-display font-bold">{draft.owner_name || `Parceiro ${String(index + 1).padStart(2, "0")}`}</p><p className="text-xs text-muted-foreground">{partner.code} · {linkedUsers.length} utilizador(es) referidos</p></div>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${expired || draft.status === "encerrado" ? "bg-rose-500/10 text-rose-700" : !draft.active || draft.status === "pausado" ? "bg-amber-500/10 text-amber-700" : "bg-emerald-500/10 text-emerald-700"}`}>{expired ? "Expirado" : draft.status === "encerrado" ? "Encerrado" : !draft.active || draft.status === "pausado" ? "Pausado" : "Ativo"}</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs font-bold text-muted-foreground">Nome do parceiro<input value={draft.owner_name ?? ""} onChange={(e) => setDraft("owner_name", e.target.value)} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground" /></label>
                    <label className="space-y-1 text-xs font-bold text-muted-foreground">Código único<input value={draft.code ?? ""} onChange={(e) => setDraft("code", e.target.value.toUpperCase())} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-medium uppercase text-foreground" /></label>
                    <label className="space-y-1 text-xs font-bold text-muted-foreground sm:col-span-2">URL da fotografia<input value={draft.avatar_url ?? ""} onChange={(e) => setDraft("avatar_url", e.target.value)} placeholder="https://…" type="url" className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground" /></label>
                    <label className="space-y-1 text-xs font-bold text-muted-foreground">Estado<select value={draft.status ?? "ativo"} onChange={(e) => setDraft("status", e.target.value)} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground"><option value="ativo">Ativo</option><option value="pausado">Pausado</option><option value="encerrado">Encerrado</option></select></label>
                    <label className="space-y-1 text-xs font-bold text-muted-foreground">Válido até<input type="date" value={String(draft.expires_at ?? partner.expires_at).slice(0, 10)} onChange={(e) => setDraft("expires_at", e.target.value)} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground" /></label>
                  </div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(draft.active)} onChange={(e) => setDraft("active", e.target.checked)} className="h-4 w-4 accent-primary" /> Código ativo para novos registos</label>
                  <div className="rounded-xl bg-secondary/50 p-3"><p className="text-xs font-bold text-muted-foreground">Link de referência</p><p className="mt-1 break-all text-sm">{referralLink}</p><div className="mt-2 flex flex-wrap items-center gap-2"><button type="button" className={outline} onClick={async () => { try { await navigator.clipboard.writeText(referralLink); toast.success("Link copiado."); } catch { toast.error("Não foi possível copiar o link neste navegador."); } }}>Copiar link</button><span className="text-xs text-muted-foreground">{partner.starts_at ? `Início: ${new Date(partner.starts_at).toLocaleDateString("pt-AO")}` : ""}</span></div></div>
                  <div className="grid grid-cols-2 gap-2 text-sm"><div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">Novos vendedores</p><p className="mt-1 font-bold">{linkedUsers.filter((item: any) => item.category === "vendedor").length}</p></div><div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">Recompensa por pagar</p><p className="mt-1 font-bold">{formatKz(pendingReward)}</p></div><div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">Recompensa paga</p><p className="mt-1 font-bold">{formatKz(paidReward)}</p></div><div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">Comissão aguardada</p><p className="mt-1 font-bold">{formatKz(rewardRows.filter((item: any) => item.status === "aguarda_comissao").reduce((sum: number, item: any) => sum + Number(item.partner_reward_kz ?? 0), 0))}</p></div></div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button type="button" disabled={partnerBusyId === partner.id || pendingBalance <= 0} onClick={() => void registerPartnerPayment(partner.id)} className={primary + " w-full"}>{partnerBusyId === partner.id ? "A registar…" : pendingBalance > 0 ? `Informar pagamento · ${formatKz(pendingBalance)}` : "Sem saldo por pagar"}</button>
                    <button type="button" disabled={partnerBusyId === partner.id} onClick={() => void savePartner(partner.id)} className={outline + " w-full"}>{partnerBusyId === partner.id ? "A guardar…" : "Guardar alterações"}</button>
                  </div>
                  {recordedPayments.length > 0 && <div className="rounded-xl border border-border p-3">
                    <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-muted-foreground">Pagamentos registados</p><p className="text-sm font-bold">{formatKz(recordedPaymentTotal)}</p></div>
                    <div className="mt-2 space-y-1">{recordedPayments.slice(0, 3).map((payment: any) => <p key={payment.id} className="text-xs text-muted-foreground">{new Date(payment.paid_at).toLocaleDateString("pt-AO")} · {formatKz(payment.amount_kz)}{payment.note ? ` · ${payment.note}` : ""}</p>)}</div>
                  </div>}
                </article>;
              })}
            </div>}
          </section>

          <section className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div><h2 className="font-display text-lg font-bold">Recompensas e pagamentos</h2><p className="mt-1 text-sm text-muted-foreground">A recompensa corresponde a 40% da comissão real da plataforma; os outros 60% ficam no Bazar. O Express não participa neste programa.</p></div>
            {partnerRewards.isLoading ? <p className="text-sm text-muted-foreground">A carregar recompensas…</p> : partnerRewardRows.length === 0 ? <p className="text-sm text-muted-foreground">Ainda não há operações com comissão elegível registada.</p> : <div className="space-y-2">
              {partnerRewardRows.slice(0, 100).map((reward: any) => {
                const partner = (partners.data ?? []).find((item: any) => item.id === reward.partner_id);
                return <article key={reward.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
                  <div className="min-w-0 flex-1"><p className="font-bold">{partner?.owner_name ?? "Parceiro"} · {reward.source_type === "mototaxi" ? "Mototáxi" : "Venda no mercado"}</p><p className="mt-1 text-xs text-muted-foreground">Comissão da plataforma: {formatKz(reward.platform_commission_kz)} · Quota do Bazar (60%): {formatKz(reward.platform_share_kz)}</p><p className="text-xs text-muted-foreground">{new Date(reward.created_at).toLocaleDateString("pt-AO")} · {reward.status === "aguarda_comissao" ? "À espera da comissão ser paga ao Bazar" : reward.status === "pendente" ? "Recompensa por pagar" : reward.status === "pago" ? "Recompensa paga" : "Anulada"}</p></div>
                  <div className="text-right"><p className="font-display text-lg font-black">{formatKz(reward.partner_reward_kz)}</p>{reward.status === "pendente" && <button type="button" disabled={partnerBusyId === reward.id} onClick={() => void markPartnerRewardPaid(reward.id)} className={primary + " mt-2"}>{partnerBusyId === reward.id ? "A guardar…" : "Marcar como paga"}</button>}</div>
                </article>;
              })}
            </div>}
          </section>

          <section className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div><h2 className="font-display text-lg font-bold">Contas registadas por referência</h2><p className="mt-1 text-sm text-muted-foreground">A atribuição é guardada no registo inicial e não pode ser alterada pelo utilizador.</p></div>
            {partnerReferrals.isLoading ? <p className="text-sm text-muted-foreground">A carregar referências…</p> : partnerReferralRows.length === 0 ? <p className="text-sm text-muted-foreground">Ainda não há contas com código de parceiro.</p> : <div className="space-y-2">
              {partnerReferralRows.slice(0, 100).map((referral: any) => {
                const partner = (partners.data ?? []).find((item: any) => item.id === referral.partner_id);
                return <article key={referral.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"><div className="min-w-0 flex-1"><p className="font-bold">{referral.referred_name || "Utilizador registado"}</p><p className="mt-1 text-xs text-muted-foreground">{partner?.owner_name ?? "Parceiro"} · Código {partner?.code ?? "—"} · {referral.category}</p></div><div className="text-right"><p className="text-xs text-muted-foreground">{new Date(referral.created_at).toLocaleDateString("pt-AO")}</p><p className="font-mono text-[10px] text-muted-foreground">{String(referral.referred_user_id).slice(0, 8)}…</p></div></article>;
              })}
            </div>}
          </section>
        </>}
        {tab==="definicoes" && <><h1 className="font-display text-2xl font-black">Definições da plataforma</h1><p className="text-sm text-muted-foreground">Estes dados aparecem no site e ajudam os vendedores a identificar como pagar as comissões.</p><ProvinceAvailabilityAdmin />\n<section className="mb-4 space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5"><div><h2 className="font-bold">Logótipo da plataforma</h2><p className="mt-1 text-sm text-muted-foreground">Carregue o logótipo. A imagem será exibida dentro da área reservada, sem cortes e com proporções preservadas.</p></div><div className="flex min-h-28 items-center justify-center rounded-xl border border-dashed border-border bg-background p-4">{settings.data?.site?.logo_url ? <img src={settings.data.site.logo_url} alt="Pré-visualização do logótipo" className="max-h-24 max-w-full object-contain" loading="eager" decoding="async" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = "/bazar-do-bie-logo-recovery.svg"; }} /> : <p className="text-sm text-muted-foreground">Ainda não existe um logótipo personalizado.</p>}</div><label className="block text-sm font-medium">Imagem do logótipo (PNG, JPG ou WebP; máximo 2 MB)<input type="file" accept="image/png,image/jpeg,image/webp" className="mt-2 block w-full text-sm" disabled={logoUploadBusy} onChange={async(e)=>{const file=e.target.files?.[0];if(!file)return;if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>2*1024*1024){toast.error("Escolha PNG, JPG ou WebP até 2 MB.");e.target.value="";return;}setLogoUploadBusy(true);try{const base64=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.onerror=()=>reject(new Error("Falha ao ler a imagem."));reader.readAsDataURL(file);});await runUploadSiteLogo({data:{mimeType:file.type,base64}});await settings.refetch();await qc.invalidateQueries({queryKey:["site-settings"]});toast.success("Logótipo actualizado.");}catch(err){toast.error(err instanceof Error?err.message:"Não foi possível carregar o logótipo.");}finally{setLogoUploadBusy(false);e.target.value="";}}} /></label>{logoUploadBusy&&<p className="text-sm text-muted-foreground">A carregar logótipo…</p>}</section>
        <form onSubmit={saveAdminSettings} className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <h2 className="font-bold">Contacto e redes sociais</h2><div className="grid gap-3 sm:grid-cols-2">
          {([["contactEmail","Email de contacto","email"],["adminEmail","Email do administrador","email"],["whatsapp","WhatsApp (com indicativo)","tel"],["instagramUrl","URL do Instagram","url"]] as const).map(([key,label,type])=><label key={key} className="space-y-1 text-sm font-semibold">{label}<input required={key!=="instagramUrl"} type={type} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm font-normal" value={settingsForm[key]} onChange={e=>setSettingsForm(v=>({...v,[key]:e.target.value}))}/></label>)}
          <label className="space-y-1 text-sm font-semibold sm:col-span-2">Nota de entrega<textarea required maxLength={300} rows={2} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal" value={settingsForm.deliveryNote} onChange={e=>setSettingsForm(v=>({...v,deliveryNote:e.target.value}))}/></label></div>
          <h2 className="border-t border-border pt-4 font-bold">Pagamento de comissões por referência</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-background p-3"><p className="text-xs font-semibold text-muted-foreground">Entidade</p><p className="mt-1 font-mono text-lg font-bold">00116</p></div>
            <div className="rounded-xl border border-border bg-background p-3"><p className="text-xs font-semibold text-muted-foreground">Referência</p><p className="mt-1 font-mono text-lg font-bold">926892288</p></div>
          </div>
          <p className="rounded-xl bg-primary/5 p-3 text-sm text-muted-foreground">As comissões são pagas exclusivamente por referência. Não guardar nem apresentar IBAN, número de conta ou outros dados bancários.</p>
          <button disabled={settingsBusy} className={primary}>{settingsBusy?"A guardar…":"Guardar definições"}</button>
        </form>
         <section className="mt-5 space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
           <h2 className="font-bold">Google Sheets — preparar estrutura</h2>
           <p className="text-sm text-muted-foreground">Depois de configurar as credenciais do Google no servidor e partilhar a folha com a conta de serviço, este botão cria os separadores em falta e verifica os cabeçalhos. Não apaga nem migra os dados atuais do Supabase.</p>
           <button type="button" disabled={sheetsBusy || migrationBusy} onClick={() => void prepareGoogleSheets()} className={outline}>{sheetsBusy?"A verificar Google Sheets…":"Preparar separadores do Google Sheets"}</button>
           <div className="border-t border-border pt-3">
             <h3 className="font-semibold">Migração inicial dos dados</h3>
             <p className="mt-1 text-sm text-muted-foreground">Copia os registos das tabelas do Supabase para as folhas correspondentes. Pode ser retomada sem duplicar IDs já existentes. Não apaga dados do Supabase e não muda ainda a aplicação para usar Sheets.</p>
             <button type="button" disabled={migrationBusy || sheetsBusy} onClick={() => void migrateGoogleSheets()} className={primary}>{migrationBusy?"A migrar dados…":"Migrar dados do Supabase para Sheets"}</button>
           </div>
         </section></>}
        {tab==="notificacoes" && <><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="font-display text-2xl font-black">Notificações</h1><button className={outline} onClick={async()=>{try{await runMarkNotifications({data:undefined});await notifications.refetch();toast.success("Notificações marcadas como lidas.")}catch(e){toast.error(e instanceof Error?e.message:"Falha ao atualizar notificações.")}}}>Marcar todas como lidas</button></div><div className="space-y-2">{(notifications.data??[]).map(n=><article key={n.id} className={"rounded-xl border border-border p-3 "+(n.read?"bg-card":"bg-primary/5")}><div className="flex justify-between gap-2"><p className="text-sm">{n.message}</p><span className="shrink-0 text-xs text-muted-foreground">{n.read?"Lida":"Nova"}</span></div><p className="mt-1 text-xs text-muted-foreground">{n.type} · {formatDate(n.created_at)}</p></article>)}</div></>}
      </section>
    </div>
  </main>;
}
