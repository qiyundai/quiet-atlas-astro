export const wishlistGames = [
  { id: 'trashy-stryeet', name: 'Trashy StrYEET', binding: 'TRASHY_WISHLIST' }
] as const;

export const wishlistPageSize = 25;
export const wishlistDays = 30;
export const wishlistExpirySeconds = 48 * 3600;
export type WishlistStatus = 'confirmed' | 'pending';
export type WishlistFilter = 'all' | WishlistStatus;

export interface WishlistReport {
  schemaVersion: 1;
  resourceId: string;
  collectedAt: string;
  confirmed: number;
  pending: number;
  daily: { date: string; confirmed: number; pending: number }[];
  page: number;
  total: number;
  subscribers: {
    email: string;
    status: WishlistStatus;
    requestedAt: string;
    confirmedAt: string | null;
    demoSentAt: string | null;
    releaseSentAt: string | null;
  }[];
}
