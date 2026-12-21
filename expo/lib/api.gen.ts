// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

export interface GetProductInput {
  id: string;
}
export interface GetProductOutput {
  product: {
    id: string;
    name: string;
    description: string;
    price: number;
    originalPrice: number | null;
    condition: string;
    location: string;
    deliveryFee: number;
    deliveryScope: string;
    deliveryLocation: string;
    minimumQuantity: number;
    createdAt: string;
    sellerName: string;
    municipality: string;
    province: string | null;
    categoryName: string | null;
    categorySlug: string | null;
    images: {
      url: string;
      position: number;
    }[];
    variants: {
      id: string;
      label: string;
      imageUrl: string | null;
      price: number;
      position: number;
    }[];
  } | null;
}
/** Read an approved product and its available options. */
export function getProduct(input: GetProductInput): Promise<GetProductOutput> {
  const { id, ...rest } = input;
  return api.get<GetProductOutput>(`/api/public/products/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ListCompanyServicesOutput {
  categories: {
    id: string;
    name: string;
    slug: string;
    description: string;
    imageUrl: string | null;
  }[];
  services: {
    id: string;
    categoryId: string | null;
    categoryName: string | null;
    title: string;
    description: string;
    imageUrl: string | null;
    modalities: string[];
    pricingOptions: {
      label: string;
      billing_unit: string;
      amount: number | null;
      vehicle_type?: string | null;
      wash_type?: string | null;
    }[];
    priceDisplayEnabled: boolean;
    customQuoteRequired: boolean;
  }[];
}
/** Browse active Bazar do Bié service categories and offers. */
export function listCompanyServices(): Promise<ListCompanyServicesOutput> {
  return api.get<ListCompanyServicesOutput>(`/api/public/company-services`);
}

export interface ListProductsInput {
  query?: string;
  categorySlug?: string;
  page?: number;
  pageSize?: number;
}
export interface ListProductsOutput {
  products: {
    id: string;
    name: string;
    price: number;
    originalPrice: number | null;
    condition: string;
    location: string;
    sellerName: string;
    municipality: string;
    categoryName: string | null;
    categorySlug: string | null;
    imageUrl: string | null;
    createdAt: string;
  }[];
  nextPage: number | null;
}
/** Browse approved products in the Bazar do Bié catalog. */
export function listProducts(input: ListProductsInput = {}): Promise<ListProductsOutput> {
  return api.get<ListProductsOutput>(`/api/public/products` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}
