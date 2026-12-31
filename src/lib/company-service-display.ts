/**
 * How a Bazar do Bié service is presented: its illustrative photo and its starting price.
 * The website catalogue and the phone app's API both read this, so they always show the same.
 */
export type ServiceDisplayInput = {
  id: string;
  title: string;
  category_id?: string | null;
  category_name?: string | null;
  image_url?: string | null;
};

export const serviceImageByCategory: Record<string, string> = {
  "limpeza-domestica": "https://www.lejecos.com/photo/art/grande/57137934-42388673.jpg?ibox=&v=1623856255",
  "lavandaria": "https://images.unsplash.com/photo-1696546761269-a8f9d2b80512?auto=format&fit=crop&w=1200&q=85",
  "cozinha-ao-domicilio": "https://www.tinyspoonchef.com/hs-fs/hubfs/Website%20Build/TinySpoonChefBrandShoot-2.jpeg?height=1500&name=TinySpoonChefBrandShoot-2.jpeg&width=1200",
  "loucas-cozinha": "https://images.unsplash.com/photo-1740990620256-e900bc020d9a?auto=format&fit=crop&w=1200&q=85",
  "jardinagem": "https://www.vivaservices.fr/content/uploads/2023/11/taille-de-haies-arbustes-fruitiers.jpg",
  "603ac232-6da6-41fc-84ea-bea1075f8ffa": "https://www.vivaservices.fr/content/uploads/2023/11/taille-de-haies-arbustes-fruitiers.jpg",
  "limpeza-comercial": "https://www.espacolimpo.ao/assets/floor-cleaning-DESr4NBO.jpg",
  "limpeza-profunda": "https://www.kksolucoes.ao/assets/service-limpeza-vFthvKU7.jpg",
  "lavagem-viaturas": "https://ciyeza.com/carwash.jpg",
  "cuidados-infantis": "https://content.app-sources.com/s/44567968568238561/uploads/Website_Images/Website_pics_Square_1-3476269.jpg?format=webp",
};

const at = (slug: string) => serviceImageByCategory[slug] ?? "";

export const serviceImageById: Record<string, string> = {
  "fallback-limpeza-casa": at("limpeza-domestica"),
  "fallback-lavandaria": at("lavandaria"),
  "fallback-cozinha": at("cozinha-ao-domicilio"),
  "fallback-loucas": "https://images.unsplash.com/photo-1740990620256-e900bc020d9a?auto=format&fit=crop&w=1200&q=85",
  "fallback-jardinagem": at("jardinagem"),
  "fallback-limpeza-comercial": at("limpeza-comercial"),
  "fallback-limpeza-profunda": at("limpeza-profunda"),
  "fallback-lavagem-carros": at("lavagem-viaturas"),
  "fallback-lavagem-motos": "https://static.wixstatic.com/media/e7c138_37e7cae5ec9d472492276b451d95b2ad~mv2.jpg/v1/fill/w_980%2Ch_652%2Cal_c%2Cq_85%2Cusm_0.66_1.00_0.01%2Cenc_avif%2Cquality_auto/e7c138_37e7cae5ec9d472492276b451d95b2ad~mv2.jpg",
  "fallback-baba": at("cuidados-infantis"),
};

const imageByWording: Array<{ match: RegExp; titleOnly?: boolean; image: string }> = [
  { match: /motorizada/i, titleOnly: true, image: "https://www.umnews.org/-/media/umc-media/2023/01/05/22/36/kenya-youth-service-2-motorcycle-690.jpg" },
  { match: /lavandaria|roupa/i, image: at("lavandaria") },
  { match: /cozinha|louças/i, image: at("loucas-cozinha") },
  { match: /jardinagem|quintal/i, image: at("jardinagem") },
  { match: /comercial|escritório/i, image: at("limpeza-comercial") },
  { match: /profunda/i, image: at("limpeza-profunda") },
  { match: /viatura|carro/i, image: at("lavagem-viaturas") },
  { match: /limpeza doméstica/i, image: at("limpeza-domestica") },
];

/** The service's own photo when it has one, otherwise the illustrative photo for its kind; "" when none fits. */
export function resolveServiceImage(service: ServiceDisplayInput): string {
  if (service.image_url) return service.image_url;
  const known = serviceImageById[service.id] || serviceImageByCategory[service.category_id ?? ""];
  if (known) return known;
  const wording = `${service.title} ${service.category_name ?? ""}`;
  return imageByWording.find((entry) => entry.match.test(entry.titleOnly ? service.title : wording))?.image ?? "";
}

const startingPrices: Array<{ match: RegExp; amount: number }> = [
  { match: /bab[aá]|cuidados infantis/i, amount: 7900 },
  { match: /motorizad|moto/i, amount: 3000 },
  { match: /lou[cç]as|tratamento de lou[cç]as/i, amount: 4000 },
  { match: /roupa|lavandaria|tratamento de roupa/i, amount: 5000 },
  { match: /lavagem de carros|lavagem de carro|carros ao domicílio|carro ao domicílio/i, amount: 5000 },
  { match: /cozinha ao domicílio|cozinhada ao domicílio/i, amount: 10000 },
  { match: /limpeza profunda/i, amount: 15000 },
  { match: /jardinagem|manutenção de quintais|quintais/i, amount: 8000 },
  { match: /escrit[oó]rio|limpeza comercial/i, amount: 12000 },
  { match: /limpeza dom[eé]stica|limpeza de resid[eê]ncia/i, amount: 7000 },
];

/** The "A partir de" price in kwanzas shown on the catalogue, or null when the price is on request. */
export function serviceStartingPrice(service: ServiceDisplayInput): number | null {
  const wording = `${service.title} ${service.category_name ?? ""} ${service.category_id ?? ""}`;
  return startingPrices.find((entry) => entry.match.test(wording))?.amount ?? null;
}
