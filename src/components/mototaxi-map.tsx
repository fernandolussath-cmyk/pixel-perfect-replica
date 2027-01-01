// Mapa Bazar Seguro: motoristas próximos e acompanhamento da viagem em directo.
import { APIProvider, Map, Marker, Polyline } from "@vis.gl/react-google-maps";
import { useEffect, useState } from "react";

export type MototaxiMapDriver = { id: string; lat: number; lng: number; fullName: string; vehicleType?: "moto" | "carro" };
type Point = { lat: number; lng: number };
type LivePoint = Point & { headingDeg?: number | null; speedMps?: number | null; recordedAt?: string };

export default function MototaxiMap({
  apiKey, center, passenger, drivers, onSelectDriver, liveDriver, destination,
}: {
  apiKey: string;
  center: Point;
  passenger: Point | null;
  drivers: MototaxiMapDriver[];
  selectedDriverId: string | null;
  onSelectDriver: (id: string) => void;
  liveDriver?: LivePoint | null;
  destination?: Point | null;
}) {
  const [routePath, setRoutePath] = useState<Point[]>([]);
  const [routeEtaMinutes, setRouteEtaMinutes] = useState<number | null>(null);
  const [routeDistanceKm, setRouteDistanceKm] = useState<number | null>(null);
  const routeOrigin = liveDriver ?? null;

  useEffect(() => {
    if (!routeOrigin || !destination) {
      setRoutePath([]);
      setRouteEtaMinutes(null);
      setRouteDistanceKm(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${routeOrigin.lng},${routeOrigin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=false`;
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("route unavailable");
        const result = await response.json() as { routes?: Array<{ geometry?: { coordinates?: [number, number][] }; duration?: number; distance?: number }> };
        const route = result.routes?.[0];
        const coordinates = route?.geometry?.coordinates ?? [];
        if (!coordinates.length) throw new Error("route missing");
        setRoutePath(coordinates.map(([lng, lat]) => ({ lat, lng })));
        setRouteEtaMinutes(typeof route?.duration === "number" ? Math.max(1, Math.ceil(route.duration / 60)) : null);
        setRouteDistanceKm(typeof route?.distance === "number" ? Math.round(route.distance / 100) / 10 : null);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setRoutePath([]);
          setRouteEtaMinutes(null);
          setRouteDistanceKm(null);
        }
      }
    }, 700);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [routeOrigin?.lat, routeOrigin?.lng, destination?.lat, destination?.lng]);

  if (!apiKey.trim()) {
    return <div className="flex h-72 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-center sm:h-80">
      <p className="font-bold">Mapa indisponível</p>
      <p className="text-sm">A chave do Google Maps não está configurada. A localização GPS pode ser obtida, mas o mapa não consegue carregar.</p>
      <p className="text-xs text-muted-foreground">Coordenadas: {center.lat.toFixed(6)}, {center.lng.toFixed(6)}</p>
    </div>;
  }

  return (
    <div className="relative h-72 w-full overflow-hidden rounded-2xl border border-border sm:h-80">
      <APIProvider apiKey={apiKey}>
        <Map center={liveDriver ?? center} zoom={16} gestureHandling="greedy" disableDefaultUI>
          {passenger && !liveDriver && <Marker position={passenger} title="Passageiro" />}
          {drivers.map((driver) => <Marker key={driver.id} position={{ lat: driver.lat, lng: driver.lng }} title={`${driver.vehicleType === "carro" ? "Carro" : "Moto"} · ${driver.fullName}`} onClick={() => onSelectDriver(driver.id)} />)}
          {liveDriver && <Marker position={{ lat: liveDriver.lat, lng: liveDriver.lng }} title="Posição actual do veículo" />}
          {destination && <Marker position={destination} title="Destino" />}
          {routePath.length > 1 && <Polyline path={routePath} options={{ strokeColor: "#E5005A", strokeOpacity: 0.9, strokeWeight: 6 }} />}
        </Map>
      </APIProvider>
      {liveDriver && <div className="absolute left-3 top-3 rounded-xl border border-border bg-background/95 px-3 py-2 shadow-sm">
        <p className="text-xs font-bold">Acompanhar viagem</p>
        <p className="text-[11px] text-muted-foreground">{routeEtaMinutes != null ? `≈ ${routeEtaMinutes} min restantes` : "A calcular tempo de chegada…"}</p>
        {routeDistanceKm != null && <p className="text-[11px] text-muted-foreground">{routeDistanceKm.toLocaleString("pt-AO")} km até ao destino</p>}
      </div>}
    </div>
  );
}
