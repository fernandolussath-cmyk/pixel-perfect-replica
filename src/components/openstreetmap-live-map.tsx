import { useMemo } from "react";
import { Bike, MapPin } from "lucide-react";

type Point = { lat: number; lng: number };

function project(point: Point, zoom: number) {
  const scale = 256 * 2 ** zoom;
  const lat = Math.max(-85.05112878, Math.min(85.05112878, point.lat));
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((point.lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

export function OpenStreetMapLiveMap({
  driver,
  passenger,
  zoom = 15,
}: {
  driver: Point | null;
  passenger?: Point | null;
  zoom?: number;
}) {
  const center = driver && passenger
    ? { lat: (driver.lat + passenger.lat) / 2, lng: (driver.lng + passenger.lng) / 2 }
    : driver ?? passenger ?? { lat: -12.3833, lng: 16.9333 };
  const tiles = useMemo(() => {
    const world = project(center, zoom);
    const centerTileX = Math.floor(world.x / 256);
    const centerTileY = Math.floor(world.y / 256);
    const count = 2 ** zoom;
    const entries: Array<{ key: string; x: number; y: number; left: number; top: number }> = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = centerTileX + dx;
        const y = centerTileY + dy;
        if (y < 0 || y >= count) continue;
        entries.push({
          key: `${zoom}-${x}-${y}`,
          x: ((x % count) + count) % count,
          y,
          left: x * 256 - world.x,
          top: y * 256 - world.y,
        });
      }
    }
    return { entries, world };
  }, [center.lat, center.lng, zoom]);

  const driverWorld = driver ? project(driver, zoom) : null;
  const passengerWorld = passenger ? project(passenger, zoom) : null;
  const driverDelta = driverWorld ? { x: driverWorld.x - tiles.world.x, y: driverWorld.y - tiles.world.y } : null;
  const passengerDelta = passengerWorld ? { x: passengerWorld.x - tiles.world.x, y: passengerWorld.y - tiles.world.y } : null;

  return (
    <div className="relative h-[320px] w-full overflow-hidden rounded-2xl border border-border bg-secondary" role="img" aria-label="Mapa OpenStreetMap com a localização do motorista e do passageiro">
      {tiles.entries.map((tile) => (
        <img
          key={tile.key}
          src={`https://tile.openstreetmap.org/${zoom}/${tile.x}/${tile.y}.png`}
          alt=""
          draggable={false}
          className="pointer-events-none absolute h-64 w-64 max-w-none select-none"
          style={{ left: `calc(50% + ${tile.left}px)`, top: `calc(50% + ${tile.top}px)` }}
          loading="lazy"
        />
      ))}
      {passengerDelta && Math.abs(passengerDelta.x) < 620 && Math.abs(passengerDelta.y) < 620 && (
        <div className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `calc(50% + ${passengerDelta.x}px)`, top: `calc(50% + ${passengerDelta.y}px)` }}>
          <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-lg"><MapPin className="h-5 w-5" /></span>
          <span className="absolute left-1/2 top-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-white/95 px-2 py-1 text-[10px] font-bold text-slate-800 shadow">Passageiro</span>
        </div>
      )}
      {driverDelta && Math.abs(driverDelta.x) < 620 && Math.abs(driverDelta.y) < 620 && (
        <div className="absolute z-20 -translate-x-1/2 -translate-y-1/2" style={{ left: `calc(50% + ${driverDelta.x}px)`, top: `calc(50% + ${driverDelta.y}px)` }}>
          <span className="flex h-11 w-11 items-center justify-center rounded-full border-[3px] border-white bg-pink-600 text-white shadow-xl"><Bike className="h-6 w-6" /></span>
          <span className="absolute left-1/2 top-12 -translate-x-1/2 whitespace-nowrap rounded-md bg-white/95 px-2 py-1 text-[10px] font-bold text-slate-800 shadow">Motorista</span>
        </div>
      )}
      <div className="absolute bottom-2 right-2 z-30 rounded bg-white/90 px-2 py-1 text-[10px] text-slate-700 shadow">
        © OpenStreetMap contributors
      </div>
      {!driver && <div className="absolute inset-0 z-20 grid place-items-center bg-background/50 p-5 text-center text-sm font-semibold">A aguardar a localização GPS do motorista…</div>}
    </div>
  );
}
