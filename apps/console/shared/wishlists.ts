export const wishlistGames = [
  { id: 'trashy-stryeet', name: 'Trashy StrYEET', binding: 'TRASHY_WISHLIST' }
] as const;

export const wishlistPageSize = 25;
export const wishlistDays = 30;
export const wishlistWeek = 7;
export const wishlistExpirySeconds = 48 * 3600;
export type WishlistStatus = 'confirmed' | 'pending';
export type WishlistFilter = 'all' | WishlistStatus;

export interface WishlistStats {
  schemaVersion: 1;
  resourceId: string;
  collectedAt: string;
  confirmed: number;
  pending: number;
  daily: { date: string; confirmed: number; pending: number }[];
}

export function signupCount(daily: WishlistStats['daily'], days: number) {
  return daily.slice(-days).reduce((sum, day) => sum + day.confirmed + day.pending, 0);
}

export interface WishlistReport extends WishlistStats {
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
