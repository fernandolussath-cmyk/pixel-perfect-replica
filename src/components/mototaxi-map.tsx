// Mapa do módulo Mototáxi (Google Maps JavaScript API via @vis.gl/react-google-maps).
// Carregado apenas no cliente através de React.lazy a partir da página do passageiro.
import { APIProvider, Map, Marker } from "@vis.gl/react-google-maps";

export type MototaxiMapDriver = { id: string; lat: number; lng: number; fullName: string; vehicleType?: "moto" | "carro" };

export default function MototaxiMap({
  apiKey,
  center,
  passenger,
  drivers,
  onSelectDriver,
}: {
  apiKey: string;
  center: { lat: number; lng: number };
  passenger: { lat: number; lng: number } | null;
  drivers: MototaxiMapDriver[];
  selectedDriverId: string | null;
  onSelectDriver: (id: string) => void;
}) {
  if (!apiKey.trim()) {
    return (
      <div className="flex h-72 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-center sm:h-80">
        <p className="font-bold">Mapa indisponível</p>
        <p className="text-sm">A chave do Google Maps não está configurada. A localização GPS pode ser obtida, mas o mapa não consegue carregar.</p>
        <p className="text-xs text-muted-foreground">Coordenadas: {center.lat.toFixed(6)}, {center.lng.toFixed(6)}</p>
      </div>
    );
  }

  return (
    <div className="h-72 w-full overflow-hidden rounded-2xl border border-border sm:h-80">
      <APIProvider apiKey={apiKey}>
        <Map center={center} zoom={16} gestureHandling="greedy" disableDefaultUI>
          {passenger && (
            <Marker
              position={passenger}
              title="Tu estás aqui"
            />
          )}
          {drivers.map((d) => (
            <Marker
              key={d.id}
              position={{ lat: d.lat, lng: d.lng }}
              title={`${d.vehicleType === "carro" ? "Carro" : "Moto"} · ${d.fullName}`}
              onClick={() => onSelectDriver(d.id)}
            />
          ))}
        </Map>
      </APIProvider>
    </div>
  );
}
