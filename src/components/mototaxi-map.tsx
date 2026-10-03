// Mapa do módulo Mototáxi (Google Maps JavaScript API via @vis.gl/react-google-maps).
// Carregado apenas no cliente através de React.lazy a partir da página do passageiro.
import { APIProvider, Map, Marker } from "@vis.gl/react-google-maps";

export type MototaxiMapDriver = { id: string; lat: number; lng: number; fullName: string };

export default function MototaxiMap({
  apiKey,
  center,
  passenger,
  drivers,
  selectedDriverId,
  onSelectDriver,
}: {
  apiKey: string;
  center: { lat: number; lng: number };
  passenger: { lat: number; lng: number } | null;
  drivers: MototaxiMapDriver[];
  selectedDriverId: string | null;
  onSelectDriver: (id: string) => void;
}) {
  return (
    <div className="h-72 w-full overflow-hidden rounded-2xl border border-border sm:h-80">
      <APIProvider apiKey={apiKey}>
        <Map defaultCenter={center} defaultZoom={15} gestureHandling="greedy" disableDefaultUI>
          {passenger && (
            <Marker
              position={passenger}
              title="Tu estás aqui"
              // Pin azul para o passageiro.
              icon={{
                path: window.google?.maps?.SymbolPath?.CIRCLE ?? 0,
                scale: 9,
                fillColor: "#2563eb",
                fillOpacity: 1,
                strokeColor: "#ffffff",
                strokeWeight: 2,
              }}
            />
          )}
          {drivers.map((d) => (
            <Marker
              key={d.id}
              position={{ lat: d.lat, lng: d.lng }}
              title={d.fullName}
              onClick={() => onSelectDriver(d.id)}
            />
          ))}
        </Map>
      </APIProvider>
    </div>
  );
}
