// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

// An enum value in a response that this build was not generated with reaches screens as this literal.
export const UNKNOWN_ENUM_VALUE = "__unknown__";

interface EnumShape {
  enum?: unknown[];
  props?: Record<string, EnumShape>;
  items?: EnumShape;
  anyOf?: Record<string, EnumShape>;
}

function _knownEnums(value: unknown, shape: EnumShape): unknown {
  if (shape.enum) return shape.enum.includes(value) ? value : UNKNOWN_ENUM_VALUE;
  if (shape.anyOf) {
    const branch = shape.anyOf[value === null ? "null" : Array.isArray(value) ? "array" : typeof value];
    return branch ? _knownEnums(value, branch) : value;
  }
  if (Array.isArray(value)) {
    const items = shape.items;
    return items ? value.map((item) => _knownEnums(item, items)) : value;
  }
  if (value !== null && typeof value === "object" && shape.props) {
    const record = value as Record<string, unknown>;
    for (const [key, prop] of Object.entries(shape.props)) {
      if (Object.prototype.hasOwnProperty.call(record, key)) record[key] = _knownEnums(record[key], prop);
    }
  }
  return value;
}

export interface CreateOrderInput {
  /**
   * @minItems 1
   * @maxItems 30
   */
  items: {
    productId: string;
    variantId?: string | null;
    quantity: number;
    paymentMethod: "keche" | "iban" | "express";
  }[];
  buyerName: string;
  buyerPhone: string;
  buyerAlternatePhone?: string | null;
  buyerAddress: string;
  buyerMunicipality: string;
  buyerProvince: string;
  publicLandmarks: string;
  whatsAppConsent?: boolean;
}
export interface CreateOrderOutput {
  orders: {
    id: string;
    trackingCode: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    deliveryFee: number;
  }[];
}
/** Register the signed-in buyer's cart as purchase requests, with the same rules as the website checkout. */
export function createOrder(input: CreateOrderInput): Promise<CreateOrderOutput> {
  return api.post<CreateOrderOutput>(`/api/public/orders`, input);
}

export interface CreateServiceRequestInput {
  serviceId: string;
  customerName: string;
  customerPhone: string;
  location: string;
  modality?: string;
  pricingOption?: {
    label: string;
    billingUnit: string;
    vehicleType?: string | null;
    washType?: string | null;
  };
  notes?: string;
}
export interface CreateServiceRequestOutput {
  id: string;
  requestCode: string;
  serviceTitle: string;
  status: string;
  quote: number | null;
  createdAt: string;
}
/** Send a request for a Bazar do Bié service from the signed-in customer's account. */
export function createServiceRequest(input: CreateServiceRequestInput): Promise<CreateServiceRequestOutput> {
  return api.post<CreateServiceRequestOutput>(`/api/public/service-requests`, input);
}

export interface DeleteMyAccountOutput {
  outcome: "deleted" | "requested" | "__unknown__";
}
/** Delete the signed-in account, or record the request when the account still runs a shop or driver profile. */
export function deleteMyAccount(): Promise<DeleteMyAccountOutput> {
  return api.delete<DeleteMyAccountOutput>(`/api/public/account`).then((data) => _knownEnums(data, {"props":{"outcome":{"enum":["deleted","requested"]}}}) as DeleteMyAccountOutput);
}

export interface GetCatalogOptionsOutput {
  categories: {
    slug: string;
    name: string;
  }[];
  places: {
    province: string;
    municipality: string;
  }[];
}
/** Product categories and the delivery places a buyer can choose. */
export function getCatalogOptions(): Promise<GetCatalogOptionsOutput> {
  return api.get<GetCatalogOptionsOutput>(`/api/public/catalog-options`);
}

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
    sellerId: string | null;
    paymentMethods: string[];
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

export interface GetSiteLinksOutput {
  mototaxi: string;
  sell: string;
  safety: string;
  tracking: string;
}
/** Website pages the app opens for areas that are not in the app yet. */
export function getSiteLinks(): Promise<GetSiteLinksOutput> {
  return api.get<GetSiteLinksOutput>(`/api/public/account`);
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

export interface ListMyOrdersOutput {
  orders: {
    id: string;
    trackingCode: string;
    productName: string;
    optionLabel: string | null;
    quantity: number;
    unitPrice: number;
    deliveryFee: number;
    paymentMethod: string;
    status: string;
    createdAt: string;
  }[];
}
/** List the orders the signed-in buyer placed from their account. */
export function listMyOrders(): Promise<ListMyOrdersOutput> {
  return api.get<ListMyOrdersOutput>(`/api/public/orders`);
}

export interface ListMyServiceRequestsOutput {
  requests: {
    id: string;
    requestCode: string;
    serviceTitle: string;
    status: string;
    quote: number | null;
    createdAt: string;
  }[];
}
/** List the Bazar do Bié service requests the signed-in customer sent. */
export function listMyServiceRequests(): Promise<ListMyServiceRequestsOutput> {
  return api.get<ListMyServiceRequestsOutput>(`/api/public/service-requests`);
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
