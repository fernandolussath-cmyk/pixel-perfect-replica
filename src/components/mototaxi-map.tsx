import { useMemo } from "react";
import { Bike, CarFront, MapPin } from "lucide-react";

export type MototaxiMapDriver = {
  id: string;
  lat: number;
  lng: number;
  fullName: string;
  vehicleType?: "moto" | "carro";
};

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

export default function MototaxiMap({
  center,
  passenger,
  drivers,
  selectedDriverId,
  onSelectDriver,
}: {
  center: Point;
  passenger: Point | null;
  drivers: MototaxiMapDriver[];
  selectedDriverId: string | null;
  onSelectDriver: (id: string) => void;
}) {
  const zoom = 15;
  const projected = project(center, zoom);
  const tiles = useMemo(() => {
    const tileX = Math.floor(projected.x / 256);
    const tileY = Math.floor(projected.y / 256);
    const count = 2 ** zoom;
    const items: Array<{ key: string; x: number; y: number; left: number; top: number }> = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const rawX = tileX + dx;
        const y = tileY + dy;
        if (y < 0 || y >= count) continue;
        items.push({
          key: `${zoom}-${rawX}-${y}`,
          x: ((rawX % count) + count) % count,
          y,
          left: rawX * 256 - projected.x,
          top: y * 256 - projected.y,
        });
      }
    }
    return items;
  }, [projected.x, projected.y]);

  const passengerPoint = passenger ? project(passenger, zoom) : null;

  return (
    <div className="relative h-72 w-full overflow-hidden rounded-2xl border border-border bg-secondary sm:h-80" aria-label="Mapa OpenStreetMap">
      {tiles.map((tile) => (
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
      {passengerPoint && (
        <div className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `calc(50% + ${passengerPoint.x - projected.x}px)`, top: `calc(50% + ${passengerPoint.y - projected.y}px)` }}>
          <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-lg"><MapPin className="h-5 w-5" /></span>
          <span className="absolute left-1/2 top-9 -translate-x-1/2 whitespace-nowrap rounded bg-white/95 px-2 py-0.5 text-[10px] font-bold text-slate-800 shadow">Passageiro</span>
        </div>
      )}
      {drivers.map((driver) => {
        const point = project(driver, zoom);
        const dx = point.x - projected.x;
        const dy = point.y - projected.y;
        if (Math.abs(dx) > 620 || Math.abs(dy) > 420) return null;
        const selected = driver.id === selectedDriverId;
        return (
          <button
            key={driver.id}
            type="button"
            onClick={() => onSelectDriver(driver.id)}
            aria-label={`Selecionar ${driver.vehicleType === "carro" ? "motorista de carro" : "mototaxista"} ${driver.fullName}`}
            className={`absolute z-20 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center ${selected ? "scale-110" : ""}`}
            style={{ left: `calc(50% + ${dx}px)`, top: `calc(50% + ${dy}px)` }}
          >
            <span className={`flex h-9 w-9 items-center justify-center rounded-full border-2 border-white text-white shadow-lg ${selected ? "bg-pink-700 ring-4 ring-pink-300/60" : "bg-pink-600"}`}>
              {driver.vehicleType === "carro" ? <CarFront className="h-5 w-5" /> : <Bike className="h-5 w-5" />}
            </span>
            <span className="mt-1 max-w-28 truncate rounded bg-white/95 px-2 py-0.5 text-[10px] font-bold text-slate-800 shadow">{driver.fullName}</span>
          </button>
        );
      })}
      <div className="absolute bottom-2 right-2 z-30 rounded bg-white/90 px-2 py-1 text-[10px] text-slate-700 shadow">© OpenStreetMap contributors</div>
    </div>
  );
}
