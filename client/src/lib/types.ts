export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'SEATED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
export type SeatingPreference = 'NO_PREFERENCE' | 'BAR_COUNTER' | 'LOUNGE' | 'BOOTH' | 'TERRACE' | 'VIP_ROOM';
export type SeatingArea = Exclude<SeatingPreference, 'NO_PREFERENCE'>;
export type EventType = 'DJ_NIGHT' | 'LIVE_MUSIC' | 'TASTING' | 'HAPPY_HOUR' | 'THEME_NIGHT' | 'PRIVATE' | 'SPECIAL';
export type DiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT' | 'BUY_ONE_GET_ONE' | 'SPECIAL_PRICE';
export type GalleryCategory = 'INTERIOR' | 'COCKTAILS' | 'FOOD' | 'EVENTS';
export type InventoryCategory = 'SPIRIT' | 'LIQUEUR' | 'BEER' | 'WINE' | 'MIXER' | 'SYRUP' | 'GARNISH' | 'FOOD' | 'SUPPLY';
export type InventoryTxType = 'RESTOCK' | 'USAGE' | 'WASTE' | 'ADJUSTMENT' | 'RETURN';

export interface Paged<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface HoursDay { day: number; open: string; close: string; closed: boolean }

export interface Settings {
  general: { name: string; tagline: string; shortDescription: string; legalDrinkingAge: number; currency: string; locale: string };
  hero: { eyebrow: string; title: string; subtitle: string; imageUrl: string; videoUrl: string };
  about: { heading: string; body: string; imageUrl: string; secondaryImageUrl: string; highlights: { value: string; label: string }[] };
  contact: { addressLine: string; city: string; phone: string; email: string; mapQuery: string; directions: string };
  hours: { days: HoursDay[]; note: string };
  social: { instagram: string; facebook: string; tiktok: string; x: string; spotify: string };
  announcement: { enabled: boolean; message: string; linkLabel: string; linkUrl: string };
  reservations: {
    enabled: boolean; durationMinutes: number; slotIntervalMinutes: number; maxPartySize: number; leadTimeMinutes: number;
    maxAdvanceDays: number; lastSeatingMinutesBeforeClose: number; autoConfirm: boolean; policy: string;
  };
  seo: { title: string; description: string; ogImage: string };
}

export interface Category { id: number; name: string; slug: string; description: string | null; itemCount: number; sortOrder?: number; isActive?: boolean }

export interface MenuItem {
  id: number; name: string; slug: string; description: string; ingredients: string[]; price: number; abv: number | null;
  volumeMl: number | null; imageUrl: string | null; isAvailable: boolean; isFeatured: boolean; isBestseller: boolean; tags: string[];
  category: { id: number; name: string; slug?: string };
}
export interface MenuItemDetail extends MenuItem { related: { id: number; name: string; slug: string; price: number; imageUrl: string | null }[] }
export interface AdminMenuItem extends MenuItem { categoryId: number; sortOrder: number; viewCount: number; imagePublicId: string | null; updatedAt: string }

export interface EventItem {
  id: number; title: string; slug: string; type: EventType; summary: string; description: string; performer: string | null;
  startAt: string; endAt: string; posterUrl: string | null; coverCharge: number | null; capacity: number | null; isFeatured: boolean;
}
export interface AdminEvent extends EventItem { isPublished: boolean; posterPublicId: string | null; inquiryCount?: number }

export interface Promotion {
  id: number; title: string; description: string; discountType: DiscountType; discountValue: number | null; startDate: string; endDate: string;
  daysOfWeek: number[]; startTime: string | null; endTime: string | null; imageUrl: string | null; appliesToAll: boolean; isActive: boolean;
  categories: { id: number; name: string; slug?: string }[]; items: { id: number; name: string; slug?: string }[];
  state?: 'running' | 'scheduled' | 'expired' | 'inactive'; imagePublicId?: string | null;
}

export interface GalleryImage { id: number; title: string; alt: string | null; url: string; category: GalleryCategory; sortOrder?: number; isPublished?: boolean; publicId?: string | null }

export interface PublicReservation {
  code: string; name: string; date: string; time: string; partySize: number; status: ReservationStatus;
  seatingPreference: SeatingPreference; specialRequests: string | null; occasion: string | null; canCancel: boolean; createdAt: string;
}

export interface DiningTable { id: number; label: string; area: SeatingArea; minCapacity: number; capacity: number; isActive: boolean; notes: string | null; upcomingReservations?: number }

export interface Reservation {
  id: number; code: string; customerId: number; tableId: number | null; guestName: string; email: string; phone: string; date: string; time: string;
  startAt: string; endAt: string; partySize: number; seatingPreference: SeatingPreference; specialRequests: string | null; occasion: string | null;
  status: ReservationStatus; internalNotes: string | null; source: string; createdAt: string; confirmedAt: string | null; cancelledAt: string | null;
  cancelReason: string | null;
  table: Pick<DiningTable, 'id' | 'label' | 'area' | 'capacity'> | null;
  customer?: { id: number; isVip: boolean; name?: string; notes?: string | null; _count?: { reservations: number } };
}

export interface ActivityEntry { id: number; action: string; entityType: string; entityId: string | null; summary: string; createdAt: string; user: { id?: number; name: string } | null; ip?: string | null }

export interface AuthUser { id: number; name: string; email: string; roleId: number; roleName: string; permissions: string[] }

export interface InventoryItem {
  id: number; name: string; sku: string; category: InventoryCategory; unit: string; quantity: number; minLevel: number;
  costPerUnit: number | null; supplier: string | null; isActive: boolean; isLow?: boolean; updatedAt: string;
}
export interface InventoryTx {
  id: number; type: InventoryTxType; quantityChange: number; quantityAfter: number; reason: string | null; createdAt: string;
  item: { id: number; name: string; unit: string; sku: string }; user: { name: string } | null;
}

export interface CustomerRow {
  id: number; name: string; email: string; phone: string | null; isVip: boolean; createdAt: string; totalReservations: number;
  completedVisits: number; noShows: number; cancellations: number; lastVisit: string | null; nextVisit: string | null;
}

export interface StaffUser { id: number; name: string; email: string; phone: string | null; position: string | null; isActive: boolean; lastLoginAt: string | null; createdAt: string; role: { id: number; name: string } }
export interface Role { id: number; name: string; description: string | null; isSystem: boolean; userCount: number; permissions: string[] }
export interface Permission { key: string; label: string; group: string }

export interface ContactMessage { id: number; name: string; email: string; phone: string | null; subject: string; message: string; status: 'NEW' | 'READ' | 'ARCHIVED'; createdAt: string }
export interface EventInquiry { id: number; name: string; email: string; phone: string | null; guests: number; message: string | null; status: 'NEW' | 'CONTACTED' | 'CONFIRMED' | 'CLOSED'; createdAt: string; event: { id: number; title: string; startAt: string } }
