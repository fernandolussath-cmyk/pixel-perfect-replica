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

export interface AdvanceDriverRideInput {
  requestId: string;
  nextStatus: "a_caminho" | "chegou_passageiro" | "em_viagem" | "concluida";
}
export interface AdvanceDriverRideOutput {
  status: string;
}
/** Record the next step of the driver's ride in progress: on the way, arrived, started, completed. */
export function advanceDriverRide(input: AdvanceDriverRideInput): Promise<AdvanceDriverRideOutput> {
  return api.post<AdvanceDriverRideOutput>(`/api/public/driver-ride-step`, input);
}

export interface CancelRideInput {
  requestId: string;
  token: string;
}
export interface CancelRideOutput {
  ok: boolean;
}
/** Cancel a ride request that is still waiting for the driver. */
export function cancelRide(input: CancelRideInput): Promise<CancelRideOutput> {
  return api.delete<CancelRideOutput>(`/api/public/mototaxi-rides` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface CreateExpressDeliveryInput {
  senderName: string;
  senderPhone: string;
  pickupAddress: string;
  pickupReference?: string;
  recipientName: string;
  recipientPhone: string;
  deliveryAddress: string;
  deliveryReference?: string;
  packageType: string;
  packageDescription?: string;
  packageQuantity: number;
  notes?: string;
}
export interface CreateExpressDeliveryOutput {
  trackingCode: string;
  totalPrice: number | null;
}
/** Request an Express pickup and delivery; returns its tracking code. */
export function createExpressDelivery(input: CreateExpressDeliveryInput): Promise<CreateExpressDeliveryOutput> {
  return api.post<CreateExpressDeliveryOutput>(`/api/public/express`, input);
}

export interface CreateFoodOrderInput {
  restaurantId: string;
  name: string;
  phone: string;
  fulfillment: "levantamento" | "entrega_restaurante" | "expresso";
  address?: string;
  notes?: string;
  paymentMethod: string;
  /**
   * @minItems 1
   * @maxItems 40
   */
  items: {
    id: string;
    quantity: number;
  }[];
}
export interface CreateFoodOrderOutput {
  ok: boolean;
}
/** Send a food order to one restaurant, with the website's ordering rules. */
export function createFoodOrder(input: CreateFoodOrderInput): Promise<CreateFoodOrderOutput> {
  return api.post<CreateFoodOrderOutput>(`/api/public/food-orders`, input);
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

export interface CreateRideInput {
  driverId: string;
  pickupLat: number;
  pickupLng: number;
  pickupDescription?: string;
  destinationDescription: string;
  destinationLat?: number;
  destinationLng?: number;
  paymentMethod: "Dinheiro" | "Multicaixa Express" | "Transferência bancária" | "TPA";
  priceMode: "automatic" | "driver_proposal";
}
export interface CreateRideOutput {
  requestId: string;
  token: string;
  status: string;
  fareKz: number | null;
}
/** Send a ride request to one driver, with the website's passenger verification and fare rules. */
export function createRide(input: CreateRideInput): Promise<CreateRideOutput> {
  return api.post<CreateRideOutput>(`/api/public/mototaxi-rides`, input);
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

export interface GetDriverEarningsOutput {
  completed: number;
  fareKz: number;
  commissionKz: number;
  pendingCommissionKz: number;
  reviewCommissionKz: number;
  paidCommissionKz: number;
}
/** The driver's totals: completed rides, fares, and the platform commission owed, under review and paid. */
export function getDriverEarnings(): Promise<GetDriverEarningsOutput> {
  return api.get<GetDriverEarningsOutput>(`/api/public/driver-earnings`);
}

export interface GetDriverProfileOutput {
  driver: {
    fullName: string;
    phone: string;
    province: string;
    municipality: string;
    vehicleType: string;
    vehicleMake: string;
    vehicleModel: string;
    vehicleColor: string;
    vehiclePlate: string;
    biNumber: string;
    acceptedPaymentMethods: string[];
    approvalStatus: string;
    isAvailable: boolean;
    rating: number;
    tripsCount: number;
    hasPhoto: boolean;
    hasVehiclePhoto: boolean;
    hasDocuments: boolean;
  } | null;
}
/** The signed-in user's driver registration and approval state, or null before they register. */
export function getDriverProfile(): Promise<GetDriverProfileOutput> {
  return api.get<GetDriverProfileOutput>(`/api/public/driver-profile`);
}

export interface GetExpressPricesOutput {
  estimatedPrice: number;
}
/** The estimated price of a Bazar do Bié Express delivery. */
export function getExpressPrices(): Promise<GetExpressPricesOutput> {
  return api.get<GetExpressPricesOutput>(`/api/public/express`);
}

export interface GetPassengerProfileOutput {
  passenger: {
    fullName: string;
    phone: string;
    biNumber: string;
    province: string;
    municipality: string;
    biStatus: string;
  } | null;
}
/** The signed-in user's passenger registration, or null before they register. */
export function getPassengerProfile(): Promise<GetPassengerProfileOutput> {
  return api.get<GetPassengerProfileOutput>(`/api/public/mototaxi-passenger`);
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

export interface GetRideInput {
  requestId: string;
  token: string;
}
export interface GetRideOutput {
  status: string;
  destination: string;
  pickup: string;
  distanceMeters: number | null;
  fareKz: number | null;
  proposedFareKz: number | null;
  vehicleType: string;
  reviewSubmitted: boolean;
  events: {
    status: string;
    at: string;
    label: string;
  }[];
  driver: {
    fullName: string;
    phone: string;
    photoUrl: string | null;
    vehicleText: string;
    rating: number;
    tripsCount: number;
  } | null;
}
/** A ride request's state, driver and timeline, for the passenger who holds its token. */
export function getRide(input: GetRideInput): Promise<GetRideOutput> {
  return api.get<GetRideOutput>(`/api/public/mototaxi-rides` + "?input=" + encodeURIComponent(JSON.stringify(input)));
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
    startingPrice: number | null;
  }[];
}
/** Browse active Bazar do Bié service categories and offers. */
export function listCompanyServices(): Promise<ListCompanyServicesOutput> {
  return api.get<ListCompanyServicesOutput>(`/api/public/company-services`);
}

export interface ListConversationsOutput {
  conversations: {
    id: string;
    contextType: string;
    otherName: string;
    otherOnline: boolean;
    lastMessageAt: string;
    lastMessage: string;
    lastMessageMine: boolean;
    unread: number;
  }[];
}
/** The signed-in user's conversations, most recent first, with the last message and how many are unread. */
export function listConversations(): Promise<ListConversationsOutput> {
  return api.get<ListConversationsOutput>(`/api/public/chat-conversations`);
}

export interface ListDriverHistoryInput {
  page: number;
  status: "todas" | "concluida" | "cancelado" | "recusado" | "expirado" | "ativas";
}
export interface ListDriverHistoryOutput {
  rides: {
    id: string;
    passengerName: string;
    pickupDescription: string;
    destinationDescription: string;
    fareKz: number | null;
    commissionKz: number | null;
    commissionStatus: string;
    paymentMethod: string;
    status: string;
    createdAt: string;
  }[];
  total: number;
  pageSize: number;
}
/** A page of the driver's rides, newest first, optionally only one state. */
export function listDriverHistory(input: ListDriverHistoryInput): Promise<ListDriverHistoryOutput> {
  return api.get<ListDriverHistoryOutput>(`/api/public/driver-history` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListDriverRequestsOutput {
  requests: {
    id: string;
    passengerName: string;
    passengerPhone: string;
    pickupDescription: string;
    pickupLat: number | null;
    pickupLng: number | null;
    destinationDescription: string;
    distanceM: number | null;
    fareKz: number | null;
    proposedFareKz: number | null;
    vehicleType: string;
    priceMode: string;
    paymentMethod: string;
    status: string;
    createdAt: string;
    expiresAt: string;
  }[];
}
/** The ride requests waiting for this driver's answer and the ride in progress, oldest first. */
export function listDriverRequests(): Promise<ListDriverRequestsOutput> {
  return api.get<ListDriverRequestsOutput>(`/api/public/driver-requests`);
}

export interface ListFoodOutput {
  restaurants: {
    id: string;
    name: string;
    description: string;
    phone: string;
    address: string;
    province: string;
    municipality: string;
    logoUrl: string | null;
    isOpen: boolean;
    paymentMethods: string[];
    paymentInstructions: string;
  }[];
  items: {
    id: string;
    restaurantId: string;
    title: string;
    description: string;
    category: string;
    priceKz: number;
    imageUrl: string | null;
  }[];
}
/** Approved restaurants and the dishes and drinks they have available. */
export function listFood(): Promise<ListFoodOutput> {
  return api.get<ListFoodOutput>(`/api/public/food`);
}

export interface ListHomeAdsOutput {
  ads: {
    id: string;
    imageUrl: string;
  }[];
}
/** The active advertising banners of the home page, in display order. */
export function listHomeAds(): Promise<ListHomeAdsOutput> {
  return api.get<ListHomeAdsOutput>(`/api/public/home-ads`);
}

export interface ListMessagesInput {
  conversationId: string;
}
export interface ListMessagesOutput {
  messages: {
    id: string;
    mine: boolean;
    body: string;
    createdAt: string;
  }[];
  otherOnline: boolean;
}
/** One conversation's messages, oldest first; reading them marks the other person's messages as read. */
export function listMessages(input: ListMessagesInput): Promise<ListMessagesOutput> {
  return api.get<ListMessagesOutput>(`/api/public/chat-messages` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListMyFoodOrdersOutput {
  orders: {
    id: string;
    restaurantId: string;
    status: string;
    totalKz: number;
    createdAt: string;
    fulfillment: string;
    paymentMethod: string;
    items: {
      title: string;
      quantity: number;
      unitPriceKz: number;
    }[];
  }[];
}
/** The signed-in customer's food orders with their items and progress. */
export function listMyFoodOrders(): Promise<ListMyFoodOrdersOutput> {
  return api.get<ListMyFoodOrdersOutput>(`/api/public/food-orders`);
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

export interface ListMySafetyCardsOutput {
  cards: {
    publicCode: string;
    status: string;
    name: string;
    category: string;
    municipality: string;
    issuedAt: string | null;
    expiresAt: string | null;
    vehicleText: string;
    verifyUrl: string;
  }[];
}
/** The signed-in user's Bazar Seguro cards, each with the link its QR code carries. */
export function listMySafetyCards(): Promise<ListMySafetyCardsOutput> {
  return api.get<ListMySafetyCardsOutput>(`/api/public/safety-cards`);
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

export interface ListNearbyDriversInput {
  lat: number;
  lng: number;
}
export interface ListNearbyDriversOutput {
  drivers: {
    id: string;
    fullName: string;
    vehicleType: string;
    photoUrl: string | null;
    vehiclePhotoUrl: string | null;
    rating: number;
    tripsCount: number;
    acceptedPaymentMethods: string[];
    vehicleText: string;
    municipality: string;
    distanceKm: number;
  }[];
  radiusKm: number;
}
/** Approved, available drivers near a pickup point, nearest first. */
export function listNearbyDrivers(input: ListNearbyDriversInput): Promise<ListNearbyDriversOutput> {
  return api.get<ListNearbyDriversOutput>(`/api/public/mototaxi-drivers` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListProductsInput {
  query?: string;
  categorySlug?: string;
  province?: string;
  municipality?: string;
  condition?: "novo" | "usado";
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
    province: string | null;
    soldCount: number;
    imageUrl: string | null;
    createdAt: string;
  }[];
  nextPage: number | null;
}
/** Browse approved products in the Bazar do Bié catalog. */
export function listProducts(input: ListProductsInput = {}): Promise<ListProductsOutput> {
  return api.get<ListProductsOutput>(`/api/public/products` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface OpenConversationInput {
  contextType: "produto" | "servico" | "mototaxi";
  contextId: string;
  recipientId: string;
}
export interface OpenConversationOutput {
  id: string;
}
/** Open, or return, the caller's conversation with a seller or driver about one product, service or ride. */
export function openConversation(input: OpenConversationInput): Promise<OpenConversationOutput> {
  return api.post<OpenConversationOutput>(`/api/public/chat-conversations`, input);
}

export interface ProposeDriverFareInput {
  requestId: string;
  fareKz: number;
}
export interface ProposeDriverFareOutput {
  fareKz: number;
}
/** Propose a price for a ride request that has no calculated fare; the passenger then accepts or refuses. */
export function proposeDriverFare(input: ProposeDriverFareInput): Promise<ProposeDriverFareOutput> {
  return api.post<ProposeDriverFareOutput>(`/api/public/driver-fare`, input);
}

export interface QuoteRideInput {
  pickupLat: number;
  pickupLng: number;
  destinationDescription: string;
  vehicleType: "moto" | "carro";
  destinationLat?: number;
  destinationLng?: number;
  resolvedDestination?: string;
}
export interface QuoteRideOutput {
  foundOnMap: boolean;
  priceMode: string;
  destinationLat: number | null;
  destinationLng: number | null;
  resolvedDestination: string;
  distanceKm: number | null;
  fareKz: number | null;
  distanceSource: string;
  rateText: string;
}
/** Distance and fare for a ride, or a note that the driver proposes the price when the destination is not on the map. */
export function quoteRide(input: QuoteRideInput): Promise<QuoteRideOutput> {
  return api.post<QuoteRideOutput>(`/api/public/mototaxi-quote`, input);
}

export interface RespondDriverRequestInput {
  requestId: string;
  accept: boolean;
}
export interface RespondDriverRequestOutput {
  accepted: boolean;
}
/** Accept or refuse a ride request addressed to this driver. */
export function respondDriverRequest(input: RespondDriverRequestInput): Promise<RespondDriverRequestOutput> {
  return api.post<RespondDriverRequestOutput>(`/api/public/driver-requests`, input);
}

export interface RespondRideProposalInput {
  requestId: string;
  token: string;
  accept: boolean;
}
export interface RespondRideProposalOutput {
  accepted: boolean;
  fareKz: number | null;
}
/** Accept or refuse the price a driver proposed for a ride. */
export function respondRideProposal(input: RespondRideProposalInput): Promise<RespondRideProposalOutput> {
  return api.post<RespondRideProposalOutput>(`/api/public/mototaxi-ride-proposal`, input);
}

export interface ReviewRideInput {
  requestId: string;
  token: string;
  rating: number;
  comment?: string;
}
export interface ReviewRideOutput {
  ok: boolean;
}
/** Rate the driver after a finished ride. */
export function reviewRide(input: ReviewRideInput): Promise<ReviewRideOutput> {
  return api.post<ReviewRideOutput>(`/api/public/mototaxi-ride-review`, input);
}

export interface SaveDriverProfileInput {
  fullName: string;
  phone: string;
  province: string;
  municipality: string;
  vehicleType: "moto" | "carro";
  vehicleMake: string;
  vehicleModel: string;
  vehicleColor: string;
  vehiclePlate: string;
  biNumber: string;
  /**
   * @minItems 1
   * @maxItems 4
   */
  acceptedPaymentMethods: ("Dinheiro" | "Multicaixa Express" | "Transferência bancária" | "TPA")[];
  photoPath?: string | null;
  vehiclePhotoPath?: string | null;
  licensePhotoPath?: string | null;
  biFrontPhotoPath?: string | null;
  biBackPhotoPath?: string | null;
}
export interface SaveDriverProfileOutput {
  approvalStatus: string;
}
/** Create or update the driver registration; the administration approves it before rides. Photo paths come from uploadDriverPhoto. */
export function saveDriverProfile(input: SaveDriverProfileInput): Promise<SaveDriverProfileOutput> {
  return api.put<SaveDriverProfileOutput>(`/api/public/driver-profile`, input);
}

export interface SavePassengerProfileInput {
  province: string;
  municipality: string;
  fullName: string;
  phone: string;
  biNumber: string;
  termsAccepted: boolean;
}
export interface SavePassengerProfileOutput {
  passenger: {
    fullName: string;
    phone: string;
    biNumber: string;
    province: string;
    municipality: string;
    biStatus: string;
  };
}
/** Create or update the passenger registration; the administration verifies the ID before rides. */
export function savePassengerProfile(input: SavePassengerProfileInput): Promise<SavePassengerProfileOutput> {
  return api.put<SavePassengerProfileOutput>(`/api/public/mototaxi-passenger`, input);
}

export interface SearchRidePlacesInput {
  query: string;
}
export interface SearchRidePlacesOutput {
  places: {
    label: string;
    lat: number;
    lng: number;
    category: string;
  }[];
}
/** Places in Angola matching a text, for a ride's pickup or destination. */
export function searchRidePlaces(input: SearchRidePlacesInput): Promise<SearchRidePlacesOutput> {
  return api.get<SearchRidePlacesOutput>(`/api/public/mototaxi-places` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface SendMessageInput {
  conversationId: string;
  body: string;
}
export interface SendMessageOutput {
  id: string;
  mine: boolean;
  body: string;
  createdAt: string;
}
/** Send a message in one of the caller's conversations and alert the other person. */
export function sendMessage(input: SendMessageInput): Promise<SendMessageOutput> {
  return api.post<SendMessageOutput>(`/api/public/chat-messages`, input);
}

export interface SendRideEmergencyInput {
  requestId: string;
  latitude?: number;
  longitude?: number;
}
export interface SendRideEmergencyOutput {
  recorded: boolean;
}
/** Record a passenger's SOS alert for an accepted, active ride. */
export function sendRideEmergency(input: SendRideEmergencyInput): Promise<SendRideEmergencyOutput> {
  return api.post<SendRideEmergencyOutput>(`/api/public/mototaxi-ride-sos`, input);
}

export interface SetDriverAvailableInput {
  available: boolean;
}
export interface SetDriverAvailableOutput {
  available: boolean;
}
/** Turn the approved driver's availability for ride requests on or off. */
export function setDriverAvailable(input: SetDriverAvailableInput): Promise<SetDriverAvailableOutput> {
  return api.post<SetDriverAvailableOutput>(`/api/public/driver-availability`, input);
}

export interface ShareDriverLocationInput {
  lat: number;
  lng: number;
}
export interface ShareDriverLocationOutput {
  recordedAt: string;
}
/** Record the available driver's current position so nearby passengers can find them. */
export function shareDriverLocation(input: ShareDriverLocationInput): Promise<ShareDriverLocationOutput> {
  return api.post<ShareDriverLocationOutput>(`/api/public/driver-location`, input);
}

export interface TrackExpressDeliveryInput {
  trackingCode: string;
}
export interface TrackExpressDeliveryOutput {
  trackingCode: string;
  status: string;
  pickupAddress: string;
  deliveryAddress: string;
  history: {
    status: string;
    at: string;
  }[];
}
/** The state of an Express delivery, by its tracking code. */
export function trackExpressDelivery(input: TrackExpressDeliveryInput): Promise<TrackExpressDeliveryOutput> {
  return api.get<TrackExpressDeliveryOutput>(`/api/public/express-tracking` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface TrackOrderInput {
  trackingCode: string;
  buyerPhone: string;
}
export interface TrackOrderOutput {
  trackingCode: string;
  productName: string;
  status: string;
  createdAt: string;
  history: {
    status: string;
    createdAt: string;
  }[];
}
/** An order's state, for whoever holds its tracking code and the phone number used at checkout. */
export function trackOrder(input: TrackOrderInput): Promise<TrackOrderOutput> {
  return api.get<TrackOrderOutput>(`/api/public/order-tracking` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface UploadDriverPhotoInput {
  kind: "profile" | "vehicle" | "license" | "bi_front" | "bi_back";
  contentType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}
export interface UploadDriverPhotoOutput {
  path: string;
}
/** Store one photo of the driver registration in the caller's own folder and return its path for saveDriverProfile. */
export function uploadDriverPhoto(input: UploadDriverPhotoInput): Promise<UploadDriverPhotoOutput> {
  return api.post<UploadDriverPhotoOutput>(`/api/public/driver-photo`, input);
}
