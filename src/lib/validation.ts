export type SellerForm = {
  seller_id?: number;
  seller_name: string;
  whatsapp_number: string;
  backup_phone: string;
  seller_address: string;
};

export type LocationType = 'DC_SENEN' | 'MDP';

export function normalizePhone(value: string): string {
  return value.replace(/[^0-9+]/g, '');
}

export function isValidPhone(value: string): boolean {
  const normalized = normalizePhone(value);
  const digits = normalized.replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

export function isBlank(value: string): boolean {
  return value.trim().length === 0;
}

export function normalizeAwb(value: string): string {
  return value.trim().toUpperCase();
}

export function sellerMatchesQuery(seller: SellerForm, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    seller.seller_name.toLowerCase().includes(q) ||
    seller.whatsapp_number.includes(q) ||
    seller.backup_phone.includes(q)
  );
}
