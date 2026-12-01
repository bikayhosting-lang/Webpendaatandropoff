export type ApiSeller = {
  seller_id: number;
  seller_code: string;
  seller_name: string;
  whatsapp_number: string;
  backup_phone: string | null;
  seller_address: string;
  updated_at?: string;
};

export type LocationOption = {
  location_id: number;
  location_type: 'DC_SENEN' | 'MDP';
  location_name: string;
  mdp_name: string | null;
};

export type DuplicateInfo = {
  awb: string;
  location_name: string;
  seller_name: string;
  scanned_at: string;
};
