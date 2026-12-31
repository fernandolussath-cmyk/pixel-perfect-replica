import { BuyerContactDetails } from "@/components/buyer-contact-details";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { LogOut, PackagePlus, Store, Wallet, Upload, CheckCircle2, Copy, Truck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession, useMySeller } from "@/hooks/use-session";
import { useCategories, useMunicipalities } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";
import { uploadProductImage, uploadPaymentProof, useSignedImageUrls } from "@/lib/images";
import { confirmProductReservation, createProduct, getSellerPendingProductReservations, getSellerTrackedProductReservations, markProductSold, saveSellerPaymentSettings as saveSellerPaymentSettingsFn, submitCommissionPayment, updateProductDeliveryDetails, updateReservationTrackingStatus } from "@/lib/seller.functions";
import { formatDate, formatKz } from "@/lib/format";
import { ChatInbox } from "@/components/chat";
import { SellerExpressPanel } from "@/components/seller-express-panel";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({ meta: [
    { title: "Painel do vendedor — Bazar do Bié" },
    { name: "description", content: "Área privada do vendedor para gerir produtos e pedidos no Bazar do Bié." },
    { property: "og:title", content: "Painel do vendedor — Bazar do Bié" },
    { property: "og:description", content: "Área privada do vendedor para gerir produtos e pedidos no Bazar do Bié." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: SellerDashboard,
});

const input = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary";
const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50";
const outline = "inline-flex items-center justify-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50";

let reservationAudioContext: AudioContext | null = null;

function playReservationNotificationSound() {
  if (typeof window === "undefined") return;
  const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return;
  reservationAudioContext ??= new AudioContextCtor();
  const context = reservationAudioContext;
  const play = () => {
    const now = context.currentTime;
    const master = context.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    master.connect(context.destination);

    const first = context.createOscillator();
    first.type = "sine";
    first.frequency.setValueAtTime(880, now);
    first.connect(master);
    first.start(now);
    first.stop(now + 0.18);

    const second = context.createOscillator();
    second.type = "sine";
    second.frequency.setValueAtTime(1175, now + 0.16);
    second.connect(master);
    second.start(now + 0.16);
    second.stop(now + 0.55);
  };
  if (context.state === "suspended") {
    void context.resume().then(play).catch(() => undefined);
  } else {
    play();
  }
}

function SellerDashboard() {
  const qc = useQueryClient();
  const { user } = useSession();
  const { seller, loading: sellerLoading, refetch: refetchSeller } = useMySeller();
  const { data: categories } = useCategories();
  const { data: municipalities } = useMunicipalities();
  const [name,setName]=useState(""); const [description,setDescription]=useState(""); const [categoryId,setCategoryId]=useState("");
  const [price,setPrice]=useState(""); const [originalPrice,setOriginalPrice]=useState(""); const [deliveryFee,setDeliveryFee]=useState(""); const [deliveryScope,setDeliveryScope]=useState<"municipality"|"province">("municipality"); const [affiliateEnabled,setAffiliateEnabled]=useState(false); const [affiliatePercent,setAffiliatePercent]=useState("10"); const [minOrderQuantity,setMinOrderQuantity]=useState("1"); const [quantity,setQuantity]=useState("1"); const [location,setLocation]=useState(seller?.municipality ?? "Kuito"); const [province,setProvince]=useState(seller?.province ?? "Bié");
  const [deliveryLocation,setDeliveryLocation]=useState("");
  const discountPercentage=Number(originalPrice)>Number(price)&&Number(originalPrice)>0?Math.round(((Number(originalPrice)-Number(price))/Number(originalPrice))*100):0;
  const [phone,setPhone]=useState(seller?.phone ?? ""); const [condition,setCondition]=useState<"novo"|"usado">("novo"); const [paymentOptions,setPaymentOptions]=useState<Array<"delivery"|"advance">>(["delivery","advance"]);
  const [images,setImages]=useState<File[]>([]); const [variantMode,setVariantMode]=useState(false); const [variantDrafts,setVariantDrafts]=useState<Array<{label:string;price:string;quantity:string;file:File|null}>>([]); const [busy,setBusy]=useState(false);
  const [paymentMethods,setPaymentMethods]=useState<string[]>([]); const [savingPaymentMethods,setSavingPaymentMethods]=useState(false);
  const [paymentFor,setPaymentFor]=useState(""); const [paymentAmount,setPaymentAmount]=useState(""); const [paymentMethod,setPaymentMethod]=useState("Pagamento por referência"); const [paymentRef,setPaymentRef]=useState("926892288"); const [paymentDate,setPaymentDate]=useState(new Date().toISOString().slice(0,10)); const [proof,setProof]=useState<File|null>(null);
  const [saleProduct,setSaleProduct]=useState<any|null>(null);
  const [saleVariantId,setSaleVariantId]=useState("");
  const [saleQuantity,setSaleQuantity]=useState("1");
  const [saleBuyerName,setSaleBuyerName]=useState("");
  const [saleBuyerPhone,setSaleBuyerPhone]=useState("");
  const [saleBuyerAddress,setSaleBuyerAddress]=useState("");
  const [saleLandmarks,setSaleLandmarks]=useState("");
  const [salePaymentMethod,setSalePaymentMethod]=useState<"keche"|"iban"|"express"|"outro">("express");
  const [saleAmount,setSaleAmount]=useState("");
  const [confirmingReservationId,setConfirmingReservationId]=useState<string|null>(null);
  const [sellerSection,setSellerSection]=useState<"overview"|"orders"|"products"|"sales"|"publish"|"paymentMethods"|"commissions"|"messages"|"express">("overview");
  const [notificationSoundEnabled,setNotificationSoundEnabled]=useState(false);
  useEffect(()=>{if(seller){setProvince(seller.province??"Bié");setLocation(seller.municipality??"Kuito");}},[seller?.id]);
  const pendingReservationIdsRef=useRef<Set<string>|null>(null);
  const alertedReservationIdsRef=useRef<Set<string>>(new Set());
  const notificationSoundEnabledRef=useRef(false);

  const products = useQuery({queryKey:["my-products",seller?.id],enabled:!!seller,queryFn:async()=>{
    const {data,error}=await supabase.from("products").select("id,name,price,status,quantity,sold_count,created_at,rejection_reason,affiliate_enabled,affiliate_commission_percent,product_images(url,position)").eq("seller_id",seller!.id).order("created_at",{ascending:false});
    if(error)throw error;
    const productIds=(data??[]).map((product:any)=>product.id);
    const variantsResult=productIds.length?await (supabase as any).from("product_variants").select("id,product_id,label,price,quantity").in("product_id",productIds):{data:[],error:null};
    if(variantsResult.error&&!["42P01","PGRST205"].includes(variantsResult.error.code))throw variantsResult.error;
    const variantsByProduct=new Map<string,any[]>();
    for(const variant of variantsResult.data??[])variantsByProduct.set(variant.product_id,[...(variantsByProduct.get(variant.product_id)??[]),variant]);
    return (data??[]).map((product:any)=>({...product,product_variants:variantsByProduct.get(product.id)??[]}));
  }});
  const sales = useQuery<any[]>({queryKey:["my-sales",seller?.id],enabled:!!seller,queryFn:async()=>{
    const {data,error}=await (supabase.from("sales") as any).select("id,product_id,variant_id,variant_label_snapshot,buyer_name,buyer_phone,buyer_alternate_phone,buyer_address,public_landmarks,payment_method,amount,quantity,sold_at,status,created_at").eq("seller_id",seller!.id).order("sold_at",{ascending:false}).limit(200);
    if(error)throw error; return data??[];
  }});
  const sellerPayments = useQuery({queryKey:["seller-payment-settings",seller?.id],enabled:!!seller,queryFn:async()=>{const table=await (supabase.from("seller_payment_methods") as any).select("method").eq("seller_id",seller!.id).order("method");if(!table.error&&Array.isArray(table.data))return {payment_methods:table.data.map((row:any)=>row.method)};const {data,error}=await (supabase.from("sellers") as any).select("payment_methods").eq("id",seller!.id).single();if(!error&&Array.isArray(data?.payment_methods))return {payment_methods:data.payment_methods};const legacy=await (supabase.from("sellers") as any).select("payment_details").eq("id",seller!.id).single();if(legacy.error)throw (error??legacy.error);const methods=legacy.data?.payment_details?.methods;return {payment_methods:Array.isArray(methods)?methods:[]};}});
  useEffect(()=>{if(!sellerPayments.data)return;setPaymentMethods(sellerPayments.data.payment_methods??[]);},[sellerPayments.data]);
  const commissions = useQuery({queryKey:["my-commissions",seller?.id],enabled:!!seller,queryFn:async()=>{
    const {data,error}=await supabase.from("commissions").select("id,amount,status,percent,created_at,paid_at,sale_id").eq("seller_id",seller!.id).order("created_at",{ascending:false});
    if(error)throw error; return data??[];
  }});
  const payments = useQuery({queryKey:["my-payments",seller?.id],enabled:!!seller,queryFn:async()=>{
    const {data,error}=await supabase.from("commission_payments").select("id,amount,status,method,reference,paid_on,admin_note,created_at,commission_id").eq("seller_id",seller!.id).order("created_at",{ascending:false});
    if(error)throw error; return data??[];
  }});
  const imagePaths=(products.data??[]).flatMap(p=>p.product_images.map((i:{url:string})=>i.url));
  const {data:imageUrls}=useSignedImageUrls(imagePaths);
  const runCreate=useServerFn(createProduct); const runSold=useServerFn(markProductSold); const runPayment=useServerFn(submitCommissionPayment); const runUpdateDelivery=useServerFn(updateProductDeliveryDetails); const runSavePaymentSettings=useServerFn(saveSellerPaymentSettingsFn);
  const runGetPendingReservations=useServerFn(getSellerPendingProductReservations);
  const runConfirmReservation=useServerFn(confirmProductReservation);
  const runGetTrackedReservations=useServerFn(getSellerTrackedProductReservations);
  const runUpdateTrackingStatus=useServerFn(updateReservationTrackingStatus);
  const [updatingTrackingId,setUpdatingTrackingId]=useState<string|null>(null);
  const trackedReservations=useQuery({
    queryKey:["seller-tracked-product-reservations",seller?.id],
    enabled:!!seller,
    refetchInterval:30000,
    queryFn:()=>runGetTrackedReservations(),
  });
  const pendingReservations=useQuery({
    queryKey:["seller-pending-product-reservations",seller?.id],
    enabled:!!seller,
    refetchInterval:30000,
    queryFn:()=>runGetPendingReservations(),
  });

  useEffect(()=>{
    if(typeof window==="undefined")return;
    const enabled=window.localStorage.getItem("bazar-do-bie-notification-sound")==="on";
    setNotificationSoundEnabled(enabled);
    notificationSoundEnabledRef.current=enabled;
  },[]);

  useEffect(()=>{
    if(typeof window==="undefined" || notificationSoundEnabled)return;
    const unlockSound=()=>{
      try{
        const AudioContextCtor=window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if(!AudioContextCtor)return;
        reservationAudioContext ??= new AudioContextCtor();
        void reservationAudioContext.resume().then(()=>{
          window.localStorage.setItem("bazar-do-bie-notification-sound","on");
          notificationSoundEnabledRef.current=true;
          setNotificationSoundEnabled(true);
        }).catch(()=>undefined);
      }catch{}
    };
    window.addEventListener("pointerdown",unlockSound,{once:true});
    window.addEventListener("keydown",unlockSound,{once:true});
    return ()=>{
      window.removeEventListener("pointerdown",unlockSound);
      window.removeEventListener("keydown",unlockSound);
    };
  },[notificationSoundEnabled]);

  useEffect(()=>{
    notificationSoundEnabledRef.current=notificationSoundEnabled;
  },[notificationSoundEnabled]);

  function alertForReservation(reservationId:string, productName:string, buyerName:string, quantity:number){
    if(alertedReservationIdsRef.current.has(reservationId))return;
    alertedReservationIdsRef.current.add(reservationId);
    if(notificationSoundEnabledRef.current){
      playReservationNotificationSound();
    } else {
      toast.info("Novo pedido de compra recebido. Ativa os alertas no painel para ouvir o som.", { duration: 5000 });
    }
    // System notification is delivered by Web Push through public/sw.js.
  }

  useEffect(()=>{
    const currentRequests=pendingReservations.data??[];
    const currentIds=new Set<string>(currentRequests.map((request:any)=>String(request.id)));
    const previousIds=pendingReservationIdsRef.current;
    pendingReservationIdsRef.current=currentIds;
    if(!previousIds)return;
    currentRequests.forEach((request:any)=>{
      const id=String(request.id);
      if(previousIds.has(id))return;
      alertForReservation(
        id,
        String(request.product?.name??"Novo pedido"),
        String(request.buyer_name??"Comprador"),
        Number(request.requested_quantity??1),
      );
    });
  },[pendingReservations.data]);

  useEffect(()=>{
    if(!seller?.id)return;
    const channel=supabase
      .channel(`seller-reservations-${seller.id}`)
      .on("postgres_changes",{
        event:"INSERT",
        schema:"public",
        table:"product_reservations",
        filter:`seller_id=eq.${seller.id}`,
      },(payload)=>{
        const reservation=payload.new as {id?:string;status?:string;buyer_name?:string;requested_quantity?:number};
        if(!reservation.id || (reservation.status && reservation.status!=="active"))return;
        alertForReservation(
          String(reservation.id),
          "Novo pedido de compra",
          String(reservation.buyer_name??"Comprador"),
          Number(reservation.requested_quantity??1),
        );
        void pendingReservations.refetch();
      })
      .subscribe((status,err)=>{
        if((status==="CHANNEL_ERROR" || status==="TIMED_OUT") && err){
          console.warn("Falha na ligação de notificações em tempo real.",err);
        }
      });
    return ()=>{void supabase.removeChannel(channel);};
  },[seller?.id]);

  function enableNotificationSound(){
    if(typeof window==="undefined")return;
    try{
      reservationAudioContext ??= new (window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)();
      const context=reservationAudioContext;
      void context.resume().then(async()=>{
        if("Notification" in window && Notification.permission==="default"){
          try{ await Notification.requestPermission(); }catch{}
        }
        window.localStorage.setItem("bazar-do-bie-notification-sound","on");
        setNotificationSoundEnabled(true);
        notificationSoundEnabledRef.current=true;
        playReservationNotificationSound();
        toast.success("Alertas de novos pedidos ativados.");
      }).catch(()=>{
        toast.error("O navegador bloqueou o som. Toca novamente no botão para ativar.");
      });
    }catch{
      toast.error("Este navegador não suporta o som de notificações.");
    }
  }

  async function refresh() { await Promise.all([products.refetch(),sales.refetch(),commissions.refetch(),payments.refetch(),pendingReservations.refetch(),trackedReservations.refetch(),refetchSeller()]); }
  async function onUpdateTrackingStatus(reservationId:string,status:"preparing"|"shipped"|"delivered"|"refused") {
    if(updatingTrackingId)return;
    setUpdatingTrackingId(reservationId);
    try {
      await runUpdateTrackingStatus({data:{reservationId,status}});
      toast.success(status==="refused"?"Pedido recusado.":status==="preparing"?"Encomenda marcada como em preparação.":status==="shipped"?"Encomenda marcada como enviada.":"Encomenda marcada como entregue.");
      await Promise.all([pendingReservations.refetch(),trackedReservations.refetch()]);
    } catch(err) {
      toast.error(err instanceof Error?err.message:"Não foi possível actualizar o estado da encomenda.");
    } finally {
      setUpdatingTrackingId(null);
    }
  }
  async function onConfirmReservation(reservationId:string) {
    if(confirmingReservationId)return;
    setConfirmingReservationId(reservationId);
    try {
      const result=await runConfirmReservation({data:{reservationId}});
      toast.success(`Venda confirmada. Restam ${result.remainingQuantity} unidade(s). Comissão de ${formatKz(result.commissionAmount)} registada.`);
      await refresh();
    } catch(err) {
      toast.error(err instanceof Error?err.message:"Não foi possível confirmar esta venda.");
      await pendingReservations.refetch();
    } finally {
      setConfirmingReservationId(null);
    }
  }
  async function copyProductLink(productId:string) {
    const url = `${window.location.origin}/produto/${productId}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link do produto copiado. Já podes partilhá-lo.");
    } catch {
      toast.error("Não foi possível copiar automaticamente. Tenta novamente no navegador.");
    }
  }

  async function onCreate(e:FormEvent) {
    e.preventDefault(); if(!user)return;
    setBusy(true);
    let submissionStage: "validation" | "image-upload" | "product-submit" = "validation";
    try {
      if(!deliveryFee.trim() || !Number.isFinite(Number(deliveryFee)) || Number(deliveryFee)<0){
        toast.error("Indica a taxa de entrega. Se a entrega for gratuita, escreve 0 Kz.");
        return;
      }
      if(paymentOptions.length===0){toast.error("Seleccione pelo menos uma modalidade de pagamento.");return;}
      if(!variantMode && originalPrice.trim() && Number(originalPrice)<=Number(price)){
        toast.error("O preço antigo deve ser superior ao preço actual.");
        return;
      }
      if(affiliateEnabled && (!Number.isFinite(Number(affiliatePercent)) || Number(affiliatePercent) <= 0 || Number(affiliatePercent) > 100)){
        toast.error("Indica uma comissão de afiliado superior a 0% e até 100%.");
        return;
      }
      if(!variantMode && Number(quantity)>0 && Number(minOrderQuantity)>Number(quantity)){
        toast.error("A quantidade mínima não pode ser superior ao stock disponível.");
        return;
      }
      if (variantMode && (variantDrafts.length < 2 || variantDrafts.length > 10 || variantDrafts.some((v) => !v.label.trim() || !v.file || !v.price.trim() || !v.quantity.trim() || Number(v.price) < 0 || !Number.isInteger(Number(v.quantity)) || Number(v.quantity) < 0))) {
        toast.error("Adiciona entre 2 e 10 opções, cada uma com nome, fotografia, preço e stock válido.");
        return;
      }
      submissionStage = "image-upload";
      const paths:string[]=[];
      // Upload one image at a time. Sending up to 10 variant images in parallel
      // can overload mobile connections and surface an opaque "Failed to fetch".
      for (const file of images) {
        try {
          paths.push(await uploadProductImage(user.id,file));
        } catch (error) {
          throw new Error(`Falha ao carregar a fotografia "${file.name}": ${error instanceof Error ? error.message : "erro de ligação"}`);
        }
      }
      const variants: Array<{label:string;imageUrl:string;price:number;quantity:number}> = [];
      if (variantMode) {
        for (const variant of variantDrafts) {
          try {
            if (!variant.file) throw new Error("Selecciona a fotografia desta opção.");
            const imageUrl = await uploadProductImage(user.id,variant.file);
            variants.push({
              label: variant.label.trim(), imageUrl,
              price: Number(variant.price), quantity: Number(variant.quantity),
            });
          } catch (error) {
            throw new Error(`Falha ao carregar a fotografia da opção "${variant.label.trim()}": ${error instanceof Error ? error.message : "erro de ligação"}`);
          }
        }
      }
      const listingPrice = variantMode ? Math.min(...variants.map((variant) => variant.price)) : Number(price);
      const listingQuantity = variantMode ? variants.reduce((sum, variant) => sum + variant.quantity, 0) : Number(quantity);
      submissionStage = "product-submit";
      await runCreate({data:{name,categoryId:categoryId||null,description,price:listingPrice,originalPrice:variantMode?null:(originalPrice.trim()?Number(originalPrice):null),deliveryFee:Number(deliveryFee),deliveryScope,affiliateEnabled,affiliateCommissionPercent:affiliateEnabled?Number(affiliatePercent):0,minOrderQuantity:Number(minOrderQuantity),quantity:listingQuantity,location:`${location}, ${province}`,deliveryLocation,contactPhone:phone,condition,paymentOptions,imagePaths:paths,variants}});
      toast.success("Produto enviado para aprovação.");
      setName("");setDescription("");setCategoryId("");setPrice("");setOriginalPrice("");setDeliveryFee("");setDeliveryScope("municipality");setAffiliateEnabled(false);setAffiliatePercent("10");setMinOrderQuantity("1");setQuantity("1");setDeliveryLocation("");setImages([]);setVariantMode(false);setVariantDrafts([]);setPaymentOptions(["delivery","advance"]);
      await products.refetch();
    } catch(err) {
      const message = err instanceof Error ? err.message : "erro desconhecido";
      if (message.toLowerCase().includes("failed to fetch")) {
        toast.error(submissionStage === "image-upload"
          ? "A ligação ao armazenamento de fotografias falhou. Verifica a internet e tenta novamente; nenhuma publicação foi confirmada."
          : submissionStage === "product-submit"
            ? "As fotografias foram carregadas, mas a ligação ao servidor de publicação falhou. Atualiza o painel antes de repetir para confirmar que o produto não foi registado."
            : "Falha de ligação. Verifica a internet e tenta novamente.");
      } else {
        toast.error(message || "Não foi possível publicar o produto.");
      }
    }
    finally {setBusy(false);}
  }
  async function updateDelivery(e:FormEvent<HTMLFormElement>, productId:string) {
    e.preventDefault();
    const form=e.currentTarget;
    const formData=new FormData(form);
    setBusy(true);
    try {
      await runUpdateDelivery({data:{productId,deliveryLocation:String(formData.get("deliveryLocation")??"")}});
      toast.success("Local público de entrega atualizado.");
      await products.refetch();
    } catch(err) { toast.error(err instanceof Error?err.message:"Não foi possível atualizar o local de entrega."); }
    finally { setBusy(false); }
  }

  async function togglePaymentMethod(method:string, checked:boolean) {
    if(!seller || savingPaymentMethods)return;
    const previousMethods=[...paymentMethods];
    const nextMethods=checked?[...new Set([...previousMethods,method])]:previousMethods.filter(item=>item!==method);
    setSavingPaymentMethods(true);
    try {
      const saved=await runSavePaymentSettings({data:{paymentMethods:nextMethods}});
      if(!saved?.ok || !Array.isArray(saved.paymentMethods)) {
        throw new Error("O servidor não confirmou a gravação dos métodos de pagamento.");
      }
      const refreshed=await sellerPayments.refetch();
      const confirmedMethods=refreshed.data?.payment_methods;
      if(!Array.isArray(confirmedMethods) || checked !== confirmedMethods.includes(method)) {
        throw new Error("A base de dados não confirmou esta alteração. A opção não foi activada.");
      }
      setPaymentMethods(confirmedMethods);
      toast.success(checked?"Método de pagamento guardado e confirmado.":"Método de pagamento removido.");
    } catch(err) {
      setPaymentMethods(previousMethods);
      toast.error(err instanceof Error?err.message:"Não foi possível guardar este método de pagamento.");
    } finally {
      setSavingPaymentMethods(false);
    }
  }

  function sold(product:any) {
    setSaleProduct(product);
    const firstVariant = (product.product_variants ?? []).find((variant:any) => Number(variant.quantity) > 0);
    setSaleVariantId(firstVariant?.id ?? "");
    setSaleQuantity("1");
    setSaleBuyerName("");
    setSaleBuyerPhone("");
    setSaleBuyerAddress("");
    setSaleLandmarks("");
    setSalePaymentMethod("express");
    setSaleAmount(String(firstVariant?.price ?? product.price));
  }

  async function onSoldSubmit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!saleProduct)return;
    const selectedVariant=(saleProduct.product_variants??[]).find((variant:any)=>variant.id===saleVariantId);
    const availableStock=Number(selectedVariant?.quantity??saleProduct.quantity);
    const soldQuantity=Number(saleQuantity);
    const amount=Number(saleAmount);
    if((saleProduct.product_variants??[]).length>0&&!selectedVariant){toast.error("Selecciona a opção vendida.");return;}
    if(!Number.isInteger(soldQuantity)||soldQuantity<1||soldQuantity>availableStock){
      toast.error(`Indica uma quantidade entre 1 e ${availableStock}.`);
      return;
    }
    if(!Number.isFinite(amount)||amount<=0){
      toast.error("Indica um valor total de venda válido.");
      return;
    }
    setBusy(true);
    try {
      const result=await runSold({data:{
        productId:saleProduct.id,
        variantId:selectedVariant?.id??null,
        quantity:soldQuantity,
        amount,
        buyerName:saleBuyerName.trim(),
        buyerPhone:saleBuyerPhone.trim(),
        buyerAddress:saleBuyerAddress.trim(),
        publicLandmarks:saleLandmarks.trim(),
        paymentMethod:salePaymentMethod,
      }});
      toast.success(`Venda registada: ${soldQuantity} unidade(s). Restam ${result.remainingQuantity}. Comissão de ${formatKz(result.commissionAmount)} criada.`);
      setSaleProduct(null);
      await refresh();
    } catch(err){
      toast.error(err instanceof Error?err.message:"Não foi possível registar a venda. Confirma a ligação e tenta novamente.");
    } finally {
      setBusy(false);
    }
  }
  async function onPayment(e:FormEvent) {
    e.preventDefault(); if(!user||!paymentFor)return;
    setBusy(true);
    try {
      const commission=commissions.data?.find(c=>c.id===paymentFor);
      if(!commission)throw new Error("Comissão não encontrada.");
      const proofPath=proof?await uploadPaymentProof(user.id,proof):null;
      await runPayment({data:{commissionId:paymentFor,amount:Number(paymentAmount||commission.amount),paidOn:paymentDate,method:"Pagamento por referência",reference:"926892288",proofPath}});
      toast.success("Pagamento enviado para análise do administrador.");setPaymentFor("");setPaymentAmount("");setPaymentRef("926892288");setPaymentMethod("Pagamento por referência");setProof(null);await refresh();
    } catch(err){toast.error(err instanceof Error?err.message:"Não foi possível enviar o pagamento.");}
    finally{setBusy(false);}
  }
  async function signOut(){await supabase.auth.signOut();window.location.href="/auth";}

  if(sellerLoading)return <main className="grid min-h-screen place-items-center"><p>A carregar painel…</p></main>;
  if(!seller)return <main className="flex min-h-screen items-center justify-center px-4"><div className="max-w-md rounded-2xl border border-border bg-card p-6 text-center"><Store className="mx-auto h-8 w-8 text-primary"/><h1 className="mt-3 font-display text-xl font-black">Perfil de vendedor não encontrado</h1><p className="mt-2 text-sm text-muted-foreground">Termina a sessão e cria uma conta de vendedor na página de registo. Se já tens conta, contacta o administrador.</p><Link to="/auth" className={primary+" mt-4"}>Ir para a conta</Link></div></main>;

  const pending=(products.data??[]).filter(p=>p.status==="pendente").length;
  const due=(commissions.data??[]).filter(c=>c.status!=="pago").reduce((sum,c)=>sum+Number(c.amount),0);
  return <main className="min-h-screen bg-background">
    <header className="sticky top-0 z-20 border-b border-border/80 bg-background/90 backdrop-blur-xl"><div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4"><Link to="/" className="flex items-center gap-3 font-display text-lg font-black"><img src="/bazar-do-bie-logo-2026.png" alt="Logótipo Bazar do Bié" className="h-10 w-10 shrink-0 rounded-xl bg-white p-1 object-contain" loading="eager" decoding="async" /><span>Bazar do <span className="text-primary">Bié</span><span className="mt-0.5 block font-sans text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Área do vendedor</span></span></Link><div className="flex items-center gap-2"><span className="hidden text-sm text-muted-foreground sm:block">{seller.store_name||seller.full_name}</span><button onClick={()=>void signOut()} className={outline}><LogOut className="h-4 w-4"/> Sair</button></div></div></header>
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <section className="relative overflow-hidden rounded-3xl border border-primary/15 bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-7"><div className="relative z-10"><p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">O teu negócio, num só lugar</p><h1 className="mt-2 font-display text-2xl font-black sm:text-3xl">Olá, {seller.full_name||"vendedor"}!</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Gere os teus produtos, divulga os teus serviços, acompanha vendas e comissões num só lugar.</p></div><Store className="absolute -bottom-5 -right-4 h-32 w-32 text-primary/5" /></section>
      <section className="flex flex-col gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3"><span className="mt-0.5 text-sky-700"><Truck className="h-5 w-5"/></span><div><p className="font-bold">Entregas asseguradas pelo Bazar do Bié Express</p><p className="mt-1 text-sm text-muted-foreground">Confirma a encomenda, prepara o produto e coordena a passagem ao operador Express. A entrega ao comprador é acompanhada pelo Bazar do Bié Express.</p></div></div>
        <Link to="/express" className={outline + " shrink-0"}>Conhecer o Express</Link>
      </section>
      <section className="flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-bold">Recebe pedidos mesmo com o site fechado</p>
          <p className="mt-1 text-sm text-muted-foreground">Ativa as notificações deste dispositivo uma vez para receber alertas de novas compras.</p>
        </div>
        <Link to="/notificacoes" className={primary + " shrink-0"}>Ativar notificações</Link>
      </section>
      {!seller.can_publish&&<div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"><b>Publicação temporariamente bloqueada.</b><p className="mt-1">{seller.block_reason||"Contacta o administrador para regularizar a tua conta."}</p></div>}
      <div className="grid gap-3 sm:grid-cols-3"><Stat title="Produtos" value={products.data?.length??0}/><Stat title="Aguardam aprovação" value={pending}/><Stat title="Comissões por regularizar" value={formatKz(due)}/></div>

      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" role="tablist" aria-label="Navegação do painel do vendedor">
        {([
          ["overview","Visão geral",null],
          ["orders","Pedidos de compra",pendingReservations.data?.length??0],
          ["products","Produtos existentes",products.data?.length??0],
          ["sales","Vendas concluídas",sales.data?.length??0],
          ["publish","Publicar produto",null],
          ["paymentMethods","Métodos de pagamento",paymentMethods.length],
          ["commissions","Comissões e pagamentos",commissions.data?.filter(c=>c.status!=="pago").length??0],
          ["messages","Mensagens",null],
          ["express","Pedidos Express",null],
        ] as const).map(([key,label,count])=><button key={key} type="button" role="tab" aria-selected={sellerSection===key} onClick={()=>setSellerSection(key)} className={(sellerSection===key?primary:outline)+" min-h-12 justify-between text-left"}>
          <span>{label}</span>{count!==null&&<span className="rounded-full bg-background/25 px-2 py-0.5 text-xs">{count}</span>}
        </button>)}
        <Link to="/afiliados" className={outline+" min-h-12 justify-between text-left"}><span>Programa de afiliados</span><span aria-hidden="true">→</span></Link>
      </nav>

      {sellerSection==="overview" && <>
      <section className="grid gap-4 md:grid-cols-2">
        <article className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card p-5">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/15 text-primary"><PackagePlus className="h-5 w-5"/></span>
          <h2 className="mt-3 font-display text-lg font-black">Vender um produto</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">Anuncia artigos físicos com preço, quantidade, estado, fotografias e local de entrega.</p>
          <button type="button" onClick={()=>setSellerSection("publish")} className={primary+" mt-4"}>Preencher dados do produto</button>
        </article>
        <article className="rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-cyan-500/10 via-card to-card p-5">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-cyan-500/15 text-cyan-700"><Store className="h-5 w-5"/></span>
          <h2 className="mt-3 font-display text-lg font-black">Divulgar um serviço</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">Para profissionais: especialidade, preços, disponibilidade, horários, trabalhos realizados e deslocação.</p>
          <Link to="/servicos" className={outline+" mt-4"}>Abrir formulário de serviços <span aria-hidden="true">→</span></Link>
        </article>
      </section>

      </>}
      {sellerSection==="messages" && <>
      <section><ChatInbox /></section>

      </>}
      {sellerSection==="express" && <>
      <SellerExpressPanel seller={{ id:seller.id, full_name:seller.full_name, store_name:seller.store_name, phone:seller.phone, address:seller.address }} />

      </>}
      {sellerSection==="publish" && <>
      <section id="publicar-produto" className="rounded-2xl border border-border bg-card p-4 sm:p-5"><h2 className="flex items-center gap-2 font-display text-lg font-bold"><PackagePlus className="h-5 w-5 text-primary"/> Formulário de produto</h2><p className="mt-1 text-sm text-muted-foreground">Os produtos novos ficam pendentes até serem aprovados pelo administrador. Produtos normais aceitam até 8 imagens; publicações com opções aceitam até 10 opções com fotografia, preço e stock independentes.</p><p className="mt-2 flex items-center gap-2 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3 text-xs font-semibold text-sky-800 dark:text-sky-200"><Truck className="h-4 w-4 shrink-0"/> As encomendas deste Marketplace são entregues através do Bazar do Bié Express.</p>
        <form onSubmit={onCreate} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm font-semibold sm:col-span-2"><input type="checkbox" checked={variantMode} onChange={(e)=>{setVariantMode(e.target.checked);setImages([]);}} className="h-4 w-4 accent-primary"/> Esta publicação terá várias opções (até 10)</label>
          <label className="space-y-1 text-sm font-semibold">Nome do produto<input required minLength={2} maxLength={120} className={input} value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Telefone Samsung"/></label>
          <label className="space-y-1 text-sm font-semibold">Categoria<select className={input} value={categoryId} onChange={e=>setCategoryId(e.target.value)}><option value="">Selecionar categoria</option>{(categories??[]).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          {!variantMode && <label className="space-y-1 text-sm font-semibold">Preço actual (Kz)<input required type="number" min="0" step="1" className={input} value={price} onChange={e=>setPrice(e.target.value)} /></label>}
          {!variantMode && <label className="space-y-1 text-sm font-semibold">Preço antigo (opcional)<input type="number" min="0" step="1" className={input} value={originalPrice} onChange={e=>setOriginalPrice(e.target.value)} placeholder="Ex.: 100000" /></label>}
          {!variantMode && discountPercentage>0&&<p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm font-bold text-rose-700 dark:text-rose-300 sm:col-span-2">Desconto calculado automaticamente: {discountPercentage}%</p>}
          {!variantMode && <label className="space-y-1 text-sm font-semibold">Quantidade em stock<input required type="number" min="0" step="1" className={input} value={quantity} onChange={e=>setQuantity(e.target.value)} /></label>}
          <label className="space-y-1 text-sm font-semibold">Quantidade mínima por pedido<input required type="number" min="1" max="100000" step="1" className={input} value={minOrderQuantity} onChange={e=>setMinOrderQuantity(e.target.value)} /><span className="block text-xs font-normal text-muted-foreground">O comprador terá de encomendar pelo menos esta quantidade.</span></label>
          <label className="space-y-1 text-sm font-semibold">Valor da entrega (Kz)<input required type="number" min="0" step="1" className={input} value={deliveryFee} onChange={e=>setDeliveryFee(e.target.value)} /><span className="block text-xs font-normal text-muted-foreground">Esta taxa é cobrada uma única vez por encomenda, independentemente da quantidade de unidades.</span></label>
          <label className="space-y-1 text-sm font-semibold">Área de cobertura da entrega<select required className={input} value={deliveryScope} onChange={e=>setDeliveryScope(e.target.value as "municipality"|"province")}><option value="municipality">Apenas no meu município ({seller?.municipality || location})</option><option value="province">Em todos os municípios da minha província ({seller?.province || province})</option></select><span className="block text-xs font-normal text-muted-foreground">O Bazar Express coordena a entrega dentro da área seleccionada. Fora dela, a disponibilidade e o custo devem ser confirmados.</span></label>
          <div className="sm:col-span-1"><ProvinceMunicipalitySelect municipalities={municipalities??[]} className={input} value={location} onChange={setLocation} onProvinceChange={setProvince}/></div>
          <label className="space-y-1 text-sm font-semibold">Telefone / WhatsApp<input required minLength={6} className={input} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="923 000 000" /></label>
          <label className="space-y-1 text-sm font-semibold sm:col-span-2">Local público de entrega (obrigatório)<input required minLength={5} maxLength={240} className={input} value={deliveryLocation} onChange={e=>setDeliveryLocation(e.target.value)} placeholder="Ex.: Luanda, jardim municipal, junto à entrada principal do banco..." /><span className="block text-xs font-normal text-muted-foreground">Indica um ponto público concreto. Não coloques moradas privadas.</span></label>
          <div className="space-y-3 rounded-xl border border-violet-500/25 bg-violet-500/5 p-3 sm:col-span-2">
            <label className="flex items-start gap-2 text-sm font-semibold"><input type="checkbox" checked={affiliateEnabled} onChange={e=>setAffiliateEnabled(e.target.checked)} className="mt-1 h-4 w-4 accent-primary"/><span>Permitir promoção deste produto por afiliados</span></label>
            {affiliateEnabled && <label className="block max-w-sm space-y-1 text-sm font-semibold">Comissão de afiliado (%)<input required type="number" min="0.01" max="100" step="0.01" className={input} value={affiliatePercent} onChange={e=>setAffiliatePercent(e.target.value)}/><span className="block text-xs font-normal text-muted-foreground">Percentagem calculada sobre o valor dos produtos, sem incluir a taxa de entrega. Só fica disponível após a entrega confirmada pelo Bazar Express.</span></label>}
            <p className="text-xs leading-5 text-muted-foreground">Podes manter a promoção desligada. Quando activada, os afiliados verão este produto e a comissão que definiste.</p>
          </div>
          <label className="space-y-1 text-sm font-semibold">Condição<select className={input} value={condition} onChange={e=>setCondition(e.target.value as "novo"|"usado")}><option value="novo">Novo</option><option value="usado">Usado</option></select></label>
          <fieldset className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-3 sm:col-span-2"><legend className="px-1 text-sm font-bold">Modalidades de pagamento aceites</legend><p className="text-xs text-muted-foreground">Seleccione pelo menos uma modalidade. Por padrão, ambas ficam activadas.</p><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={paymentOptions.includes("delivery")} onChange={e=>setPaymentOptions(current=>e.target.checked?[...current.filter(v=>v!=="delivery"),"delivery"]:current.filter(v=>v!=="delivery"))} className="h-4 w-4 accent-primary"/> Pagamento no acto da entrega</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={paymentOptions.includes("advance")} onChange={e=>setPaymentOptions(current=>e.target.checked?[...current.filter(v=>v!=="advance"),"advance"]:current.filter(v=>v!=="advance"))} className="h-4 w-4 accent-primary"/> Pagamento antecipado</label>{paymentOptions.length===0&&<p className="text-xs font-semibold text-destructive">Seleccione pelo menos uma modalidade para publicar.</p>}</fieldset>
          {!variantMode ? <label className="space-y-1 text-sm font-semibold">Fotografias (até 8)<input type="file" accept="image/jpeg,image/png,image/webp" multiple className={input+" pt-2"} onChange={e=>{const files=Array.from(e.target.files??[]);if(files.length>8){toast.error("Podes selecionar no máximo 8 imagens.");e.target.value="";setImages([]);return;}setImages(files);}} /></label> : <section className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-3 sm:col-span-2"><div><h3 className="font-bold">Opções desta publicação</h3><p className="text-xs text-muted-foreground">Cada opção precisa de nome, uma fotografia, preço e stock próprios. Até 10 opções.</p></div>{variantDrafts.map((variant,index)=><article key={index} className="grid gap-2 rounded-xl border border-border bg-card p-3 sm:grid-cols-2"><div className="flex items-center justify-between sm:col-span-2"><strong className="text-sm">Opção {index+1}</strong><button type="button" className="text-xs font-semibold text-destructive" onClick={()=>setVariantDrafts(current=>current.filter((_,i)=>i!==index))}>Remover</button></div><label className="space-y-1 text-sm font-semibold">Nome / título<input required maxLength={120} className={input} value={variant.label} onChange={e=>setVariantDrafts(current=>current.map((v,i)=>i===index?{...v,label:e.target.value}:v))} placeholder="Ex.: iPhone 12 / Título do livro"/></label><label className="space-y-1 text-sm font-semibold">Preço (Kz)<input required type="number" min="0" step="1" className={input} value={variant.price} onChange={e=>setVariantDrafts(current=>current.map((v,i)=>i===index?{...v,price:e.target.value}:v))}/></label><label className="space-y-1 text-sm font-semibold">Stock disponível<input required type="number" min="0" step="1" className={input} value={variant.quantity} onChange={e=>setVariantDrafts(current=>current.map((v,i)=>i===index?{...v,quantity:e.target.value}:v))}/></label><label className="space-y-1 text-sm font-semibold">Fotografia da opção<input required type="file" accept="image/jpeg,image/png,image/webp" className={input+" pt-2"} onChange={e=>{const file=e.target.files?.[0]??null;if(file&&file.size>5*1024*1024){toast.error("Cada imagem deve ter no máximo 5 MB.");e.target.value="";return;}setVariantDrafts(current=>current.map((v,i)=>i===index?{...v,file}:v));}}/><span className="block text-xs font-normal text-muted-foreground">{variant.file?.name??"Nenhuma imagem selecionada"}</span></label></article>)}<button type="button" disabled={variantDrafts.length>=10} className={outline} onClick={()=>setVariantDrafts(current=>[...current,{label:"",price:"",quantity:"",file:null}])}>Adicionar opção ({variantDrafts.length}/10)</button>{variantDrafts.length===0&&<button type="button" className={primary} onClick={()=>setVariantDrafts([{label:"",price:"",quantity:"",file:null},{label:"",price:"",quantity:"",file:null}])}>Criar primeiras opções</button>}<p className="text-xs text-muted-foreground">O stock total da publicação será calculado pela soma das opções. O stock de cada opção será controlado separadamente.</p></section>}
          <label className="space-y-1 text-sm font-semibold sm:col-span-2">Descrição<textarea maxLength={2000} rows={3} className={input+" h-auto py-2"} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Detalhes do produto, estado, acessórios…"/></label>
          <p className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs leading-5 text-muted-foreground sm:col-span-2">Pagamento no acto da entrega. Dentro da área seleccionada, a taxa de entrega é acrescentada uma única vez ao total da encomenda, e não por unidade. Fora dessa área, a entrega não está incluída no total e será negociada directamente com o comprador.</p>
          {!variantMode && images.length>0&&<p className="text-xs text-muted-foreground sm:col-span-2">{images.length} imagem(ns) selecionada(s).</p>}
          <div className="sm:col-span-2"><button disabled={busy||!seller.can_publish} className={primary}><Upload className="h-4 w-4"/>{busy?"A processar…":"Enviar para aprovação"}</button></div>
        </form>
      </section>

      </>}
      {sellerSection==="paymentMethods" && <>
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-3">
        <h2 className="font-display text-lg font-bold">Métodos de pagamento aceites</h2>
        <p className="text-sm text-muted-foreground">Selecciona as modalidades que a tua loja disponibiliza. Para pagamento na entrega, escolhe CASH, transferência bancária ou Multicaixa Express. Para pagamento antecipado, activa a referência do Bazar do Bié; o pagamento é feito à plataforma e validado pela administração. As opções activadas serão consideradas no checkout de cada produto.</p>
        <div className="grid gap-2 sm:grid-cols-2">{([["keche","CASH"],["iban","Transferência bancária"],["express","Multicaixa Express"],["reference","Pagamento antecipado por referência (Bazar do Bié)"]] as const).map(([value,label])=><label key={value} className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm font-semibold"><input type="checkbox" className="mt-0.5" disabled={savingPaymentMethods} checked={paymentMethods.includes(value)} onChange={e=>void togglePaymentMethod(value,e.target.checked)}/><span>{label}{value==="reference"&&<span className="mt-1 block text-xs font-normal leading-5 text-muted-foreground">O comprador paga à plataforma por referência e envia o comprovativo. A encomenda aguarda validação do Bazar do Bié.</span>}</span></label>)}</div>
        <p aria-live="polite" className="text-xs text-muted-foreground">{savingPaymentMethods?"A guardar automaticamente…":"As alterações são guardadas automaticamente ao marcar ou desmarcar um método."}</p>
      </section>

      </>}
      {sellerSection==="orders" && <>
      <section className="space-y-3 rounded-2xl border border-primary/30 bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-display text-xl font-black">Pedidos de compra por confirmar</h2><p className="mt-1 text-sm text-muted-foreground">O stock e a comissão só são atualizados depois de confirmares a venda.</p></div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={enableNotificationSound} className={outline+" text-xs"} aria-pressed={notificationSoundEnabled}>{notificationSoundEnabled?"🔔 Alertas ativos":"🔕 Ativar alertas"}</button>
            <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-bold">{pendingReservations.data?.length??0} pendente(s)</span>
          </div>
        </div>
        {pendingReservations.isLoading?<p className="text-sm text-muted-foreground">A carregar pedidos…</p>:pendingReservations.error?<p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">Não foi possível carregar os pedidos. Atualiza o painel.</p>:!pendingReservations.data?.length?<p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Ainda não tens pedidos de compra à espera de confirmação.</p>:<div className="grid gap-3 lg:grid-cols-2">
          {pendingReservations.data.map((request:any)=><article key={request.id} className="space-y-3 rounded-xl border border-border p-3 sm:p-4">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-bold">{request.product?.name??"Produto"}</h3><p className="text-sm text-muted-foreground">{formatDate(request.created_at)}</p></div><span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-700">A aguardar</span></div>
            <div className="grid gap-2 rounded-lg bg-secondary/50 p-3 text-sm sm:grid-cols-2">
              <p><span className="text-muted-foreground">Comprador: </span><strong>{request.buyer_name}</strong></p>
              <BuyerContactDetails contact={request} />
              <p><span className="text-muted-foreground">Quantidade: </span><strong>{request.requested_quantity}</strong></p>
              <p><span className="text-muted-foreground">Total estimado: </span><strong>{formatKz(Number(request.unit_price_snapshot??request.product?.price??0)*Number(request.requested_quantity??1)+Number(request.delivery_fee_snapshot??0))}</strong></p><p><span className="text-muted-foreground">Entrega: </span>{request.delivery_included_snapshot ? (Number(request.delivery_fee_snapshot ?? 0) > 0 ? `Taxa de ${formatKz(Number(request.delivery_fee_snapshot))}, cobrada uma vez` : "Grátis na área definida") : "A negociar com o comprador"}</p>
              <p className="sm:col-span-2"><span className="text-muted-foreground">Morada/localização: </span>{request.buyer_address||"Não indicada"}</p>
              <p className="sm:col-span-2"><span className="text-muted-foreground">Pontos de referência: </span>{request.public_landmarks||"Não indicados"}</p>
              <p><span className="text-muted-foreground">Pagamento: </span>{request.payment_method==="keche"?"CASH":request.payment_method==="iban"?"Transferência bancária":"Multicaixa Express"}</p>
              <p><span className="text-muted-foreground">Comissão prevista (5%): </span><strong>{formatKz(Number(request.unit_price_snapshot??request.product?.price??0)*Number(request.requested_quantity??1)*0.05)}</strong></p>
            </div>
            {request.tracking_code&&<p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs">Código para o comprador: <strong className="font-mono tracking-wider">{request.tracking_code}</strong></p>}
            <div className="grid grid-cols-2 gap-2">
              <button disabled={!!confirmingReservationId||busy||updatingTrackingId===request.id} onClick={()=>void onConfirmReservation(request.id)} className={primary+" w-full"}>
                <CheckCircle2 className="h-4 w-4"/>{confirmingReservationId===request.id?"A confirmar…":"Confirmar venda"}
              </button>
              <button disabled={!!confirmingReservationId||busy||!!updatingTrackingId} onClick={()=>void onUpdateTrackingStatus(request.id,"refused")} className={outline+" w-full text-destructive"}>
                Recusar pedido
              </button>
            </div>
          </article>)}
        </div>}
      </section>
      <section className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div>
          <h2 className="font-display text-xl font-black">Encomendas em acompanhamento</h2>
          <p className="mt-1 text-sm text-muted-foreground">Actualiza a preparação e regista a passagem do produto ao Bazar Express. A confirmação da entrega final é reservada à operação Express.</p>
        </div>
        {trackedReservations.isLoading?<p className="text-sm text-muted-foreground">A carregar encomendas…</p>:trackedReservations.error?<p className="text-sm text-destructive">Não foi possível carregar as encomendas em acompanhamento.</p>:!trackedReservations.data?.length?<p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Ainda não existem encomendas confirmadas em preparação ou envio.</p>:<div className="grid gap-3 lg:grid-cols-2">
          {trackedReservations.data.map((request:any)=><article key={request.id} className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex items-start justify-between gap-2">
              <div><h3 className="font-bold">{request.product_name}</h3><p className="text-xs text-muted-foreground">{formatDate(request.created_at)} · {request.buyer_name}</p></div>
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold">{request.status==="confirmed"?"Confirmada":request.status==="preparing"?"Em preparação":"Entregue ao Express"}</span>
            </div>
            <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs">Código: <strong className="font-mono tracking-wider">{request.tracking_code}</strong></p>
            <p className="text-sm text-muted-foreground">Quantidade: <strong className="text-foreground">{request.requested_quantity}</strong></p>
            {request.status==="confirmed"&&<button disabled={!!updatingTrackingId} onClick={()=>void onUpdateTrackingStatus(request.id,"preparing")} className={primary+" w-full"}>{updatingTrackingId===request.id?"A actualizar…":"Iniciar preparação"}</button>}
            {request.status==="preparing"&&<button disabled={!!updatingTrackingId} onClick={()=>void onUpdateTrackingStatus(request.id,"shipped")} className={primary+" w-full"}>{updatingTrackingId===request.id?"A actualizar…":"Entregar ao Bazar Express"}</button>}
            {request.status==="shipped"&&<p className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-3 text-xs leading-5 text-sky-800 dark:text-sky-200">Produto entregue ao Bazar Express. A confirmação de entrega ao comprador será feita pela equipa de operação do Bazar Express.</p>}
          </article>)}
        </div>}
      </section>

      </>}
      {sellerSection==="products" && <>
      <section className="space-y-3"><h2 className="font-display text-xl font-black">Os meus produtos</h2>{products.isLoading?<p>A carregar…</p>:!products.data?.length?<p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não publicaste produtos.</p>:<div className="grid gap-3 sm:grid-cols-2">{products.data.map(p=><article key={p.id} className="flex gap-3 rounded-2xl border border-border bg-card p-3"><div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-secondary">{p.product_images[0]&&imageUrls?.[p.product_images[0].url]?<img src={imageUrls[p.product_images[0].url]} alt={p.name} className="h-full w-full object-cover"/>:<div className="grid h-full place-items-center"><Store className="h-6 w-6 text-muted-foreground"/></div>}</div><div className="min-w-0 flex-1"><h3 className="font-bold">{p.name}</h3><p className="text-sm text-primary">{formatKz(p.price)}</p><p className="text-xs text-muted-foreground">{p.status} · Disponível: {p.quantity} · Vendidas: {p.sold_count ?? 0} · {formatDate(p.created_at)}</p><p className="mt-1 text-xs font-semibold">{p.affiliate_enabled ? "Afiliados autorizados · " + Number(p.affiliate_commission_percent) + "%" : "Promoção por afiliados desactivada"}</p><p className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-sky-700 dark:text-sky-300"><Truck className="h-3 w-3"/>Entrega coordenada pelo Bazar do Bié Express</p>{p.rejection_reason&&<p className="mt-1 text-xs text-destructive">{p.rejection_reason}</p>}{(p.status==="aprovado"||p.status==="vendido")&&<button type="button" onClick={()=>void copyProductLink(p.id)} className={outline+" mt-2 mr-2"}><Copy className="h-4 w-4"/> Copiar link</button>}{p.status==="aprovado"&&p.quantity>0&&<button disabled={busy} onClick={()=>void sold(p)} className={primary+" mt-2"}><CheckCircle2 className="h-4 w-4"/> Registar venda</button>}</div></article>)}</div>}</section>

      </>}

      {sellerSection==="sales" && (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div>
            <h2 className="font-display text-xl font-black">Relatório de vendas concluídas</h2>
            <p className="mt-1 text-sm text-muted-foreground">Consulta as vendas registadas, os compradores, os valores recebidos e as comissões correspondentes.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat title="Vendas registadas" value={sales.data?.length??0}/>
            <Stat title="Valor total vendido" value={formatKz((sales.data??[]).reduce((sum,sale)=>sum+Number(sale.amount??0),0))}/>
            <Stat title="Unidades vendidas" value={(sales.data??[]).reduce((sum,sale)=>sum+Number(sale.quantity??1),0)}/>
          </div>
          {sales.isLoading ? (
            <p className="text-sm text-muted-foreground">A carregar vendas…</p>
          ) : sales.error ? (
            <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
              <p className="font-semibold">Não foi possível carregar o relatório de vendas.</p>
              <p className="text-muted-foreground">{sales.error instanceof Error?sales.error.message:"Erro ao consultar vendas."}</p>
              <button type="button" onClick={()=>void sales.refetch()} className={outline}>Tentar novamente</button>
            </div>
          ) : !sales.data?.length ? (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não existem vendas concluídas registadas.</p>
          ) : (
            <div className="space-y-2">
              {(sales.data??[]).map((sale:any) => (
                <details key={sale.id} className="overflow-hidden rounded-xl border border-border">
                  <summary className="cursor-pointer list-none p-3 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold">{(products.data??[]).find(product=>product.id===sale.product_id)?.name??"Produto"}{sale.variant_label_snapshot ? ` — ${sale.variant_label_snapshot}` : ""}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{formatDate(sale.sold_at)} · {sale.quantity??1} unidade(s) · {sale.buyer_name||"Comprador não indicado"}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-display text-lg font-black text-primary">{formatKz(sale.amount)}</p>
                        <span className="text-xs font-semibold text-emerald-700">{sale.status==="registada"||sale.status==="concluida"||sale.status==="confirmada"?"Concluída":sale.status}</span>
                      </div>
                    </div>
                    <p className="mt-2 text-xs font-semibold text-primary">Abrir detalhes da venda ▾</p>
                  </summary>
                  <div className="grid gap-2 border-t border-border bg-secondary/25 p-3 text-sm sm:grid-cols-2 sm:p-4">
                    <p><span className="text-muted-foreground">Data:</span> {formatDate(sale.sold_at)}</p>
                    <p><span className="text-muted-foreground">Pagamento:</span> {sale.payment_method==="keche"?"CASH":sale.payment_method==="iban"?"Transferência bancária":sale.payment_method==="express"?"Multicaixa Express":sale.payment_method||"Não indicado"}</p>
                    <p><span className="text-muted-foreground">Comprador:</span> {sale.buyer_name||"Não indicado"}</p>
                    <BuyerContactDetails contact={sale} />
                    <p className="sm:col-span-2"><span className="text-muted-foreground">Morada/localização:</span> {sale.buyer_address||"Não indicada"}</p>
                    {sale.public_landmarks&&<p className="sm:col-span-2"><span className="text-muted-foreground">Pontos de referência:</span> {sale.public_landmarks}</p>}
                    <p><span className="text-muted-foreground">Valor total:</span> <strong>{formatKz(sale.amount)}</strong></p>
                    <p><span className="text-muted-foreground">Comissão:</span> {((commissions.data??[]).find((item:any)=>item.sale_id===sale.id)) ? formatKz((commissions.data??[]).find((item:any)=>item.sale_id===sale.id)!.amount)+" ("+(commissions.data??[]).find((item:any)=>item.sale_id===sale.id)!.percent+"%) · "+(commissions.data??[]).find((item:any)=>item.sale_id===sale.id)!.status : "Ainda não registada"}</p>
                  </div>
                </details>
              ))}
            </div>
          )}
        </section>
      )}
      {sellerSection==="commissions" && (<>
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5"><h2 className="flex items-center gap-2 font-display text-lg font-bold"><Wallet className="h-5 w-5 text-primary"/> Comissões e pagamentos</h2><p className="mt-1 text-sm text-muted-foreground">A comissão padrão é 5% do valor da venda. Envia o comprovativo para revisão.</p>
        <div className="mt-4 rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-card to-card p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-600"><Wallet className="h-5 w-5"/></span>
            <div className="min-w-0 flex-1">
              <h3 className="font-bold">Pagamento da comissão por referência</h3>
              <p className="mt-1 text-sm text-muted-foreground">Para proteger os dados bancários do Bazar do Bié, as comissões devem ser pagas exclusivamente por referência. Não será apresentado nenhum IBAN ou número de conta.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <BankDetail label="Entidade" value="00116"/>
            <BankDetail label="Referência" value="926892288"/>
          </div>
          <p className="mt-3 rounded-xl bg-background/80 p-3 text-xs text-muted-foreground">Usa a Entidade <strong>00116</strong> e a Referência <strong>926892288</strong> no pagamento da comissão.</p>
        </div>
        <div className="mt-4 space-y-2">{(commissions.data??[]).map(c=><article key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"><div><p className="font-semibold">{formatKz(c.amount)} <span className="text-xs font-normal text-muted-foreground">({c.percent}%)</span></p><p className="text-xs text-muted-foreground">{formatDate(c.created_at)} · {c.status}</p></div>{c.status!=="pago"&&<button onClick={()=>{setPaymentFor(c.id);setPaymentAmount(String(c.amount));}} className={outline}>Informar pagamento</button>}</article>)}{!commissions.data?.length&&<p className="text-sm text-muted-foreground">Ainda não há comissões registadas.</p>}</div>
        {paymentFor&&<form onSubmit={onPayment} className="mt-4 grid gap-3 rounded-xl bg-secondary/60 p-3 sm:grid-cols-2"><h3 className="font-bold sm:col-span-2">Informar pagamento</h3><label className="space-y-1 text-sm">Valor da comissão a pagar (Kz)<input required type="number" min="1" className={input+" font-bold"} value={paymentAmount} readOnly aria-readonly="true"/><span className="block text-xs text-muted-foreground">Preenchido automaticamente com o valor exato da comissão.</span></label><label className="space-y-1 text-sm">Data do pagamento<input required type="date" className={input} value={paymentDate} onChange={e=>setPaymentDate(e.target.value)}/></label><label className="space-y-1 text-sm">Método<input className={input} value="Pagamento por referência" readOnly /></label><label className="space-y-1 text-sm">Referência<input className={input} value="926892288" readOnly aria-readonly="true" /></label><label className="space-y-1 text-sm sm:col-span-2">Comprovativo (opcional)<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className={input+" pt-2"} onChange={e=>setProof(e.target.files?.[0]??null)}/></label><div className="flex gap-2 sm:col-span-2"><button disabled={busy} className={primary}>{busy?"A enviar…":"Enviar pagamento"}</button><button type="button" onClick={()=>setPaymentFor("")} className={outline}>Cancelar</button></div></form>}
        <div className="mt-4 border-t border-border pt-4"><h3 className="font-semibold">Histórico de pagamentos</h3>{(payments.data??[]).map(p=><p key={p.id} className="mt-2 text-sm">{formatKz(p.amount)} · {p.method} · {p.status} · {formatDate(p.paid_on)}{p.reference?` · Ref. ${p.reference}`:""}{p.admin_note?" — "+p.admin_note:""}</p>)}</div>
      </section>
      </>)}

    </div>
      {saleProduct&&<div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/60 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="sale-dialog-title">
        <form onSubmit={onSoldSubmit} className="my-auto w-full max-w-2xl space-y-4 rounded-2xl border border-border bg-card p-4 shadow-2xl sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-wider text-primary">Registo de venda</p><h2 id="sale-dialog-title" className="mt-1 font-display text-xl font-black sm:text-2xl">{saleProduct.name}</h2><p className="mt-1 text-sm text-muted-foreground">Stock disponível: {Number((saleProduct.product_variants??[]).find((variant:any)=>variant.id===saleVariantId)?.quantity??saleProduct.quantity)} unidade(s) · Preço: {formatKz(Number((saleProduct.product_variants??[]).find((variant:any)=>variant.id===saleVariantId)?.price??saleProduct.price))} por unidade</p></div>
            <button type="button" onClick={()=>setSaleProduct(null)} className={outline} aria-label="Fechar formulário">Fechar</button>
          </div>
          {(saleProduct.product_variants??[]).length>0&&<label className="block space-y-1 text-sm font-semibold">Opção vendida<select required className={input} value={saleVariantId} onChange={e=>{const next=e.target.value;setSaleVariantId(next);const variant=saleProduct.product_variants.find((entry:any)=>entry.id===next);if(variant)setSaleAmount(String(Math.round(Number(variant.price)*Number(saleQuantity||1)*100)/100));}}><option value="" disabled>Seleccionar opção</option>{saleProduct.product_variants.map((variant:any)=><option key={variant.id} value={variant.id} disabled={Number(variant.quantity)<=0}>{variant.label} · {formatKz(Number(variant.price))} · Stock: {variant.quantity}</option>)}</select></label>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-semibold">Quantidade vendida
              <input required autoFocus type="number" min="1" max={Number((saleProduct.product_variants??[]).find((variant:any)=>variant.id===saleVariantId)?.quantity??saleProduct.quantity)} step="1" className={input} value={saleQuantity} onChange={e=>{const next=e.target.value;setSaleQuantity(next);const q=Number(next);if(Number.isInteger(q)&&q>0)setSaleAmount(String(Math.round(Number((saleProduct.product_variants??[]).find((variant:any)=>variant.id===saleVariantId)?.price??saleProduct.price)*q*100)/100));}} />
              <span className="block text-xs font-normal text-muted-foreground">Só serão descontadas estas unidades.</span>
            </label>
            <label className="space-y-1 text-sm font-semibold">Valor total recebido (Kz)
              <input required type="number" min="0.01" step="0.01" className={input} value={saleAmount} onChange={e=>setSaleAmount(e.target.value)} />
              <span className="block text-xs font-normal text-muted-foreground">Podes ajustar o total se houve desconto.</span>
            </label>
            <label className="space-y-1 text-sm font-semibold">Nome do cliente
              <input required minLength={2} maxLength={120} className={input} value={saleBuyerName} onChange={e=>setSaleBuyerName(e.target.value)} placeholder="Nome completo do comprador" />
            </label>
            <label className="space-y-1 text-sm font-semibold">Telefone do cliente (opcional)
              <input type="tel" maxLength={40} className={input} value={saleBuyerPhone} onChange={e=>setSaleBuyerPhone(e.target.value)} placeholder="+244 9xx xxx xxx" />
            </label>
            <label className="space-y-1 text-sm font-semibold sm:col-span-2">Morada ou localização do cliente (opcional)
              <input maxLength={240} className={input} value={saleBuyerAddress} onChange={e=>setSaleBuyerAddress(e.target.value)} placeholder="Bairro, município, rua ou local de entrega" />
            </label>
            <label className="space-y-1 text-sm font-semibold">Pontos de referência (opcional)
              <input maxLength={240} className={input} value={saleLandmarks} onChange={e=>setSaleLandmarks(e.target.value)} placeholder="Escola, mercado, igreja…" />
            </label>
            <label className="space-y-1 text-sm font-semibold">Forma de pagamento
              <select required className={input} value={salePaymentMethod} onChange={e=>setSalePaymentMethod(e.target.value as "keche"|"iban"|"express"|"outro")}>
                <option value="express">Multicaixa Express</option><option value="keche">CASH</option><option value="iban">Transferência bancária</option><option value="outro">Dinheiro / Outro</option>
              </select>
            </label>
          </div>
          <div className="rounded-xl bg-secondary/70 p-3 text-sm"><p className="font-semibold">Resumo da venda</p><p className="mt-1 text-muted-foreground">{saleQuantity||"0"} unidade(s) · Total {formatKz(Number(saleAmount)||0)} · Comissão de 5%: {formatKz(Math.round((Number(saleAmount)||0)*0.05*100)/100)}</p></div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" disabled={busy} onClick={()=>setSaleProduct(null)} className={outline}>Cancelar</button>
            <button type="submit" disabled={busy} className={primary}><CheckCircle2 className="h-4 w-4"/>{busy?"A registar venda…":"Confirmar e registar venda"}</button>
          </div>
        </form>
      </div>}
  </main>;
}

function BankDetail({label,value,onCopy}:{label:string;value:string;onCopy?:()=>void}) { return <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/80 p-3"><div className="min-w-0"><p className="text-xs font-semibold text-muted-foreground">{label}</p><p className="mt-1 break-all font-mono text-sm font-semibold">{value}</p></div>{onCopy&&<button type="button" onClick={onCopy} aria-label={`Copiar ${label}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border hover:bg-secondary"><Copy className="h-4 w-4"/></button>}</div> }

function Stat({title,value}:{title:string;value:string|number}) { return <div className="rounded-2xl border border-border bg-card p-4"><p className="text-sm text-muted-foreground">{title}</p><p className="mt-2 font-display text-2xl font-black">{value}</p></div>; }
