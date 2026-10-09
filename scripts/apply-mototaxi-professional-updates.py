from pathlib import Path

fn = Path('src/lib/mototaxi.functions.ts')
s = fn.read_text()
if 'export const listMyMototaxiReports' not in s:
    anchor = '// ============ Administração (aproveitar/rejeitar motoqueiros) ============'
    block = '''
export const listMyMototaxiReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: driver, error: driverError } = await context.supabase
      .from("mototaxi_drivers")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (driverError) throw new Error(driverError.message);
    if (!driver) return { rides: [], totals: { completed: 0, fare: 0, commission: 0, pendingCommission: 0, paidCommission: 0 } };
    const { data, error } = await context.supabase
      .from("mototaxi_ride_requests")
      .select("id,passenger_name,passenger_phone,pickup_description,destination_description,estimated_distance_m,fare_estimate_kz,payment_method,commission_rate_pct,commission_amount_kz,commission_status,commission_paid_at,commission_payment_reference,trip_events,status,created_at,accepted_at,arrived_at,started_at,completed_at")
      .eq("driver_id", driver.id)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    const rides = data ?? [];
    const completed = rides.filter((r: any) => r.status === "concluida");
    const fare = completed.reduce((sum: number, r: any) => sum + Number(r.fare_estimate_kz ?? 0), 0);
    const commission = completed.reduce((sum: number, r: any) => sum + Number(r.commission_amount_kz ?? Math.round(Number(r.fare_estimate_kz ?? 0) * Number(r.commission_rate_pct ?? 5) / 100)), 0);
    const pendingCommission = completed.filter((r: any) => r.commission_status !== "pago" && r.commission_status !== "isento").reduce((sum: number, r: any) => sum + Number(r.commission_amount_kz ?? 0), 0);
    const paidCommission = completed.filter((r: any) => r.commission_status === "pago").reduce((sum: number, r: any) => sum + Number(r.commission_amount_kz ?? 0), 0);
    return { rides, totals: { completed: completed.length, fare, commission, pendingCommission, paidCommission } };
  });

'''
    if anchor not in s:
        raise SystemExit('Anchor da função de relatório não encontrado')
    s = s.replace(anchor, block + anchor, 1)
    fn.write_text(s)

fn = Path('src/routes/_authenticated/mototaxi-motorista.tsx')
s = fn.read_text()
s = s.replace('  updateDriverLocation,\n} from "@/lib/mototaxi.functions";', '  updateDriverLocation,\n  listMyMototaxiReports,\n} from "@/lib/mototaxi.functions";')
s = s.replace('  const runLocation = useServerFn(updateDriverLocation);\n  const runListRequests = useServerFn(listDriverRequests);', '  const runLocation = useServerFn(updateDriverLocation);\n  const runListRequests = useServerFn(listDriverRequests);\n  const runListMyMototaxiReports = useServerFn(listMyMototaxiReports);')
old = '''  const requests = useQuery({
    queryKey: ["mototaxi-driver-requests"],
    enabled: approved,
    refetchInterval: 5000,
    queryFn: async () => (await runListRequests()).requests,
  });
'''
new = old + '''
  const driverReports = useQuery({
    queryKey: ["mototaxi-driver-reports", user?.id],
    enabled: !!profile && approved,
    refetchInterval: 15000,
    queryFn: async () => await runListMyMototaxiReports(),
  });
'''
if old not in s: raise SystemExit('Bloco de pedidos do motorista não encontrado')
s = s.replace(old, new, 1)
s = s.replace('      await qc.invalidateQueries({ queryKey: ["mototaxi-profile", user?.id] });\n      toast.success(({ a_caminho:', '      await qc.invalidateQueries({ queryKey: ["mototaxi-profile", user?.id] });\n      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-reports", user?.id] });\n      toast.success(({ a_caminho:', 1)
s = s.replace('<p className="font-display text-lg font-black">Registo de motoqueiro</p>', '<p className="font-display text-lg font-black">{editingProfile ? "Editar perfil do motoqueiro" : "Registo de motoqueiro"}</p>', 1)
s = s.replace('Preenche os teus dados. O administrador analisa e aprova a tua conta antes de receives pedidos.', 'Mantém os teus dados, fotografias e formas de pagamento sempre atualizados. As alterações ficam associadas ao teu perfil.', 1)
old_photo = '''          <label className="block space-y-2 text-sm font-semibold">
            Fotografia tipo passe
            <div className="flex items-center gap-3">
              <div className="grid h-20 w-20 place-items-center overflow-hidden rounded-2xl border border-border bg-secondary">
                {photoPreview ? <img src={photoPreview} alt="Pré-visualização" className="h-full w-full object-cover" /> : <Camera className="h-7 w-7 text-muted-foreground" />}
              </div>
              <div>
                <input type="file" accept="image/*" capture="user" className="hidden" id="driver-photo" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setPhoto(file); setPhotoPreview(URL.createObjectURL(file)); }} />
                <label htmlFor="driver-photo" className="inline-flex cursor-pointer rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold">Escolher fotografia</label>
                <p className="mt-1 text-xs text-muted-foreground">Até 5 MB.</p>
              </div>
            </div>
          </label>
'''
new_photo = '''          <label className="block space-y-2 text-sm font-semibold">
            Fotografia tipo passe
            <div className="flex items-center gap-3">
              <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-border bg-secondary">
                {photoPreview ? <img src={photoPreview} alt="Pré-visualização" className="h-full w-full object-cover" /> : <Camera className="h-7 w-7 text-muted-foreground" />}
              </div>
              <div className="flex flex-wrap gap-2">
                <input type="file" accept="image/*" capture="user" className="hidden" id="driver-photo-camera" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setPhoto(file); setPhotoPreview(URL.createObjectURL(file)); }} />
                <input type="file" accept="image/*" className="hidden" id="driver-photo-gallery" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setPhoto(file); setPhotoPreview(URL.createObjectURL(file)); }} />
                <label htmlFor="driver-photo-camera" className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Abrir câmera</label>
                <label htmlFor="driver-photo-gallery" className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold">Escolher na galeria</label>
                <p className="basis-full text-xs font-normal text-muted-foreground">Podes tirar uma nova foto ou selecionar uma foto já existente. Até 5 MB.</p>
              </div>
            </div>
          </label>
'''
if old_photo not in s: raise SystemExit('Bloco de foto de perfil não encontrado')
s = s.replace(old_photo, new_photo, 1)
old_vehicle = '''          <label className="block space-y-2 text-sm font-semibold">
            Fotografia da motorizada
            <div className="flex items-center gap-3">
              <div className="grid h-20 w-28 place-items-center overflow-hidden rounded-2xl border border-border bg-secondary">
                {vehiclePhotoPreview ? <img src={vehiclePhotoPreview} alt="Pré-visualização da motorizada" className="h-full w-full object-cover" /> : <Bike className="h-7 w-7 text-muted-foreground" />}
              </div>
              <div>
                <input type="file" accept="image/*" capture="environment" className="hidden" id="vehicle-photo" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setVehiclePhoto(file); setVehiclePhotoPreview(URL.createObjectURL(file)); }} />
                <label htmlFor="vehicle-photo" className="inline-flex cursor-pointer rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold">Fotografar / escolher</label>
                <p className="mt-1 text-xs text-muted-foreground">Mostra claramente a motorizada. Até 5 MB.</p>
              </div>
            </div>
          </label>
'''
new_vehicle = '''          <label className="block space-y-2 text-sm font-semibold">
            Fotografia da motorizada
            <div className="flex items-center gap-3">
              <div className="grid h-20 w-28 shrink-0 place-items-center overflow-hidden rounded-2xl border border-border bg-secondary">
                {vehiclePhotoPreview ? <img src={vehiclePhotoPreview} alt="Pré-visualização da motorizada" className="h-full w-full object-cover" /> : <Bike className="h-7 w-7 text-muted-foreground" />}
              </div>
              <div className="flex flex-wrap gap-2">
                <input type="file" accept="image/*" capture="environment" className="hidden" id="vehicle-photo-camera" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setVehiclePhoto(file); setVehiclePhotoPreview(URL.createObjectURL(file)); }} />
                <input type="file" accept="image/*" className="hidden" id="vehicle-photo-gallery" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setVehiclePhoto(file); setVehiclePhotoPreview(URL.createObjectURL(file)); }} />
                <label htmlFor="vehicle-photo-camera" className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Abrir câmera</label>
                <label htmlFor="vehicle-photo-gallery" className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold">Escolher na galeria</label>
                <p className="basis-full text-xs font-normal text-muted-foreground">Mostra claramente a motorizada. Podes usar a câmera ou uma foto da galeria. Até 5 MB.</p>
              </div>
            </div>
          </label>
'''
if old_vehicle not in s: raise SystemExit('Bloco de foto da motorizada não encontrado')
s = s.replace(old_vehicle, new_vehicle, 1)
old_edit = '''            {!approved && (
              <button
                onClick={() => {
                  setForm({
                    fullName: profile.full_name,
                    phone: profile.phone,
                    municipality: profile.municipality,
                    vehicleMake: profile.vehicle_make,
                    vehicleModel: profile.vehicle_model,
                    vehicleColor: profile.vehicle_color,
                    vehiclePlate: profile.vehicle_plate,
                    biNumber: profile.bi_number ?? "",
                  });
                  setAcceptedPaymentMethods(profile.accepted_payment_methods?.length ? profile.accepted_payment_methods : ["Dinheiro"]);
                  setPhotoPreview(profile.photo_path ? import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.photo_path : "");
                  setVehiclePhotoPreview(profile.vehicle_photo_path ? import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.vehicle_photo_path : "");
                  setEditingProfile(true);
                }}
                className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border px-4 py-3 text-sm font-bold"
              >
                Atualizar dados e fotografias
              </button>
            )}
'''
new_edit = '''            <button
              onClick={() => {
                setForm({
                  fullName: profile.full_name,
                  phone: profile.phone,
                  municipality: profile.municipality,
                  vehicleMake: profile.vehicle_make,
                  vehicleModel: profile.vehicle_model,
                  vehicleColor: profile.vehicle_color,
                  vehiclePlate: profile.vehicle_plate,
                  biNumber: profile.bi_number ?? "",
                });
                setAcceptedPaymentMethods(profile.accepted_payment_methods?.length ? profile.accepted_payment_methods : ["Dinheiro"]);
                setPhoto(null);
                setVehiclePhoto(null);
                setPhotoPreview(profile.photo_path ? import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.photo_path : "");
                setVehiclePhotoPreview(profile.vehicle_photo_path ? import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.vehicle_photo_path : "");
                setEditingProfile(true);
              }}
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border px-4 py-3 text-sm font-bold"
            >
              Editar dados, fotografias e pagamentos
            </button>
'''
if old_edit not in s: raise SystemExit('Botão de edição não encontrado')
s = s.replace(old_edit, new_edit, 1)
marker = '''          )}
        </div>
      )}
    </Shell>
'''
report = '''          )}

          {approved && (
            <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <div>
                <h2 className="font-display text-xl font-black">O meu relatório de viagens</h2>
                <p className="mt-1 text-sm text-muted-foreground">Acompanha as tuas viagens, formas de pagamento e comissões regularizadas ou ainda por regularizar.</p>
              </div>
              {driverReports.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : driverReports.error ? (
                <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">Não foi possível carregar o teu relatório. <button className="font-bold underline" onClick={() => void driverReports.refetch()}>Tentar novamente</button></div>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                      ["Viagens concluídas", String(driverReports.data?.totals.completed ?? 0)],
                      ["Valor das viagens", `${Number(driverReports.data?.totals.fare ?? 0).toLocaleString("pt-AO")} Kz`],
                      ["Comissões por regularizar", `${Number(driverReports.data?.totals.pendingCommission ?? 0).toLocaleString("pt-AO")} Kz`],
                      ["Comissões regularizadas", `${Number(driverReports.data?.totals.paidCommission ?? 0).toLocaleString("pt-AO")} Kz`],
                    ].map(([label, value]) => <div key={label} className="rounded-xl bg-secondary/60 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-lg font-black">{value}</p></div>)}
                  </div>
                  <div className="space-y-3">
                    {(driverReports.data?.rides ?? []).filter((r: any) => r.status === "concluida").map((r: any) => {
                      const events = Array.isArray(r.trip_events) ? r.trip_events : [];
                      return <article key={r.id} className="rounded-xl border border-border p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div><p className="font-bold">{r.pickup_description || "Origem GPS"} → {r.destination_description || "Destino"}</p><p className="text-xs text-muted-foreground">Passageiro: {r.passenger_name} · {r.payment_method || "Pagamento não registado"}</p></div>
                          <span className={`rounded-full px-2 py-1 text-xs font-bold ${r.commission_status === "pago" ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}>{r.commission_status === "pago" ? "Comissão regularizada" : r.commission_status === "isento" ? "Comissão isenta" : "Comissão por regularizar"}</span>
                        </div>
                        <p className="mt-2 text-sm"><b>Viagem:</b> {Number(r.fare_estimate_kz ?? 0).toLocaleString("pt-AO")} Kz · <b>Comissão:</b> {Number(r.commission_amount_kz ?? 0).toLocaleString("pt-AO")} Kz</p>
                        <p className="mt-1 text-xs text-muted-foreground">Solicitada: {r.created_at ? new Date(r.created_at).toLocaleString("pt-AO") : "—"} · Chegada: {r.arrived_at ? new Date(r.arrived_at).toLocaleString("pt-AO") : "—"} · Concluída: {r.completed_at ? new Date(r.completed_at).toLocaleString("pt-AO") : "—"}</p>
                        {events.length > 0 && <div className="mt-2 space-y-1 rounded-lg bg-secondary/40 p-2">{events.map((ev: any, i: number) => <p key={i} className="text-xs text-muted-foreground">• {ev.label ?? ev.status} — {ev.at ? new Date(ev.at).toLocaleString("pt-AO") : "Hora não registada"}</p>)}</div>}
                        {r.commission_status === "pago" && r.commission_paid_at && <p className="mt-2 text-xs font-semibold text-emerald-600">Comissão regularizada em {new Date(r.commission_paid_at).toLocaleString("pt-AO")}{r.commission_payment_reference ? ` · Ref.: ${r.commission_payment_reference}` : ""}</p>}
                      </article>;
                    })}
                    {(driverReports.data?.rides ?? []).filter((r: any) => r.status === "concluida").length === 0 && <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Ainda não tens viagens concluídas.</p>}
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      )}
    </Shell>
'''
if marker not in s: raise SystemExit('Âncora final do painel do motorista não encontrada')
s = s.replace(marker, report, 1)
fn.write_text(s)

fn = Path('src/routes/_authenticated/admin.tsx')
s = fn.read_text()
s = s.replace('import { formatKz, formatDate } from "@/lib/format";', 'import { formatKz, formatDate, formatDateTime } from "@/lib/format";', 1)
s = s.replace('vehicle_make,vehicle_model,vehicle_color,vehicle_plate,rating,trips_count,lat,lng,location_updated_at,created_at', 'vehicle_make,vehicle_model,vehicle_color,vehicle_plate,rating,trips_count,accepted_payment_methods,lat,lng,location_updated_at,created_at', 1)
old_line = '<p className="text-xs text-muted-foreground">Solicitada: {formatDate(r.created_at)}{r.accepted_at ? " · Aceite: "+formatDate(r.accepted_at) : ""}{r.arrived_at ? " · Chegada: "+formatDate(r.arrived_at) : ""}{r.started_at ? " · Início: "+formatDate(r.started_at) : ""}{r.completed_at ? " · Concluída: "+formatDate(r.completed_at) : ""}</p>'
new_line = '<div className="rounded-xl border border-border bg-secondary/30 p-3"><p className="text-sm font-bold">Linha do tempo — hora exata de cada etapa</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{events.map((ev: any, idx: number) => <div key={idx} className="rounded-lg bg-background p-2 text-xs"><span className="font-semibold">{ev.label ?? ev.status}</span><span className="ml-2 text-muted-foreground">{ev.at ? formatDateTime(ev.at) : "Hora não registada"}</span></div>)}</div></div>'
if old_line not in s: raise SystemExit('Linha de tempo administrativa não encontrada')
s = s.replace(old_line, new_line, 1)
old_details = '{events.length > 0 && <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-bold">Ver histórico completo da viagem ({events.length} etapas)</summary><div className="mt-2 space-y-1">{events.map((ev: any, idx: number) => <p key={idx} className="text-xs text-muted-foreground">• {ev.label ?? ev.status} — {ev.at ? formatDate(ev.at) : "Hora não registada"}</p>)}</div></details>}'
s = s.replace(old_details, '', 1)
fn.write_text(s)

Path('.github/workflows/mototaxi-professional-updates.yml').unlink(missing_ok=True)
